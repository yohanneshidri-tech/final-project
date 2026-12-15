import "dotenv/config";
import bcrypt from "bcryptjs";
import connectDB from "./config/db.js";
import User from "./models/User.js";
import LeaveRequest from "./models/LeaveRequest.js";
import Attendance from "./models/Attendance.js";
import AttendanceCorrection from "./models/AttendanceCorrection.js";

await connectDB();

await LeaveRequest.deleteMany({});
await Attendance.deleteMany({});
await AttendanceCorrection.deleteMany({});
await User.deleteMany({});

const hrPasswordHash = await bcrypt.hash(process.env.HR_PASSWORD, 10);
const staffPasswordHash = await bcrypt.hash("Staff123!", 10);

const [hrUser, david] = await User.create([
  {
    name: "Grace Namukasa",
    email: process.env.HR_EMAIL,
    passwordHash: hrPasswordHash,
    role: "hr",
    department: "Human Resources",
    position: "HR Manager",
    leaveBalance: 20,
  },
  {
    name: "David Mugisha",
    email: "david@staffhub.ug",
    passwordHash: staffPasswordHash,
    role: "manager",
    department: "Engineering",
    position: "Engineering Manager",
    leaveBalance: 20,
  },
]);

const [alice, brian, clara] = await User.create([
  {
    name: "Alice Nalwoga",
    email: "alice@staffhub.ug",
    passwordHash: staffPasswordHash,
    role: "employee",
    manager: david._id,
    department: "Engineering",
    position: "Frontend Developer",
    leaveBalance: 17,
  },
  {
    name: "Brian Okello",
    email: "brian@staffhub.ug",
    passwordHash: staffPasswordHash,
    role: "employee",
    department: "Operations",
    position: "Logistics Coordinator",
    leaveBalance: 20,
  },
  {
    name: "Clara Atuhaire",
    email: "clara@staffhub.ug",
    passwordHash: staffPasswordHash,
    role: "employee",
    department: "Finance",
    position: "Accountant",
    leaveBalance: 15,
  },
]);

await LeaveRequest.create([
  {
    employee: alice._id,
    leaveType: "Annual",
    startDate: new Date("2026-12-14"),
    endDate: new Date("2026-12-16"),
    days: 3,
    reason: "Family year-end travel",
    status: "approved",
    reviewedBy: hrUser._id,
    reviewNote: "Approved. Enjoy your trip!",
  },
  {
    employee: alice._id,
    leaveType: "Personal",
    startDate: new Date("2026-12-22"),
    endDate: new Date("2026-12-23"),
    days: 2,
    reason: "Moving to a new house",
    status: "pending_manager",
  },
  {
    employee: brian._id,
    leaveType: "Sick",
    startDate: new Date("2026-12-08"),
    endDate: new Date("2026-12-09"),
    days: 2,
    reason: "Dental appointment and recovery",
    status: "pending_hr",
  },
  {
    employee: clara._id,
    leaveType: "Personal",
    startDate: new Date("2026-12-18"),
    endDate: new Date("2026-12-18"),
    days: 1,
    reason: "Attending graduation ceremony",
    status: "pending_hr",
  },
]);

console.log("Database seeded successfully!");
console.log("HR Login:", process.env.HR_EMAIL);
console.log("Manager Login: david@staffhub.ug / Staff123!");
console.log("Employee Login: alice@staffhub.ug / Staff123!");
process.exit(0);