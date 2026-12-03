const db = require('../config/db');

/**
 * Basic admin / monitoring (Step 5). Every route is admin-only (see adminRoutes.js).
 */

const toCounts = (rows, key) =>
    Object.fromEntries(rows.map(r => [r[key], Number(r.count)]));

// GET /api/admin/metrics
exports.getMetrics = async (req, res, next) => {
    try {
        const [users] = await db.query('SELECT role, COUNT(*) AS count FROM users GROUP BY role');
        const [products] = await db.query('SELECT status, COUNT(*) AS count FROM products GROUP BY status');
        const [requests] = await db.query('SELECT status, COUNT(*) AS count FROM purchase_requests GROUP BY status');
        const [deals] = await db.query('SELECT status, COUNT(*) AS count FROM deals GROUP BY status');
        const [payments] = await db.query(
            'SELECT payment_status, COUNT(*) AS count, COALESCE(SUM(amount), 0) AS total FROM transactions GROUP BY payment_status');
        const [[gmv]] = await db.query(
            "SELECT COALESCE(SUM(total_amount), 0) AS completed_value FROM deals WHERE status = 'completed'");
        const [[refs]] = await db.query('SELECT COUNT(*) AS count FROM price_references');
        const [[ussd]] = await db.query(
            'SELECT COUNT(*) AS total, SUM(created_at >= NOW() - INTERVAL 7 DAY) AS last_7_days FROM ussd_sessions');

        const paymentTotals = Object.fromEntries(payments.map(p => [p.payment_status, Number(p.total)]));

        res.json({
            success: true,
            metrics: {
                users: toCounts(users, 'role'),
                products: toCounts(products, 'status'),
                requests: toCounts(requests, 'status'),
                deals: toCounts(deals, 'status'),
                payments: {
                    counts: toCounts(payments, 'payment_status'),
                    escrow_held: paymentTotals.escrow_held || 0,
                    released: paymentTotals.released || 0,
                    refunded: paymentTotals.refunded || 0,
                },
                completed_deal_value: Number(gmv.completed_value),
                reference_prices: Number(refs.count),
                ussd_sessions: { total: Number(ussd.total || 0), last_7_days: Number(ussd.last_7_days || 0) },
            },
        });
    } catch (err) { next(err); }
};

// GET /api/admin/users?role=&search=
exports.listUsers = async (req, res, next) => {
    try {
        const { role, search } = req.query;
        const where = [], params = [];
        if (['farmer', 'buyer', 'admin'].includes(role)) { where.push('u.role = ?'); params.push(role); }
        if (search) {
            where.push('(u.full_name LIKE ? OR u.phone LIKE ? OR u.email LIKE ? OR u.district LIKE ?)');
            const like = `%${search}%`;
            params.push(like, like, like, like);
        }
        const [rows] = await db.query(
            `SELECT u.id, u.full_name, u.phone, u.email, u.role, u.district, u.created_at,
                    (SELECT COUNT(*) FROM products p WHERE p.seller_id = u.id) AS product_count,
                    (SELECT COUNT(*) FROM deals d WHERE d.seller_id = u.id OR d.buyer_id = u.id) AS deal_count
             FROM users u
             ${where.length ? 'WHERE ' + where.join(' AND ') : ''}
             ORDER BY u.created_at DESC, u.id DESC
             LIMIT 200`, params);
        res.json({ success: true, users: rows });
    } catch (err) { next(err); }
};

// GET /api/admin/deals?status=
exports.listDeals = async (req, res, next) => {
    try {
        const { status } = req.query;
        const params = [];
        let where = '';
        if (status) { where = 'WHERE d.status = ?'; params.push(status); }
        const [rows] = await db.query(
            `SELECT d.id, d.status, d.agreed_quantity, d.agreed_price_per_unit, d.total_amount, d.created_at,
                    p.title AS product_title, p.unit,
                    b.full_name AS buyer_name, s.full_name AS seller_name,
                    t.payment_method, t.payment_status
             FROM deals d
             JOIN products p ON p.id = d.product_id
             JOIN users b ON b.id = d.buyer_id
             JOIN users s ON s.id = d.seller_id
             LEFT JOIN transactions t ON t.id = (SELECT MAX(id) FROM transactions WHERE deal_id = d.id)
             ${where}
             ORDER BY d.created_at DESC, d.id DESC
             LIMIT 200`, params);
        res.json({ success: true, deals: rows });
    } catch (err) { next(err); }
};

