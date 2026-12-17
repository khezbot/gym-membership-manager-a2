// WP4 tests: FR-12 front-desk check-in (GMA-27), NFR-08 one check-in a day (GMA-28)
const chai = require('chai');
const sinon = require('sinon');
const mongoose = require('mongoose');
const User = require('../models/User');
const Membership = require('../models/Membership');
const CheckIn = require('../models/CheckIn');
const {
  CheckInError, CheckInRule, MemberExistsRule, ActiveMembershipRule, OncePerDayRule, isActiveToday,
} = require('../services/checkin/CheckInRule');
const { CheckInService } = require('../services/checkin/CheckInService');
const { CheckInSummaryFacade } = require('../services/checkin/CheckInSummaryFacade');
const {
  checkInMember, getTodaysCheckIns, getMyCheckIns, getCheckInSummary,
} = require('../controllers/checkinController');
const { errorHandler } = require('../middleware/errorHandler');

const { expect } = chai;
const id = () => new mongoose.Types.ObjectId();
const mockRes = () => ({ status: sinon.stub().returnsThis(), json: sinon.spy() });

// 10 am on Thursday 17 December 2026 in Brisbane (00:00 UTC)
const NOW = new Date('2026-12-17T10:00:00+10:00');
const day = (ymd) => new Date(`${ymd}T00:00:00Z`); // how membership dates are stored

const ALEX = { _id: id(), name: 'Alex Active', email: 'alex@demo.gym', role: 'member' };
const membership = (over = {}) => ({
  _id: id(), status: 'active', startDate: day('2026-12-07'), endDate: day('2027-01-06'), plan: { name: 'Monthly Standard' }, ...over,
});

// Stubs the three database reads the rules make and the save at the end.
const stubDb = ({ member = ALEX, memberships = [membership()], already = null } = {}) => {
  const db = {
    findUser: sinon.stub(User, 'findOne').returns({ select: sinon.stub().resolves(member) }),
    findMemberships: sinon.stub(Membership, 'find').returns({ populate: sinon.stub().resolves(memberships) }),
    findCheckIn: sinon.stub(CheckIn, 'findOne').resolves(already),
    create: sinon.stub(CheckIn, 'create').callsFake(async (doc) => ({ _id: id(), createdAt: NOW, ...doc })),
  };
  return db;
};

// Runs a check-in and returns the CheckInError's status and code (or 'no error').
const refusal = async (promise) => {
  try {
    await promise;
    return 'no error';
  } catch (e) {
    return e instanceof CheckInError ? `${e.statusCode} ${e.code}` : e.message;
  }
};

afterEach(() => sinon.restore());

