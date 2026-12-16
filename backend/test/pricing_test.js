// WP2 tests: FR-10 concession price and promo code, NFR-06 price safety
const chai = require('chai');
const sinon = require('sinon');
const mongoose = require('mongoose');
const Plan = require('../models/Plan');
const Membership = require('../models/Membership');
const { PricingStrategy, StandardPricing, StudentPricing, SeniorPricing } = require('../services/pricing/PricingStrategy');
const { PriceCalculator, PricingError, priceCalculator } = require('../services/pricing/PriceCalculator');
const { getPriceTypes, getQuote } = require('../controllers/planController');
const { requestMembership } = require('../controllers/membershipController');

const { expect } = chai;
const id = () => new mongoose.Types.ObjectId();
const mockRes = () => ({ status: sinon.stub().returnsThis(), json: sinon.spy() });
const NOW = new Date('2026-12-15T10:00:00+10:00');

// give back the error code so test can see which rule refused it
const errorCode = (fn) => {
  try {
    fn();
    return 'no error';
  } catch (e) {
    return e instanceof PricingError ? e.code : e.message;
  }
};

afterEach(() => sinon.restore());

describe('FR-10 Pricing strategies (GMA-21)', () => {
  it('gives 20% off for student and 25% off for senior', () => {
    expect(new StudentPricing().apply(100)).to.equal(80);
    expect(new SeniorPricing().apply(100)).to.equal(75);
    expect(new StandardPricing().apply(59)).to.equal(59);
  });

  it('uses a new price type without changing the calculator', () => {
    class VeteranPricing extends PricingStrategy {
      constructor() {
        super('veteran', 'Veteran (30% off)');
      }

      discountPercent() {
        return 30;
      }
    }
    const calc = new PriceCalculator([new StandardPricing(), new VeteranPricing()]);
    expect(calc.quote({ price: 100 }, 'veteran', '', NOW).finalPrice).to.equal(70);
  });

  it('lists the price types for the join form', () => {
    expect(priceCalculator.priceTypes().map((t) => t.key)).to.deep.equal(['standard', 'student', 'senior']);
  });

  it('refuses a price type that does not exist (400)', () => {
    expect(errorCode(() => priceCalculator.quote({ price: 100 }, 'vip', '', NOW))).to.equal('UNKNOWN_PRICE_TYPE');
  });
});

describe('FR-10 Promo code and card number (GMA-21)', () => {
  it('takes promo code off standard price: $100 with WELCOME10 is $90', () => {
    const quote = priceCalculator.quote({ price: 100 }, 'standard', 'welcome10', NOW);
    expect(quote).to.include({ basePrice: 100, promoCode: 'WELCOME10', finalPrice: 90 });
  });

  it('does not allow promo code with student or senior price', () => {
    expect(errorCode(() => priceCalculator.quote({ price: 100 }, 'student', 'WELCOME10', NOW))).to.equal('PROMO_WITH_CONCESSION');
    expect(errorCode(() => priceCalculator.quote({ price: 100 }, 'senior', 'FRIEND20', NOW))).to.equal('PROMO_WITH_CONCESSION');
  });

  it('refuses unknown and ended promo code', () => {
    expect(errorCode(() => priceCalculator.quote({ price: 100 }, 'standard', 'FREEGYM', NOW))).to.equal('INVALID_PROMO_CODE');
    expect(errorCode(() => priceCalculator.quote({ price: 100 }, 'standard', 'SPRING25', NOW))).to.equal('EXPIRED_PROMO_CODE');
  });

  it('accepts promo code on its last day until midnight in Brisbane', () => {
    const lastSecond = new Date('2027-06-30T23:59:59+10:00');
    const nextDay = new Date('2027-07-01T00:00:00+10:00');
    expect(priceCalculator.quote({ price: 100 }, 'standard', 'WELCOME10', lastSecond).finalPrice).to.equal(90);
    expect(errorCode(() => priceCalculator.quote({ price: 100 }, 'standard', 'WELCOME10', nextDay))).to.equal('EXPIRED_PROMO_CODE');
  });

  it('checks student number is n12345678 or n123456789', () => {
    expect(priceCalculator.checkCard('student', 'n12345678')).to.equal('n12345678');
    expect(priceCalculator.checkCard('student', ' N123456789 ')).to.equal('N123456789');
    expect(errorCode(() => priceCalculator.checkCard('student', '12345678'))).to.equal('INVALID_CARD_NUMBER');
    expect(errorCode(() => priceCalculator.checkCard('student', ''))).to.equal('INVALID_CARD_NUMBER');
  });

  it('checks seniors card has 7 or 8 digits', () => {
    expect(priceCalculator.checkCard('senior', '10025970')).to.equal('10025970');
    expect(priceCalculator.checkCard('senior', '1002597')).to.equal('1002597');
    expect(errorCode(() => priceCalculator.checkCard('senior', 'n12345678'))).to.equal('INVALID_CARD_NUMBER');
    expect(errorCode(() => priceCalculator.checkCard('senior', '123456'))).to.equal('INVALID_CARD_NUMBER');
  });

  it('does not need or save card for standard price', () => {
    expect(priceCalculator.checkCard('standard', 'n12345678')).to.equal(null);
  });
});

