/**
 * Developer 2 — Buyer + Marketplace controller
 *
 * Marketplace (public, no login needed to browse):
 *   GET  /api/marketplace/products
 *   GET  /api/marketplace/products/:id
 *   GET  /api/marketplace/categories
 *
 * Buyer (login + role "buyer"):
 *   POST /api/buyer/purchase-requests
 *   GET  /api/buyer/purchase-requests
 *   GET  /api/buyer/purchase-requests/:id
 *   PUT  /api/buyer/purchase-requests/:id/cancel
 *   GET  /api/buyer/history
 *   GET  /api/buyer/metrics
 */
const db = require('../config/db');

// Requests the buyer may still cancel (not yet a deal / rejected / already cancelled)
const CANCELLABLE = ['pending', 'under_review', 'countered'];

// ---- Unit conversion (so "500 gram" minimum works for a product sold in kg) ----
const UNIT_TABLE = {
    mass:   { g: 0.001, gram: 0.001, kg: 1, quintal: 100, mon: 40, maund: 40, ton: 1000, tonne: 1000 },
    volume: { ml: 0.001, l: 1, liter: 1, litre: 1 },
    count:  { piece: 1, pc: 1, pcs: 1, dozen: 12 }
};
function findUnit(u) {
    const key = String(u || '').trim().toLowerCase();
    for (const [group, table] of Object.entries(UNIT_TABLE)) {
        if (key in table) return { group, factor: table[key] };
    }
    return null;
}
/** Convert a quantity from one unit to another. null = units can't be compared. */
function convertQty(qty, fromUnit, toUnit) {
    const a = String(fromUnit || '').trim().toLowerCase();
    const b = String(toUnit || '').trim().toLowerCase();
    if (a === b) return Number(qty);
    const from = findUnit(a), to = findUnit(b);
    if (!from || !to || from.group !== to.group) return null;
    return +(Number(qty) * from.factor / to.factor).toFixed(4);
}
/** Minimum order expressed in the product's own unit (falls back to the raw number) */
function minOrderInProductUnit(product) {
    const converted = convertQty(product.min_order_quantity, product.min_order_unit || product.unit, product.unit);
    return converted === null ? Number(product.min_order_quantity) : converted;
}

/* ======================================================
   MARKETPLACE
   ====================================================== */

// GET /api/marketplace/products?search=&category_id=&location=&min_price=&max_price=&sort=&page=&limit=
const browseProducts = async (req, res, next) => {
    try {
        const { search, category_id, location, min_price, max_price, sort } = req.query;
        const page = Math.max(parseInt(req.query.page, 10) || 1, 1);
        const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 12, 1), 50);
        const offset = (page - 1) * limit;

        // Only products that are really for sale
        let where = " WHERE p.status = 'available' AND p.quantity > 0 AND u.role = 'farmer'";
        const params = [];

        if (search && search.trim()) {
            where += ' AND (p.title LIKE ? OR p.description LIKE ?)';
            params.push(`%${search.trim()}%`, `%${search.trim()}%`);
        }
        if (category_id) {
            where += ' AND p.category_id = ?';
            params.push(category_id);
        }
        if (location && location.trim()) {
            where += ' AND p.location LIKE ?';
            params.push(`%${location.trim()}%`);
        }
        if (min_price !== undefined && min_price !== '' && !isNaN(parseFloat(min_price))) {
            where += ' AND p.price_per_unit >= ?';
            params.push(parseFloat(min_price));
        }
        if (max_price !== undefined && max_price !== '' && !isNaN(parseFloat(max_price))) {
            where += ' AND p.price_per_unit <= ?';
            params.push(parseFloat(max_price));
        }

        const sortMap = {
            newest: 'p.created_at DESC',
            price_asc: 'p.price_per_unit ASC',
            price_desc: 'p.price_per_unit DESC'
        };
        const orderBy = sortMap[sort] || sortMap.newest;

        const from = `FROM products p
                      JOIN categories c ON c.id = p.category_id
                      JOIN users u ON u.id = p.seller_id`;

        const [[{ total }]] = await db.query(`SELECT COUNT(*) AS total ${from} ${where}`, params);

        const [products] = await db.query(
            `SELECT p.id, p.title, p.description, p.quantity, p.unit, p.price_per_unit,
                    p.min_order_quantity, p.min_order_unit, p.location, p.harvest_date,
                    p.image_url, p.status, p.created_at, p.category_id,
                    c.name AS category_name,
                    u.id AS seller_id, u.full_name AS seller_name, u.district AS seller_district
             ${from} ${where}
             ORDER BY ${orderBy}
             LIMIT ? OFFSET ?`,
            [...params, limit, offset]
        );

        res.status(200).json({
            success: true,
            products,
            pagination: { page, limit, total, total_pages: Math.max(Math.ceil(total / limit), 1) }
        });
    } catch (error) {
        next(error);
    }
};

