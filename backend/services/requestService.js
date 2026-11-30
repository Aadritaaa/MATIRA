/**
 * Seller-side purchase request handling, shared by the seller dashboard API
 * (sellerController) and the USSD simulator (ussdService) so both behave the same.
 *
 * Accepting a request turns it into a deal through dealService (the single
 * place deals are created), so the request ends up "converted".
 */
const db = require('../config/db');
const ServiceError = require('./ServiceError');
const { convertRequestToDeal } = require('./dealService');

const VALID_STATUSES = ['pending', 'under_review', 'accepted', 'rejected', 'countered'];
// Once a request is a deal, cancelled by the buyer, or rejected, the seller can't change it here
const LOCKED_STATUSES = ['converted', 'cancelled', 'rejected'];

/**
 * @returns {Promise<{ request_id, status, request_status, deal_id: number|null }>}
 *   status is the action asked for, request_status what is stored
 *   ("converted" after an accept).
 * @throws {ServiceError} 400 bad status, 404 not found / not owned, 409 not open / no stock
 */
async function setRequestStatus(sellerId, requestId, status) {
    if (!status || !VALID_STATUSES.includes(status)) {
        throw new ServiceError(400, `Invalid status. Must be one of: [${VALID_STATUSES.join(', ')}]`);
    }

    if (status === 'accepted') {
        const conn = await db.getConnection();
        try {
            await conn.beginTransaction();
            const deal = await convertRequestToDeal(conn, requestId, { sellerId });
            await conn.commit();
            return { request_id: Number(requestId), status, request_status: 'converted', deal_id: deal.deal_id };
        } catch (err) {
            await conn.rollback();
            throw err;
        } finally {
            conn.release();
        }
    }

    const [requests] = await db.query(
        'SELECT id, status FROM purchase_requests WHERE id = ? AND seller_id = ?', [requestId, sellerId]);
    if (requests.length === 0) {
        throw new ServiceError(404, 'Purchase request not found or you do not have permission to manage it.');
    }
    if (LOCKED_STATUSES.includes(requests[0].status)) {
        throw new ServiceError(409, `This request is already ${requests[0].status}`);
    }

    await db.query('UPDATE purchase_requests SET status = ? WHERE id = ?', [status, requestId]);
    return { request_id: Number(requestId), status, request_status: status, deal_id: null };
}

module.exports = { setRequestStatus, RequestError: ServiceError, VALID_STATUSES };
