# MATIRA — Direct B2B Agricultural Marketplace
**CSE 3200 Software Development Project II**

Connecting Farmers and Cooperatives directly with Local Business Buyers.

---

## 🏗️ Architecture Overview

* **Frontend:** Vanilla HTML5, CSS3, JavaScript (Fetch API + LocalStorage JWT handling)
* **Backend:** Node.js + Express.js (Modular MVC architecture)
* **Database:** Single MySQL database (`matira_db`) with relational integrity

---

## 👥 Module Distribution

* **Developer 1 (Person 1):** Authentication + Seller + Product Management
* **Developer 2 (Person 2):** Buyer + Marketplace
* **Developer 3 (Person 3):** Deal Management + AI Reference-Price Advisory

---

## 🚀 Setup and Run Instructions

### 1. Prerequisites
* Node.js (v18+)
* MySQL / XAMPP running on port `3306`

### 2. Install Dependencies
```bash
npm install
```

### 3. Database Setup
Ensure MySQL is running and import the schema and seed data:
```bash
mysql -u root < database/schema.sql
mysql -u root < database/seed.sql
```

### 4. Configure Environment
Verify `.env` has appropriate configuration:
```env
PORT=5000
DB_HOST=localhost
DB_USER=root
DB_PASSWORD=
DB_NAME=matira_db
DB_PORT=3306
JWT_SECRET=matira_secret_jwt_key_2026_cse3200
```

### 5. Start the Server
```bash
npm start
```
* **Landing Page:** `http://localhost:5000/pages/index.html`
* **Marketplace (public):** `http://localhost:5000/pages/marketplace.html`
* **Product Details:** `http://localhost:5000/pages/product-details.html?id=<productId>`
* **Register:** `http://localhost:5000/pages/register.html`
* **Login:** `http://localhost:5000/pages/login.html`
* **Seller Dashboard:** `http://localhost:5000/pages/seller-dashboard.html`
* **Buyer Dashboard:** `http://localhost:5000/pages/buyer-dashboard.html`
* **Deal Details:** `http://localhost:5000/pages/deal-details.html?id=<dealId>`
* **Payment (buyer):** `http://localhost:5000/pages/payment.html?deal=<dealId>`
* **USSD Simulator:** `http://localhost:5000/pages/ussd-simulator.html`
* **Admin Dashboard:** `http://localhost:5000/pages/admin-dashboard.html`

---

## 🧩 Step 5 — Payment, USSD & Admin (integration features)

### Upgrading an existing database
If your database was created earlier, run the migrations you have not run yet, in order:
```bash
mysql -u root < database/migrations/001_step5_ussd_sessions.sql
mysql -u root < database/migrations/002_integration_prep.sql
```
(A fresh install from `schema.sql` + `seed.sql` already includes them.)

### Create an admin account
Admins cannot register through the website. Create one from the terminal:
```bash
npm run create-admin -- --phone 01700000000 --password "YourStrongPass" --name "MATIRA Admin"
```
Then sign in normally; admins are sent to the Admin Dashboard.

### Payment simulation
No real money moves. Deal flow with payment:

```
agreed → payment_pending → paid → in_transit → completed
            (buyer pays)   (PIN ok)  (seller ships) (buyer confirms → money released to seller)
```
* **bKash / Nagad / Bank transfer:** the buyer confirms with any 4–5 digit PIN and the money is *held in escrow*. PIN `0000` simulates a declined payment.
* **Cash on delivery:** no PIN; the seller can ship straight from `payment_pending`.
* Cancelling a paid deal refunds the escrow.

| Method | Endpoint | Who |
|---|---|---|
| POST | `/api/payments/initiate` `{ deal_id, payment_method }` | Buyer of the deal |
| POST | `/api/payments/:id/confirm` `{ pin }` | Buyer who started it |
| GET | `/api/payments/deal/:dealId` | Buyer, seller, admin |
| GET | `/api/payments/my` | Any signed-in user |

### USSD simulator (`*123#`)
Farmers without a smartphone can check market prices, see their products, answer purchase requests (with the AI price advice) and see deals, in English or বাংলা.
`POST /api/ussd` accepts `{ sessionId, phoneNumber, text }` like a real USSD gateway and replies with `CON …` / `END …`.
The simulator trusts the phone number it is given, so it is for demos only.

### Admin (all routes need the admin role)
| Method | Endpoint |
|---|---|
| GET | `/api/admin/metrics` |
| GET | `/api/admin/users?role=&search=` |
| GET | `/api/admin/deals?status=` |
| GET | `/api/admin/transactions` |
| POST / PUT / DELETE | `/api/admin/reference-prices[/:id]` |

### How a request becomes a deal
There is one place in the code that does this: `backend/services/dealService.js`.
The seller's **Accept** button, USSD accept and `POST /api/deals` all use it:
* the request becomes `converted` and the deal is created (`agreed`, or `negotiating` if the seller changed quantity/price)
* the quantity is taken out of the product's stock (`sold_out` at 0), and a cancelled deal puts it back
* any AI price assessment of the request is linked to the deal

### Tests
With the server running:
* `npm run test:step5`
* `npm run test:integration`
* `node test_dev1_full.js`
* `node test_dev1_improvements.js`
* `node test_dev3_ai.js` (unit tests — no server required)
