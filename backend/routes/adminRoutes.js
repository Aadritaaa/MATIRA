const express = require('express');
const router = express.Router();
const { verifyToken, requireRole } = require('../middleware/auth');
const ctrl = require('../controllers/adminController');

// Step 5: basic admin / monitoring. Admin accounts are created with `npm run create-admin`.
router.use(verifyToken, requireRole('admin'));

router.get('/metrics', ctrl.getMetrics);
router.get('/users', ctrl.listUsers);
router.get('/deals', ctrl.listDeals);
router.get('/transactions', ctrl.listTransactions);

// Reads go through GET /api/assessment/reference-prices (Person 3)
router.post('/reference-prices', ctrl.createReferencePrice);
router.put('/reference-prices/:id', ctrl.updateReferencePrice);
router.delete('/reference-prices/:id', ctrl.deleteReferencePrice);

module.exports = router;