// GET /api/marketplace/products/:id
const getMarketplaceProduct = async (req, res, next) => {
    try {
        const [rows] = await db.query(
            `SELECT p.*, c.name AS category_name,
                    u.id AS seller_id, u.full_name AS seller_name,
                    u.district AS seller_district, u.created_at AS seller_since
             FROM products p
             JOIN categories c ON c.id = p.category_id
             JOIN users u ON u.id = p.seller_id
             WHERE p.id = ? AND p.status <> 'inactive'`,
            [req.params.id]
        );
        if (rows.length === 0) {
            return res.status(404).json({ success: false, message: 'Product not found.' });
        }
        const row = rows[0];

        // Public seller info only — phone / email / address are NOT exposed here
        const [[stats]] = await db.query(
            `SELECT
                (SELECT COUNT(*) FROM products WHERE seller_id = ? AND status = 'available') AS active_listings,
                (SELECT COUNT(*) FROM deals WHERE seller_id = ? AND status = 'completed') AS completed_deals`,
            [row.seller_id, row.seller_id]
        );

        const product = {
            id: row.id,
            title: row.title,
            description: row.description,
            quantity: row.quantity,
            unit: row.unit,
            price_per_unit: row.price_per_unit,
            min_order_quantity: row.min_order_quantity,
            min_order_unit: row.min_order_unit,
            min_order_in_product_unit: minOrderInProductUnit(row),
            location: row.location,
            harvest_date: row.harvest_date,
            image_url: row.image_url,
            status: row.status,
            created_at: row.created_at,
            category_id: row.category_id,
            category_name: row.category_name
        };
        const seller = {
            id: row.seller_id,
            full_name: row.seller_name,
            district: row.seller_district,
            member_since: row.seller_since,
            active_listings: stats.active_listings,
            completed_deals: stats.completed_deals
        };

        res.status(200).json({ success: true, product, seller });
    } catch (error) {
        next(error);
    }
};

// GET /api/marketplace/categories  (only categories that have something for sale + counts)
const getCategories = async (req, res, next) => {
    try {
        const [categories] = await db.query(
            `SELECT c.id, c.name, c.description,
                    COUNT(p.id) AS available_products
             FROM categories c
             LEFT JOIN products p
                    ON p.category_id = c.id AND p.status = 'available' AND p.quantity > 0
             GROUP BY c.id, c.name, c.description
             ORDER BY c.name ASC`
        );
        res.status(200).json({ success: true, categories });
    } catch (error) {
        next(error);
    }
};

/* ======================================================
   BUYER — PURCHASE REQUESTS
   ====================================================== */