describe('FR-12 Check-in rules (GMA-27, GMA-30)', () => {
  it('admits a member whose membership is active today and saves the visit', async () => {
    const db = stubDb();
    const staffId = id();
    const result = await new CheckInService().checkIn(' Alex@Demo.gym ', staffId, NOW);
    expect(db.findUser.firstCall.args[0]).to.deep.equal({ email: 'alex@demo.gym', role: 'member' });
    expect(db.create.calledOnce).to.equal(true);
    expect(db.create.firstCall.args[0]).to.include({ member: ALEX._id, checkedInBy: staffId, gymDay: '2026-12-17', planName: 'Monthly Standard' });
    expect(result.member.name).to.equal('Alex Active');
  });

  it('refuses an empty or invalid email (400) without touching the database', async () => {
    const db = stubDb();
    expect(await refusal(new CheckInService().checkIn('', id(), NOW))).to.equal('400 EMAIL_REQUIRED');
    expect(await refusal(new CheckInService().checkIn('alex', id(), NOW))).to.equal('400 EMAIL_REQUIRED');
    expect(db.findUser.called).to.equal(false);
    expect(db.create.called).to.equal(false);
  });

  it('refuses an email that belongs to no member, or to an admin (404), and saves nothing', async () => {
    const db = stubDb({ member: null });
    expect(await refusal(new CheckInService().checkIn('admin@gym.local', id(), NOW))).to.equal('404 MEMBER_NOT_FOUND');
    expect(db.findMemberships.called).to.equal(false); // the chain stopped at the first rule
    expect(db.create.called).to.equal(false);
  });

  it('refuses a member with no membership active today (403) and saves nothing', async () => {
    const db = stubDb({ memberships: [] });
    expect(await refusal(new CheckInService().checkIn('taylor@demo.gym', id(), NOW))).to.equal('403 NO_ACTIVE_MEMBERSHIP');
    expect(db.findCheckIn.called).to.equal(false);
    expect(db.create.called).to.equal(false);
  });

  it('refuses a membership that is pending, not started yet, ending today or past its end date (403)', async () => {
    for (const m of [
      membership({ status: 'pending' }),
      membership({ startDate: day('2026-12-18') }), // starts tomorrow
      membership({ endDate: day('2026-12-17') }), // ends today
      membership({ endDate: day('2026-12-07') }), // overdue, expiry check not run yet
    ]) {
      sinon.restore();
      stubDb({ memberships: [m] });
      expect(await refusal(new CheckInService().checkIn('alex@demo.gym', id(), NOW))).to.equal('403 NO_ACTIVE_MEMBERSHIP');
    }
  });

  it('admits on the first day and on the last day before the end date', () => {
    expect(isActiveToday(membership({ startDate: day('2026-12-17') }), NOW)).to.equal(true);
    expect(isActiveToday(membership({ endDate: day('2026-12-18') }), NOW)).to.equal(true);
    expect(isActiveToday(membership({ endDate: undefined }), NOW)).to.equal(false);
  });

  it('uses the Brisbane day: at 00:30 in Brisbane (still the day before in UTC) a membership ending that day no longer admits', () => {
    const m = membership({ endDate: day('2026-12-18') });
    expect(isActiveToday(m, new Date('2026-12-17T23:30:00+10:00'))).to.equal(true);
    expect(isActiveToday(m, new Date('2026-12-18T00:30:00+10:00'))).to.equal(false);
  });

  it('runs the rules as a chain, and a new rule is one new class (Chain of Responsibility)', async () => {
    class NoGuestsRule extends CheckInRule {
      async check(ctx) {
        if (ctx.email.endsWith('@guest.gym')) throw new CheckInError('Guests sign in at reception', 403, 'GUEST');
      }
    }
    const db = stubDb();
    const service = new CheckInService([new NoGuestsRule(), new MemberExistsRule(), new ActiveMembershipRule(), new OncePerDayRule()]);
    expect(await refusal(service.checkIn('pat@guest.gym', id(), NOW))).to.equal('403 GUEST');
    expect(db.findUser.called).to.equal(false);
    expect(await refusal(service.checkIn('alex@demo.gym', id(), NOW))).to.equal('no error');
  });

  it('needs every rule to override check() and the service to have at least one rule', async () => {
    class LazyRule extends CheckInRule {}
    expect(await refusal(new LazyRule().handle({}))).to.equal('LazyRule must override check()');
    expect(() => new CheckInService([])).to.throw('at least one rule');
  });
});

describe('NFR-08 One check-in per member per day (GMA-28, GMA-29)', () => {
  it('refuses a second check-in on the same Brisbane day (409) and saves nothing', async () => {
    const db = stubDb({ already: { _id: id() } });
    expect(await refusal(new CheckInService().checkIn('alex@demo.gym', id(), NOW))).to.equal('409 ALREADY_CHECKED_IN');
    expect(db.findCheckIn.firstCall.args[0]).to.deep.equal({ member: ALEX._id, gymDay: '2026-12-17' });
    expect(db.create.called).to.equal(false);
  });

  it('starts a new gym day at midnight in Brisbane, not in UTC', async () => {
    const db = stubDb();
    await new CheckInService().checkIn('alex@demo.gym', id(), new Date('2026-12-17T14:30:00Z')); // 00:30 on 18 Dec in Brisbane
    expect(db.create.firstCall.args[0].gymDay).to.equal('2026-12-18');
  });

  it('turns a duplicate from the unique index (two servers at once) into 409, not 500', async () => {
    const db = stubDb();
    db.create.rejects(Object.assign(new Error('E11000 duplicate key'), { code: 11000 }));
    expect(await refusal(new CheckInService().checkIn('alex@demo.gym', id(), NOW))).to.equal('409 ALREADY_CHECKED_IN');
  });

  it('passes on any other database error', async () => {
    const db = stubDb();
    db.create.rejects(new Error('connection lost'));
    expect(await refusal(new CheckInService().checkIn('alex@demo.gym', id(), NOW))).to.equal('connection lost');
  });

  it('has a unique database index on member and gym day', () => {
    const unique = CheckIn.schema.indexes().find(([fields]) => fields.member === 1 && fields.gymDay === 1);
    expect(unique[1].unique).to.equal(true);
  });
});