// GET /api/admin/transactions
exports.listTransactions = async (req, res, next) => {
    try {
        const [rows] = await db.query(
            `SELECT t.*, p.title AS product_title,
                    payer.full_name AS payer_name, payee.full_name AS payee_name
             FROM transactions t
             JOIN deals d ON d.id = t.deal_id
             JOIN products p ON p.id = d.product_id
             JOIN users payer ON payer.id = t.payer_id
             JOIN users payee ON payee.id = t.payee_id
             ORDER BY t.created_at DESC, t.id DESC
             LIMIT 200`);
        res.json({ success: true, transactions: rows });
    } catch (err) { next(err); }
};

// ---------------------------------------------------------- reference prices
const UNITS = ['kg', 'gram', 'g', 'quintal', 'maund', 'ton', 'liter', 'litre', 'ml', 'piece', 'dozen'];

async function validateReference(body, excludeId = null) {
    const commodity_name = String(body.commodity_name || '').trim();
    const market_region = String(body.market_region || '').trim();
    const unit = String(body.unit || 'kg').trim().toLowerCase();
    const category_id = Number(body.category_id);
    const min = Number(body.wholesale_min_price);
    const max = Number(body.wholesale_max_price);
    const avg = Number(body.wholesale_avg_price);

    if (!commodity_name || commodity_name.length > 100) return { error: 'Commodity name is required (max 100 characters)' };
    if (!market_region || market_region.length > 100) return { error: 'Market region is required' };
    if (!UNITS.includes(unit)) return { error: `Unit must be one of: ${UNITS.join(', ')}` };
    if (![min, max, avg].every(v => Number.isFinite(v) && v > 0)) return { error: 'Prices must be positive numbers' };
    if (!(min <= avg && avg <= max)) return { error: 'Prices must satisfy minimum ≤ average ≤ maximum' };

    const [cat] = await db.query('SELECT id FROM categories WHERE id = ?', [category_id]);
    if (!cat.length) return { error: 'Category not found' };

    const [dup] = await db.query(
        `SELECT id FROM price_references
         WHERE LOWER(commodity_name) = LOWER(?) AND LOWER(market_region) = LOWER(?) ${excludeId ? 'AND id <> ?' : ''}`,
        excludeId ? [commodity_name, market_region, excludeId] : [commodity_name, market_region]);
    if (dup.length) return { error: `A reference price for ${commodity_name} in ${market_region} already exists`, conflict: true };

    return { values: [commodity_name, category_id, market_region, min, max, avg, unit] };
}

// POST /api/admin/reference-prices
exports.createReferencePrice = async (req, res, next) => {
    try {
        const v = await validateReference(req.body);
        if (v.error) return res.status(v.conflict ? 409 : 400).json({ success: false, message: v.error });
        const [ins] = await db.query(
            `INSERT INTO price_references
             (commodity_name, category_id, market_region, wholesale_min_price, wholesale_max_price, wholesale_avg_price, unit)
             VALUES (?, ?, ?, ?, ?, ?, ?)`, v.values);
        res.status(201).json({ success: true, message: 'Reference price added', id: ins.insertId });
    } catch (err) {
        if (err.code === 'ER_DUP_ENTRY') {
            return res.status(409).json({ success: false, message: 'This commodity already has a price for that region' });
        }
        next(err);
    }
};

// PUT /api/admin/reference-prices/:id
exports.updateReferencePrice = async (req, res, next) => {
    try {
        const [found] = await db.query('SELECT id FROM price_references WHERE id = ?', [req.params.id]);
        if (!found.length) return res.status(404).json({ success: false, message: 'Reference price not found' });
        const v = await validateReference(req.body, req.params.id);
        if (v.error) return res.status(v.conflict ? 409 : 400).json({ success: false, message: v.error });
        await db.query(
            `UPDATE price_references SET commodity_name = ?, category_id = ?, market_region = ?,
                 wholesale_min_price = ?, wholesale_max_price = ?, wholesale_avg_price = ?, unit = ?
             WHERE id = ?`, [...v.values, req.params.id]);
        res.json({ success: true, message: 'Reference price updated' });
    } catch (err) {
        if (err.code === 'ER_DUP_ENTRY') {
            return res.status(409).json({ success: false, message: 'This commodity already has a price for that region' });
        }
        next(err);
    }
};

// DELETE /api/admin/reference-prices/:id
exports.deleteReferencePrice = async (req, res, next) => {
    try {
        const [r] = await db.query('DELETE FROM price_references WHERE id = ?', [req.params.id]);
        if (!r.affectedRows) return res.status(404).json({ success: false, message: 'Reference price not found' });
        res.json({ success: true, message: 'Reference price deleted' });
    } catch (err) { next(err); }
};
