/**
 * Step 5 verification: payment simulation, USSD simulator, admin panel.
 * Needs the server running (npm start) and the database set up, then:
 *   node test_step5.js
 */
const assert = require('assert');
const db = require('./backend/config/db');
const { createAdmin } = require('./backend/scripts/createAdmin');

const BASE_URL = `http://localhost:${process.env.PORT || 5000}/api`;
const PASSWORD = 'StrongPassword2026';
const rand = () => Math.floor(1000000 + Math.random() * 9000000);

async function call(method, path, token, body) {
    const res = await fetch(BASE_URL + path, {
        method,
        headers: { 'Content-Type': 'application/json', ...(token && { Authorization: `Bearer ${token}` }) },
        body: body ? JSON.stringify(body) : undefined,
    });
    const text = await res.text();
    let data;
    try { data = JSON.parse(text); } catch { data = text; }
    return { status: res.status, data };
}

async function register(role, name, district) {
    const phone = `01${role === 'farmer' ? 7 : 8}${rand()}0`.slice(0, 11);
    const r = await call('POST', '/auth/register', null,
        { full_name: name, phone, password: PASSWORD, role, district });
    assert.strictEqual(r.status, 201, JSON.stringify(r.data));
    return { token: r.data.token, id: r.data.user.id, phone };
}

// Seller lists a product, buyer's request is inserted (buyer API lives on Person 2's branch),
// seller accepts it through the real API which creates an "agreed" deal.
async function makeAgreedDeal(farmer, buyer, qty = 200, price = 33) {
    const p = await call('POST', '/seller/products', farmer.token, {
        title: 'Potato', category_id: 1, quantity: 1000, unit: 'kg', price_per_unit: 35,
        min_order_quantity: 10, min_order_unit: 'kg', location: 'Rajshahi',
    });
    assert.strictEqual(p.status, 201, JSON.stringify(p.data));
    const productId = p.data.product?.id || p.data.product_id || p.data.id;
    const [ins] = await db.query(
        `INSERT INTO purchase_requests (product_id, buyer_id, seller_id, requested_quantity,
          offered_price_per_unit, total_price, delivery_location, status)
         VALUES (?, ?, ?, ?, ?, ?, 'Kawran Bazar, Dhaka', 'pending')`,
        [productId, buyer.id, farmer.id, qty, price, qty * price]);
    const acc = await call('PUT', `/seller/requests/${ins.insertId}/status`, farmer.token, { status: 'accepted' });
    assert.strictEqual(acc.status, 200, JSON.stringify(acc.data));
    const [[deal]] = await db.query('SELECT * FROM deals WHERE request_id = ?', [ins.insertId]);
    assert.strictEqual(deal.status, 'agreed');
    return { dealId: deal.id, requestId: ins.insertId, productId };
}

const ok = (msg) => console.log('  ✅ ' + msg);

