import mongoose from "mongoose";

const correctionSchema = new mongoose.Schema(
  {
    employee: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    date: { type: String, required: true }, // YYYY-MM-DD, Kampala time
    checkIn: { type: String, required: true }, // HH:MM
    checkOut: { type: String, default: "" }, // HH:MM, optional
    reason: { type: String, required: true, trim: true },
    status: { type: String, enum: ["pending", "approved", "rejected"], default: "pending" },
    reviewedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    reviewNote: { type: String, trim: true, default: "" },
  },
  { timestamps: true }
);

export default mongoose.model("AttendanceCorrection", correctionSchema);