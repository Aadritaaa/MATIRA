const ussd = require('../services/ussdService');

/**
 * POST /api/ussd   (Step 5 — USSD simulator)
 * body: { sessionId, phoneNumber, text }   (same fields a real USSD gateway sends)
 * reply: plain text starting with "CON " (more input) or "END " (session closed)
 *
 * NOTE: a real telecom gateway proves which phone is dialling. This simulator
 * trusts the phoneNumber it is given, so it is for demos and testing only.
 */
exports.handle = async (req, res, next) => {
    try {
        const { sessionId, phoneNumber } = req.body;
        const text = req.body.text ?? '';
        if (!sessionId || !phoneNumber) {
            return res.status(400).type('text/plain').send('END sessionId and phoneNumber are required');
        }
        if (String(sessionId).length > 64 || String(text).length > 200) {
            return res.status(400).type('text/plain').send('END Request too long');
        }
        const reply = await ussd.handle({ sessionId: String(sessionId), phoneNumber, text: String(text) });
        res.type('text/plain').send(reply);
    } catch (err) { next(err); }
};
