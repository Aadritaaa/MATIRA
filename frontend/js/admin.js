/**
 * Admin dashboard (Step 5 — basic admin / monitoring)
 * Uses /api/admin/* (admin only), /api/assessment/reference-prices and /api/categories.
 */
I18N_DICTIONARY.bn = Object.assign(I18N_DICTIONARY.bn || {}, {
    'admin.portal': 'অ্যাডমিন',
    'admin.role': 'অ্যাডমিন',
    'admin.title': 'মাটিরা অ্যাডমিন ড্যাশবোর্ড',
    'admin.welcome': 'স্বাগতম,',
    'admin.open_ussd': 'ইউএসএসডি সিমুলেটর খুলুন',
    'admin.tab_overview': '📊 সারসংক্ষেপ',
    'admin.tab_deals': '🤝 চুক্তি',
    'admin.tab_payments': '💳 পেমেন্ট',
    'admin.tab_users': '👥 ব্যবহারকারী',
    'admin.tab_prices': '🏷️ বাজারদর',
    'admin.kpi_farmers': 'কৃষক',
    'admin.kpi_buyers': 'ক্রেতা',
    'admin.kpi_products': 'সক্রিয় পণ্য',
    'admin.kpi_completed': 'সম্পন্ন চুক্তির মূল্য',
    'admin.kpi_escrow': 'এসক্রোতে জমা',
    'admin.kpi_ussd': 'ইউএসএসডি সেশন (৭ দিন)',
    'admin.deals_by_status': 'অবস্থা অনুযায়ী চুক্তি',
    'admin.requests_by_status': 'অবস্থা অনুযায়ী ক্রয় অনুরোধ',
    'admin.payments_by_status': 'অবস্থা অনুযায়ী পেমেন্ট',
    'admin.deals_title': 'সব চুক্তি',
    'admin.payments_title': 'পেমেন্ট লেনদেন',
    'admin.users_title': 'নিবন্ধিত ব্যবহারকারী',
    'admin.search_users': 'নাম, ফোন, ইমেইল বা জেলা খুঁজুন',
    'admin.all_roles': 'সব ভূমিকা',
    'admin.all_statuses': 'সব অবস্থা',
    'admin.prices_title': 'বাজারের রেফারেন্স দর',
    'admin.prices_desc': 'এআই মূল্য পরামর্শ এই পাইকারি দরের সাথে প্রস্তাব তুলনা করে।',
    'admin.add_price': '+ দর যোগ করুন',
    'admin.edit_price': 'দর সম্পাদনা',
    'admin.new_price': 'নতুন রেফারেন্স দর',
    'admin.confirm_delete': 'এই রেফারেন্স দর মুছে ফেলবেন?',
    'admin.f_commodity': 'পণ্যের নাম *',
    'admin.f_category': 'ক্যাটাগরি *',
    'admin.f_region': 'বাজার এলাকা (জেলা) *',
    'admin.f_unit': 'একক *',
    'admin.f_min': 'সর্বনিম্ন দর (৳) *',
    'admin.f_avg': 'গড় দর (৳) *',
    'admin.f_max': 'সর্বোচ্চ দর (৳) *',
    'admin.save': 'সংরক্ষণ',
    'admin.edit': 'সম্পাদনা',
    'admin.delete': 'মুছুন',
    'admin.empty': 'কিছু পাওয়া যায়নি।',
    'admin.none': 'নেই',
    'admin.col.id': 'আইডি', 'admin.col.product': 'পণ্য', 'admin.col.buyer': 'ক্রেতা', 'admin.col.seller': 'বিক্রেতা',
    'admin.col.total': 'মোট', 'admin.col.status': 'অবস্থা', 'admin.col.payment': 'পেমেন্ট', 'admin.col.date': 'তারিখ',
    'admin.col.payer': 'প্রদানকারী', 'admin.col.payee': 'প্রাপক', 'admin.col.method': 'পদ্ধতি', 'admin.col.amount': 'পরিমাণ',
    'admin.col.reference': 'রেফারেন্স', 'admin.col.name': 'নাম', 'admin.col.phone': 'ফোন', 'admin.col.role': 'ভূমিকা',
    'admin.col.district': 'জেলা', 'admin.col.products': 'পণ্য', 'admin.col.deals': 'চুক্তি', 'admin.col.joined': 'যোগদান',
    'admin.col.commodity': 'পণ্য', 'admin.col.category': 'ক্যাটাগরি', 'admin.col.region': 'এলাকা',
    'admin.col.range': 'দর (সর্বনিম্ন–সর্বোচ্চ)', 'admin.col.avg': 'গড়', 'admin.col.updated': 'হালনাগাদ',
    'admin.req.pending': 'অপেক্ষমাণ', 'admin.req.under_review': 'পর্যালোচনায়', 'admin.req.accepted': 'গৃহীত',
    'admin.req.rejected': 'প্রত্যাখ্যাত', 'admin.req.countered': 'পাল্টা প্রস্তাব', 'admin.req.converted': 'চুক্তিতে রূপান্তরিত',
});

