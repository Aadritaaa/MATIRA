const express = require('express');
const router = express.Router();
const ctrl = require('../controllers/ussdController');

// Step 5: USSD simulator. No JWT: USSD users are identified by phone number.
router.post('/', ctrl.handle);

module.exports = router;
