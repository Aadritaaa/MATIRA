/**
 * Shared payment display helpers (Step 5)
 * Used by deal-details.html, payment.html and admin-dashboard.html.
 * Load AFTER i18n.js. Bangla strings live at the bottom of this file;
 * English text is the fallback passed to T().
 */
const PaymentUI = {
    METHODS: {
        mfs_bkash:        { label: 'bKash',            icon: '📱', color: '#e2136e' },
        mfs_nagad:        { label: 'Nagad',            icon: '📱', color: '#f6921e' },
        bank_transfer:    { label: 'Bank transfer',    icon: '🏦', color: '#0369a1' },
        cash_on_delivery: { label: 'Cash on delivery', icon: '💵', color: '#2e7d32' },
        escrow:           { label: 'Escrow',           icon: '🔒', color: '#6b7280' },
    },
    STATUS: {
        pending:     { label: 'Pending',           cls: 'pay-pending' },
        escrow_held: { label: 'Held in escrow',    cls: 'pay-held' },
        released:    { label: 'Released to seller', cls: 'pay-released' },
        refunded:    { label: 'Refunded',          cls: 'pay-refunded' },
        failed:      { label: 'Failed',            cls: 'pay-failed' },
    },

    T(key, fallback) {
        return (typeof i18n !== 'undefined' && i18n.t) ? i18n.t(key, fallback) : fallback;
    },

    esc(v) {
        return String(v ?? '').replace(/[&<>"']/g, c =>
            ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    },

    money(v) {
        return '৳' + Number(v).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    },

    methodLabel(m) {
        return this.T('pay.method.' + m, this.METHODS[m]?.label || m);
    },

    statusBadge(s) {
        const meta = this.STATUS[s] || { label: s, cls: 'pay-pending' };
        return `<span class="pay-badge ${meta.cls}">${this.esc(this.T('pay.status.' + s, meta.label))}</span>`;
    },

    /** Small summary block for one transaction */
    renderSummary(t) {
        if (!t) return '';
        const T = (k, f) => this.T(k, f);
        return `
            <dl class="pay-dl">
                <dt>${T('pay.method', 'Method')}</dt><dd>${this.METHODS[t.payment_method]?.icon || ''} ${this.esc(this.methodLabel(t.payment_method))}</dd>
                <dt>${T('pay.amount', 'Amount')}</dt><dd>${this.money(t.amount)}</dd>
                <dt>${T('pay.status', 'Status')}</dt><dd>${this.statusBadge(t.payment_status)}</dd>
                <dt>${T('pay.reference', 'Reference')}</dt><dd><code>${this.esc(t.transaction_reference || '—')}</code></dd>
            </dl>`;
    },
};

I18N_DICTIONARY.bn = Object.assign(I18N_DICTIONARY.bn || {}, {
    'pay.page_title': 'পেমেন্ট',
    'pay.title': 'চুক্তির পেমেন্ট',
    'pay.simulation_note': 'এটি একটি সিমুলেশন। কোনো আসল টাকা লেনদেন হয় না।',
    'pay.section': 'পেমেন্ট',
    'pay.method': 'পদ্ধতি',
    'pay.amount': 'পরিমাণ',
    'pay.status': 'অবস্থা',
    'pay.reference': 'রেফারেন্স',
    'pay.choose_method': 'পেমেন্ট পদ্ধতি বেছে নিন',
    'pay.continue': 'এগিয়ে যান',
    'pay.pay_now': 'এখন পেমেন্ট করুন',
    'pay.complete_payment': 'পেমেন্ট সম্পন্ন করুন',
    'pay.waiting_buyer': 'ক্রেতার পেমেন্টের অপেক্ষায়।',
    'pay.cod_ship_note': 'ক্রেতা ক্যাশ অন ডেলিভারি বেছে নিয়েছেন। আপনি এখন পণ্য পাঠাতে পারেন।',
    'pay.escrow_note': 'টাকা MATIRA-তে জমা আছে। ক্রেতা ডেলিভারি নিশ্চিত করলে বিক্রেতা পাবেন।',
    'pay.wallet_number': 'ওয়ালেট নম্বর',
    'pay.pin': 'পিন',
    'pay.pin_hint': 'যেকোনো ৪–৫ সংখ্যার পিন দিন। ব্যর্থ পেমেন্ট দেখতে 0000 দিন।',
    'pay.confirm_btn': 'পেমেন্ট নিশ্চিত করুন',
    'pay.cancel_btn': 'বাতিল',
    'pay.success_title': 'পেমেন্ট সফল হয়েছে',
    'pay.cod_title': 'ক্যাশ অন ডেলিভারি নিশ্চিত হয়েছে',
    'pay.cod_note': 'পণ্য হাতে পাওয়ার সময় বিক্রেতাকে নগদ টাকা দিন।',
    'pay.back_to_deal': 'চুক্তিতে ফিরে যান',
    'pay.not_payable': 'এই চুক্তির জন্য এখন পেমেন্ট করা যাবে না।',
    'pay.only_buyer': 'শুধু এই চুক্তির ক্রেতা পেমেন্ট করতে পারেন।',
    'pay.deal_summary': 'চুক্তির সারাংশ',
    'pay.history': 'পেমেন্টের ইতিহাস',

    'pay.method.mfs_bkash': 'বিকাশ',
    'pay.method.mfs_nagad': 'নগদ',
    'pay.method.bank_transfer': 'ব্যাংক ট্রান্সফার',
    'pay.method.cash_on_delivery': 'ক্যাশ অন ডেলিভারি',
    'pay.method.escrow': 'এসক্রো',

    'pay.status.pending': 'অপেক্ষমাণ',
    'pay.status.escrow_held': 'এসক্রোতে জমা',
    'pay.status.released': 'বিক্রেতাকে প্রদান করা হয়েছে',
    'pay.status.refunded': 'ফেরত দেওয়া হয়েছে',
    'pay.status.failed': 'ব্যর্থ',
});
