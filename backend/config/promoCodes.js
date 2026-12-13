// promo codes the gym is running (FR-10)
// type percent = % off, type amount = dollar off
// validUntil is last day the code can be used, in gym time zone
module.exports = [
  { code: 'WELCOME10', type: 'percent', value: 10, validUntil: '2027-06-30' },
  { code: 'FRIEND20', type: 'amount', value: 20, validUntil: '2027-06-30' },
  { code: 'SPRING25', type: 'percent', value: 25, validUntil: '2026-10-31' },
];
