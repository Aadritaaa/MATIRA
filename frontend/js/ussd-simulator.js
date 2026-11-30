/**
 * USSD simulator page (Step 5)
 * A phone with a keypad that talks to POST /api/ussd exactly like a USSD gateway:
 * it sends the whole input so far as "text", joined with "*".
 */
I18N_DICTIONARY.bn = Object.assign(I18N_DICTIONARY.bn || {}, {
    'ussd.page_title': 'ইউএসএসডি সিমুলেটর',
    'ussd.heading': 'যেকোনো ফোনে মাটিরা',
    'ussd.intro': 'স্মার্টফোন বা ইন্টারনেট ছাড়াই কৃষকরা *123# ডায়াল করে বাজারদর দেখতে ও ক্রেতার ক্রয় অনুরোধের উত্তর দিতে পারেন।',
    'ussd.phone_label': 'যে নম্বর থেকে ডায়াল হচ্ছে',
    'ussd.phone_hint': 'পণ্য ও অনুরোধ দেখতে একজন নিবন্ধিত কৃষকের ফোন নম্বর ব্যবহার করুন।',
    'ussd.how_title': 'কীভাবে ব্যবহার করবেন',
    'ussd.how_1': 'কীপ্যাডে *123# লিখে সবুজ বোতাম চাপুন।',
    'ussd.how_2': 'মেনুর নম্বর লিখে সবুজ বোতাম চেপে পাঠান।',
    'ussd.how_3': 'সেশন শেষ করতে লাল বোতাম চাপুন।',
    'ussd.sim_note': 'এটি প্রদর্শনের জন্য সিমুলেটর। আসল টেলিকম গেটওয়ে কলারের নম্বর যাচাই করে।',
    'ussd.need_phone': 'আগে ফোন নম্বর লিখুন।',
    'ussd.unknown_code': 'অজানা কোড। *123# ডায়াল করুন।',
    'ussd.network_error': 'সংযোগে সমস্যা। আবার চেষ্টা করুন।',
    'ussd.running': 'ইউএসএসডি কোড চলছে…',
});

const Ussd = {
    SERVICE_CODE: '*123#',
    sessionId: null,
    inputs: [],      // answers sent so far in this session
    buffer: '',      // what the user is typing now
    busy: false,

    T: (k, f) => (typeof i18n !== 'undefined' ? i18n.t(k, f) : f),
    el: (id) => document.getElementById(id),

    get active() { return !!this.sessionId; },

    // ---------- screen
    showIdle() {
        this.el('ussdIdle').hidden = false;
        this.el('ussdDialog').hidden = true;
        this.el('ussdDial').textContent = this.buffer;
    },

    showMessage(text, expectsReply) {
        this.el('ussdIdle').hidden = true;
        this.el('ussdDialog').hidden = false;
        this.el('ussdText').textContent = text;
        this.el('ussdReplyRow').hidden = !expectsReply;
        this.el('ussdReply').textContent = this.buffer;
        this.el('ussdDial').textContent = '';
    },

    refresh() {
        if (this.active) this.el('ussdReply').textContent = this.buffer;
        else this.el('ussdDial').textContent = this.buffer;
    },

    // ---------- keys
    press(key) {
        if (this.busy) return;
        if (this.closedMessage) { this.closedMessage = false; this.showIdle(); }
        if (this.buffer.length < 20) this.buffer += key;
        this.refresh();
    },

    del() {
        this.buffer = this.buffer.slice(0, -1);
        this.refresh();
    },

    end() {
        this.sessionId = null;
        this.inputs = [];
        this.buffer = '';
        this.closedMessage = false;
        this.showIdle();
    },

    async call() {
        if (this.busy) return;
        const phone = this.el('ussdPhone').value.trim();
        if (!this.active) {
            if (!this.buffer) return;
            if (!phone) return this.flash(this.T('ussd.need_phone', 'Enter a phone number first.'));
            if (this.buffer !== this.SERVICE_CODE) {
                return this.flash(this.T('ussd.unknown_code', 'Unknown code. Dial *123#'));
            }
            this.sessionId = 'sim-' + Date.now() + '-' + Math.random().toString(36).slice(2, 8);
            this.inputs = [];
        } else {
            if (!this.buffer) return;
            this.inputs.push(this.buffer);
        }
        this.buffer = '';
        await this.send(phone);
    },

    async send(phone) {
        this.busy = true;
        this.showMessage(this.T('ussd.running', 'Running USSD code…'), false);
        try {
            const res = await fetch('/api/ussd', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ sessionId: this.sessionId, phoneNumber: phone, text: this.inputs.join('*') }),
            });
            const reply = await res.text();
            const more = reply.startsWith('CON ');
            const body = reply.replace(/^(CON|END) /, '');
            if (more) {
                this.showMessage(body, true);
            } else {
                this.sessionId = null;
                this.inputs = [];
                this.closedMessage = true;
                this.showMessage(body, false);
            }
        } catch (err) {
            this.end();
            this.flash(this.T('ussd.network_error', 'Connection problem. Try again.'));
        } finally {
            this.busy = false;
        }
    },

    flash(msg) {
        this.buffer = '';
        this.closedMessage = true;
        this.showMessage(msg, false);
    },

    tickClock() {
        const now = new Date();
        this.el('ussdClock').textContent =
            now.getHours().toString().padStart(2, '0') + ':' + now.getMinutes().toString().padStart(2, '0');
    },
};

document.addEventListener('DOMContentLoaded', () => {
    // Prefill with the signed-in user's number, if any
    const user = typeof Auth !== 'undefined' ? Auth.getUser() : null;
    if (user && user.phone) Ussd.el('ussdPhone').value = user.phone;

    Ussd.tickClock();
    setInterval(() => Ussd.tickClock(), 30000);
    Ussd.showIdle();

    Ussd.el('ussdKeypad').addEventListener('click', (e) => {
        const btn = e.target.closest('button[data-key]');
        if (btn) Ussd.press(btn.dataset.key);
    });
    Ussd.el('ussdCall').addEventListener('click', () => Ussd.call());
    Ussd.el('ussdDel').addEventListener('click', () => Ussd.del());
    Ussd.el('ussdEnd').addEventListener('click', () => Ussd.end());

    // Physical keyboard support (except while typing the phone number)
    document.addEventListener('keydown', (e) => {
        if (e.target === Ussd.el('ussdPhone')) return;
        if (/^[0-9*#]$/.test(e.key)) Ussd.press(e.key);
        else if (e.key === 'Enter') Ussd.call();
        else if (e.key === 'Backspace') { e.preventDefault(); Ussd.del(); }
        else if (e.key === 'Escape') Ussd.end();
    });
});