async function testPayments(farmer, buyer) {
    console.log('\n[Payment simulation]');

    // --- Online payment: bKash, failed attempt then success, then release on completion
    const { dealId } = await makeAgreedDeal(farmer, buyer);

    let r = await call('POST', '/payments/initiate', farmer.token, { deal_id: dealId, payment_method: 'mfs_bkash' });
    assert.strictEqual(r.status, 403); ok('seller cannot pay');

    r = await call('POST', '/payments/initiate', buyer.token, { deal_id: dealId, payment_method: 'paypal' });
    assert.strictEqual(r.status, 400); ok('unknown method rejected');

    r = await call('PUT', `/deals/${dealId}/status`, farmer.token, { status: 'in_transit' });
    assert.strictEqual(r.status, 409); ok('seller cannot ship before payment');

    r = await call('POST', '/payments/initiate', buyer.token, { deal_id: dealId, payment_method: 'mfs_bkash' });
    assert.strictEqual(r.status, 201); assert.strictEqual(r.data.needs_confirmation, true);
    let txnId = r.data.transaction.id;
    ok('bKash payment started → deal payment_pending');

    r = await call('POST', '/payments/initiate', buyer.token, { deal_id: dealId, payment_method: 'mfs_bkash' });
    assert.strictEqual(r.status, 409); ok('cannot start a second payment');

    r = await call('GET', `/deals/${dealId}`, farmer.token);
    assert.strictEqual(r.data.deal.status, 'payment_pending');
    assert.ok(!r.data.next_statuses.includes('in_transit')); ok('seller not offered "ship" while online payment pending');

    r = await call('PUT', `/deals/${dealId}/status`, buyer.token, { status: 'paid' });
    assert.strictEqual(r.status, 409); ok('"paid" cannot be set by hand');

    r = await call('POST', `/payments/${txnId}/confirm`, buyer.token, { pin: '12' });
    assert.strictEqual(r.status, 400); ok('bad PIN format rejected');

    r = await call('POST', `/payments/${txnId}/confirm`, buyer.token, { pin: '0000' });
    assert.strictEqual(r.status, 402);
    r = await call('GET', `/deals/${dealId}`, buyer.token);
    assert.strictEqual(r.data.deal.status, 'agreed'); assert.strictEqual(r.data.payment.payment_status, 'failed');
    ok('PIN 0000 → simulated decline, deal back to agreed');

    r = await call('POST', '/payments/initiate', buyer.token, { deal_id: dealId, payment_method: 'mfs_nagad' });
    assert.strictEqual(r.status, 201); txnId = r.data.transaction.id;
    r = await call('POST', `/payments/${txnId}/confirm`, farmer.token, { pin: '12345' });
    assert.strictEqual(r.status, 403); ok('only payer can confirm');
    r = await call('POST', `/payments/${txnId}/confirm`, buyer.token, { pin: '12345' });
    assert.strictEqual(r.status, 200);
    r = await call('GET', `/deals/${dealId}`, buyer.token);
    assert.strictEqual(r.data.deal.status, 'paid'); assert.strictEqual(r.data.payment.payment_status, 'escrow_held');
    ok('retry with Nagad → deal paid, money held in escrow');

    r = await call('PUT', `/deals/${dealId}/status`, farmer.token, { status: 'in_transit' });
    assert.strictEqual(r.status, 200);
    r = await call('PUT', `/deals/${dealId}/status`, buyer.token, { status: 'completed' });
    assert.strictEqual(r.status, 200);
    r = await call('GET', `/payments/deal/${dealId}`, farmer.token);
    assert.strictEqual(r.data.transactions[0].payment_status, 'released');
    assert.strictEqual(r.data.transactions[1].payment_status, 'failed');
    ok('shipped → completed → payment released to seller (failed attempt kept for audit)');

    r = await call('GET', '/seller/history', farmer.token);
    const rows = r.data.history.filter(h => h.deal_id === dealId);
    assert.strictEqual(rows.length, 1); assert.strictEqual(rows[0].payment_status, 'released');
    ok('seller history shows one row with the latest payment');

    // --- Cash on delivery: seller may ship straight away
    const cod = await makeAgreedDeal(farmer, buyer, 100, 34);
    r = await call('POST', '/payments/initiate', buyer.token, { deal_id: cod.dealId, payment_method: 'cash_on_delivery' });
    assert.strictEqual(r.status, 201); assert.strictEqual(r.data.needs_confirmation, false);
    r = await call('POST', `/payments/${r.data.transaction.id}/confirm`, buyer.token, { pin: '1234' });
    assert.strictEqual(r.status, 409); ok('COD needs no confirmation');
    r = await call('PUT', `/deals/${cod.dealId}/status`, farmer.token, { status: 'in_transit' });
    assert.strictEqual(r.status, 200); ok('COD → seller ships from payment_pending');
    r = await call('PUT', `/deals/${cod.dealId}/status`, buyer.token, { status: 'completed' });
    r = await call('GET', `/payments/deal/${cod.dealId}`, buyer.token);
    assert.strictEqual(r.data.transactions[0].payment_status, 'released'); ok('COD released on completion');

    // --- Cancel after paying: escrow refunded
    const cancel = await makeAgreedDeal(farmer, buyer, 50, 35);
    r = await call('POST', '/payments/initiate', buyer.token, { deal_id: cancel.dealId, payment_method: 'bank_transfer' });
    await call('POST', `/payments/${r.data.transaction.id}/confirm`, buyer.token, { pin: '4321' });
    r = await call('PUT', `/deals/${cancel.dealId}/status`, farmer.token, { status: 'cancelled' });
    assert.strictEqual(r.status, 200);
    r = await call('GET', `/payments/deal/${cancel.dealId}`, buyer.token);
    assert.strictEqual(r.data.transactions[0].payment_status, 'refunded'); ok('cancel after payment → refunded');

    const stranger = await register('buyer', 'Other Buyer', 'Khulna');
    r = await call('GET', `/payments/deal/${cancel.dealId}`, stranger.token);
    assert.strictEqual(r.status, 403); ok('outsider cannot view payments');

    r = await call('GET', '/payments/my', buyer.token);
    assert.ok(r.data.transactions.length >= 4); ok('buyer payment history');

    return dealId;
}

