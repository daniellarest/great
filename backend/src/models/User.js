import mongoose from 'mongoose';

const holdingSchema = new mongoose.Schema(
  {
    symbol: { type: String, required: true },
    quantityMilliShares: { type: Number, required: true, min: 1 },
    costBasisCents: { type: Number, required: true, min: 0 },
  },
  { _id: false },
);

const tradeSchema = new mongoose.Schema(
  {
    symbol: { type: String, required: true },
    side: { type: String, enum: ['buy', 'sell'], required: true },
    quantityMilliShares: { type: Number, required: true, min: 1 },
    priceCents: { type: Number, required: true, min: 1 },
    totalCents: { type: Number, required: true, min: 1 },
    createdAt: { type: Date, required: true },
  },
  { _id: true },
);

const userSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 100 },
    email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
      maxlength: 254,
    },
    phone: { type: String, trim: true, maxlength: 32 },
    referralCode: { type: String, trim: true, maxlength: 32 },
    passwordHash: { type: String, required: true, select: false },
    cashCents: { type: Number, required: true, min: 0, default: 1_000_000 },
    startingCashCents: {
      type: Number,
      required: true,
      min: 0,
      default: 1_000_000,
    },
    holdings: { type: [holdingSchema], default: [] },
    recentTrades: { type: [tradeSchema], default: [] },
  },
  { timestamps: true, optimisticConcurrency: true },
);

export const User = mongoose.model('User', userSchema);
