const express = require('express');
const {
  checkInMember, getTodaysCheckIns, getMyCheckIns, getCheckInSummary,
} = require('../controllers/checkinController');
const { protect, authorize } = require('../middleware/authMiddleware');

const router = express.Router();

// Member
router.get('/mine', protect, authorize('member'), getMyCheckIns);

// Admin (front desk)
router.get('/summary', protect, authorize('admin'), getCheckInSummary);
router.post('/', protect, authorize('admin'), checkInMember);
router.get('/', protect, authorize('admin'), getTodaysCheckIns);

module.exports = router;