const Admin = {
    categories: [],
    prices: [],
    metrics: null,
    data: {},     // last loaded lists, for re-rendering on language change
    DEAL_STATUSES: ['negotiating', 'agreed', 'payment_pending', 'paid', 'in_transit', 'completed', 'cancelled'],
    REQUEST_STATUSES: ['pending', 'under_review', 'accepted', 'rejected', 'countered', 'converted'],

    T: (k, f) => PaymentUI.T(k, f),
    esc: (v) => PaymentUI.esc(v),
    money: (v) => PaymentUI.money(v),
    date: (v) => (v ? new Date(v).toLocaleDateString() : '—'),
    el: (id) => document.getElementById(id),

    showError(msg) {
        const el = this.el('adminError');
        el.textContent = msg || '';
        el.style.display = msg ? 'block' : 'none';
    },

    dealLabel(s) {
        return this.T('deal.status.' + s, s.replace('_', ' ').replace(/^\w/, c => c.toUpperCase()));
    },

    table(headers, rows) {
        if (!rows.length) return `<p class="pay-muted admin-empty">${this.T('admin.empty', 'Nothing found.')}</p>`;
        const head = headers.map(([k, f]) => `<th>${k ? this.T('admin.col.' + k, f) : ''}</th>`).join('');
        return `<div class="table-responsive"><table><thead><tr>${head}</tr></thead><tbody>${rows.join('')}</tbody></table></div>`;
    },

    // ------------------------------------------------------------ overview
    renderKpis() {
        const m = this.metrics;
        if (!m) return;
        const kpi = (icon, cls, key, fallback, value) => `
            <div class="kpi-card">
                <div class="kpi-icon ${cls}">${icon}</div>
                <div class="kpi-info">
                    <div class="kpi-label">${this.T(key, fallback)}</div>
                    <div class="kpi-value">${value}</div>
                </div>
            </div>`;
        this.el('kpiGrid').innerHTML =
            kpi('🧑‍🌾', 'kpi-green', 'admin.kpi_farmers', 'Farmers', m.users.farmer || 0) +
            kpi('🏪', 'kpi-blue', 'admin.kpi_buyers', 'Buyers', m.users.buyer || 0) +
            kpi('🌾', 'kpi-amber', 'admin.kpi_products', 'Active products', m.products.available || 0) +
            kpi('💰', 'kpi-purple', 'admin.kpi_completed', 'Completed deal value', this.money(m.completed_deal_value)) +
            kpi('🔒', 'kpi-blue', 'admin.kpi_escrow', 'Held in escrow', this.money(m.payments.escrow_held)) +
            kpi('📱', 'kpi-green', 'admin.kpi_ussd', 'USSD sessions (7 days)', m.ussd_sessions.last_7_days);
    },

    bars(counts, keys, labelFn) {
        const total = keys.reduce((s, k) => s + (counts[k] || 0), 0) || 1;
        return keys.map(k => {
            const n = counts[k] || 0;
            return `
                <div class="admin-bar-row">
                    <span class="admin-bar-label">${this.esc(labelFn(k))}</span>
                    <span class="admin-bar-track"><span class="admin-bar-fill" style="width:${(n / total) * 100}%"></span></span>
                    <span class="admin-bar-value">${n}</span>
                </div>`;
        }).join('');
    },

    renderOverview() {
        const m = this.metrics;
        if (!m) return;
        const reqLabel = (s) => this.T('admin.req.' + s, s.replace('_', ' ').replace(/^\w/, c => c.toUpperCase()));
        const payLabel = (s) => this.T('pay.status.' + s, PaymentUI.STATUS[s]?.label || s);
        this.el('overviewRoot').innerHTML = `
            <div class="card"><h3>${this.T('admin.deals_by_status', 'Deals by status')}</h3>
                ${this.bars(m.deals, this.DEAL_STATUSES, (s) => this.dealLabel(s))}</div>
            <div class="card"><h3>${this.T('admin.requests_by_status', 'Purchase requests by status')}</h3>
                ${this.bars(m.requests, this.REQUEST_STATUSES, reqLabel)}</div>
            <div class="card"><h3>${this.T('admin.payments_by_status', 'Payments by status')}</h3>
                ${this.bars(m.payments.counts, Object.keys(PaymentUI.STATUS).filter(s => s !== 'escrow'), payLabel)}</div>`;
    },

    async loadMetrics() {
        const res = await API.get('/admin/metrics');
        this.metrics = res.metrics;
        this.renderKpis();
        this.renderOverview();
    },

    // ------------------------------------------------------------ deals
    renderDealFilter() {
        const sel = this.el('dealStatusFilter');
        const current = sel.value;
        sel.innerHTML = `<option value="">${this.T('admin.all_statuses', 'All statuses')}</option>` +
            this.DEAL_STATUSES.map(s => `<option value="${s}">${this.esc(this.dealLabel(s))}</option>`).join('');
        sel.value = current;
    },

    renderDeals() {
        const rows = (this.data.deals || []).map(d => `
            <tr>
                <td><a href="/pages/deal-details.html?id=${d.id}"><strong>#${d.id}</strong></a></td>
                <td>${this.esc(d.product_title)}<br><small class="pay-muted">${Number(d.agreed_quantity)} ${this.esc(d.unit)}</small></td>
                <td>${this.esc(d.seller_name)}</td>
                <td>${this.esc(d.buyer_name)}</td>
                <td><strong>${this.money(d.total_amount)}</strong></td>
                <td><span class="badge badge-buyer">${this.esc(this.dealLabel(d.status))}</span></td>
                <td>${d.payment_status ? `${this.esc(PaymentUI.methodLabel(d.payment_method))}<br>${PaymentUI.statusBadge(d.payment_status)}` : '—'}</td>
                <td>${this.date(d.created_at)}</td>
            </tr>`);
        this.el('dealsRoot').innerHTML = this.table(
            [['id', 'Deal'], ['product', 'Product'], ['seller', 'Seller'], ['buyer', 'Buyer'], ['total', 'Total'],
             ['status', 'Status'], ['payment', 'Payment'], ['date', 'Date']], rows);
    },

    async loadDeals() {
        const status = this.el('dealStatusFilter').value;
        const res = await API.get('/admin/deals' + (status ? `?status=${encodeURIComponent(status)}` : ''));
        this.data.deals = res.deals;
        this.renderDeals();
    },

    // ------------------------------------------------------------ payments
    renderPayments() {
        const rows = (this.data.transactions || []).map(t => `
            <tr>
                <td>#${t.id}</td>
                <td><a href="/pages/deal-details.html?id=${t.deal_id}">#${t.deal_id}</a> ${this.esc(t.product_title)}</td>
                <td>${this.esc(t.payer_name)}</td>
                <td>${this.esc(t.payee_name)}</td>
                <td>${this.esc(PaymentUI.methodLabel(t.payment_method))}</td>
                <td><strong>${this.money(t.amount)}</strong></td>
                <td>${PaymentUI.statusBadge(t.payment_status)}</td>
                <td><code>${this.esc(t.transaction_reference || '—')}</code></td>
                <td>${this.date(t.created_at)}</td>
            </tr>`);
        this.el('paymentsRoot').innerHTML = this.table(
            [['id', 'ID'], ['product', 'Deal'], ['payer', 'Payer'], ['payee', 'Payee'], ['method', 'Method'],
             ['amount', 'Amount'], ['status', 'Status'], ['reference', 'Reference'], ['date', 'Date']], rows);
    },

    async loadPayments() {
        const res = await API.get('/admin/transactions');
        this.data.transactions = res.transactions;
        this.renderPayments();
    },

    // ------------------------------------------------------------ users
    renderUsers() {
        const roleBadge = { farmer: 'badge-farmer', buyer: 'badge-buyer', admin: 'badge-sold_out' };
        const rows = (this.data.users || []).map(u => `
            <tr>
                <td>${u.id}</td>
                <td><strong>${this.esc(u.full_name)}</strong>${u.email ? `<br><small class="pay-muted">${this.esc(u.email)}</small>` : ''}</td>
                <td>${this.esc(u.phone)}</td>
                <td><span class="badge ${roleBadge[u.role] || ''}">${this.esc(this.T('deal.role.' + u.role, u.role))}</span></td>
                <td>${this.esc(u.district)}</td>
                <td>${u.product_count}</td>
                <td>${u.deal_count}</td>
                <td>${this.date(u.created_at)}</td>
            </tr>`);
        this.el('usersRoot').innerHTML = this.table(
            [['id', 'ID'], ['name', 'Name'], ['phone', 'Phone'], ['role', 'Role'], ['district', 'District'],
             ['products', 'Products'], ['deals', 'Deals'], ['joined', 'Joined']], rows);
    },

    async loadUsers() {
        const q = new URLSearchParams();
        const role = this.el('userRoleFilter').value;
        const search = this.el('userSearch').value.trim();
        if (role) q.set('role', role);
        if (search) q.set('search', search);
        const res = await API.get('/admin/users?' + q.toString());
        this.data.users = res.users;
        this.renderUsers();
    },

    // ------------------------------------------------------------ reference prices
    categoryName(id) {
        return this.categories.find(c => c.id === id)?.name || id;
    },

    renderPrices() {
        const rows = this.prices.map(p => `
            <tr>
                <td><strong>${this.esc(p.commodity_name)}</strong></td>
                <td>${this.esc(this.categoryName(p.category_id))}</td>
                <td>${this.esc(p.market_region)}</td>
                <td>৳${Number(p.wholesale_min_price).toFixed(2)} – ৳${Number(p.wholesale_max_price).toFixed(2)} / ${this.esc(p.unit)}</td>
                <td><strong>৳${Number(p.wholesale_avg_price).toFixed(2)}</strong></td>
                <td>${this.date(p.last_updated)}</td>
                <td class="admin-actions">
                    <button class="btn btn-outline btn-sm" data-edit="${p.id}">${this.T('admin.edit', 'Edit')}</button>
                    <button class="btn btn-danger btn-sm" data-delete="${p.id}">${this.T('admin.delete', 'Delete')}</button>
                </td>
            </tr>`);
        this.el('pricesRoot').innerHTML = this.table(
            [['commodity', 'Commodity'], ['category', 'Category'], ['region', 'Region'],
             ['range', 'Wholesale range'], ['avg', 'Average'], ['updated', 'Updated'], ['', '']], rows);
    },

    async loadPrices() {
        this.prices = await API.get('/assessment/reference-prices');
        this.renderPrices();
    },

    openPriceModal(p = null) {
        this.el('priceAlert').style.display = 'none';
        this.el('priceModalTitle').textContent = p
            ? this.T('admin.edit_price', 'Edit reference price')
            : this.T('admin.new_price', 'New reference price');
        this.el('price_id').value = p ? p.id : '';
        this.el('price_commodity').value = p ? p.commodity_name : '';
        this.el('price_category').value = p ? p.category_id : (this.categories[0]?.id || '');
        if (typeof Districts !== 'undefined') Districts.populateDropdown('price_region', p ? p.market_region : '', '-- Select District --');
        if (p && !this.el('price_region').value) {
            // Older rows may use a region outside the 64 districts; keep it selectable
            this.el('price_region').insertAdjacentHTML('beforeend', `<option value="${this.esc(p.market_region)}" selected>${this.esc(p.market_region)}</option>`);
        }
        this.el('price_unit').value = p ? p.unit : 'kg';
        this.el('price_min').value = p ? Number(p.wholesale_min_price) : '';
        this.el('price_avg').value = p ? Number(p.wholesale_avg_price) : '';
        this.el('price_max').value = p ? Number(p.wholesale_max_price) : '';
        this.el('priceModal').classList.add('active');
    },

    closePriceModal() {
        this.el('priceModal').classList.remove('active');
    },

    async savePrice() {
        const id = this.el('price_id').value;
        const body = {
            commodity_name: this.el('price_commodity').value.trim(),
            category_id: Number(this.el('price_category').value),
            market_region: this.el('price_region').value,
            unit: this.el('price_unit').value,
            wholesale_min_price: Number(this.el('price_min').value),
            wholesale_avg_price: Number(this.el('price_avg').value),
            wholesale_max_price: Number(this.el('price_max').value),
        };
        try {
            if (id) await API.put(`/admin/reference-prices/${id}`, body);
            else await API.post('/admin/reference-prices', body);
            this.closePriceModal();
            await Promise.all([this.loadPrices(), this.loadMetrics()]);
        } catch (err) {
            const a = this.el('priceAlert');
            a.textContent = err.message;
            a.style.display = 'block';
        }
    },

    async deletePrice(id) {
        if (!confirm(this.T('admin.confirm_delete', 'Delete this reference price?'))) return;
        try {
            await API.delete(`/admin/reference-prices/${id}`);
            await this.loadPrices();
        } catch (err) {
            this.showError(err.message);
        }
    },

    renderAll() {
        this.renderKpis();
        this.renderOverview();
        this.renderDealFilter();
        this.renderDeals();
        this.renderPayments();
        this.renderUsers();
        this.renderPrices();
    },
};

