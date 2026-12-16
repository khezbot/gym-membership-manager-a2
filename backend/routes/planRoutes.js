const express = require('express');
const { getPlans, createPlan, updatePlan, deletePlan, getPriceTypes, getQuote } = require('../controllers/planController');
const { protect, authorize } = require('../middleware/authMiddleware');
const { validateId } = require('../middleware/validateId');

const router = express.Router();
router.param('id', validateId);

router.get('/', protect, getPlans);
router.get('/price-types', protect, getPriceTypes);
router.get('/:id/quote', protect, getQuote);
router.post('/', protect, authorize('admin'), createPlan);
router.put('/:id', protect, authorize('admin'), updatePlan);
router.delete('/:id', protect, authorize('admin'), deletePlan);

module.exports = router;