describe('FR-12 Check-in endpoints (GMA-31)', () => {
  it('POST /api/checkins answers 201 with the member and plan', async () => {
    stubDb();
    const staff = id();
    const res = mockRes();
    await checkInMember({ body: { email: 'alex@demo.gym' }, user: { id: staff } }, res, sinon.spy());
    expect(res.status.calledWith(201)).to.equal(true);
    const body = res.json.firstCall.args[0];
    expect(body.message).to.equal('Alex Active is checked in (Monthly Standard).');
    expect(body.checkIn.member).to.deep.equal({ _id: ALEX._id, name: 'Alex Active', email: 'alex@demo.gym' });
  });

  it('still checks a member in if their plan was removed, without a plan name', async () => {
    stubDb({ memberships: [membership({ plan: null })] });
    const res = mockRes();
    await checkInMember({ body: { email: 'alex@demo.gym' }, user: { id: id() } }, res, sinon.spy());
    expect(res.json.firstCall.args[0].message).to.equal('Alex Active is checked in.');
  });

  it('a refusal reaches the error handler as { message, code } with its status', async () => {
    stubDb({ memberships: [] });
    const next = sinon.spy();
    await checkInMember({ body: { email: 'alex@demo.gym' }, user: { id: id() } }, mockRes(), next);
    const res = mockRes();
    errorHandler(next.firstCall.args[0], {}, res, () => {});
    expect(res.status.calledWith(403)).to.equal(true);
    expect(res.json.firstCall.args[0]).to.deep.equal({ message: 'Alex Active has no membership that is active today', code: 'NO_ACTIVE_MEMBERSHIP' });
  });

  it("GET /api/checkins lists today's check-ins for staff, newest first", async () => {
    const sort = sinon.stub().resolves([{ _id: id(), gymDay: 'x', createdAt: NOW, planName: 'Monthly Standard', member: ALEX }]);
    const find = sinon.stub(CheckIn, 'find').returns({ populate: sinon.stub().returns({ sort }) });
    const res = mockRes();
    await getTodaysCheckIns({}, res, sinon.spy());
    expect(find.firstCall.args[0].gymDay).to.match(/^\d{4}-\d{2}-\d{2}$/);
    expect(sort.firstCall.args[0]).to.deep.equal({ createdAt: -1 });
    expect(res.json.firstCall.args[0].count).to.equal(1);
  });

  it('GET /api/checkins/mine shows only the member\'s own visits, newest first', async () => {
    const limit = sinon.stub().resolves([{ _id: id(), gymDay: '2026-12-17', createdAt: NOW, member: ALEX._id }]);
    const sort = sinon.stub().returns({ limit });
    const find = sinon.stub(CheckIn, 'find').returns({ sort });
    const res = mockRes();
    await getMyCheckIns({ user: { id: ALEX._id } }, res, sinon.spy());
    expect(find.firstCall.args[0]).to.deep.equal({ member: ALEX._id });
    expect(sort.firstCall.args[0]).to.deep.equal({ createdAt: -1 });
    expect(res.json.firstCall.args[0]).to.have.length(1);
  });

  it('passes database errors on the lists to the error handler', async () => {
    sinon.stub(CheckIn, 'find').throws(new Error('db down'));
    const next1 = sinon.spy();
    const next2 = sinon.spy();
    await getTodaysCheckIns({}, mockRes(), next1);
    await getMyCheckIns({ user: { id: id() } }, mockRes(), next2);
    expect(next1.firstCall.args[0].message).to.equal('db down');
    expect(next2.firstCall.args[0].message).to.equal('db down');
  });

  it('GET /api/checkins?date=YYYY-MM-DD filters check-ins for the requested gym day (GMA-37)', async () => {
    const sort = sinon.stub().resolves([{ _id: id(), gymDay: '2026-12-16', createdAt: NOW, planName: 'Monthly Standard', member: ALEX }]);
    const find = sinon.stub(CheckIn, 'find').returns({ populate: sinon.stub().returns({ sort }) });
    const res = mockRes();
    await getTodaysCheckIns({ query: { date: ' 2026-12-16 ' } }, res, sinon.spy());
    expect(find.firstCall.args[0]).to.deep.equal({ gymDay: '2026-12-16' });
    expect(res.json.firstCall.args[0]).to.include({ gymDay: '2026-12-16', count: 1 });
  });

  it("GET /api/checkins with a blank date parameter falls back to today's gym day (GMA-37)", async () => {
    const sort = sinon.stub().resolves([]);
    const find = sinon.stub(CheckIn, 'find').returns({ populate: sinon.stub().returns({ sort }) });
    const res = mockRes();
    await getTodaysCheckIns({ query: { date: '   ' } }, res, sinon.spy());
    expect(find.firstCall.args[0].gymDay).to.match(/^\d{4}-\d{2}-\d{2}$/);
    expect(res.json.firstCall.args[0].count).to.equal(0);
  });

  it('GET /api/checkins rejects malformed or impossible calendar dates with 400 INVALID_DATE (GMA-37)', async () => {
    const find = sinon.stub(CheckIn, 'find');
    for (const bad of ['16-12-2026', '2026-02-30']) {
      const next = sinon.spy();
      await getTodaysCheckIns({ query: { date: bad } }, mockRes(), next);
      const res = mockRes();
      errorHandler(next.firstCall.args[0], {}, res, () => {});
      expect(res.status.calledWith(400)).to.equal(true);
      expect(res.json.firstCall.args[0].code).to.equal('INVALID_DATE');
    }
    expect(find.called).to.equal(false);
  });
});

