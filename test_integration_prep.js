/**
 * Integration prep checks: one deal-creation path, stock, cancelled status.
 * Needs the server running (npm start), then:  node test_integration_prep.js
 */
const assert = require('assert');
const db = require('./backend/config/db');

const BASE_URL = `http://localhost:${process.env.PORT || 5000}/api`;
const PASSWORD = 'StrongPassword2026';
const rand = () => Math.floor(1000000 + Math.random() * 9000000);
const ok = (msg) => console.log('  ✅ ' + msg);

async function call(method, path, token, body) {
    const res = await fetch(BASE_URL + path, {
        method,
        headers: { 'Content-Type': 'application/json', ...(token && { Authorization: `Bearer ${token}` }) },
        body: body ? JSON.stringify(body) : undefined,
    });
    return { status: res.status, data: await res.json().catch(() => ({})) };
}

async function register(role, name) {
    const phone = `01${role === 'farmer' ? 3 : 4}${rand()}0`.slice(0, 11);
    const r = await call('POST', '/auth/register', null,
        { full_name: name, phone, password: PASSWORD, role, district: 'Rajshahi' });
    assert.strictEqual(r.status, 201, JSON.stringify(r.data));
    return { token: r.data.token, id: r.data.user.id };
}

async function product(farmer, quantity) {
    const r = await call('POST', '/seller/products', farmer.token, {
        title: 'Potato', category_id: 1, quantity, unit: 'kg', price_per_unit: 35,
        min_order_quantity: 10, min_order_unit: 'kg', location: 'Rajshahi',
    });
    assert.strictEqual(r.status, 201, JSON.stringify(r.data));
    return r.data.product.id;
}

async function request(farmer, buyer, productId, qty, price = 34) {
    const [ins] = await db.query(
        `INSERT INTO purchase_requests (product_id, buyer_id, seller_id, requested_quantity,
          offered_price_per_unit, total_price, delivery_location, status)
         VALUES (?, ?, ?, ?, ?, ?, 'Dhaka', 'pending')`,
        [productId, buyer.id, farmer.id, qty, price, qty * price]);
    return ins.insertId;
}

const stock = async (id) => (await db.query('SELECT quantity, status FROM products WHERE id = ?', [id]))[0][0];
const reqStatus = async (id) => (await db.query('SELECT status FROM purchase_requests WHERE id = ?', [id]))[0][0].status;