// POST /api/buyer/purchase-requests
const createPurchaseRequest = async (req, res, next) => {
    try {
        const buyerId = req.user.id;
        const {
            product_id,
            requested_quantity,
            offered_price_per_unit,
            delivery_location,
            delivery_deadline,
            notes
        } = req.body;

        if (!product_id || !requested_quantity || !offered_price_per_unit || !delivery_location || !delivery_location.trim()) {
            return res.status(400).json({
                success: false,
                message: 'Please provide product_id, requested_quantity, offered_price_per_unit and delivery_location.'
            });
        }

        const qty = parseFloat(requested_quantity);
        const price = parseFloat(offered_price_per_unit);
        if (isNaN(qty) || qty <= 0) {
            return res.status(400).json({ success: false, message: 'Requested quantity must be a positive number.' });
        }
        if (isNaN(price) || price <= 0) {
            return res.status(400).json({ success: false, message: 'Offered price must be a positive number.' });
        }

        let deadline = null;
        if (delivery_deadline) {
            const d = new Date(delivery_deadline);
            if (isNaN(d.getTime())) {
                return res.status(400).json({ success: false, message: 'Delivery deadline is not a valid date.' });
            }
            const today = new Date();
            today.setHours(0, 0, 0, 0);
            if (d < today) {
                return res.status(400).json({ success: false, message: 'Delivery deadline cannot be in the past.' });
            }
            deadline = delivery_deadline;
        }

        const [products] = await db.query('SELECT * FROM products WHERE id = ?', [product_id]);
        if (products.length === 0) {
            return res.status(404).json({ success: false, message: 'Product not found.' });
        }
        const product = products[0];

        if (product.seller_id === buyerId) {
            return res.status(400).json({ success: false, message: 'You cannot buy your own product.' });
        }
        if (product.status !== 'available' || Number(product.quantity) <= 0) {
            return res.status(409).json({ success: false, message: 'This product is no longer available.' });
        }
        // Requested quantity is in the product's unit; the minimum may be in another unit
        const minInProductUnit = minOrderInProductUnit(product);
        if (qty < minInProductUnit) {
            return res.status(400).json({
                success: false,
                message: `Minimum order for this product is ${Number(product.min_order_quantity)} ${product.min_order_unit || product.unit}` +
                    ` (= ${minInProductUnit} ${product.unit}).`
            });
        }
        if (qty > Number(product.quantity)) {
            return res.status(400).json({
                success: false,
                message: `Only ${Number(product.quantity)} ${product.unit} available. Please request a smaller quantity.`
            });
        }

        const total = +(qty * price).toFixed(2);

        const [result] = await db.query(
            `INSERT INTO purchase_requests
             (product_id, buyer_id, seller_id, requested_quantity, offered_price_per_unit,
              total_price, delivery_location, delivery_deadline, notes, status)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending')`,
            [
                product.id, buyerId, product.seller_id, qty, price, total,
                delivery_location.trim(), deadline, notes ? String(notes).trim() : null
            ]
        );

        const [created] = await db.query(
            `SELECT pr.*, p.title AS product_title, p.unit
             FROM purchase_requests pr JOIN products p ON p.id = pr.product_id
             WHERE pr.id = ?`, [result.insertId]);

        res.status(201).json({
            success: true,
            message: 'Purchase request sent to the seller.',
            request: created[0]
        });
    } catch (error) {
        next(error);
    }
};

const REQUEST_SELECT = `
    SELECT pr.*, p.title AS product_title, p.unit, p.location AS product_location,
           p.price_per_unit AS listed_price, p.image_url,
           s.full_name AS seller_name, s.district AS seller_district,
           d.id AS deal_id, d.status AS deal_status
    FROM purchase_requests pr
    JOIN products p ON p.id = pr.product_id
    JOIN users s ON s.id = pr.seller_id
    LEFT JOIN deals d ON d.request_id = pr.id`;

// GET /api/buyer/purchase-requests?status=
const listPurchaseRequests = async (req, res, next) => {
    try {
        const { status } = req.query;
        let query = `${REQUEST_SELECT} WHERE pr.buyer_id = ?`;
        const params = [req.user.id];
        if (status) {
            query += ' AND pr.status = ?';
            params.push(status);
        }
        query += ' ORDER BY pr.created_at DESC';
        const [requests] = await db.query(query, params);
        res.status(200).json({ success: true, requests });
    } catch (error) {
        next(error);
    }
};

// GET /api/buyer/purchase-requests/:id
const getPurchaseRequest = async (req, res, next) => {
    try {
        const [rows] = await db.query(
            `${REQUEST_SELECT} WHERE pr.id = ? AND pr.buyer_id = ?`,
            [req.params.id, req.user.id]
        );
        if (rows.length === 0) {
            return res.status(404).json({ success: false, message: 'Purchase request not found.' });
        }
        res.status(200).json({ success: true, request: rows[0] });
    } catch (error) {
        next(error);
    }
};

