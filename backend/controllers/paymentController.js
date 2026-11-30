const db = require('../config/db');
const payments = require('../services/paymentService');

/**
 * Payment simulation (Step 5)
 *
 * Flow:
 *   deal "agreed"
 *     → buyer chooses a method          POST /api/payments/initiate   → deal "payment_pending"
 *     → online: buyer enters wallet PIN POST /api/payments/:id/confirm → deal "paid" (money in escrow)
 *     → COD: nothing to confirm, the seller can ship straight away
 *   deal "completed" → money released to the seller (see dealController)
 *   deal "cancelled" → escrow refunded to the buyer
 */

// PIN that makes the mock gateway decline, so a failed payment can be demonstrated
const FAIL_PIN = '0000';

const roleInDeal = (user, deal) =>
    user.id === deal.seller_id ? 'seller' : user.id === deal.buyer_id ? 'buyer' : null;

// POST /api/payments/initiate   body: { deal_id, payment_method }
exports.initiate = async (req, res, next) => {
    const conn = await db.getConnection();
    try {
        const { deal_id, payment_method } = req.body;
        if (!deal_id || !payments.METHODS.includes(payment_method)) {
            return res.status(400).json({
                success: false,
                message: `deal_id and payment_method are required. Method must be one of: ${payments.METHODS.join(', ')}`,
            });
        }

        await conn.beginTransaction();
        const [rows] = await conn.query('SELECT * FROM deals WHERE id = ? FOR UPDATE', [deal_id]);
        if (!rows.length) {
            await conn.rollback();
            return res.status(404).json({ success: false, message: 'Deal not found' });
        }
        const deal = rows[0];

        if (roleInDeal(req.user, deal) !== 'buyer') {
            await conn.rollback();
            return res.status(403).json({ success: false, message: 'Only the buyer of this deal can pay for it' });
        }
        if (deal.status !== 'agreed') {
            await conn.rollback();
            return res.status(409).json({
                success: false,
                message: `Payment can only start when the deal is "agreed" (current: ${deal.status})`,
            });
        }

        const reference = payments.makeReference(payment_method);
        const [ins] = await conn.query(
            `INSERT INTO transactions
             (deal_id, payer_id, payee_id, amount, payment_method, payment_status, transaction_reference)
             VALUES (?, ?, ?, ?, ?, 'pending', ?)`,
            [deal.id, deal.buyer_id, deal.seller_id, deal.total_amount, payment_method, reference]);
        await conn.query("UPDATE deals SET status = 'payment_pending' WHERE id = ?", [deal.id]);
        await conn.commit();

        const isCod = payment_method === payments.COD;
        res.status(201).json({
            success: true,
            message: isCod
                ? 'Cash on delivery selected. The seller can now ship the order.'
                : 'Payment started. Confirm it with your wallet PIN.',
            transaction: {
                id: ins.insertId,
                deal_id: deal.id,
                amount: Number(deal.total_amount),
                payment_method,
                payment_status: 'pending',
                transaction_reference: reference,
            },
            needs_confirmation: !isCod,
        });
    } catch (err) {
        await conn.rollback();
        next(err);
    } finally {
        conn.release();
    }
};

// POST /api/payments/:id/confirm   body: { pin }
exports.confirm = async (req, res, next) => {
    const conn = await db.getConnection();
    try {
        const pin = String(req.body.pin || '');
        if (!/^\d{4,5}$/.test(pin)) {
            return res.status(400).json({ success: false, message: 'PIN must be 4 or 5 digits' });
        }

        await conn.beginTransaction();
        const [rows] = await conn.query(
            `SELECT t.*, d.status AS deal_status, d.buyer_id, d.seller_id
             FROM transactions t JOIN deals d ON d.id = t.deal_id
             WHERE t.id = ? FOR UPDATE`, [req.params.id]);
        if (!rows.length) {
            await conn.rollback();
            return res.status(404).json({ success: false, message: 'Payment not found' });
        }
        const txn = rows[0];

        if (req.user.id !== txn.payer_id) {
            await conn.rollback();
            return res.status(403).json({ success: false, message: 'Only the buyer who started this payment can confirm it' });
        }
        if (!payments.ONLINE_METHODS.includes(txn.payment_method)) {
            await conn.rollback();
            return res.status(409).json({ success: false, message: 'Cash on delivery does not need confirmation' });
        }
        if (txn.payment_status !== 'pending' || txn.deal_status !== 'payment_pending') {
            await conn.rollback();
            return res.status(409).json({
                success: false,
                message: `This payment cannot be confirmed (payment: ${txn.payment_status}, deal: ${txn.deal_status})`,
            });
        }

        // Simulated gateway decision
        if (pin === FAIL_PIN) {
            await conn.query("UPDATE transactions SET payment_status = 'failed' WHERE id = ?", [txn.id]);
            await conn.query("UPDATE deals SET status = 'agreed' WHERE id = ?", [txn.deal_id]);
            await conn.commit();
            return res.status(402).json({
                success: false,
                message: 'Payment declined by the gateway (simulated). You can try again.',
                payment_status: 'failed',
            });
        }

        await conn.query("UPDATE transactions SET payment_status = 'escrow_held' WHERE id = ?", [txn.id]);
        await conn.query("UPDATE deals SET status = 'paid' WHERE id = ?", [txn.deal_id]);
        await conn.commit();

        res.json({
            success: true,
            message: 'Payment received. MATIRA holds it until you confirm delivery.',
            transaction: { ...txn, payment_status: 'escrow_held', deal_status: 'paid' },
        });
    } catch (err) {
        await conn.rollback();
        next(err);
    } finally {
        conn.release();
    }
};

// GET /api/payments/deal/:dealId  — all payment attempts for one deal, newest first
exports.getForDeal = async (req, res, next) => {
    try {
        const [deals] = await db.query('SELECT id, buyer_id, seller_id FROM deals WHERE id = ?', [req.params.dealId]);
        if (!deals.length) return res.status(404).json({ success: false, message: 'Deal not found' });
        if (req.user.role !== 'admin' && !roleInDeal(req.user, deals[0])) {
            return res.status(403).json({ success: false, message: 'Not allowed to view these payments' });
        }

        const [rows] = await db.query(
            'SELECT * FROM transactions WHERE deal_id = ? ORDER BY id DESC', [req.params.dealId]);
        res.json({ success: true, transactions: rows });
    } catch (err) { next(err); }
};

// GET /api/payments/my  — payments the user made (buyer) or received (seller)
exports.myPayments = async (req, res, next) => {
    try {
        const [rows] = await db.query(
            `SELECT t.*, p.title AS product_title,
                    payer.full_name AS payer_name, payee.full_name AS payee_name
             FROM transactions t
             JOIN deals d ON d.id = t.deal_id
             JOIN products p ON p.id = d.product_id
             JOIN users payer ON payer.id = t.payer_id
             JOIN users payee ON payee.id = t.payee_id
             WHERE t.payer_id = ? OR t.payee_id = ?
             ORDER BY t.created_at DESC, t.id DESC`,
            [req.user.id, req.user.id]);
        res.json({ success: true, transactions: rows });
    } catch (err) { next(err); }
};
