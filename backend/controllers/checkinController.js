const CheckIn = require('../models/CheckIn');
const { AppError } = require('../errors/AppError');
const { checkInService } = require('../services/checkin/CheckInService');
const { checkInSummaryFacade } = require('../services/checkin/CheckInSummaryFacade');
const { calendarDate, toUtcDay } = require('../utils/dates');

const GYM_DAY = /^\d{4}-\d{2}-\d{2}$/;

// What the front desk and the member see for one visit.
const visitJson = (visit, member) => ({
  _id: visit._id,
  gymDay: visit.gymDay,
  checkedInAt: visit.createdAt,
  planName: visit.planName,
  member: member ? { _id: member._id, name: member.name, email: member.email } : visit.member,
});

// POST /api/checkins  (admin) body: { email }
// FR-12: checks the member in if every rule passes. A refusal (400, 403, 404,
// 409) is a CheckInError, which the error handler turns into { message, code }.
const checkInMember = async (req, res, next) => {
  try {
    const { visit, member } = await checkInService.checkIn(req.body.email, req.user.id);
    return res.status(201).json({
      message: `${member.name} is checked in${visit.planName ? ` (${visit.planName})` : ''}.`,
      checkIn: visitJson(visit, member),
    });
  } catch (error) {
    return next(error);
  }
};

// GET /api/checkins?date=YYYY-MM-DD  (admin) — check-ins for a gym day (today by default), newest first
const getTodaysCheckIns = async (req, res, next) => {
  try {
    const requested = String((req.query && req.query.date) || '').trim();
    if (requested && (!GYM_DAY.test(requested) || toUtcDay(requested) === null)) {
      throw new AppError('Date must be a valid YYYY-MM-DD calendar day', 400, 'INVALID_DATE');
    }
    const gymDay = requested || calendarDate();
    const visits = await CheckIn.find({ gymDay }).populate('member', 'name email').sort({ createdAt: -1 });
    return res.json({ gymDay, count: visits.length, checkIns: visits.map((v) => visitJson(v)) });
  } catch (error) {
    return next(error);
  }
};

// GET /api/checkins/mine  (member) — the member's own visits, newest first
const getMyCheckIns = async (req, res, next) => {
  try {
    const visits = await CheckIn.find({ member: req.user.id }).sort({ createdAt: -1 }).limit(100);
    return res.json(visits.map((v) => visitJson(v)));
  } catch (error) {
    return next(error);
  }
};

// GET /api/checkins/summary  (admin) — front-desk operations KPI snapshot (GMA-40)
const getCheckInSummary = async (req, res, next) => {
  try {
    const summary = await checkInSummaryFacade.getSummary();
    return res.json(summary);
  } catch (error) {
    return next(error);
  }
};

module.exports = { checkInMember, getTodaysCheckIns, getMyCheckIns, getCheckInSummary };
