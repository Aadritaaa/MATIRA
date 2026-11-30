/**
 * USSD menu engine (Step 5 — USSD simulator, dial *123#)
 *
 * Works like real USSD gateways (e.g. Africa's Talking): every request carries
 * the whole input so far in `text`, joined by "*". For "2*3*1" the user chose
 * 2 (Bangla), then 3 (purchase requests), then 1 (first request).
 * We replay those inputs through a small state machine and render the final
 * screen. Replies start with "CON " (wait for more input) or "END " (close).
 *
 * Farmers without a smartphone can: check market prices, see their products,
 * see and accept/reject purchase requests (with the AI price advice), and see deals.
 */
const db = require('../config/db');
const { setRequestStatus } = require('./requestService');
const { findReference, assessWithUnits } = require('../controllers/aiAssessmentController');

const PAGE_SIZE = 5;
const LIST_LIMIT = 5;

// ---------------------------------------------------------------- texts
const TEXT = {
    en: {
        choose_lang: 'Welcome to MATIRA\n1. English\n2. বাংলা',
        hello: (n) => `MATIRA - Hi ${n}`,
        guest: 'MATIRA',
        guest_note: 'Register on the MATIRA website to sell crops.',
        m_prices: 'Market prices', m_products: 'My products', m_requests: 'Purchase requests', m_deals: 'My deals',
        exit: 'Exit', back: 'Back', more: 'More',
        bye: 'Thank you for using MATIRA.',
        invalid: 'Invalid choice.',
        prices_title: 'Market prices (wholesale)',
        none_prices: 'No market prices yet.',
        avg: 'avg',
        products_title: 'My products',
        none_products: 'You have no products yet.',
        requests_title: 'Pending requests',
        none_requests: 'No pending purchase requests.',
        deals_title: 'My deals',
        none_deals: 'You have no deals yet.',
        req: 'Request', qty: 'Qty', offer: 'Offer', total: 'Total', buyer: 'Buyer', ai: 'AI advice',
        ai_none: 'no market data',
        accept: 'Accept', reject: 'Reject',
        confirm_accept: (t) => `Accept this offer of ${t}?\n1. Yes, accept\n0. Back`,
        confirm_reject: 'Reject this offer?\n1. Yes, reject\n0. Back',
        accepted: (r, d) => `Request #${r} accepted. Deal #${d} created. The buyer will pay through MATIRA.`,
        rejected: (r) => `Request #${r} rejected.`,
        failed: 'Could not update the request. Please try again.',
        not_pending: 'This request is no longer pending.',
        rating: {
            'Fair Market Value': 'Fair price',
            'Favorable to Buyer': 'Below market',
            'Favorable to Seller': 'Above market',
            'Out of Normal Range': 'Out of normal range',
        },
        status: {
            negotiating: 'Negotiating', agreed: 'Agreed', payment_pending: 'Payment pending', paid: 'Paid',
            in_transit: 'In transit', completed: 'Completed', cancelled: 'Cancelled',
        },
    },
    bn: {
        choose_lang: 'মাটিরা-তে স্বাগতম\n1. English\n2. বাংলা',
        hello: (n) => `মাটিরা - স্বাগতম ${n}`,
        guest: 'মাটিরা',
        guest_note: 'ফসল বিক্রি করতে মাটিরা ওয়েবসাইটে রেজিস্ট্রেশন করুন।',
        m_prices: 'বাজারদর', m_products: 'আমার পণ্য', m_requests: 'ক্রয় অনুরোধ', m_deals: 'আমার চুক্তি',
        exit: 'বের হন', back: 'পেছনে', more: 'আরও',
        bye: 'মাটিরা ব্যবহারের জন্য ধন্যবাদ।',
        invalid: 'ভুল ইনপুট।',
        prices_title: 'বাজারদর (পাইকারি)',
        none_prices: 'এখনো কোনো বাজারদর নেই।',
        avg: 'গড়',
        products_title: 'আমার পণ্য',
        none_products: 'আপনার কোনো পণ্য নেই।',
        requests_title: 'অপেক্ষমাণ অনুরোধ',
        none_requests: 'কোনো অপেক্ষমাণ ক্রয় অনুরোধ নেই।',
        deals_title: 'আমার চুক্তি',
        none_deals: 'আপনার কোনো চুক্তি নেই।',
        req: 'অনুরোধ', qty: 'পরিমাণ', offer: 'প্রস্তাব', total: 'মোট', buyer: 'ক্রেতা', ai: 'এআই পরামর্শ',
        ai_none: 'বাজারদর নেই',
        accept: 'গ্রহণ', reject: 'বাতিল',
        confirm_accept: (t) => `${t} এর প্রস্তাব গ্রহণ করবেন?\n1. হ্যাঁ, গ্রহণ\n0. পেছনে`,
        confirm_reject: 'প্রস্তাবটি বাতিল করবেন?\n1. হ্যাঁ, বাতিল\n0. পেছনে',
        accepted: (r, d) => `অনুরোধ #${r} গ্রহণ করা হয়েছে। চুক্তি #${d} তৈরি হয়েছে। ক্রেতা মাটিরা-র মাধ্যমে পেমেন্ট করবেন।`,
        rejected: (r) => `অনুরোধ #${r} বাতিল করা হয়েছে।`,
        failed: 'অনুরোধ আপডেট করা যায়নি। আবার চেষ্টা করুন।',
        not_pending: 'এই অনুরোধটি আর অপেক্ষমাণ নেই।',
        rating: {
            'Fair Market Value': 'ন্যায্য দাম',
            'Favorable to Buyer': 'বাজারদরের নিচে',
            'Favorable to Seller': 'বাজারদরের উপরে',
            'Out of Normal Range': 'স্বাভাবিক সীমার বাইরে',
        },
        status: {
            negotiating: 'আলোচনা চলছে', agreed: 'সম্মত', payment_pending: 'পেমেন্ট বাকি', paid: 'পরিশোধিত',
            in_transit: 'পরিবহনে', completed: 'সম্পন্ন', cancelled: 'বাতিল',
        },
    },
};

