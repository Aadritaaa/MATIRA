/**
 * MATIRA — Buyer + Marketplace UI logic (Developer 2)
 * One file, three pages. Each page sets <body data-page="..."> :
 *   marketplace | product-details | buyer-dashboard
 * Needs: api.js, auth.js (and districts.js on marketplace/dashboard) loaded first.
 */
const Buyer = {
    esc(v) {
        return String(v ?? '').replace(/[&<>"']/g, c =>
            ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    },
    money(n) {
        return '৳' + Number(n || 0).toLocaleString('en-US', { maximumFractionDigits: 2 });
    },
    num(n) { return Number(n || 0).toLocaleString('en-US', { maximumFractionDigits: 2 }); },
    date(d) {
        if (!d) return '—';
        const x = new Date(d);
        return isNaN(x) ? '—' : x.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
    },
    label(s) { return String(s || '').replace(/_/g, ' '); },
    icon(cat) {
        const c = String(cat || '').toLowerCase();
        if (c.includes('veg')) return '🥔';
        if (c.includes('rice') || c.includes('grain')) return '🌾';
        if (c.includes('fruit')) return '🥭';
        if (c.includes('spice')) return '🧄';
        if (c.includes('lentil') || c.includes('pulse')) return '🫘';
        if (c.includes('meat') || c.includes('livestock')) return '🐐';
        if (c.includes('fish')) return '🐟';
        if (c.includes('egg') || c.includes('dairy')) return '🥛';
        if (c.includes('oil')) return '🌻';
        if (c.includes('jute')) return '🧵';
        if (c.includes('tea') || c.includes('honey')) return '🍯';
        return '🌱';
    },
    statusBadge(s) { return `<span class="req-status req-${this.esc(s)}">${this.esc(this.label(s))}</span>`; },

    /** Top-right navbar: login/register for guests, dashboard/logout for users */
    async renderNav() {
        const box = document.getElementById('navLinks');
        if (!box) return;
        const user = Auth.getUser();
        if (user && Auth.getToken()) {
            const home = await Auth.resolveHome(user.role);
            box.innerHTML = `
                <a href="/pages/marketplace.html">Marketplace</a>
                <span class="user-badge">${this.esc(user.full_name)} (${this.esc(user.role)})</span>
                <a href="${home}" class="btn btn-primary btn-sm">My Dashboard</a>
                <button onclick="Auth.logout()" class="btn btn-secondary btn-sm">Logout</button>`;
        } else {
            box.innerHTML = `
                <a href="/pages/marketplace.html">Marketplace</a>
                <a href="/pages/login.html" class="btn btn-secondary btn-sm">Sign In</a>
                <a href="/pages/register.html" class="btn btn-primary btn-sm">Register</a>`;
        }
    },

    showAlert(el, type, msg) {
        if (!el) return;
        el.className = `alert alert-${type}`;
        el.textContent = msg;
        el.style.display = 'block';
    },
    openModal(id) { document.getElementById(id).classList.add('active'); },
    closeModal(id) { document.getElementById(id).classList.remove('active'); }
};

/* =======================================================
   PAGE: MARKETPLACE
   ======================================================= */
const Marketplace = {
    page: 1,

    async init() {
        await Buyer.renderNav();
        if (typeof Districts !== 'undefined') Districts.populateDropdown('f_location', '', 'All districts');
        await this.loadCategories();
        ['f_search'].forEach(id => document.getElementById(id).addEventListener('keydown', e => {
            if (e.key === 'Enter') { this.page = 1; this.load(); }
        }));
        ['f_category', 'f_location', 'f_sort'].forEach(id =>
            document.getElementById(id).addEventListener('change', () => { this.page = 1; this.load(); }));
        document.getElementById('applyFilters').addEventListener('click', () => { this.page = 1; this.load(); });
        document.getElementById('clearFilters').addEventListener('click', () => {
            ['f_search', 'f_min', 'f_max'].forEach(id => document.getElementById(id).value = '');
            ['f_category', 'f_location'].forEach(id => document.getElementById(id).value = '');
            document.getElementById('f_sort').value = 'newest';
            this.page = 1; this.load();
        });
        await this.load();
    },

    async loadCategories() {
        try {
            const res = await API.get('/marketplace/categories');
            const sel = document.getElementById('f_category');
            res.categories.forEach(c => {
                const o = document.createElement('option');
                o.value = c.id;
                o.textContent = `${c.name} (${c.available_products})`;
                sel.appendChild(o);
            });
        } catch (e) { console.error(e); }
    },

    query() {
        const p = new URLSearchParams();
        const v = id => document.getElementById(id).value.trim();
        if (v('f_search')) p.set('search', v('f_search'));
        if (v('f_category')) p.set('category_id', v('f_category'));
        if (v('f_location')) p.set('location', v('f_location'));
        if (v('f_min')) p.set('min_price', v('f_min'));
        if (v('f_max')) p.set('max_price', v('f_max'));
        p.set('sort', v('f_sort') || 'newest');
        p.set('page', this.page);
        p.set('limit', 12);
        return p.toString();
    },

    async load() {
        const grid = document.getElementById('productGrid');
        grid.innerHTML = '<div class="empty-state">Loading products…</div>';
        try {
            const res = await API.get('/marketplace/products?' + this.query());
            document.getElementById('resultCount').textContent =
                `${res.pagination.total} product${res.pagination.total === 1 ? '' : 's'} found`;
            if (!res.products.length) {
                grid.innerHTML = `<div class="empty-state" style="grid-column:1/-1"><div class="icon">🔍</div>
                    <p>No products match your filters.</p></div>`;
            } else {
                grid.innerHTML = res.products.map(p => this.card(p)).join('');
            }
            this.pager(res.pagination);
        } catch (e) {
            grid.innerHTML = `<div class="alert alert-danger" style="grid-column:1/-1">${Buyer.esc(e.message)}</div>`;
        }
    },

    card(p) {
        const thumb = p.image_url
            ? `<img src="${Buyer.esc(p.image_url)}" alt="${Buyer.esc(p.title)}" onerror="this.parentNode.textContent='${Buyer.icon(p.category_name)}'">`
            : Buyer.icon(p.category_name);
        return `
        <div class="product-card">
            <div class="product-thumb">${thumb}</div>
            <div class="product-body">
                <span class="product-cat">${Buyer.esc(p.category_name)}</span>
                <div class="product-title">${Buyer.esc(p.title)}</div>
                <div class="product-price">${Buyer.money(p.price_per_unit)} <small>/ ${Buyer.esc(p.unit)}</small></div>
                <div class="product-meta">
                    <span>📦 ${Buyer.num(p.quantity)} ${Buyer.esc(p.unit)} available</span>
                    <span>🔖 Min order: ${Buyer.num(p.min_order_quantity)} ${Buyer.esc(p.min_order_unit || p.unit)}</span>
                    <span>📍 ${Buyer.esc(p.location)}</span>
                    <span>🧑‍🌾 ${Buyer.esc(p.seller_name)}</span>
                </div>
                <a class="btn btn-primary btn-sm btn-block" href="/pages/product-details.html?id=${p.id}">View Details</a>
            </div>
        </div>`;
    },

    pager(pg) {
        const box = document.getElementById('pagination');
        if (pg.total_pages <= 1) { box.innerHTML = ''; return; }
        box.innerHTML = `
            <button class="btn btn-secondary btn-sm" ${pg.page <= 1 ? 'disabled' : ''} id="prevPg">← Prev</button>
            <span>Page ${pg.page} of ${pg.total_pages}</span>
            <button class="btn btn-secondary btn-sm" ${pg.page >= pg.total_pages ? 'disabled' : ''} id="nextPg">Next →</button>`;
        const prev = document.getElementById('prevPg'), next = document.getElementById('nextPg');
        if (prev) prev.onclick = () => { this.page--; this.load(); window.scrollTo(0, 0); };
        if (next) next.onclick = () => { this.page++; this.load(); window.scrollTo(0, 0); };
    }
};

/* =======================================================
   PAGE: PRODUCT DETAILS (+ purchase request modal)
   ======================================================= */
const ProductDetails = {
    product: null,

    async init() {
        await Buyer.renderNav();
        const id = new URLSearchParams(location.search).get('id');
        const box = document.getElementById('detailsContent');
        if (!id) { box.innerHTML = '<div class="alert alert-danger">No product selected.</div>'; return; }
        try {
            const res = await API.get(`/marketplace/products/${encodeURIComponent(id)}`);
            this.product = res.product;
            this.render(res.product, res.seller);
        } catch (e) {
            box.innerHTML = `<div class="alert alert-danger">${Buyer.esc(e.message)}</div>`;
        }
    },

    render(p, s) {
        const hero = p.image_url
            ? `<img src="${Buyer.esc(p.image_url)}" alt="${Buyer.esc(p.title)}" onerror="this.parentNode.textContent='${Buyer.icon(p.category_name)}'">`
            : Buyer.icon(p.category_name);
        const forSale = p.status === 'available' && Number(p.quantity) > 0;
        document.title = `${p.title} — MATIRA`;
        document.getElementById('detailsContent').innerHTML = `
        <div class="details-layout">
            <div class="card">
                <div class="details-hero">${hero}</div>
                <span class="product-cat">${Buyer.esc(p.category_name)}</span>
                <h1 style="margin:4px 0 8px">${Buyer.esc(p.title)}</h1>
                <div class="product-price" style="font-size:1.7rem">${Buyer.money(p.price_per_unit)} <small>/ ${Buyer.esc(p.unit)}</small></div>
                <div class="spec-grid">
                    <div class="spec-item"><div class="k">Available</div><div class="v">${Buyer.num(p.quantity)} ${Buyer.esc(p.unit)}</div></div>
                    <div class="spec-item"><div class="k">Minimum order</div><div class="v">${Buyer.num(p.min_order_quantity)} ${Buyer.esc(p.min_order_unit || p.unit)}</div></div>
                    <div class="spec-item"><div class="k">Location</div><div class="v">${Buyer.esc(p.location)}</div></div>
                    <div class="spec-item"><div class="k">Harvest date</div><div class="v">${Buyer.date(p.harvest_date)}</div></div>
                    <div class="spec-item"><div class="k">Status</div><div class="v">${Buyer.statusBadge(forSale ? 'available' : p.status)}</div></div>
                </div>
                <h3>Description</h3>
                <p style="color:var(--text-muted)">${Buyer.esc(p.description || 'No description provided.')}</p>
            </div>

            <div>
                <div class="card seller-card">
                    <h3>🧑‍🌾 Seller</h3>
                    <div class="seller-row"><span>Name</span><strong>${Buyer.esc(s.full_name)}</strong></div>
                    <div class="seller-row"><span>District</span><strong>${Buyer.esc(s.district)}</strong></div>
                    <div class="seller-row"><span>Member since</span><strong>${Buyer.date(s.member_since)}</strong></div>
                    <div class="seller-row"><span>Active listings</span><strong>${s.active_listings}</strong></div>
                    <div class="seller-row"><span>Completed deals</span><strong>${s.completed_deals}</strong></div>
                </div>
                <div class="card" style="margin-top:16px" id="actionCard"></div>
            </div>
        </div>`;
        this.renderAction(forSale);
    },

    renderAction(forSale) {
        const card = document.getElementById('actionCard');
        const user = Auth.getUser();
        if (!forSale) {
            card.innerHTML = '<p>This product is no longer available.</p>';
        } else if (!user || !Auth.getToken()) {
            card.innerHTML = `<p style="margin-bottom:12px">Sign in as a buyer to send a purchase request.</p>
                <a class="btn btn-primary btn-block" href="/pages/login.html">Sign In</a>
                <a class="btn btn-secondary btn-block" style="margin-top:8px" href="/pages/register.html">Register as Buyer</a>`;
        } else if (user.role !== 'buyer') {
            card.innerHTML = '<p>Only <strong>buyer</strong> accounts can send purchase requests.</p>';
        } else {
            card.innerHTML = `<p style="margin-bottom:12px">Make an offer directly to the farmer.</p>
                <button class="btn btn-primary btn-block" id="openRequestBtn">📨 Send Purchase Request</button>`;
            document.getElementById('openRequestBtn').addEventListener('click', () => this.openModal());
        }
    },

    openModal() {
        const p = this.product;
        document.getElementById('rq_title').textContent = p.title;
        document.getElementById('rq_unit').textContent = p.unit;
        const qty = document.getElementById('rq_qty');
        qty.min = p.min_order_quantity; qty.max = p.quantity;
        qty.value = p.min_order_quantity;
        document.getElementById('rq_price').value = p.price_per_unit;
        document.getElementById('rq_hint').textContent =
            `Min ${Buyer.num(p.min_order_quantity)} ${p.min_order_unit || p.unit} · Max ${Buyer.num(p.quantity)} ${p.unit} · Listed at ${Buyer.money(p.price_per_unit)}/${p.unit}`;
        const dl = document.getElementById('rq_deadline');
        dl.min = new Date().toISOString().split('T')[0];
        const user = Auth.getUser();
        const loc = document.getElementById('rq_location');
        if (!loc.value && user && user.district) loc.value = user.district;
        document.getElementById('rq_alert').style.display = 'none';
        this.updateTotal();
        Buyer.openModal('requestModal');
    },

    updateTotal() {
        const q = parseFloat(document.getElementById('rq_qty').value) || 0;
        const pr = parseFloat(document.getElementById('rq_price').value) || 0;
        document.getElementById('rq_total').textContent = Buyer.money(q * pr);
    },

    async submit(e) {
        e.preventDefault();
        const alertEl = document.getElementById('rq_alert');
        const btn = document.getElementById('rq_submit');
        btn.disabled = true; btn.textContent = 'Sending…';
        try {
            const res = await API.post('/buyer/purchase-requests', {
                product_id: this.product.id,
                requested_quantity: document.getElementById('rq_qty').value,
                offered_price_per_unit: document.getElementById('rq_price').value,
                delivery_location: document.getElementById('rq_location').value,
                delivery_deadline: document.getElementById('rq_deadline').value || null,
                notes: document.getElementById('rq_notes').value
            });
            Buyer.showAlert(alertEl, 'success', res.message + ' Redirecting to your dashboard…');
            setTimeout(() => location.href = '/pages/buyer-dashboard.html', 1200);
        } catch (err) {
            Buyer.showAlert(alertEl, 'danger', err.message);
            btn.disabled = false; btn.textContent = 'Send Request';
        }
    }
};

/* =======================================================
   PAGE: BUYER DASHBOARD
   ======================================================= */
const BuyerDash = {
    requests: [],

    async init() {
        const user = await Auth.requireAuth('buyer');
        if (!user) return;
        document.getElementById('buyerName').textContent = user.full_name;
        document.getElementById('buyerDistrict').textContent = user.district || '—';
        document.getElementById('buyerPhone').textContent = user.phone || '—';
        document.getElementById('logoutBtn').addEventListener('click', () => Auth.logout());

        document.querySelectorAll('.tab-btn').forEach(btn => btn.addEventListener('click', () => {
            document.querySelectorAll('.tab-btn').forEach(b => b.classList.remove('active'));
            document.querySelectorAll('.tab-pane').forEach(p => p.classList.remove('active'));
            btn.classList.add('active');
            document.getElementById(btn.dataset.tab).classList.add('active');
        }));
        document.getElementById('reqStatusFilter').addEventListener('change', () => this.renderRequests());

        await Promise.all([this.loadMetrics(), this.loadRequests(), this.loadOrders(), this.loadHistory()]);
    },

    async loadMetrics() {
        try {
            const { metrics: m } = await API.get('/buyer/metrics');
            document.getElementById('kpiRequests').textContent = m.total_requests;
            document.getElementById('kpiOpen').textContent = m.open_requests;
            document.getElementById('kpiActive').textContent = m.active_orders;
            document.getElementById('kpiSpent').textContent = Buyer.money(m.total_spent);
        } catch (e) { console.error(e); }
    },

    /* ---- Requests ---- */
    async loadRequests() {
        try {
            const res = await API.get('/buyer/purchase-requests');
            this.requests = res.requests;
            document.getElementById('tabRequestsCount').textContent = res.requests.length;
            this.renderRequests();
        } catch (e) {
            document.getElementById('requestsContainer').innerHTML =
                `<div class="alert alert-danger">${Buyer.esc(e.message)}</div>`;
        }
    },

    renderRequests() {
        const f = document.getElementById('reqStatusFilter').value;
        const list = this.requests.filter(r => !f || r.status === f);
        const box = document.getElementById('requestsContainer');
        if (!list.length) {
            box.innerHTML = `<div class="empty-state"><div class="icon">📨</div>
                <p>No purchase requests yet.</p>
                <a href="/pages/marketplace.html" class="btn btn-primary btn-sm" style="margin-top:12px">Browse Marketplace</a></div>`;
            return;
        }
        box.innerHTML = `<div class="table-responsive"><table>
            <thead><tr><th>Product</th><th>Seller</th><th>Qty</th><th>My offer</th><th>Total</th><th>Status</th><th>Sent</th><th>Actions</th></tr></thead>
            <tbody>${list.map(r => `
            <tr>
                <td><strong>${Buyer.esc(r.product_title)}</strong></td>
                <td>${Buyer.esc(r.seller_name)}<br><small style="color:var(--text-muted)">${Buyer.esc(r.seller_district)}</small></td>
                <td>${Buyer.num(r.requested_quantity)} ${Buyer.esc(r.unit)}</td>
                <td>${Buyer.money(r.offered_price_per_unit)}/${Buyer.esc(r.unit)}</td>
                <td>${Buyer.money(r.total_price)}</td>
                <td>${Buyer.statusBadge(r.status)}</td>
                <td>${Buyer.date(r.created_at)}</td>
                <td><div class="row-actions">
                    <button class="btn btn-outline btn-sm" onclick="BuyerDash.showDetails(${r.id})">Details</button>
                    ${['pending', 'under_review', 'countered'].includes(r.status)
                        ? `<button class="btn btn-danger btn-sm" onclick="BuyerDash.cancel(${r.id})">Cancel</button>` : ''}
                    ${r.deal_id ? `<a class="btn btn-primary btn-sm" href="/pages/deal-details.html?id=${r.deal_id}">Open Deal</a>` : ''}
                </div></td>
            </tr>`).join('')}</tbody></table></div>`;
    },

    async cancel(id) {
        if (!confirm('Cancel this purchase request?')) return;
        try {
            await API.put(`/buyer/purchase-requests/${id}/cancel`, {});
            await Promise.all([this.loadRequests(), this.loadMetrics()]);
        } catch (e) { alert(e.message); }
    },

    async showDetails(id) {
        const body = document.getElementById('detailBody');
        body.innerHTML = 'Loading…';
        Buyer.openModal('detailModal');
        try {
            const { request: r } = await API.get(`/buyer/purchase-requests/${id}`);
            body.innerHTML = `
                <div class="spec-grid">
                    <div class="spec-item"><div class="k">Product</div><div class="v">${Buyer.esc(r.product_title)}</div></div>
                    <div class="spec-item"><div class="k">Status</div><div class="v">${Buyer.statusBadge(r.status)}</div></div>
                    <div class="spec-item"><div class="k">Quantity</div><div class="v">${Buyer.num(r.requested_quantity)} ${Buyer.esc(r.unit)}</div></div>
                    <div class="spec-item"><div class="k">My offer</div><div class="v">${Buyer.money(r.offered_price_per_unit)}/${Buyer.esc(r.unit)}</div></div>
                    <div class="spec-item"><div class="k">Listed price</div><div class="v">${Buyer.money(r.listed_price)}/${Buyer.esc(r.unit)}</div></div>
                    <div class="spec-item"><div class="k">Total</div><div class="v">${Buyer.money(r.total_price)}</div></div>
                    <div class="spec-item"><div class="k">Deliver to</div><div class="v">${Buyer.esc(r.delivery_location)}</div></div>
                    <div class="spec-item"><div class="k">Deadline</div><div class="v">${Buyer.date(r.delivery_deadline)}</div></div>
                </div>
                ${r.notes ? `<p><strong>Notes:</strong> ${Buyer.esc(r.notes)}</p>` : ''}
                <div id="advisoryBox" class="advisory-box">Loading price advisory…</div>
                ${r.deal_id ? `<p style="margin-top:12px"><a class="btn btn-primary btn-sm" href="/pages/deal-details.html?id=${r.deal_id}">Open Deal #${r.deal_id}</a></p>` : ''}`;
            this.loadAdvisory(id);
        } catch (e) {
            body.innerHTML = `<div class="alert alert-danger">${Buyer.esc(e.message)}</div>`;
        }
    },

    /** Read-only use of Developer 3's advisory API (advice only — you decide) */
    async loadAdvisory(id) {
        const box = document.getElementById('advisoryBox');
        try {
            const a = await API.get(`/assessment/request/${id}`);
            box.innerHTML = `<strong>📊 Price advisory: ${Buyer.esc(a.deal_rating)}</strong>
                Market reference ${Buyer.money(a.market_reference_price)} · variance ${Number(a.variance_percentage).toFixed(1)}%<br>
                <span style="color:var(--text-muted)">${Buyer.esc(a.recommendation_summary)}</span>
                <br><small style="color:var(--text-muted)">Advice only — the final decision is yours.</small>`;
        } catch (e) {
            box.innerHTML = '<span style="color:var(--text-muted)">No price advisory available for this product.</span>';
        }
    },

    /* ---- Active orders (deals, via Developer 3's GET /api/deals) ---- */
    async loadOrders() {
        const box = document.getElementById('ordersContainer');
        try {
            const res = await API.get('/deals');
            const mine = res.deals.filter(d => d.buyer_id === Auth.getUser().id &&
                !['completed', 'cancelled'].includes(d.status));
            document.getElementById('tabOrdersCount').textContent = mine.length;
            if (!mine.length) {
                box.innerHTML = '<div class="empty-state"><div class="icon">🚚</div><p>No active orders. When a seller accepts your request it appears here.</p></div>';
                return;
            }
            box.innerHTML = `<div class="table-responsive"><table>
                <thead><tr><th>Deal</th><th>Product</th><th>Seller</th><th>Qty</th><th>Total</th><th>Status</th><th></th></tr></thead>
                <tbody>${mine.map(d => `
                <tr>
                    <td>#${d.id}</td>
                    <td><strong>${Buyer.esc(d.product_title)}</strong></td>
                    <td>${Buyer.esc(d.seller_name)}</td>
                    <td>${Buyer.num(d.agreed_quantity)} ${Buyer.esc(d.unit)}</td>
                    <td>${Buyer.money(d.total_amount)}</td>
                    <td>${Buyer.statusBadge(d.status)}</td>
                    <td><a class="btn btn-primary btn-sm" href="/pages/deal-details.html?id=${d.id}">Open</a></td>
                </tr>`).join('')}</tbody></table></div>`;
        } catch (e) {
            box.innerHTML = `<div class="alert alert-danger">${Buyer.esc(e.message)}</div>`;
        }
    },

    /* ---- History ---- */
    async loadHistory() {
        const box = document.getElementById('historyContainer');
        try {
            const res = await API.get('/buyer/history');
            if (!res.history.length) {
                box.innerHTML = '<div class="empty-state"><div class="icon">📜</div><p>No completed purchases yet.</p></div>';
                return;
            }
            box.innerHTML = `
                <div class="total-preview">Completed orders: ${res.summary.completed_orders} · Total spent: ${Buyer.money(res.summary.total_spent)}</div>
                <div class="table-responsive"><table>
                <thead><tr><th>Deal</th><th>Product</th><th>Seller</th><th>Qty</th><th>Price</th><th>Total</th><th>Status</th><th>Date</th></tr></thead>
                <tbody>${res.history.map(h => `
                <tr>
                    <td><a href="/pages/deal-details.html?id=${h.deal_id}">#${h.deal_id}</a></td>
                    <td><strong>${Buyer.esc(h.product_title)}</strong></td>
                    <td>${Buyer.esc(h.seller_name)}</td>
                    <td>${Buyer.num(h.agreed_quantity)} ${Buyer.esc(h.unit)}</td>
                    <td>${Buyer.money(h.agreed_price_per_unit)}/${Buyer.esc(h.unit)}</td>
                    <td>${Buyer.money(h.total_amount)}</td>
                    <td>${Buyer.statusBadge(h.status)}</td>
                    <td>${Buyer.date(h.updated_at)}</td>
                </tr>`).join('')}</tbody></table></div>`;
        } catch (e) {
            box.innerHTML = `<div class="alert alert-danger">${Buyer.esc(e.message)}</div>`;
        }
    }
};

document.addEventListener('DOMContentLoaded', () => {
    const page = document.body.dataset.page;
    if (page === 'marketplace') Marketplace.init();
    else if (page === 'product-details') {
        ProductDetails.init();
        const f = document.getElementById('requestForm');
        if (f) {
            f.addEventListener('submit', e => ProductDetails.submit(e));
            ['rq_qty', 'rq_price'].forEach(id => document.getElementById(id).addEventListener('input', () => ProductDetails.updateTotal()));
        }
    } else if (page === 'buyer-dashboard') BuyerDash.init();
});
