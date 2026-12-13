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
}

class SeniorPricing extends PricingStrategy {
  constructor() {
    super('senior', 'Senior 65+ (25% off)');
  }

  discountPercent() {
    return 25;
  }
}

module.exports = { PricingStrategy, StandardPricing, StudentPricing, SeniorPricing, roundPrice };