// PUT /api/buyer/purchase-requests/:id/cancel
const cancelPurchaseRequest = async (req, res, next) => {
    try {
        const [rows] = await db.query(
            'SELECT id, status FROM purchase_requests WHERE id = ? AND buyer_id = ?',
            [req.params.id, req.user.id]
        );
        if (rows.length === 0) {
            return res.status(404).json({ success: false, message: 'Purchase request not found.' });
        }
        if (!CANCELLABLE.includes(rows[0].status)) {
            return res.status(409).json({
                success: false,
                message: `A ${rows[0].status} request cannot be cancelled.`
            });
        }

        // Conditional update: if the seller accepted it a moment ago, this changes nothing
        const [upd] = await db.query(
            `UPDATE purchase_requests SET status = 'cancelled'
             WHERE id = ? AND buyer_id = ? AND status IN (${CANCELLABLE.map(() => '?').join(',')})`,
            [req.params.id, req.user.id, ...CANCELLABLE]
        );
        if (upd.affectedRows === 0) {
            return res.status(409).json({
                success: false,
                message: 'The seller just acted on this request, so it can no longer be cancelled.'
            });
        }

        res.status(200).json({ success: true, message: 'Purchase request cancelled.', request_id: Number(req.params.id), status: 'cancelled' });
    } catch (error) {
        next(error);
    }
};

/* ======================================================
   BUYER — HISTORY & METRICS
   ====================================================== */

// GET /api/buyer/history  — finished deals (completed / cancelled) + total spent
const getBuyerHistory = async (req, res, next) => {
    try {
        const [history] = await db.query(
            `SELECT d.id AS deal_id, d.request_id, d.agreed_quantity, d.agreed_price_per_unit,
                    d.total_amount, d.status, d.created_at, d.updated_at,
                    p.title AS product_title, p.unit,
                    s.full_name AS seller_name, s.district AS seller_district
             FROM deals d
             JOIN products p ON p.id = d.product_id
             JOIN users s ON s.id = d.seller_id
             WHERE d.buyer_id = ? AND d.status IN ('completed', 'cancelled')
             ORDER BY d.updated_at DESC`,
            [req.user.id]
        );
        const totalSpent = history
            .filter(h => h.status === 'completed')
            .reduce((sum, h) => sum + Number(h.total_amount), 0);

        res.status(200).json({
            success: true,
            history,
            summary: {
                completed_orders: history.filter(h => h.status === 'completed').length,
                total_spent: +totalSpent.toFixed(2)
            }
        });
    } catch (error) {
        next(error);
    }
};

// GET /api/buyer/metrics  — numbers for the dashboard cards
const getBuyerMetrics = async (req, res, next) => {
    try {
        const id = req.user.id;
        const [[r]] = await db.query(
            `SELECT
                COUNT(*) AS total_requests,
                COALESCE(SUM(status IN ('pending','under_review','countered')), 0) AS open_requests
             FROM purchase_requests WHERE buyer_id = ?`, [id]);
        const [[d]] = await db.query(
            `SELECT
                COALESCE(SUM(status NOT IN ('completed','cancelled')), 0) AS active_orders,
                COALESCE(SUM(CASE WHEN status = 'completed' THEN total_amount END), 0) AS total_spent
             FROM deals WHERE buyer_id = ?`, [id]);

        res.status(200).json({
            success: true,
            metrics: {
                total_requests: Number(r.total_requests),
                open_requests: Number(r.open_requests),
                active_orders: Number(d.active_orders),
                total_spent: Number(d.total_spent)
            }
        });
    } catch (error) {
        next(error);
    }
};

module.exports = {
    browseProducts,
    getMarketplaceProduct,
    getCategories,
    createPurchaseRequest,
    listPurchaseRequests,
    getPurchaseRequest,
    cancelPurchaseRequest,
    getBuyerHistory,
    getBuyerMetrics
};