const taka = (v) => '৳' + Number(v).toLocaleString('en-US', { maximumFractionDigits: 2 });
const num = (v) => Number(v).toLocaleString('en-US', { maximumFractionDigits: 2 });

/** "+8801711000000" / "8801711000000" / "01711000000" → "01711000000" */
function normalizePhone(phone) {
    let digits = String(phone || '').replace(/\D/g, '');
    if (digits.startsWith('880')) digits = '0' + digits.slice(3);
    return digits;
}

// ---------------------------------------------------------------- data
async function getCommodities() {
    const [rows] = await db.query('SELECT DISTINCT commodity_name FROM price_references ORDER BY commodity_name');
    return rows.map(r => r.commodity_name);
}

async function getPendingRequests(sellerId) {
    const [rows] = await db.query(
        `SELECT pr.*, p.title, p.unit, p.location, u.full_name AS buyer_name, u.district AS buyer_district
         FROM purchase_requests pr
         JOIN products p ON p.id = pr.product_id
         JOIN users u ON u.id = pr.buyer_id
         WHERE pr.seller_id = ? AND pr.status IN ('pending', 'under_review')
         ORDER BY pr.created_at DESC, pr.id DESC LIMIT ?`, [sellerId, LIST_LIMIT]);
    return rows;
}

// ---------------------------------------------------------------- menu
function mainOptions(user) {
    if (!user) return ['prices'];
    if (user.role === 'farmer') return ['prices', 'products', 'requests', 'deals'];
    return ['prices', 'deals'];
}
const MENU_KEY = { prices: 'm_prices', products: 'm_products', requests: 'm_requests', deals: 'm_deals' };

/**
 * One input → next state. States are plain objects like { name: 'prices', page: 0 }.
 * Returns { state, error } where error marks an invalid choice (state unchanged).
 */
async function step(state, input, ctx) {
    const main = { name: 'main' };
    const invalid = { state, error: true };

    switch (state.name) {
        case 'lang':
            if (input === '1' || input === '2') {
                ctx.lang = input === '2' ? 'bn' : 'en';
                return { state: main };
            }
            return invalid;

        case 'main': {
            if (input === '0') return { state: { name: 'exit' } };
            const opts = mainOptions(ctx.user);
            const choice = opts[Number(input) - 1];
            if (!choice || !/^\d$/.test(input)) return invalid;
            return { state: { name: choice, page: 0 } };
        }

        case 'prices': {
            if (input === '0') return { state: main };
            const all = await getCommodities();
            const pageItems = all.slice(state.page * PAGE_SIZE, (state.page + 1) * PAGE_SIZE);
            if (input === '9' && (state.page + 1) * PAGE_SIZE < all.length) {
                return { state: { name: 'prices', page: state.page + 1 } };
            }
            const pick = pageItems[Number(input) - 1];
            if (!pick || !/^\d$/.test(input)) return invalid;
            return { state: { name: 'price_detail', commodity: pick, page: state.page } };
        }

        case 'price_detail':
            if (input === '0') return { state: { name: 'prices', page: state.page } };
            return invalid;

        case 'products':
        case 'deals':
            if (input === '0') return { state: main };
            return invalid;

        case 'requests': {
            if (input === '0') return { state: main };
            const list = await getPendingRequests(ctx.user.id);
            const pick = list[Number(input) - 1];
            if (!pick || !/^\d$/.test(input)) return invalid;
            return { state: { name: 'request_detail', id: pick.id } };
        }

        case 'request_detail':
            if (input === '0') return { state: { name: 'requests' } };
            if (input === '1') return { state: { name: 'confirm', action: 'accepted', id: state.id } };
            if (input === '2') return { state: { name: 'confirm', action: 'rejected', id: state.id } };
            return invalid;

        case 'confirm':
            if (input === '0') return { state: { name: 'request_detail', id: state.id } };
            if (input === '1') return { state: { name: 'do_action', action: state.action, id: state.id } };
            return invalid;

        default:
            // Terminal states (exit, do_action) ignore anything sent after them
            return { state };
    }
}