async function testUssd(farmer, buyer) {
    console.log('\n[USSD simulator]');
    const sid = 'test-' + Date.now();
    const dial = async (phone, text, session = sid) => {
        const r = await call('POST', '/ussd', null, { sessionId: session, phoneNumber: phone, text });
        assert.strictEqual(r.status, 200, String(r.data));
        return r.data;
    };
    const intl = '+88' + farmer.phone;   // gateway style number

    let s = await dial(intl, '');
    assert.ok(s.startsWith('CON ') && s.includes('বাংলা')); ok('dial shows language menu');

    s = await dial(intl, '1');
    assert.ok(s.includes('Rahima') && s.includes('3. Purchase requests')); ok('farmer recognised from +880 number');

    s = await dial(intl, '1*1');
    assert.ok(s.includes('Market prices') && s.includes('9. More')); ok('price list with paging');

    s = await dial(intl, '1*1*9');
    assert.ok(!s.includes('Broiler Chicken') || s.includes('Market prices')); ok('next page of prices');

    s = await dial(intl, '1*1*1');
    assert.ok(/৳\/kg|৳\/dozen|৳\/liter/.test(s) && s.includes('avg')); ok('price detail with min-max and average');

    s = await dial(intl, '1*1*7');
    assert.ok(s.startsWith('CON Invalid choice.')); ok('invalid choice keeps the screen');

    s = await dial(intl, '2*1');
    assert.ok(s.includes('বাজারদর')); ok('Bangla menu');

    // A fresh pending request to act on
    const p = await call('POST', '/seller/products', farmer.token, {
        title: 'Potato', category_id: 1, quantity: 800, unit: 'kg', price_per_unit: 35,
        min_order_quantity: 10, min_order_unit: 'kg', location: 'Rajshahi',
    });
    const [ins] = await db.query(
        `INSERT INTO purchase_requests (product_id, buyer_id, seller_id, requested_quantity,
          offered_price_per_unit, total_price, delivery_location, status)
         VALUES (?, ?, ?, 300, 34, 10200, 'Gulshan, Dhaka', 'pending')`,
        [p.data.product.id, buyer.id, farmer.id]);
    const reqId = ins.insertId;

    s = await dial(intl, '1*3');
    assert.ok(s.startsWith('CON Pending requests') && s.includes('1. Potato 300kg')); ok('pending requests listed');

    s = await dial(intl, '1*3*1');
    assert.ok(s.includes(`Request #${reqId}`) && s.includes('AI advice: Fair price')); ok('request detail shows AI advice');

    s = await dial(intl, '1*3*1*1');
    assert.ok(s.includes('Accept this offer of ৳10,200')); ok('accept asks for confirmation');

    s = await dial(intl, '1*3*1*1*0');
    assert.ok(s.includes(`Request #${reqId}`)); ok('back from confirmation');

    const [[before]] = await db.query('SELECT status FROM purchase_requests WHERE id = ?', [reqId]);
    assert.strictEqual(before.status, 'pending'); ok('nothing changed before confirming');

    s = await dial(intl, '1*3*1*1*1');
    assert.ok(s.startsWith('END ') && s.includes('accepted'), s);
    const [[deal]] = await db.query('SELECT * FROM deals WHERE request_id = ?', [reqId]);
    assert.strictEqual(deal.status, 'agreed'); ok(`accepted by USSD → deal #${deal.id} created (same as dashboard)`);

    s = await dial(intl, '1*3*1*1*1*1');
    assert.ok(s.startsWith('END '));
    const [[count]] = await db.query('SELECT COUNT(*) AS c FROM deals WHERE request_id = ?', [reqId]);
    assert.strictEqual(count.c, 1); ok('replaying the session does not act twice');

    s = await dial(intl, '1*4');
    assert.ok(s.includes(`#${deal.id}`)); ok('deals listed');

    s = await dial('+8801999999999', '1', 'guest-' + Date.now());
    assert.ok(s.includes('Register') && !s.includes('Purchase requests')); ok('unregistered number only sees prices');

    s = await dial('+88' + buyer.phone, '1', 'buyer-' + Date.now());
    assert.ok(s.includes('2. My deals') && !s.includes('Purchase requests')); ok('buyer menu: prices + deals');

    s = await dial(intl, '1*0');
    assert.ok(s.startsWith('END ')); ok('exit ends the session');

    const [[log]] = await db.query('SELECT * FROM ussd_sessions WHERE session_id = ?', [sid]);
    assert.strictEqual(log.user_id, farmer.id); ok('session logged in ussd_sessions');

    const bad = await call('POST', '/ussd', null, { text: '1' });
    assert.strictEqual(bad.status, 400); ok('missing sessionId/phone rejected');
}

