// Unit tests for the shared Assignment 2 platform code (error handling, date rules,
// health check). Database calls are stubbed with Sinon, so no MongoDB connection is needed.
const chai = require('chai');
const chaiHttp = require('chai-http');
const sinon = require('sinon');
const mongoose = require('mongoose');
const jwt = require('jsonwebtoken');
const { EventEmitter } = require('events');

process.env.JWT_SECRET = process.env.JWT_SECRET || 'unit-test-secret';

const User = require('../models/User');
const Plan = require('../models/Plan');
const { notFound, errorHandler } = require('../middleware/errorHandler');
const { AppError } = require('../errors/AppError');
const { validateRegister, validatePlan, validateMembershipRequest, addMonths } = require('../utils/validation');
const {
  daysFromToday, calendarDate, gymToday, startOfGymDay, startOfGymMonth,
} = require('../utils/dates');
const { getHealth } = require('../controllers/healthController');
const { InstanceInfo, Ec2MetadataAdapter, LocalHostAdapter, instanceInfo } = require('../services/instance/InstanceInfo');
const app = require('../server');

chai.use(chaiHttp);
const { expect } = chai;
const id = () => new mongoose.Types.ObjectId();
const mockRes = () => ({ status: sinon.stub().returnsThis(), json: sinon.spy() });
const tokenFor = (user) => jwt.sign({ id: String(user._id), role: user.role }, process.env.JWT_SECRET);
const stubLoggedInUser = (user) => sinon.stub(User, 'findById').returns({ select: sinon.stub().resolves(user) });

afterEach(() => sinon.restore());

describe('FR-08 Validation boundaries (equivalence classes and boundary values)', () => {
  const now = new Date('2026-12-01T09:00:00+10:00'); // 1 December in Brisbane
  const p = String(id());

  it('accepts valid registration details and lists every problem with invalid ones', () => {
    expect(validateRegister({ name: 'Ana', email: 'a@x.com', password: '12345678' })).to.deep.equal([]);
    expect(validateRegister({ name: ' ', email: 'a@x', password: '1234567' })).to.have.length(3);
  });

  it('checks only the sent fields when a plan is updated, and limits name and description length', () => {
    expect(validatePlan({ price: 0 }, true)).to.deep.equal([]);
    expect(validatePlan({ isActive: 'yes' }, true)).to.deep.equal(['isActive must be true or false']);
    expect(validatePlan({ name: 'x'.repeat(61), durationMonths: 1, price: 1 })).to.have.length(1);
    expect(validatePlan({ name: 'Plan', description: 'x'.repeat(301), durationMonths: 1, price: 1 })).to.have.length(1);
  });

  it('accepts plan durations of 1 and 24 months but not 0, 25 or 1.5', () => {
    [1, 24].forEach((d) => expect(validatePlan({ name: 'P', durationMonths: d, price: 1 })).to.deep.equal([]));
    [0, 25, 1.5].forEach((d) => expect(validatePlan({ name: 'P', durationMonths: d, price: 1 })).to.have.length(1));
  });

  it('accepts a start date of today and of exactly 60 days ahead', () => {
    expect(validateMembershipRequest({ planId: p, startDate: '2026-12-01' }, now)).to.deep.equal([]);
    expect(validateMembershipRequest({ planId: p, startDate: '2027-01-30' }, now)).to.deep.equal([]);
  });

  it('refuses yesterday, 61 days ahead and impossible dates', () => {
    expect(validateMembershipRequest({ planId: p, startDate: '2026-11-30' }, now)).to.include('Start date cannot be in the past');
    expect(validateMembershipRequest({ planId: p, startDate: '2027-01-31' }, now)).to.include('Start date must be within the next 60 days');
    expect(validateMembershipRequest({ planId: p, startDate: '2026-02-30' }, now)).to.include('Start date is not a valid date');
    expect(validateMembershipRequest({}, now)).to.have.length(2);
  });

  it('refuses a plan id that is not a valid database id', () => {
    expect(validateMembershipRequest({ planId: 'abc', startDate: '2026-12-01' }, now)).to.deep.equal(['The chosen plan is not valid']);
  });

  it('uses the gym time zone for "today", not the server time zone', () => {
    const earlyMorningBrisbane = new Date('2026-12-01T06:30:00+10:00'); // still 30 November in UTC
    expect(calendarDate(earlyMorningBrisbane)).to.equal('2026-12-01');
    expect(daysFromToday('2026-12-01', earlyMorningBrisbane)).to.equal(0);
    expect(gymToday(earlyMorningBrisbane).toISOString()).to.equal('2026-12-01T00:00:00.000Z');
  });

  it('finds the start of the day and month in the gym time zone', () => {
    const moment = new Date('2026-12-15T06:30:00+10:00');
    expect(startOfGymDay(moment).toISOString()).to.equal('2026-12-14T14:00:00.000Z'); // midnight in Brisbane
    expect(startOfGymMonth(moment).toISOString()).to.equal('2026-11-30T14:00:00.000Z');
    expect(startOfGymDay(new Date('2026-12-15T06:30:00Z'), 'UTC').toISOString()).to.equal('2026-12-15T00:00:00.000Z');
  });

  it('keeps the end date inside the month: 31 January + 1 month = 28 February', () => {
    expect(addMonths('2027-01-31', 1).toISOString().slice(0, 10)).to.equal('2027-02-28');
    expect(addMonths('2028-01-31', 1).toISOString().slice(0, 10)).to.equal('2028-02-29');
    expect(addMonths('2026-12-15', 12).toISOString().slice(0, 10)).to.equal('2027-12-15');
  });
});