/** Render the screen for a state. Only the final state is rendered, so actions run once. */
async function render(state, ctx) {
    const t = TEXT[ctx.lang || 'en'];
    const user = ctx.user;

    switch (state.name) {
        case 'lang':
            return 'CON ' + t.choose_lang;

        case 'main': {
            const lines = mainOptions(user).map((o, i) => `${i + 1}. ${t[MENU_KEY[o]]}`);
            const head = user ? t.hello(user.full_name.split(' ')[0]) : t.guest;
            const note = user ? '' : '\n' + t.guest_note;
            return `CON ${head}\n${lines.join('\n')}\n0. ${t.exit}${note}`;
        }

        case 'exit':
            return 'END ' + t.bye;

        case 'prices': {
            const all = await getCommodities();
            if (!all.length) return `CON ${t.none_prices}\n0. ${t.back}`;
            const items = all.slice(state.page * PAGE_SIZE, (state.page + 1) * PAGE_SIZE);
            const lines = items.map((c, i) => `${i + 1}. ${c}`);
            if ((state.page + 1) * PAGE_SIZE < all.length) lines.push(`9. ${t.more}`);
            return `CON ${t.prices_title}\n${lines.join('\n')}\n0. ${t.back}`;
        }

        case 'price_detail': {
            const [rows] = await db.query(
                'SELECT * FROM price_references WHERE commodity_name = ? ORDER BY market_region', [state.commodity]);
            const lines = rows.slice(0, 4).map(r =>
                `${r.market_region}: ${num(r.wholesale_min_price)}-${num(r.wholesale_max_price)} (${t.avg} ${num(r.wholesale_avg_price)})`);
            const unit = rows[0]?.unit || 'kg';
            return `CON ${state.commodity} (৳/${unit})\n${lines.join('\n')}\n0. ${t.back}`;
        }

        case 'products': {
            const [rows] = await db.query(
                `SELECT title, quantity, unit, price_per_unit, status FROM products
                 WHERE seller_id = ? ORDER BY created_at DESC, id DESC LIMIT ?`, [user.id, LIST_LIMIT]);
            if (!rows.length) return `CON ${t.none_products}\n0. ${t.back}`;
            const lines = rows.map(p =>
                `${p.title}: ${num(p.quantity)}${p.unit} @${taka(p.price_per_unit)}${p.status === 'available' ? '' : ' (' + p.status + ')'}`);
            return `CON ${t.products_title}\n${lines.join('\n')}\n0. ${t.back}`;
        }

        case 'requests': {
            const list = await getPendingRequests(user.id);
            if (!list.length) return `CON ${t.none_requests}\n0. ${t.back}`;
            const lines = list.map((r, i) =>
                `${i + 1}. ${r.title} ${num(r.requested_quantity)}${r.unit} @${taka(r.offered_price_per_unit)}`);
            return `CON ${t.requests_title}\n${lines.join('\n')}\n0. ${t.back}`;
        }

        case 'request_detail': {
            const [rows] = await db.query(
                `SELECT pr.*, p.title, p.unit, p.location, u.full_name AS buyer_name, u.district AS buyer_district
                 FROM purchase_requests pr
                 JOIN products p ON p.id = pr.product_id JOIN users u ON u.id = pr.buyer_id
                 WHERE pr.id = ? AND pr.seller_id = ?`, [state.id, user.id]);
            const r = rows[0];
            if (!r) return `CON ${t.invalid}\n0. ${t.back}`;

            // Same advisory the website shows, never decides for the farmer
            let advice = t.ai_none;
            const ref = await findReference(r.title, r.location);
            if (ref) {
                const { result } = assessWithUnits(r.offered_price_per_unit, r.unit, ref);
                if (result) {
                    const v = result.variance_percentage;
                    advice = `${t.rating[result.deal_rating] || result.deal_rating} (${v > 0 ? '+' : ''}${v}%)`;
                }
            }
            return `CON ${t.req} #${r.id}: ${r.title}\n` +
                `${t.qty}: ${num(r.requested_quantity)}${r.unit}\n` +
                `${t.offer}: ${taka(r.offered_price_per_unit)}/${r.unit}\n` +
                `${t.total}: ${taka(r.total_price)}\n` +
                `${t.buyer}: ${r.buyer_name} (${r.buyer_district})\n` +
                `${t.ai}: ${advice}\n` +
                `1. ${t.accept}  2. ${t.reject}\n0. ${t.back}`;
        }

        case 'confirm': {
            if (state.action === 'rejected') return 'CON ' + t.confirm_reject;
            const [[r]] = await db.query('SELECT total_price FROM purchase_requests WHERE id = ?', [state.id]);
            return 'CON ' + t.confirm_accept(taka(r ? r.total_price : 0));
        }

        case 'do_action': {
            const [[r]] = await db.query(
                'SELECT status FROM purchase_requests WHERE id = ? AND seller_id = ?', [state.id, user.id]);
            if (!r || !['pending', 'under_review'].includes(r.status)) return 'END ' + t.not_pending;
            try {
                const result = await setRequestStatus(user.id, state.id, state.action);
                return 'END ' + (state.action === 'accepted'
                    ? t.accepted(state.id, result.deal_id)
                    : t.rejected(state.id));
            } catch (err) {
                return 'END ' + t.failed;
            }
        }

        case 'deals': {
            const [rows] = await db.query(
                `SELECT d.id, d.status, d.total_amount, p.title FROM deals d JOIN products p ON p.id = d.product_id
                 WHERE d.seller_id = ? OR d.buyer_id = ?
                 ORDER BY d.created_at DESC, d.id DESC LIMIT ?`, [user.id, user.id, LIST_LIMIT]);
            if (!rows.length) return `CON ${t.none_deals}\n0. ${t.back}`;
            const lines = rows.map(d => `#${d.id} ${d.title} ${taka(d.total_amount)} - ${t.status[d.status] || d.status}`);
            return `CON ${t.deals_title}\n${lines.join('\n')}\n0. ${t.back}`;
        }

        default:
            return 'END ' + t.bye;
    }
}

