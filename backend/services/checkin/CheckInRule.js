const User = require('../../models/User');
const Membership = require('../../models/Membership');
const CheckIn = require('../../models/CheckIn');
const { AppError } = require('../../errors/AppError');
const { calendarDate, gymToday } = require('../../utils/dates');

// A check-in that the rules refuse. Each refusal has its own HTTP status and
// code, so the front desk can show the member exactly why (FR-12, NFR-08).
class CheckInError extends AppError {}

// Chain of Responsibility: each rule checks one thing. If it passes, it hands
// the check-in on to the next rule; if it fails, it throws and the chain stops,
// so later rules (and the database) are never asked. A new rule is a new
// subclass added to the chain, without changing the other rules.
class CheckInRule {
  #next = null;

  // Sets the rule that runs after this one and returns it, so rules can be chained:
  // first.linkWith(second).linkWith(third)
  linkWith(nextRule) {
    this.#next = nextRule;
    return nextRule;
  }

  // Runs this rule, then the rest of the chain. ctx carries what the rules find.
  async handle(ctx) {
    await this.check(ctx);
    return this.#next ? this.#next.handle(ctx) : ctx;
  }

  // Each subclass overrides this (abstraction: the base class never checks anything itself).
  // eslint-disable-next-line class-methods-use-this, no-unused-vars
  async check(ctx) {
    throw new Error(`${this.constructor.name} must override check()`);
  }
}

// 1. The email must belong to a member (an admin's email is not a member).
class MemberExistsRule extends CheckInRule {
  async check(ctx) {
    const member = await User.findOne({ email: ctx.email, role: 'member' }).select('name email role');
    if (!member) throw new CheckInError(`No member found with the email ${ctx.email}`, 404, 'MEMBER_NOT_FOUND');
    ctx.member = member;
  }
}

// True when the membership lets the member in today: approved (active), already
// started, and not yet at its end date. A membership expires at the gym's
// midnight on its end date (FR-09), so it no longer admits on that day.
const isActiveToday = (membership, now = new Date()) => {
  const today = gymToday(now).getTime();
  return membership.status === 'active'
    && new Date(membership.startDate).getTime() <= today
    && !!membership.endDate && new Date(membership.endDate).getTime() > today;
};

// 2. The member needs a membership that is active today (Brisbane calendar day).
class ActiveMembershipRule extends CheckInRule {
  async check(ctx) {
    const memberships = await Membership.find({ member: ctx.member._id, status: 'active' }).populate('plan', 'name');
    const current = memberships.find((m) => isActiveToday(m, ctx.now));
    if (!current) {
      throw new CheckInError(`${ctx.member.name} has no membership that is active today`, 403, 'NO_ACTIVE_MEMBERSHIP');
    }
    ctx.membership = current;
  }
}

// 3. NFR-08: one check-in per member per gym day.
class OncePerDayRule extends CheckInRule {
  async check(ctx) {
    ctx.gymDay = calendarDate(ctx.now);
    const already = await CheckIn.findOne({ member: ctx.member._id, gymDay: ctx.gymDay });
    if (already) throw new CheckInError(`${ctx.member.name} is already checked in today`, 409, 'ALREADY_CHECKED_IN');
  }
}

module.exports = {
  CheckInError, CheckInRule, MemberExistsRule, ActiveMembershipRule, OncePerDayRule, isActiveToday,
};
