// round to the cent and never below $0.00 (NFR-06)
const roundPrice = (amount) => Math.max(0, Math.round((Number(amount) + Number.EPSILON) * 100) / 100);

// Strategy pattern (FR-10): every price type has same apply() method,
// so the calculator can use any of them without if/else
class PricingStrategy {
  constructor(key, label) {
    this.key = key;
    this.label = label;
  }

  // subclass override this to give its own discount
  discountPercent() {
    return 0;
  }

  // student and senior override this, they need card number and no promo code
  isConcession() {
    return false;
  }

  isValidCard() {
    return true;
  }

  apply(price) {
    return roundPrice((price * (100 - this.discountPercent())) / 100);
  }
}

// inheritance: subclasses only change key, label and discount
class StandardPricing extends PricingStrategy {
  constructor() {
    super('standard', 'Standard');
  }
}

class StudentPricing extends PricingStrategy {
  constructor() {
    super('student', 'Student (20% off)');
  }

  discountPercent() {
    return 20;
  }

  isConcession() {
    return true;
  }

  // student number like n12345678 or n123456789
  isValidCard(card) {
    return /^n\d{8,9}$/i.test(card);
  }
}

class SeniorPricing extends PricingStrategy {
  constructor() {
    super('senior', 'Senior 65+ (25% off)');
  }

  discountPercent() {
    return 25;
  }

  isConcession() {
    return true;
  }

  // seniors card is 7 or 8 digits
  isValidCard(card) {
    return /^\d{7,8}$/.test(card);
  }
}

module.exports = { PricingStrategy, StandardPricing, StudentPricing, SeniorPricing, roundPrice };
