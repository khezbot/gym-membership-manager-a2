const mongoose = require('mongoose');

// A member's request for / subscription to a plan.
// Lifecycle: pending -> active | rejected ; pending|active -> cancelled ;
//            active -> expired (automatically, once the end date has passed)
const STATUSES = ['pending', 'active', 'rejected', 'cancelled', 'expired'];

const membershipSchema = new mongoose.Schema(
  {
    member: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    plan: { type: mongoose.Schema.Types.ObjectId, ref: 'Plan', required: true },
    startDate: { type: Date, required: true },
    endDate: { type: Date }, // set when the request is approved
    status: { type: String, enum: STATUSES, default: 'pending' },
    adminNote: { type: String, trim: true, maxlength: 200 },
    // price is from server, not from browser (NFR-06)
    priceType: { type: String, default: 'standard' },
    promoCode: { type: String },
    cardNumber: { type: String },
    basePrice: { type: Number },
    finalPrice: { type: Number },
  },
  { timestamps: true }
);

// Lets the hourly expiry check find overdue active memberships without scanning everything.
membershipSchema.index({ status: 1, endDate: 1 });

module.exports = mongoose.model('Membership', membershipSchema);
module.exports.STATUSES = STATUSES;