document.addEventListener('DOMContentLoaded', async () => {
    const user = await Auth.requireAuth('admin');
    if (!user) return;
    Admin.el('adminName').textContent = user.full_name;
    Admin.el('logoutBtn').addEventListener('click', () => Auth.logout());

    // Tabs (same behaviour as the seller dashboard)
    document.querySelectorAll('.tab-btn').forEach(btn => {
        btn.addEventListener('click', () => {
            document.querySelectorAll('.tab-btn').forEach(b => b.classList.remove('active'));
            document.querySelectorAll('.tab-pane').forEach(p => p.classList.remove('active'));
            btn.classList.add('active');
            Admin.el(btn.dataset.tab).classList.add('active');
        });
    });

    Admin.renderDealFilter();
    Admin.el('dealStatusFilter').addEventListener('change', () => Admin.loadDeals().catch(e => Admin.showError(e.message)));
    Admin.el('userRoleFilter').addEventListener('change', () => Admin.loadUsers().catch(e => Admin.showError(e.message)));
    let searchTimer;
    Admin.el('userSearch').addEventListener('input', () => {
        clearTimeout(searchTimer);
        searchTimer = setTimeout(() => Admin.loadUsers().catch(e => Admin.showError(e.message)), 300);
    });

    Admin.el('addPriceBtn').addEventListener('click', () => Admin.openPriceModal());
    Admin.el('pricesRoot').addEventListener('click', (e) => {
        const edit = e.target.closest('[data-edit]');
        const del = e.target.closest('[data-delete]');
        if (edit) Admin.openPriceModal(Admin.prices.find(p => p.id === Number(edit.dataset.edit)));
        if (del) Admin.deletePrice(del.dataset.delete);
    });
    Admin.el('priceForm').addEventListener('submit', (e) => { e.preventDefault(); Admin.savePrice(); });
    Admin.el('priceModal').addEventListener('click', (e) => {
        if (e.target === Admin.el('priceModal') || e.target.closest('[data-close]')) Admin.closePriceModal();
    });

    window.addEventListener('languageChanged', () => Admin.renderAll());

    try {
        const cats = await API.get('/categories');
        Admin.categories = cats.categories || [];
        Admin.el('price_category').innerHTML = Admin.categories
            .map(c => `<option value="${c.id}">${Admin.esc(c.name)}</option>`).join('');
        await Promise.all([Admin.loadMetrics(), Admin.loadDeals(), Admin.loadPayments(), Admin.loadUsers(), Admin.loadPrices()]);
    } catch (err) {
        Admin.showError(err.message);
    }
});
