const CheckIn = require('../../models/CheckIn');
const {
  CheckInError, MemberExistsRule, ActiveMembershipRule, OncePerDayRule,
} = require('./CheckInRule');

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// FR-12: the front desk's check-in. It builds the chain of rules once, runs it
// for each check-in, and saves the visit only when every rule has passed.
class CheckInService {
  #firstRule;

  // The rules run in the order given. Tests (or a future rule) can pass their own list.
  constructor(rules = [new MemberExistsRule(), new ActiveMembershipRule(), new OncePerDayRule()]) {
    if (!rules.length) throw new Error('CheckInService needs at least one rule');
    [this.#firstRule] = rules;
    rules.reduce((rule, nextRule) => rule.linkWith(nextRule));
  }

  async checkIn(email, staffId, now = new Date()) {
    const cleaned = String(email || '').trim().toLowerCase();
    if (!EMAIL.test(cleaned)) throw new CheckInError('Enter the member\'s email address', 400, 'EMAIL_REQUIRED');

    const ctx = await this.#firstRule.handle({ email: cleaned, now });
    try {
      const visit = await CheckIn.create({
        member: ctx.member._id,
        membership: ctx.membership._id,
        checkedInBy: staffId,
        gymDay: ctx.gymDay,
        planName: ctx.membership.plan ? ctx.membership.plan.name : undefined,
      });
      return { visit, member: ctx.member, membership: ctx.membership };
    } catch (error) {
      // NFR-08: two check-ins at the same moment (e.g. one on each server) pass the
      // rules together; the unique index refuses the second, which is the same 409.
      if (error && error.code === 11000) {
        throw new CheckInError(`${ctx.member.name} is already checked in today`, 409, 'ALREADY_CHECKED_IN');
      }
      throw error;
    }
  }
}

// One shared service for the app.
const checkInService = new CheckInService();

module.exports = { CheckInService, checkInService };
