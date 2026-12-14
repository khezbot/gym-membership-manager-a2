const { AppError } = require('../../errors/AppError');
const { StandardPricing, StudentPricing, SeniorPricing, roundPrice } = require('./PricingStrategy');
const promoCodes = require('../../config/promoCodes');
const { calendarDate } = require('../../utils/dates');

// wrong price type or promo code is user mistake, so 400
class PricingError extends AppError {
  constructor(message, code) {
    super(message, 400, code);
  }
}

// works out what member pay (FR-10, NFR-06)
class PriceCalculator {
  // private so other code cannot change the price types or codes
  #strategies;

  #promoCodes;

  constructor(strategies = [new StandardPricing(), new StudentPricing(), new SeniorPricing()], codes = promoCodes) {
    this.#strategies = strategies;
    this.#promoCodes = codes;
  }

  // list for the join form
  priceTypes() {
    return this.#strategies.map((s) => ({ key: s.key, label: s.label }));
  }

  findStrategy(priceType) {
    const key = priceType || 'standard';
    const strategy = this.#strategies.find((s) => s.key === key);
    if (!strategy) throw new PricingError(`${key} is not a price type`, 'UNKNOWN_PRICE_TYPE');
    return strategy;
  }

  findPromo(promoCode, now) {
    if (!promoCode) return null;
    const code = String(promoCode).trim().toUpperCase();
    const promo = this.#promoCodes.find((p) => p.code === code);
    if (!promo) throw new PricingError(`Promo code ${code} is not valid`, 'INVALID_PROMO_CODE');
    if (calendarDate(now) > promo.validUntil) {
      throw new PricingError(`Promo code ${code} ended on ${promo.validUntil}`, 'EXPIRED_PROMO_CODE');
    }
    return promo;
  }

  // promo code only for standard price, no 2 discount together
  quote(plan, priceType, promoCode, now = new Date()) {
    const strategy = this.findStrategy(priceType);
    const promo = this.findPromo(promoCode, now);
    if (promo && strategy.isConcession()) {
      throw new PricingError('Promo code cannot be used with student or senior price', 'PROMO_WITH_CONCESSION');
    }
    let finalPrice = strategy.apply(plan.price);
    if (promo && promo.type === 'percent') finalPrice = roundPrice((finalPrice * (100 - promo.value)) / 100);
    if (promo && promo.type === 'amount') finalPrice = roundPrice(finalPrice - promo.value);
    return {
      basePrice: roundPrice(plan.price),
      priceType: strategy.key,
      promoCode: promo ? promo.code : null,
      finalPrice,
    };
  }
}

module.exports = { PriceCalculator, PricingError, priceCalculator: new PriceCalculator() };