describe('GMA-40 Front-desk KPI summary (Facade pattern)', () => {
  it('aggregates daily check-ins, membership statuses, and attendance rate behind CheckInSummaryFacade', async () => {
    const checkInModel = { countDocuments: sinon.stub().resolves(2) };
    const membershipModel = {
      countDocuments: sinon.stub().callsFake(async ({ status }) => ({ active: 4, pending: 1, expired: 3 }[status])),
    };
    const facade = new CheckInSummaryFacade({ checkInModel, membershipModel });
    const summary = await facade.getSummary(NOW);
    expect(checkInModel.countDocuments.firstCall.args[0]).to.deep.equal({ gymDay: '2026-12-17' });
    expect(summary).to.deep.equal({
      gymDay: '2026-12-17',
      checkedInToday: 2,
      activeMemberships: 4,
      pendingRequests: 1,
      expiredMemberships: 3,
      attendanceRate: 50,
    });
  });

  it('returns 0% attendance rate when there are no active memberships', async () => {
    sinon.stub(CheckIn, 'countDocuments').resolves(0);
    sinon.stub(Membership, 'countDocuments').resolves(0);
    const summary = await new CheckInSummaryFacade().getSummary(NOW);
    expect(summary.attendanceRate).to.equal(0);
  });

  it('GET /api/checkins/summary returns the aggregated front-desk KPI snapshot', async () => {
    sinon.stub(CheckIn, 'countDocuments').resolves(1);
    sinon.stub(Membership, 'countDocuments').callsFake(async ({ status }) => ({ active: 3, pending: 2, expired: 1 }[status]));
    const res = mockRes();
    await getCheckInSummary({}, res, sinon.spy());
    expect(res.json.firstCall.args[0]).to.include({
      checkedInToday: 1,
      activeMemberships: 3,
      pendingRequests: 2,
      expiredMemberships: 1,
      attendanceRate: 33,
    });
    expect(res.json.firstCall.args[0].gymDay).to.match(/^\d{4}-\d{2}-\d{2}$/);
  });

  it('GET /api/checkins/summary forwards database errors to the error handler', async () => {
    sinon.stub(CheckIn, 'countDocuments').rejects(new Error('atlas timeout'));
    sinon.stub(Membership, 'countDocuments').resolves(0);
    const next = sinon.spy();
    await getCheckInSummary({}, mockRes(), next);
    expect(next.firstCall.args[0].message).to.equal('atlas timeout');
  });
});
