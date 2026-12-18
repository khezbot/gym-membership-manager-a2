const CheckIn = require('../../models/CheckIn');
const Membership = require('../../models/Membership');
const { calendarDate } = require('../../utils/dates');

// Facade pattern (GMA-40): hides multi-collection queries across CheckIn and
// Membership behind one cohesive read-only front-desk operations snapshot.
class CheckInSummaryFacade {
  #checkInModel;

  #membershipModel;

  constructor({ checkInModel = CheckIn, membershipModel = Membership } = {}) {
    this.#checkInModel = checkInModel;
    this.#membershipModel = membershipModel;
  }

  async getSummary(now = new Date()) {
    const gymDay = calendarDate(now);
    const [checkedInToday, activeMemberships, pendingRequests, expiredMemberships] = await Promise.all([
      this.#checkInModel.countDocuments({ gymDay }),
      this.#membershipModel.countDocuments({ status: 'active' }),
      this.#membershipModel.countDocuments({ status: 'pending' }),
      this.#membershipModel.countDocuments({ status: 'expired' }),
    ]);
    const attendanceRate = activeMemberships > 0
      ? Math.round((checkedInToday / activeMemberships) * 100)
      : 0;

    return {
      gymDay,
      checkedInToday,
      activeMemberships,
      pendingRequests,
      expiredMemberships,
      attendanceRate,
    };
  }
}

const checkInSummaryFacade = new CheckInSummaryFacade();

module.exports = { CheckInSummaryFacade, checkInSummaryFacade };
