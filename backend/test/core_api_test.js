// Unit tests for the shared Assignment 2 platform code (error handling, date rules,
// health check). Database calls are stubbed with Sinon, so no MongoDB connection is needed.
const chai = require('chai');
const chaiHttp = require('chai-http');
const sinon = require('sinon');
const mongoose = require('mongoose');
const jwt = require('jsonwebtoken');

process.env.JWT_SECRET = process.env.JWT_SECRET || 'unit-test-secret';

const User = require('../models/User');
const Plan = require('../models/Plan');
const { notFound, errorHandler } = require('../middleware/errorHandler');
const { AppError } = require('../errors/AppError');
const app = require('../server');

chai.use(chaiHttp);
const { expect } = chai;
const id = () => new mongoose.Types.ObjectId();
const mockRes = () => ({ status: sinon.stub().returnsThis(), json: sinon.spy() });
const tokenFor = (user) => jwt.sign({ id: String(user._id), role: user.role }, process.env.JWT_SECRET);
const stubLoggedInUser = (user) => sinon.stub(User, 'findById').returns({ select: sinon.stub().resolves(user) });

afterEach(() => sinon.restore());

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