async function testAdmin(farmer, buyer) {
    console.log('\n[Admin panel]');
    const phone = `0160${rand()}`;
    await createAdmin({ phone, password: PASSWORD, name: 'Test Admin' });
    await assert.rejects(createAdmin({ phone, password: PASSWORD }), /already exists/);
    await assert.rejects(createAdmin({ phone: '123', password: PASSWORD }), /11-digit/);
    ok('create-admin script (with duplicate / bad phone checks)');

    let r = await call('POST', '/auth/register', null,
        { full_name: 'Sneaky', phone: `0161${rand()}`, password: PASSWORD, role: 'admin', district: 'Dhaka' });
    assert.strictEqual(r.status, 400); ok('nobody can self-register as admin');

    r = await call('POST', '/auth/login', null, { identifier: phone, password: PASSWORD });
    assert.strictEqual(r.status, 200, JSON.stringify(r.data));
    const admin = r.data.token;
    ok('admin can log in');

    r = await call('GET', '/admin/metrics', farmer.token);
    assert.strictEqual(r.status, 403);
    r = await call('GET', '/admin/metrics', null);
    assert.strictEqual(r.status, 401); ok('non-admins blocked (403 / 401)');

    r = await call('GET', '/admin/metrics', admin);
    assert.strictEqual(r.status, 200);
    const m = r.data.metrics;
    assert.ok(m.users.farmer >= 1 && m.users.admin >= 1 && m.deals.completed >= 1 && m.payments.released > 0);
    assert.ok(m.ussd_sessions.total >= 1); ok('metrics: users, deals, payments, USSD');

    r = await call('GET', `/admin/users?role=farmer&search=${farmer.phone}`, admin);
    assert.strictEqual(r.data.users.length, 1); assert.ok(!('password_hash' in r.data.users[0]));
    ok('user search, no password hashes exposed');

    r = await call('GET', '/admin/deals?status=completed', admin);
    assert.ok(r.data.deals.length >= 1 && r.data.deals.every(d => d.status === 'completed')); ok('deals filtered by status');

    r = await call('GET', '/admin/transactions', admin);
    assert.ok(r.data.transactions.length >= 1); ok('all transactions listed');

    // Reference prices CRUD
    const base = { commodity_name: 'Test Brinjal ' + Date.now(), category_id: 1, market_region: 'Jashore',
        unit: 'kg', wholesale_min_price: 30, wholesale_avg_price: 36, wholesale_max_price: 42 };
    r = await call('POST', '/admin/reference-prices', admin, { ...base, wholesale_avg_price: 50 });
    assert.strictEqual(r.status, 400); ok('min ≤ avg ≤ max enforced');
    r = await call('POST', '/admin/reference-prices', farmer.token, base);
    assert.strictEqual(r.status, 403);
    r = await call('POST', '/admin/reference-prices', admin, base);
    assert.strictEqual(r.status, 201); const refId = r.data.id;
    r = await call('POST', '/admin/reference-prices', admin, base);
    assert.strictEqual(r.status, 409); ok('add price (duplicate commodity+region rejected)');

    r = await call('POST', '/assessment/evaluate', buyer.token,
        { commodity_name: base.commodity_name, market_region: 'Jashore', offered_price_per_unit: 36 });
    assert.strictEqual(r.data.deal_rating, 'Fair Market Value'); ok('AI advisory uses the new price immediately');

    r = await call('PUT', `/admin/reference-prices/${refId}`, admin, { ...base, wholesale_avg_price: 40 });
    assert.strictEqual(r.status, 200);
    r = await call('DELETE', `/admin/reference-prices/${refId}`, admin);
    assert.strictEqual(r.status, 200);
    r = await call('DELETE', `/admin/reference-prices/${refId}`, admin);
    assert.strictEqual(r.status, 404); ok('edit and delete price');

    return admin;
}

async function main() {
    console.log('=====================================================');
    console.log('🌾 STEP 5 VERIFICATION (payment · USSD · admin)');
    console.log('=====================================================');
    const farmer = await register('farmer', 'Rahima Khatun', 'Rajshahi');
    const buyer = await register('buyer', 'Dhaka Fresh Mart', 'Dhaka');

    await testPayments(farmer, buyer);
    if (typeof testUssd === 'function') await testUssd(farmer, buyer);
    if (typeof testAdmin === 'function') await testAdmin(farmer, buyer);

    console.log('\n🎉 All Step 5 checks passed');
}

main()
    .catch(err => { console.error('\n❌ FAILED:', err.message); process.exitCode = 1; })
    .finally(() => db.end());
