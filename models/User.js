import mongoose from "mongoose";

const userSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    passwordHash: { type: String, required: true },
    role: { type: String, enum: ["hr", "manager", "employee"], default: "employee" },
    manager: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    department: { type: String, required: true, trim: true },
    position: { type: String, required: true, trim: true },
        leaveBalance: { type: Number, default: 20, min: 0 },
    workStart: { type: String, default: "08:30" }, // HH:MM, Kampala time
    graceMinutes: { type: Number, default: 15, min: 0 },
  },
  { timestamps: true }
);

export default mongoose.model("User", userSchema);