describe('NFR-03 Health check and instance adapter (Adapter pattern)', () => {
  const fakeImds = (answers) => (options, onResponse) => {
    const req = new EventEmitter();
    req.end = () => {
      const res = new EventEmitter();
      res.statusCode = answers[options.path] ? 200 : 404;
      onResponse(res);
      res.emit('data', answers[options.path] || '');
      res.emit('end');
    };
    req.destroy = (err) => req.emit('error', err);
    return req;
  };

  it('reads the instance ID and Availability Zone through the IMDSv2 token flow', async () => {
    const adapter = new Ec2MetadataAdapter({
      request: fakeImds({
        '/latest/api/token': 'token-123',
        '/latest/meta-data/instance-id': 'i-0abc123',
        '/latest/meta-data/placement/availability-zone': 'ap-southeast-2a',
      }),
    });
    const info = await adapter.getInfo();
    expect(info).to.include({ instanceId: 'i-0abc123', availabilityZone: 'ap-southeast-2a', source: 'ec2-metadata' });
  });

  it('falls back to the local adapter off EC2 and remembers the answer', async () => {
    const failing = { getInfo: sinon.stub().rejects(new Error('no IMDS')) };
    const local = new LocalHostAdapter();
    const spy = sinon.spy(local, 'getInfo');
    const info = new InstanceInfo([failing, local]);
    expect((await info.get()).source).to.equal('local');
    await info.get();
    expect(spy.calledOnce).to.be.true;
  });

  it('returns status ok with the instance details', async () => {
    sinon.stub(instanceInfo, 'get').resolves({ instanceId: 'i-0abc123', availabilityZone: 'ap-southeast-2a' });
    const res = mockRes();
    await getHealth({}, res);
    expect(res.json.firstCall.args[0]).to.include({ status: 'ok' });
    expect(res.json.firstCall.args[0].instance.instanceId).to.equal('i-0abc123');
  });
});

describe('NFR-01 Error handling (errorHandler middleware)', () => {
  it('keeps the status code and message of an expected AppError', () => {
    const res = mockRes();
    errorHandler(new AppError('Plan is full', 409, 'PLAN_FULL'), {}, res, () => {});
    expect(res.status.calledWith(409)).to.be.true;
    expect(res.json.firstCall.args[0]).to.deep.equal({ message: 'Plan is full', code: 'PLAN_FULL' });
  });

  it('hides the details of an unexpected error behind a plain 500', () => {
    const res = mockRes();
    sinon.stub(console, 'error');
    errorHandler(new Error('connection string mongodb://secret@host'), {}, res, () => {});
    expect(res.status.calledWith(500)).to.be.true;
    expect(JSON.stringify(res.json.firstCall.args[0])).to.not.include('secret');
  });

  it('answers an unknown API route with JSON 404', () => {
    const res = mockRes();
    notFound({ method: 'GET', originalUrl: '/api/nothing' }, res);
    expect(res.status.calledWith(404)).to.be.true;
  });
});

describe('FR-02 Route wiring (HTTP requests to the Express app)', () => {
  it('GET /api/health answers 200 without logging in', async () => {
    sinon.stub(instanceInfo, 'get').resolves({ instanceId: 'local' });
    const res = await chai.request(app).get('/api/health');
    expect(res).to.have.status(200);
    expect(res.body.status).to.equal('ok');
  });

  it('refuses an admin route without a token (401) and for a member (403)', async () => {
    const member = { _id: id(), role: 'member' };
    stubLoggedInUser(member);
    const anonymous = await chai.request(app).post('/api/plans').send({});
    const asMember = await chai.request(app).post('/api/plans').set('Authorization', `Bearer ${tokenFor(member)}`).send({});
    expect(anonymous).to.have.status(401);
    expect(asMember).to.have.status(403);
  });

  it('answers an :id that is not a valid database id with 400 before any database call', async () => {
    const admin = { _id: id(), role: 'admin' };
    stubLoggedInUser(admin);
    const findById = sinon.stub(Plan, 'findById');
    const res = await chai.request(app).delete('/api/plans/not-an-id').set('Authorization', `Bearer ${tokenFor(admin)}`);
    expect(res).to.have.status(400);
    expect(res.body.code).to.equal('INVALID_ID');
    expect(findById.called).to.be.false;
  });

  it('answers malformed JSON with a JSON 400 and unknown routes with a JSON 404', async () => {
    const badJson = await chai.request(app).post('/api/auth/login').set('Content-Type', 'application/json').send('{"email":');
    const unknown = await chai.request(app).get('/api/does-not-exist');
    expect(badJson).to.have.status(400);
    expect(badJson.body.code).to.equal('BAD_JSON');
    expect(unknown).to.have.status(404);
    expect(unknown.body.code).to.equal('NO_ROUTE');
  });
});