describe('FR-10 Quote endpoints (GMA-21)', () => {
  it('returns the 3 price types', () => {
    const res = mockRes();
    getPriceTypes({}, res);
    expect(res.json.firstCall.args[0]).to.have.length(3);
  });

  it('returns the server price: $59 plan for student is $47.20', async () => {
    sinon.stub(Plan, 'findById').resolves({ price: 59, isActive: true });
    const res = mockRes();
    await getQuote({ params: { id: id() }, query: { priceType: 'student' } }, res);
    expect(res.json.firstCall.args[0]).to.include({ basePrice: 59, priceType: 'student', finalPrice: 47.2 });
  });

  it('returns 404 when plan is missing or not active', async () => {
    const findById = sinon.stub(Plan, 'findById');
    findById.onFirstCall().resolves(null);
    findById.onSecondCall().resolves({ price: 59, isActive: false });
    const res1 = mockRes();
    const res2 = mockRes();
    await getQuote({ params: { id: id() }, query: {} }, res1);
    await getQuote({ params: { id: id() }, query: {} }, res2);
    expect(res1.status.calledWith(404)).to.be.true;
    expect(res2.status.calledWith(404)).to.be.true;
  });

  it('returns 400 with the reason for an ended promo code', async () => {
    sinon.stub(Plan, 'findById').resolves({ price: 59, isActive: true });
    const res = mockRes();
    await getQuote({ params: { id: id() }, query: { promoCode: 'SPRING25' } }, res);
    expect(res.status.calledWith(400)).to.be.true;
    expect(res.json.firstCall.args[0].code).to.equal('EXPIRED_PROMO_CODE');
  });
});

describe('NFR-06 Price safety (GMA-24)', () => {
  // 2 days ahead so start date is never in the past in any time zone
  const startDate = new Date(Date.now() + 2 * 24 * 60 * 60 * 1000).toLocaleDateString('en-CA');

  const sendRequest = async (body) => {
    sinon.stub(Plan, 'findById').resolves({ _id: id(), price: 59, isActive: true });
    sinon.stub(Membership, 'findOne').resolves(null);
    const create = sinon.stub(Membership, 'create').resolves({ populate: sinon.stub().resolvesThis() });
    const res = mockRes();
    await requestMembership({ user: { id: id() }, body: { planId: String(id()), startDate, ...body } }, res);
    return { res, create };
  };

  it('rounds the price to the nearest cent', () => {
    expect(new SeniorPricing().apply(33.33)).to.equal(25);
    expect(new StudentPricing().apply(19.99)).to.equal(15.99);
    expect(new SeniorPricing().apply(49.95)).to.equal(37.46);
  });

  it('never goes below $0.00: FRIEND20 on a $15 plan is $0.00', () => {
    expect(priceCalculator.quote({ price: 15 }, 'standard', 'FRIEND20', NOW).finalPrice).to.equal(0);
  });

  it('ignores the price sent by browser and saves the server price', async () => {
    const { res, create } = await sendRequest({ priceType: 'student', cardNumber: 'n12345678', finalPrice: 1, basePrice: 1 });
    expect(res.status.calledWith(201)).to.be.true;
    expect(create.firstCall.args[0]).to.include({ priceType: 'student', cardNumber: 'n12345678', basePrice: 59, finalPrice: 47.2 });
  });

  it('refuses a wrong card number and saves nothing (400)', async () => {
    const { res, create } = await sendRequest({ priceType: 'senior', cardNumber: 'n12345678' });
    expect(res.status.calledWith(400)).to.be.true;
    expect(res.json.firstCall.args[0].code).to.equal('INVALID_CARD_NUMBER');
    expect(create.called).to.be.false;
  });

  it('refuses promo code with student price and saves nothing (400)', async () => {
    sinon.useFakeTimers({ now: NOW, toFake: ['Date'] });
    const { res, create } = await sendRequest({ priceType: 'student', cardNumber: 'n12345678', promoCode: 'WELCOME10', startDate: '2026-12-17' });
    expect(res.status.calledWith(400)).to.be.true;
    expect(res.json.firstCall.args[0].code).to.equal('PROMO_WITH_CONCESSION');
    expect(create.called).to.be.false;
  });
});
