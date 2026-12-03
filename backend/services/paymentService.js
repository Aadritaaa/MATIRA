/**
 * Payment simulation helpers (Step 5 — shared integration work)
 *
 * No real money moves. Online payments (bKash, Nagad, bank transfer) are
 * "held in escrow" by MATIRA until the buyer confirms delivery, then released
 * to the seller. Cash on delivery is recorded as pending and marked released
 * when the deal is completed.
 *
 * Every function that changes data takes a `conn` so callers can run it inside
 * their own database transaction.
 */

const ONLINE_METHODS = ['mfs_bkash', 'mfs_nagad', 'bank_transfer'];
const COD = 'cash_on_delivery';
const METHODS = [...ONLINE_METHODS, COD];

// A payment that still counts for the deal (a failed or refunded one does not)
const ACTIVE_STATUSES = ['pending', 'escrow_held', 'released'];

const PREFIX = { mfs_bkash: 'BKS', mfs_nagad: 'NGD', bank_transfer: 'BNK', cash_on_delivery: 'COD' };

/** Fake gateway reference such as "BKS-LZ3K9Q-4821" */
function makeReference(method) {
    const time = Date.now().toString(36).toUpperCase();
    const rand = Math.floor(1000 + Math.random() * 9000);
    return `${PREFIX[method] || 'TXN'}-${time}-${rand}`;
}

/** Latest transaction for a deal (or null) */
async function getForDeal(conn, dealId) {
    const [rows] = await conn.query(
        'SELECT * FROM transactions WHERE deal_id = ? ORDER BY id DESC LIMIT 1', [dealId]);
    return rows[0] || null;
}

/** Deal completed: money goes to the seller */
async function releaseForDeal(conn, dealId) {
    await conn.query(
        `UPDATE transactions SET payment_status = 'released'
         WHERE deal_id = ? AND payment_status IN ('escrow_held', 'pending')`, [dealId]);
}

/** Deal cancelled: escrow goes back to the buyer, unpaid COD is closed */
async function refundForDeal(conn, dealId) {
    await conn.query(
        `UPDATE transactions SET payment_status = 'refunded'
         WHERE deal_id = ? AND payment_status = 'escrow_held'`, [dealId]);
    await conn.query(
        `UPDATE transactions SET payment_status = 'failed'
         WHERE deal_id = ? AND payment_status = 'pending'`, [dealId]);
}

module.exports = {
    ONLINE_METHODS,
    COD,
    METHODS,
    ACTIVE_STATUSES,
    makeReference,
    getForDeal,
    releaseForDeal,
    refundForDeal,
};
