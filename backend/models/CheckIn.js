const mongoose = require('mongoose');

// One visit to the gym (FR-12). gymDay is the calendar day in the gym's time
// zone ('YYYY-MM-DD', Brisbane by default), so a visit at 00:30 in Brisbane
// counts for that day even though it is still the day before in UTC.
const checkInSchema = new mongoose.Schema(
  {
    member: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    membership: { type: mongoose.Schema.Types.ObjectId, ref: 'Membership', required: true },
    checkedInBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    gymDay: { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/ },
    planName: { type: String }, // kept with the visit, so My visits still shows it if the plan changes later
  },
  { timestamps: true }
);

// NFR-08: at most one check-in per member per gym day. The database enforces it
// too, so two servers behind the load balancer cannot both save the same visit.
checkInSchema.index({ member: 1, gymDay: 1 }, { unique: true });

module.exports = mongoose.model('CheckIn', checkInSchema);
