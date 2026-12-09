/**
 * Developer 2 (2203165, Sadia) — Buyer & Marketplace API tests
 * Calls the real Express server + MySQL. Run: npm start  (in another terminal), then
 *   node test_dev2_buyer.js
 */
const assert = require('assert');

const BASE_URL = 'http://localhost:5000/api';
let passed = 0;

async function api(method, path, body, token) {
    const headers = { 'Content-Type': 'application/json' };
    if (token) headers.Authorization = `Bearer ${token}`;
    const res = await fetch(`${BASE_URL}${path}`, { method, headers, body: body ? JSON.stringify(body) : undefined });
    return { status: res.status, data: await res.json() };
}

function check(name, fn) {
    fn();
    passed++;
    console.log(`✅ [${passed}] ${name}`);
}

async function register(role, district) {
    const r = await api('POST', '/auth/register', {
        full_name: `Dev2 ${role}`,
        phone: `01${role === 'farmer' ? 7 : 8}${Math.floor(10000000 + Math.random() * 89999999)}`,
        password: 'Dev2Test@2026', role, district
    });
    assert.strictEqual(r.status, 201, `register ${role} failed: ${JSON.stringify(r.data)}`);
    return r.data.token;
}

async function runDev2Tests() {
    console.log('=====================================================');
    console.log('🛒 DEVELOPER 2 — BUYER & MARKETPLACE TESTS');
    console.log('=====================================================');

    const farmer = await register('farmer', 'Rajshahi');
    const buyer = await register('buyer', 'Dhaka');
    const tag = `Dev2Potato${Date.now()}`;

    // Product: 100 kg at Tk 34, minimum order 500 gram (= 0.5 kg)
    const prod = await api('POST', '/seller/products', {
        title: tag, category_id: 1, quantity: 100, unit: 'kg', price_per_unit: 34,
        min_order_quantity: 500, min_order_unit: 'gram', location: 'Rajshahi'
    }, farmer);
    assert.strictEqual(prod.status, 201, JSON.stringify(prod.data));
    const productId = prod.data.product.id;

    // ---------- Marketplace (public) ----------
    let r = await api('GET', `/marketplace/products?search=${tag}`);
    check('Marketplace search works without login', () => {
        assert.strictEqual(r.status, 200);
        assert.strictEqual(r.data.products.length, 1);
        assert.strictEqual(r.data.products[0].id, productId);
    });

    r = await api('GET', `/marketplace/products?search=${tag}&min_price=50`);
    check('Price filter excludes products below min_price', () => {
        assert.strictEqual(r.data.products.length, 0);
    });

    r = await api('GET', `/marketplace/products?search=${encodeURIComponent("' OR 1=1 --")}`);
    check('SQL injection text in search is treated as plain text', () => {
        assert.strictEqual(r.status, 200);
        assert.strictEqual(r.data.products.length, 0);
    });

    r = await api('GET', '/marketplace/products?limit=999');
    check('Page size is capped at 50', () => {
        assert.strictEqual(r.data.pagination.limit, 50);
    });

    r = await api('GET', `/marketplace/products/${productId}`);
    check('Product details include seller card but no phone/email', () => {
        assert.strictEqual(r.status, 200);
        assert.strictEqual(r.data.product.id, productId);
        assert.ok(r.data.seller);
        assert.strictEqual(r.data.seller.phone, undefined);
        assert.strictEqual(r.data.seller.email, undefined);
    });

    r = await api('GET', '/marketplace/products/99999999');
    check('Unknown product returns 404', () => assert.strictEqual(r.status, 404));

    r = await api('GET', '/marketplace/categories');
    check('Categories list loads', () => {
        assert.strictEqual(r.status, 200);
        assert.ok(r.data.categories.length > 0);
    });

    // ---------- Purchase request rules ----------
    const good = { product_id: productId, requested_quantity: 10, offered_price_per_unit: 34, delivery_location: 'Dhaka' };

    r = await api('POST', '/buyer/purchase-requests', good);
    check('Request without login → 401', () => assert.strictEqual(r.status, 401));

    r = await api('POST', '/buyer/purchase-requests', good, farmer);
    check('Farmer cannot send a purchase request → 403', () => assert.strictEqual(r.status, 403));

    r = await api('POST', '/buyer/purchase-requests', { ...good, requested_quantity: 0.2 }, buyer);
    check('0.2 kg rejected: minimum is 500 gram = 0.5 kg → 400', () => assert.strictEqual(r.status, 400));

    r = await api('POST', '/buyer/purchase-requests', { ...good, requested_quantity: 0.5 }, buyer);
    check('0.5 kg accepted: exactly the converted minimum → 201', () => assert.strictEqual(r.status, 201));
    const cancelId = r.data.request.id;

    r = await api('POST', '/buyer/purchase-requests', { ...good, requested_quantity: 500 }, buyer);
    check('More than available stock → 400', () => assert.strictEqual(r.status, 400));

    r = await api('POST', '/buyer/purchase-requests', { ...good, offered_price_per_unit: -5 }, buyer);
    check('Negative price → 400', () => assert.strictEqual(r.status, 400));

    r = await api('POST', '/buyer/purchase-requests', { ...good, delivery_deadline: '2020-01-01' }, buyer);
    check('Delivery deadline in the past → 400', () => assert.strictEqual(r.status, 400));

    r = await api('POST', '/buyer/purchase-requests', good, buyer);
    check('Valid request → 201, total = qty × price', () => {
        assert.strictEqual(r.status, 201);
        assert.strictEqual(Number(r.data.request.total_price), 340);
    });
    const dealReqId = r.data.request.id;

    // ---------- Ownership ----------
    const otherBuyer = await register('buyer', 'Khulna');
    r = await api('GET', `/buyer/purchase-requests/${dealReqId}`, null, otherBuyer);
    check("Another buyer cannot see this request → 404", () => assert.strictEqual(r.status, 404));

    r = await api('PUT', `/buyer/purchase-requests/${dealReqId}/cancel`, null, otherBuyer);
    check("Another buyer cannot cancel this request → 404", () => assert.strictEqual(r.status, 404));

    // ---------- Cancel rules ----------
    r = await api('PUT', `/buyer/purchase-requests/${cancelId}/cancel`, null, buyer);
    check('Pending request can be cancelled', () => {
        assert.strictEqual(r.status, 200);
        assert.strictEqual(r.data.status, 'cancelled');
    });

    r = await api('PUT', `/buyer/purchase-requests/${cancelId}/cancel`, null, buyer);
    check('Cancelling twice → 409', () => assert.strictEqual(r.status, 409));

    r = await api('PUT', `/seller/requests/${dealReqId}/status`, { status: 'accepted' }, farmer);
    assert.strictEqual(r.status, 200, JSON.stringify(r.data));
    r = await api('PUT', `/buyer/purchase-requests/${dealReqId}/cancel`, null, buyer);
    check('Request already turned into a deal cannot be cancelled → 409', () => assert.strictEqual(r.status, 409));

    // ---------- Dashboard & history ----------
    r = await api('GET', '/buyer/purchase-requests', null, buyer);
    check('Buyer sees only own requests (2 sent)', () => {
        assert.strictEqual(r.status, 200);
        assert.strictEqual(r.data.requests.length, 2);
    });

    r = await api('GET', '/buyer/metrics', null, buyer);
    check('Metrics: 2 requests, 1 active order, nothing spent yet', () => {
        assert.strictEqual(r.data.metrics.total_requests, 2);
        assert.strictEqual(r.data.metrics.active_orders, 1);
        assert.strictEqual(r.data.metrics.total_spent, 0);
    });

    r = await api('GET', '/buyer/history', null, buyer);
    check('History loads (no completed deals yet)', () => {
        assert.strictEqual(r.status, 200);
        assert.strictEqual(r.data.summary.completed_orders, 0);
    });

    console.log('\n=====================================================');
    console.log(`🎉 ALL ${passed} DEVELOPER 2 CHECKS PASSED`);
    console.log('=====================================================');
}

runDev2Tests()
    .then(() => process.exit(0))
    .catch(err => {
        console.error(`❌ Failed after ${passed} passing checks:`, err.message);
        process.exit(1);
    });
