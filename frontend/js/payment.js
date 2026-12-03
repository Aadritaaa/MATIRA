/**
 * Payment page logic (Step 5 — payment simulation)
 * Opened as payment.html?deal=<dealId> by the buyer of an "agreed" deal.
 *
 *   1. choose method      → POST /api/payments/initiate
 *   2. (online) enter PIN → POST /api/payments/:id/confirm
 *   3. receipt
 */
const PaymentPage = {
    dealId: null,
    data: null,      // last GET /api/deals/:id response
    selected: null,  // method chosen in step 1

    T: (k, f) => PaymentUI.T(k, f),
    esc: (v) => PaymentUI.esc(v),

    showError(msg) {
        const el = document.getElementById('payError');
        el.textContent = msg;
        el.style.display = msg ? 'block' : 'none';
    },

    async load() {
        try {
            this.data = await API.get(`/deals/${this.dealId}`);
            this.render();
        } catch (err) {
            document.getElementById('payRoot').innerHTML = '';
            this.showError(err.message);
        }
    },

    dealSummary(d) {
        const T = (k, f) => this.T(k, f);
        return `
            <div class="card pay-card">
                <h3>${T('pay.deal_summary', 'Deal summary')}</h3>
                <dl class="pay-dl">
                    <dt>${T('deal.title', 'Deal')}</dt><dd>#${d.id} · ${this.esc(d.product_title)}</dd>
                    <dt>${T('deal.seller', 'Seller')}</dt><dd>${this.esc(d.seller_name)}</dd>
                    <dt>${T('deal.quantity', 'Quantity')}</dt><dd>${Number(d.agreed_quantity)} ${this.esc(d.unit)}</dd>
                    <dt>${T('deal.agreed_price', 'Agreed price')}</dt><dd>${PaymentUI.money(d.agreed_price_per_unit)} / ${this.esc(d.unit)}</dd>
                    <dt>${T('deal.total', 'Total')}</dt><dd><strong class="pay-total">${PaymentUI.money(d.total_amount)}</strong></dd>
                </dl>
            </div>`;
    },

    // Step 1: choose a method
    methodStep() {
        const T = (k, f) => this.T(k, f);
        const options = ['mfs_bkash', 'mfs_nagad', 'bank_transfer', 'cash_on_delivery'].map(m => {
            const meta = PaymentUI.METHODS[m];
            return `
                <label class="pay-method" style="--method-color:${meta.color}">
                    <input type="radio" name="method" value="${m}" ${this.selected === m ? 'checked' : ''} required>
                    <span class="pay-method-icon">${meta.icon}</span>
                    <span class="pay-method-name">${this.esc(PaymentUI.methodLabel(m))}</span>
                </label>`;
        }).join('');
        return `
            <form id="methodForm" class="card pay-card">
                <h3>${T('pay.choose_method', 'Choose a payment method')}</h3>
                <div class="pay-methods">${options}</div>
                <button type="submit" class="btn btn-primary btn-block">${T('pay.continue', 'Continue')}</button>
            </form>`;
    },

    // Step 2: mock wallet / bank screen
    confirmStep(p) {
        const T = (k, f) => this.T(k, f);
        const meta = PaymentUI.METHODS[p.payment_method];
        const phone = (Auth.getUser() || {}).phone || '';
        return `
            <form id="confirmForm" class="card pay-card pay-wallet" style="--method-color:${meta.color}">
                <div class="pay-wallet-head">${meta.icon} ${this.esc(PaymentUI.methodLabel(p.payment_method))}</div>
                <dl class="pay-dl">
                    <dt>${T('pay.amount', 'Amount')}</dt><dd><strong>${PaymentUI.money(p.amount)}</strong></dd>
                    <dt>${T('pay.reference', 'Reference')}</dt><dd><code>${this.esc(p.transaction_reference)}</code></dd>
                </dl>
                <div class="form-group">
                    <label>${T('pay.wallet_number', 'Wallet number')}</label>
                    <input type="text" value="${this.esc(phone)}" disabled>
                </div>
                <div class="form-group">
                    <label for="pin">${T('pay.pin', 'PIN')}</label>
                    <input type="password" id="pin" inputmode="numeric" maxlength="5" pattern="\\d{4,5}" required autocomplete="off">
                    <small class="pay-muted">${T('pay.pin_hint', 'Enter any 4–5 digit PIN. Use 0000 to simulate a failed payment.')}</small>
                </div>
                <button type="submit" class="btn btn-primary btn-block">${T('pay.confirm_btn', 'Confirm payment')}</button>
            </form>`;
    },

    // Step 3 / any other state: show what happened
    resultStep(d, p) {
        const T = (k, f) => this.T(k, f);
        let title = '', note = '';
        if (p && p.payment_method === 'cash_on_delivery' && p.payment_status === 'pending') {
            title = T('pay.cod_title', 'Cash on delivery confirmed');
            note = T('pay.cod_note', 'Pay the seller in cash when you receive the goods.');
        } else if (p && p.payment_status === 'escrow_held') {
            title = T('pay.success_title', 'Payment successful');
            note = T('pay.escrow_note', 'MATIRA holds the money until the buyer confirms delivery, then it is released to the seller.');
        } else {
            note = T('pay.not_payable', 'This deal cannot be paid right now.');
        }
        return `
            <div class="card pay-card pay-result">
                ${title ? `<div class="pay-result-icon">✓</div><h3>${title}</h3>` : ''}
                ${PaymentUI.renderSummary(p)}
                <p class="pay-muted">${note}</p>
                <a class="btn btn-secondary" href="/pages/deal-details.html?id=${d.id}">${T('pay.back_to_deal', 'Back to deal')}</a>
            </div>`;
    },

    render() {
        const { deal: d, payment: p, your_role: role } = this.data;
        let step;
        if (role !== 'buyer') {
            step = `<div class="card pay-card">${PaymentUI.renderSummary(p)}
                    <p class="pay-muted">${this.T('pay.only_buyer', 'Only the buyer of this deal can make the payment.')}</p></div>`;
        } else if (d.status === 'agreed') {
            step = this.methodStep();
        } else if (d.status === 'payment_pending' && p && p.payment_method !== 'cash_on_delivery'
                   && p.payment_status === 'pending') {
            step = this.confirmStep(p);
        } else {
            step = this.resultStep(d, p);
        }
        document.getElementById('payRoot').innerHTML = `<div class="pay-grid">${this.dealSummary(d)}${step}</div>`;
    },

    async submitMethod(form) {
        const method = form.querySelector('input[name="method"]:checked')?.value;
        if (!method) return;
        this.selected = method;
        this.showError('');
        try {
            await API.post('/payments/initiate', { deal_id: Number(this.dealId), payment_method: method });
            await this.load();
        } catch (err) {
            this.showError(err.message);
        }
    },

    async submitPin(form) {
        const pin = form.querySelector('#pin').value.trim();
        this.showError('');
        try {
            await API.post(`/payments/${this.data.payment.id}/confirm`, { pin });
        } catch (err) {
            this.showError(err.message);   // e.g. simulated decline: deal goes back to "agreed"
        }
        await this.load();
    },
};

document.addEventListener('DOMContentLoaded', async () => {
    const user = await Auth.requireAuth();
    if (!user) return;
    document.getElementById('logoutBtn').addEventListener('click', () => Auth.logout());

    PaymentPage.dealId = new URLSearchParams(window.location.search).get('deal');
    if (!PaymentPage.dealId) {
        PaymentPage.showError('No deal selected. Open this page as payment.html?deal=1');
        return;
    }
    document.getElementById('backToDeal').href = `/pages/deal-details.html?id=${PaymentPage.dealId}`;

    document.getElementById('payRoot').addEventListener('submit', (e) => {
        e.preventDefault();
        if (e.target.id === 'methodForm') PaymentPage.submitMethod(e.target);
        if (e.target.id === 'confirmForm') PaymentPage.submitPin(e.target);
    });

    window.addEventListener('languageChanged', () => {
        if (PaymentPage.data) PaymentPage.render();
    });

    PaymentPage.load();
});