async function main() {
    console.log('=====================================================');
    console.log('🌾 INTEGRATION PREP CHECKS');
    console.log('=====================================================');
    const farmer = await register('farmer', 'Karim Mia');
    const buyer = await register('buyer', 'Bogura Traders');
    const other = await register('farmer', 'Other Farmer');

    console.log('\n[One deal-creation path]');
    const p1 = await product(farmer, 1000);
    const r1 = await request(farmer, buyer, p1, 300);

    // AI assessment made before the deal should get linked to it
    let r = await call('GET', `/assessment/request/${r1}`, buyer.token);
    assert.ok([200, 201].includes(r.status), JSON.stringify(r.data));

    r = await call('PUT', `/seller/requests/${r1}/status`, farmer.token, { status: 'accepted' });
    assert.strictEqual(r.status, 200);
    assert.strictEqual(r.data.status, 'accepted');            // unchanged API contract
    assert.strictEqual(r.data.request_status, 'converted');
    const dealId = r.data.deal_id;
    assert.ok(dealId);
    assert.strictEqual(await reqStatus(r1), 'converted'); ok('seller accept → request "converted" + deal id returned');

    const [[deal]] = await db.query('SELECT * FROM deals WHERE id = ?', [dealId]);
    assert.strictEqual(deal.status, 'agreed'); ok('deal is "agreed" (buyer\'s offer taken as is)');

    const [[ai]] = await db.query('SELECT deal_id FROM ai_assessments WHERE request_id = ?', [r1]);
    assert.strictEqual(ai.deal_id, dealId); ok('AI assessment linked to the deal');

    assert.strictEqual(Number((await stock(p1)).quantity), 700); ok('stock 1000 → 700 kg');

    r = await call('PUT', `/seller/requests/${r1}/status`, farmer.token, { status: 'accepted' });
    assert.strictEqual(r.status, 409);
    r = await call('POST', '/deals', farmer.token, { request_id: r1 });
    assert.strictEqual(r.status, 409); ok('second accept / POST /api/deals on same request → 409 (no duplicate)');

    r = await call('PUT', `/seller/requests/${r1}/status`, farmer.token, { status: 'rejected' });
    assert.strictEqual(r.status, 409); ok('cannot reject a request that is already a deal');

    r = await call('GET', '/seller/requests', farmer.token);
    assert.strictEqual(r.data.requests.find(x => x.id === r1).deal_id, dealId); ok('seller inbox shows the deal id');

    console.log('\n[POST /api/deals uses the same path]');
    const r2 = await request(farmer, buyer, p1, 100);
    r = await call('POST', '/deals', buyer.token, { request_id: r2 });
    assert.strictEqual(r.status, 403);
    r = await call('POST', '/deals', other.token, { request_id: r2 });
    assert.strictEqual(r.status, 404); ok('buyer / other farmer cannot convert');
    r = await call('POST', '/deals', farmer.token, { request_id: r2, agreed_price_per_unit: 36 });
    assert.strictEqual(r.status, 201); assert.strictEqual(r.data.status, 'negotiating');
    assert.strictEqual(await reqStatus(r2), 'converted');
    assert.strictEqual(Number((await stock(p1)).quantity), 600); ok('changed price → "negotiating" deal, request converted, stock 600');

    console.log('\n[Stock]');
    const p2 = await product(farmer, 200);
    const big = await request(farmer, buyer, p2, 250);
    r = await call('PUT', `/seller/requests/${big}/status`, farmer.token, { status: 'accepted' });
    assert.strictEqual(r.status, 409); assert.match(r.data.message, /Not enough stock/);
    assert.strictEqual(await reqStatus(big), 'pending');
    const [[none]] = await db.query('SELECT COUNT(*) AS c FROM deals WHERE request_id = ?', [big]);
    assert.strictEqual(none.c, 0); ok('more than stock → 409, request stays pending, no deal');

    const all = await request(farmer, buyer, p2, 200);
    r = await call('PUT', `/seller/requests/${all}/status`, farmer.token, { status: 'accepted' });
    assert.strictEqual(r.status, 200);
    let s = await stock(p2);
    assert.strictEqual(Number(s.quantity), 0); assert.strictEqual(s.status, 'sold_out'); ok('selling all stock → sold_out');

    r = await call('PUT', `/deals/${r.data.deal_id}/status`, buyer.token, { status: 'cancelled' });
    assert.strictEqual(r.status, 200);
    s = await stock(p2);
    assert.strictEqual(Number(s.quantity), 200); assert.strictEqual(s.status, 'available'); ok('deal cancelled → stock back, available again');

    console.log('\n[Schema]');
    const r3 = await request(farmer, buyer, p1, 50);
    await db.query("UPDATE purchase_requests SET status = 'cancelled' WHERE id = ?", [r3]);
    assert.strictEqual(await reqStatus(r3), 'cancelled');
    r = await call('PUT', `/seller/requests/${r3}/status`, farmer.token, { status: 'accepted' });
    assert.strictEqual(r.status, 409); ok('"cancelled" request status exists and cannot be accepted');

    await assert.rejects(db.query(
        `INSERT INTO price_references (commodity_name, category_id, market_region, wholesale_min_price,
          wholesale_max_price, wholesale_avg_price, unit) VALUES ('Potato', 1, 'Rajshahi', 1, 2, 1.5, 'kg')`),
        /Duplicate entry/); ok('duplicate reference price blocked by the database');

    const [[onion]] = await db.query("SELECT DISTINCT category_id FROM price_references WHERE commodity_name = 'Onion'");
    assert.strictEqual(onion.category_id, 1); ok('Onion is in Vegetables');

    console.log('\n🎉 All integration prep checks passed');
}

main()
    .catch(err => { console.error('\n❌ FAILED:', err.message); process.exitCode = 1; })
    .finally(() => db.end());
