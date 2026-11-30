const express = require('express');
const router = express.Router();
const { verifyToken } = require('../middleware/auth');
const ctrl = require('../controllers/paymentController');

// Step 5: payment simulation. Role checks (buyer of the deal etc.) are inside the controller.
router.use(verifyToken);

router.post('/initiate', ctrl.initiate);
router.post('/:id/confirm', ctrl.confirm);
router.get('/my', ctrl.myPayments);
router.get('/deal/:dealId', ctrl.getForDeal);

module.exports = router;
