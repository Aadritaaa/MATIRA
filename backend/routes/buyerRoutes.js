/**
 * Developer 2 — /api/marketplace/* (public) and /api/buyer/* (buyers only)
 * Mounted once in server.js as:  app.use('/api', require('./routes/buyerRoutes'));
 */
const express = require('express');
const router = express.Router();
const buyerController = require('../controllers/buyerController');
const { verifyToken, requireRole } = require('../middleware/auth');

// ---------- Marketplace (public: anyone can browse) ----------
router.get('/marketplace/products', buyerController.browseProducts);
router.get('/marketplace/products/:id', buyerController.getMarketplaceProduct);
router.get('/marketplace/categories', buyerController.getCategories);

// ---------- Buyer (login + buyer role) ----------
const buyerOnly = [verifyToken, requireRole('buyer')];

router.post('/buyer/purchase-requests', buyerOnly, buyerController.createPurchaseRequest);
router.get('/buyer/purchase-requests', buyerOnly, buyerController.listPurchaseRequests);
router.get('/buyer/purchase-requests/:id', buyerOnly, buyerController.getPurchaseRequest);
router.put('/buyer/purchase-requests/:id/cancel', buyerOnly, buyerController.cancelPurchaseRequest);
router.get('/buyer/history', buyerOnly, buyerController.getBuyerHistory);
router.get('/buyer/metrics', buyerOnly, buyerController.getBuyerMetrics);

module.exports = router;
