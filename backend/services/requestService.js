/**
 * Seller-side purchase request handling, shared by the seller dashboard API
 * (sellerController) and the USSD simulator (ussdService) so both behave the same.
 *
 * Behaviour is unchanged from the original sellerController code:
 * accepting a request creates an "agreed" deal if one does not exist yet.
 */
const db = require('../config/db');

const VALID_STATUSES = ['pending', 'under_review', 'accepted', 'rejected', 'countered'];

class RequestError extends Error {
    constructor(statusCode, message) {
        super(message);
        this.statusCode = statusCode;
    }
}

/**
 * @returns {Promise<{ request_id, status, deal_id: number|null }>}
 * @throws {RequestError} 400 bad status, 404 not found / not owned by this seller
 */
async function setRequestStatus(sellerId, requestId, status) {
    if (!status || !VALID_STATUSES.includes(status)) {
        throw new RequestError(400, `Invalid status. Must be one of: [${VALID_STATUSES.join(', ')}]`);
    }

    // Fetch request and verify seller ownership
    const [requests] = await db.query(
        `SELECT pr.*, p.quantity AS current_stock, p.title AS product_title
         FROM purchase_requests pr
         JOIN products p ON pr.product_id = p.id
         WHERE pr.id = ? AND pr.seller_id = ?`,
        [requestId, sellerId]
    );
    if (requests.length === 0) {
        throw new RequestError(404, 'Purchase request not found or you do not have permission to manage it.');
    }
    const request = requests[0];

    await db.query('UPDATE purchase_requests SET status = ? WHERE id = ?', [status, requestId]);

    // If accepted, create a deal record for seamless workflow
    let dealId = null;
    if (status === 'accepted') {
        const [existingDeal] = await db.query('SELECT id FROM deals WHERE request_id = ?', [requestId]);
        if (existingDeal.length === 0) {
            const [ins] = await db.query(
                `INSERT INTO deals
                 (request_id, product_id, buyer_id, seller_id, agreed_quantity, agreed_price_per_unit, total_amount, status)
                 VALUES (?, ?, ?, ?, ?, ?, ?, 'agreed')`,
                [requestId, request.product_id, request.buyer_id, sellerId,
                 request.requested_quantity, request.offered_price_per_unit, request.total_price]
            );
            dealId = ins.insertId;
        } else {
            dealId = existingDeal[0].id;
        }
    }

    return { request_id: Number(requestId), status, deal_id: dealId };
}

module.exports = { setRequestStatus, RequestError, VALID_STATUSES };