/**
 * Handle one USSD request.
 * @param {{ sessionId: string, phoneNumber: string, text: string }} req
 * @returns {Promise<string>} "CON ..." or "END ..."
 */
async function handle({ sessionId, phoneNumber, text }) {
    const phone = normalizePhone(phoneNumber);
    const [users] = await db.query(
        'SELECT id, full_name, role FROM users WHERE phone = ? LIMIT 1', [phone]);
    const ctx = { user: users[0] || null, lang: 'en' };

    const split = (s) => String(s || '').split('*').map(x => x.trim()).filter(x => x !== '');
    let inputs = split(text);
    let state = { name: 'lang' };

    // Continue from the saved state of this session, so only the new input is processed.
    // (Replaying everything would break once data changes, e.g. after accepting a request
    // the pending list is shorter.)
    const [saved] = await db.query(
        'SELECT session_data FROM ussd_sessions WHERE session_id = ? AND phone_number = ?', [sessionId, phone]);
    if (saved.length) {
        let data = null;
        try { data = JSON.parse(saved[0].session_data); } catch (e) { /* ignore broken log */ }
        const old = data ? split(data.text) : null;
        if (old && old.length <= inputs.length && old.every((v, i) => v === inputs[i])) {
            // Same text again (e.g. resend): return the same screen, never repeat an action
            if (old.length === inputs.length && data.screen) return data.screen;
            state = data.state;
            ctx.lang = data.lang || 'en';
            inputs = inputs.slice(old.length);
        }
    }

    let lastInvalid = false;
    for (const input of inputs) {
        const r = await step(state, input, ctx);
        state = r.state;
        lastInvalid = !!r.error;
    }

    let screen = await render(state, ctx);
    if (lastInvalid && screen.startsWith('CON ')) {
        screen = 'CON ' + TEXT[ctx.lang].invalid + '\n' + screen.slice(4);
    }

    // Keep a log of each session (what step the user reached)
    await db.query(
        `INSERT INTO ussd_sessions (session_id, phone_number, user_id, current_step, session_data)
         VALUES (?, ?, ?, ?, ?)
         ON DUPLICATE KEY UPDATE phone_number = VALUES(phone_number), user_id = VALUES(user_id),
             current_step = VALUES(current_step), session_data = VALUES(session_data)`,
        [sessionId, phone, ctx.user ? ctx.user.id : null, state.name,
         JSON.stringify({ lang: ctx.lang, text: String(text || ''), state, screen })]);

    return screen;
}

module.exports = { handle, normalizePhone };
