/**
 * The ONE place where a purchase request becomes a deal (integration).
 *
 * Used by:
 *   - seller accepting a request on the dashboard  (sellerController → requestService)
 *   - seller accepting a request over USSD         (ussdService → requestService)
 *   - POST /api/deals                              (dealController)
 *
 * What it does, inside the caller's database transaction:
 *   1. checks the request is still open and belongs to this seller
 *   2. checks there is enough stock
 *   3. creates the deal ("agreed" if the buyer's offer is taken as is,
 *      "negotiating" if the seller changed quantity or price)
 *   4. marks the request "converted"
 *   5. takes the quantity out of the product's stock (sold out at 0)
 *   6. links any AI assessment of the request to the new deal
 */
const ServiceError = require('./ServiceError');

const OPEN_REQUEST_STATUSES = ['pending', 'under_review', 'accepted'];

/**
 * @param conn  a connection with an open transaction
 * @param {number} requestId
 * @param {object} [opts]
 * @param {number|null} [opts.sellerId]  must own the request (null = admin, skip check)
 * @param {number} [opts.agreedQuantity] defaults to the requested quantity
 * @param {number} [opts.agreedPrice]    defaults to the offered price per unit
 * @returns {Promise<{ deal_id: number, status: string }>}
 */
async function convertRequestToDeal(conn, requestId, opts = {}) {
    const [rows] = await conn.query(
        `SELECT pr.*, p.quantity AS stock, p.unit, p.status AS product_status
         FROM purchase_requests pr
         JOIN products p ON p.id = pr.product_id
         WHERE pr.id = ?
         FOR UPDATE`, [requestId]);
    if (!rows.length) throw new ServiceError(404, 'Purchase request not found');
    const pr = rows[0];

    if (opts.sellerId != null && pr.seller_id !== opts.sellerId) {
        throw new ServiceError(404, 'Purchase request not found or you do not have permission to manage it.');
    }
    if (pr.status === 'converted') {
        throw new ServiceError(409, 'A deal already exists for this request');
    }
    if (!OPEN_REQUEST_STATUSES.includes(pr.status)) {
        throw new ServiceError(409, `This request is ${pr.status} and can no longer become a deal`);
    }

    const qty = Number(opts.agreedQuantity ?? pr.requested_quantity);
    const price = Number(opts.agreedPrice ?? pr.offered_price_per_unit);
    if (!(qty > 0) || !(price > 0)) {
        throw new ServiceError(400, 'Quantity and price must be positive numbers');
    }
    if (qty > Number(pr.stock)) {
        throw new ServiceError(409, `Not enough stock: only ${Number(pr.stock)} ${pr.unit} left`);
    }

    const sameTerms = qty === Number(pr.requested_quantity) && price === Number(pr.offered_price_per_unit);
    const status = sameTerms ? 'agreed' : 'negotiating';

    const [ins] = await conn.query(
        `INSERT INTO deals (request_id, product_id, buyer_id, seller_id,
                            agreed_quantity, agreed_price_per_unit, total_amount, status)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        [pr.id, pr.product_id, pr.buyer_id, pr.seller_id, qty, price, +(qty * price).toFixed(2), status]);

    await conn.query("UPDATE purchase_requests SET status = 'converted' WHERE id = ?", [pr.id]);
    await conn.query(
        `UPDATE products
         SET quantity = GREATEST(quantity - ?, 0),
             status = IF(quantity <= 0, 'sold_out', status)
         WHERE id = ?`, [qty, pr.product_id]);
    await conn.query('UPDATE ai_assessments SET deal_id = ? WHERE request_id = ?', [ins.insertId, pr.id]);

    return { deal_id: ins.insertId, status };
}

/** Deal cancelled: put its quantity back on sale */
async function restoreStock(conn, deal) {
    await conn.query(
        `UPDATE products
         SET quantity = quantity + ?,
             status = IF(status = 'sold_out', 'available', status)
         WHERE id = ?`, [deal.agreed_quantity, deal.product_id]);
}

module.exports = { convertRequestToDeal, restoreStock, OPEN_REQUEST_STATUSES };
