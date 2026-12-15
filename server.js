import "dotenv/config";
import express from "express";
import "express-async-errors";
import session from "express-session";
import bcrypt from "bcryptjs";
import connectDB from "./config/db.js";
import User from "./models/User.js";
import LeaveRequest from "./models/LeaveRequest.js";
import Attendance from "./models/Attendance.js";
import AttendanceCorrection from "./models/AttendanceCorrection.js";

const app = express();
const PORT = process.env.PORT || 3000;

await connectDB();
// Attendance settings (Kampala time)
const KAMPALA = "Africa/Kampala";

const kampalaDate = (d = new Date()) => d.toLocaleDateString("en-CA", { timeZone: KAMPALA }); // YYYY-MM-DD

const kampalaMinutes = (d = new Date()) => {
  const [h, m] = d
    .toLocaleTimeString("en-GB", { timeZone: KAMPALA, hour: "2-digit", minute: "2-digit", hourCycle: "h23" })
    .split(":")
    .map(Number);
  return h * 60 + m;
};

const formatTime = (d) =>
  d ? d.toLocaleTimeString("en-GB", { timeZone: KAMPALA, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }) : "—";

// 1. View engine & static files
app.set("view engine", "ejs");
app.use(express.static("public"));
app.use(express.urlencoded({ extended: true }));

// 2. Session configuration (remembers who is logged in)
app.use(
  session({
    secret: process.env.SESSION_SECRET,
    resave: false,
    saveUninitialized: false,
    cookie: { maxAge: 1000 * 60 * 60 * 4 }, // 4 hours
  })
);

// 3. Make current user, flash messages and status labels available to all EJS templates
const statusLabels = {
  pending_manager: "Awaiting manager",
  pending_hr: "Awaiting HR",
  approved: "Approved",
  rejected: "Rejected",
};

app.use(async (req, res, next) => {
  res.locals.currentUser = null;
  res.locals.flash = req.session.flash || null;
  delete req.session.flash;
   res.locals.statusLabel = (status) => statusLabels[status] || status;
  res.locals.formatTime = formatTime;
  if (req.session.userId) {
    res.locals.currentUser = await User.findById(req.session.userId).lean();
  }
  next();
});

// 4. Security Guards (Middleware)
const requireAuth = (req, res, next) => {
  if (!res.locals.currentUser) return res.redirect("/login");
  next();
};

const requireHR = (req, res, next) => {
  if (!res.locals.currentUser || res.locals.currentUser.role !== "hr") {
    req.session.flash = { type: "error", text: "Access denied. HR role required." };
    return res.redirect("/dashboard");
  }
  next();
};

const requireManager = (req, res, next) => {
  if (!res.locals.currentUser || res.locals.currentUser.role !== "manager") {
    req.session.flash = { type: "error", text: "Access denied. Line Manager role required." };
    return res.redirect("/dashboard");
  }
  next();
};

// 5. Public & Auth Routes
app.get("/", (req, res) => {
  if (res.locals.currentUser) return res.redirect("/dashboard");
  res.redirect("/login");
});

app.get("/login", (req, res) => {
  if (res.locals.currentUser) return res.redirect("/dashboard");
  res.render("auth/login", { title: "Sign In — StaffHub" });
});

app.post("/login", async (req, res) => {
  const { email, password } = req.body;
  const user = await User.findOne({ email: email?.toLowerCase().trim() });

  if (!user || !(await bcrypt.compare(password, user.passwordHash))) {
    req.session.flash = { type: "error", text: "Invalid email or password." };
    return res.redirect("/login");
  }

  req.session.userId = user._id;
  req.session.flash = { type: "success", text: `Welcome back, ${user.name}!` };
  res.redirect("/dashboard");
});

app.post("/logout", (req, res) => {
  req.session.destroy(() => {
    res.redirect("/login");
  });
});

// 6. Main Dashboard (HR view, Manager view or Employee view)
app.get("/dashboard", requireAuth, async (req, res) => {
  const user = res.locals.currentUser;

  if (user.role === "hr") {
      const staffList = await User.find({ role: { $in: ["employee", "manager"] } }).populate("manager", "name").sort({ name: 1 }).lean();
    const managers = await User.find({ role: "manager" }).sort({ name: 1 }).lean();
    const noManagerIds = staffList.filter((s) => !s.manager).map((s) => s._id);
    const corrections = await AttendanceCorrection.find({ employee: { $in: noManagerIds }, status: "pending" })
      .populate("employee", "name")
      .sort({ createdAt: -1 })
      .lean();
    const leaveRequests = await LeaveRequest.find()
      .populate("employee", "name department position leaveBalance")
      .populate("reviewedBy", "name")
      .sort({ createdAt: -1 })
      .lean();

    const stats = {
      totalStaff: staffList.length,
      pendingCount: leaveRequests.filter((r) => r.status === "pending_hr").length,
      approvedCount: leaveRequests.filter((r) => r.status === "approved").length,
    };

    return res.render("hr-dashboard", {
      title: "HR Dashboard — StaffHub",
            staffList,
            managers,
      corrections,
      leaveRequests,
      stats,
    });
  }

  const myRequests = await LeaveRequest.find({ employee: user._id })
    .populate("reviewedBy", "name")
    .sort({ createdAt: -1 })
    .lean();
          const today = kampalaDate();
  const todayRecord = await Attendance.findOne({ employee: user._id, date: today }).lean();
  const attendanceHistory = await Attendance.find({ employee: user._id }).sort({ date: -1 }).limit(7).lean();
  const myCorrections = await AttendanceCorrection.find({ employee: user._id }).sort({ createdAt: -1 }).limit(5).lean();

  if (user.role === "manager") {
    const team = await User.find({ manager: user._id }).sort({ name: 1 }).lean();
    const teamIds = team.map((m) => m._id);

    const teamRequests = await LeaveRequest.find({ employee: { $in: teamIds } })
      .populate("employee", "name department position leaveBalance")
      .sort({ createdAt: -1 })
      .lean();

    const teamRecords = await Attendance.find({ employee: { $in: teamIds }, date: today }).lean();
    const onLeaveToday = await LeaveRequest.find({
      employee: { $in: teamIds },
      status: "approved",
      startDate: { $lte: new Date(today) },
      endDate: { $gte: new Date(today) },
    }).lean();
    const weekday = new Date(today).getUTCDay();

    const teamToday = team.map((member) => {
      const record = teamRecords.find((a) => String(a.employee) === String(member._id));
      const onLeave = onLeaveToday.some((l) => String(l.employee) === String(member._id));
      let label = "Not checked in";
      if (!record && (weekday === 0 || weekday === 6)) label = "Day off";
      else if (!record && onLeave) label = "On leave";
      return { member, record, label };
    });

    const corrections = await AttendanceCorrection.find({ employee: { $in: teamIds }, status: "pending" })
      .populate("employee", "name")
      .sort({ createdAt: -1 })
      .lean();

    return res.render("manager-dashboard", {
      title: "Manager Portal — StaffHub",
      today,
      todayRecord,
      attendanceHistory,
      myCorrections,
      team,
      teamRequests,
      teamToday,
      corrections,
      myRequests,
    });
  }

  res.render("employee-dashboard", {
    title: "My Portal — StaffHub",
    today,
    todayRecord,
    attendanceHistory,
    myCorrections,
    myRequests,
  });
});
// 7. Employee Action: Submit a Leave Request
const countWorkingDays = (start, end) => {
  let count = 0;
  const day = new Date(start);
  while (day <= end) {
    const weekday = day.getUTCDay(); // 0 = Sunday, 6 = Saturday
    if (weekday !== 0 && weekday !== 6) count++;
    day.setUTCDate(day.getUTCDate() + 1);
  }
  return count;
};

app.post("/leaves", requireAuth, async (req, res) => {
  const user = res.locals.currentUser;
  const { leaveType, startDate, endDate, reason } = req.body;

  const start = new Date(startDate);
  const end = new Date(endDate);
  if (isNaN(start) || isNaN(end) || end < start) {
    req.session.flash = { type: "error", text: "Please choose valid dates. The end date cannot be earlier than the start date." };
    return res.redirect("/dashboard");
  }

  const days = countWorkingDays(start, end);
  if (days === 0) {
    req.session.flash = { type: "error", text: "Those dates are only weekend days. Please choose working days." };
    return res.redirect("/dashboard");
  }

  const overlap = await LeaveRequest.findOne({
    employee: user._id,
    status: { $in: ["pending_manager", "pending_hr", "approved"] },
    startDate: { $lte: end },
    endDate: { $gte: start },
  });
  if (overlap) {
    req.session.flash = { type: "error", text: "You already have a pending or approved leave request that overlaps these dates." };
    return res.redirect("/dashboard");
  }

  if (leaveType !== "Unpaid" && days > user.leaveBalance) {
    req.session.flash = {
      type: "error",
      text: `Insufficient leave balance (${user.leaveBalance} days available, ${days} requested).`,
    };
    return res.redirect("/dashboard");
  }

  await LeaveRequest.create({
    employee: user._id,
    leaveType,
    startDate: start,
    endDate: end,
    days,
    reason,
    status: user.manager ? "pending_manager" : "pending_hr",
  });

  req.session.flash = {
    type: "success",
    text: `Leave request for ${days} working day(s) submitted and sent to ${user.manager ? "your manager" : "HR"}.`,
  };
  res.redirect("/dashboard");
});

// 8. Line Manager Action: Review a team member's Leave Request
app.post("/leaves/:id/manager-review", requireAuth, requireManager, async (req, res) => {
  const user = res.locals.currentUser;
  const { action, reviewNote } = req.body;
  const leave = await LeaveRequest.findById(req.params.id).populate("employee", "manager");

  if (
    !leave ||
    leave.status !== "pending_manager" ||
    String(leave.employee?.manager) !== String(user._id)
  ) {
    req.session.flash = { type: "error", text: "Request not found, not in your team, or already reviewed." };
    return res.redirect("/dashboard");
  }

  if (!["approve", "reject"].includes(action)) {
    req.session.flash = { type: "error", text: "Invalid action." };
    return res.redirect("/dashboard");
  }

  if (action === "reject" && !reviewNote?.trim()) {
    req.session.flash = { type: "error", text: "Please give a reason when rejecting a request." };
    return res.redirect("/dashboard");
  }

  leave.status = action === "approve" ? "pending_hr" : "rejected";
  leave.managerReviewedBy = user._id;
  leave.managerNote = reviewNote || "";
  await leave.save();

  req.session.flash = {
    type: "success",
    text: action === "approve" ? "Request approved and sent to HR." : "Request rejected.",
  };
  res.redirect("/dashboard");
});

// 9. HR Action: Approve or Reject a Leave Request
app.post("/leaves/:id/review", requireAuth, requireHR, async (req, res) => {
  const { action, reviewNote } = req.body;
  const leave = await LeaveRequest.findById(req.params.id);

  if (!leave || leave.status !== "pending_hr") {
    req.session.flash = { type: "error", text: "Leave request not found or not waiting for HR." };
    return res.redirect("/dashboard");
  }

  if (!["approve", "reject"].includes(action)) {
    req.session.flash = { type: "error", text: "Invalid action." };
    return res.redirect("/dashboard");
  }

  if (action === "reject" && !reviewNote?.trim()) {
    req.session.flash = { type: "error", text: "Please give a reason when rejecting a request." };
    return res.redirect("/dashboard");
  }

  if (action === "approve") {
    const employee = await User.findById(leave.employee);
    if (leave.leaveType !== "Unpaid") {
      if (employee.leaveBalance < leave.days) {
        req.session.flash = { type: "error", text: "Employee no longer has enough leave days." };
        return res.redirect("/dashboard");
      }
      employee.leaveBalance -= leave.days;
      await employee.save();
    }
    leave.status = "approved";
  } else {
    leave.status = "rejected";
  }

  leave.reviewedBy = res.locals.currentUser._id;
  leave.reviewNote = reviewNote || "";
  await leave.save();

  req.session.flash = { type: "success", text: `Leave request ${leave.status}.` };
  res.redirect("/dashboard");
});

// 10. HR Action: Add a New Employee
app.post("/staff", requireAuth, requireHR, async (req, res) => {
  const { name, email, password, department, position, leaveBalance, manager, workStart, graceMinutes } = req.body;

  const existing = await User.findOne({ email: email?.toLowerCase().trim() });
  if (existing) {
    req.session.flash = { type: "error", text: "An account with that email already exists." };
    return res.redirect("/dashboard");
  }

  let managerId = null;
  if (manager) {
    const chosen = await User.findOne({ _id: manager, role: "manager" });
    if (!chosen) {
      req.session.flash = { type: "error", text: "The chosen manager was not found." };
      return res.redirect("/dashboard");
    }
    managerId = chosen._id;
  }

  const passwordHash = await bcrypt.hash(password, 10);
  await User.create({
    name,
    email,
    passwordHash,
    role: "employee",
        manager: managerId,
    workStart: /^([01]\d|2[0-3]):[0-5]\d$/.test(workStart || "") ? workStart : "08:30",
    graceMinutes: graceMinutes !== "" && Number(graceMinutes) >= 0 ? Number(graceMinutes) : 15,
    department,
    position,
    leaveBalance: Number(leaveBalance) || 20,
  });

  req.session.flash = { type: "success", text: `${name} added to StaffHub!` };
  res.redirect("/dashboard");
});
// 11. Attendance: Check in and check out
app.post("/attendance/check-in", requireAuth, async (req, res) => {
  const user = res.locals.currentUser;
  const now = new Date();
  const today = kampalaDate(now);
  const todayDate = new Date(today); // midnight (UTC) of today's Kampala date
  const weekday = todayDate.getUTCDay(); // 0 = Sunday, 6 = Saturday

  if (weekday === 0 || weekday === 6) {
    req.session.flash = { type: "error", text: "Today is a weekend. Attendance is only recorded on working days." };
    return res.redirect("/dashboard");
  }

  const onLeave = await LeaveRequest.findOne({
    employee: user._id,
    status: "approved",
    startDate: { $lte: todayDate },
    endDate: { $gte: todayDate },
  });
  if (onLeave) {
    req.session.flash = { type: "error", text: "You are on approved leave today, so you do not need to check in." };
    return res.redirect("/dashboard");
  }

  const existing = await Attendance.findOne({ employee: user._id, date: today });
  if (existing) {
    req.session.flash = { type: "error", text: "You have already checked in today." };
    return res.redirect("/dashboard");
  }

   const [startHour, startMinute] = (user.workStart || "08:30").split(":").map(Number);
  const grace = user.graceMinutes ?? 15;
  const late = kampalaMinutes(now) > startHour * 60 + startMinute + grace;
  await Attendance.create({
    employee: user._id,
    date: today,
    checkIn: now,
    status: late ? "late" : "present",
  });

  req.session.flash = { type: "success", text: `Checked in at ${formatTime(now)}${late ? " (late)" : ""}.` };
  res.redirect("/dashboard");
});

app.post("/attendance/check-out", requireAuth, async (req, res) => {
  const user = res.locals.currentUser;
  const now = new Date();
  const record = await Attendance.findOne({ employee: user._id, date: kampalaDate(now) });

  if (!record) {
    req.session.flash = { type: "error", text: "You must check in before you can check out." };
    return res.redirect("/dashboard");
  }
  if (record.checkOut) {
    req.session.flash = { type: "error", text: "You have already checked out today." };
    return res.redirect("/dashboard");
  }

  record.checkOut = now;
  await record.save();

  req.session.flash = { type: "success", text: `Checked out at ${formatTime(now)}.` };
  res.redirect("/dashboard");
});
// 12. Attendance corrections: request (employee) and review (line manager, or HR if no manager)
const TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/;

app.post("/attendance/corrections", requireAuth, async (req, res) => {
  const user = res.locals.currentUser;
  const { date, checkIn, checkOut, reason } = req.body;
  const out = checkOut || "";

  const fail = (text) => {
    req.session.flash = { type: "error", text };
    return res.redirect("/dashboard");
  };

  if (!/^\d{4}-\d{2}-\d{2}$/.test(date || "") || isNaN(new Date(date)) || date > kampalaDate()) {
    return fail("Please choose a valid date that is not in the future.");
  }
  const weekday = new Date(date).getUTCDay();
  if (weekday === 0 || weekday === 6) return fail("That date is a weekend. Attendance is only recorded on working days.");
  if (!TIME_PATTERN.test(checkIn || "")) return fail("Please enter a valid check-in time.");
  if (out && (!TIME_PATTERN.test(out) || out <= checkIn)) return fail("Check-out must be a valid time after the check-in time.");
  if (!reason?.trim()) return fail("Please give a reason for the correction.");

  const pending = await AttendanceCorrection.findOne({ employee: user._id, date, status: "pending" });
  if (pending) return fail("You already have a pending correction for that date.");

  await AttendanceCorrection.create({ employee: user._id, date, checkIn, checkOut: out, reason });

  req.session.flash = { type: "success", text: "Correction request submitted." };
  res.redirect("/dashboard");
});

app.post("/corrections/:id/review", requireAuth, async (req, res) => {
  const user = res.locals.currentUser;
  const { action, reviewNote } = req.body;
  const correction = await AttendanceCorrection.findById(req.params.id);
  const employee = correction ? await User.findById(correction.employee) : null;

  const allowed =
    correction &&
    employee &&
    correction.status === "pending" &&
    ((user.role === "manager" && String(employee.manager) === String(user._id)) ||
      (user.role === "hr" && !employee.manager));

  if (!allowed) {
    req.session.flash = { type: "error", text: "Correction not found, not yours to review, or already reviewed." };
    return res.redirect("/dashboard");
  }
  if (!["approve", "reject"].includes(action)) {
    req.session.flash = { type: "error", text: "Invalid action." };
    return res.redirect("/dashboard");
  }
  if (action === "reject" && !reviewNote?.trim()) {
    req.session.flash = { type: "error", text: "Please give a reason when rejecting a correction." };
    return res.redirect("/dashboard");
  }

  if (action === "approve") {
    const checkInDate = new Date(`${correction.date}T${correction.checkIn}:00+03:00`);
    const checkOutDate = correction.checkOut ? new Date(`${correction.date}T${correction.checkOut}:00+03:00`) : null;
    const [startHour, startMinute] = (employee.workStart || "08:30").split(":").map(Number);
    const [inHour, inMinute] = correction.checkIn.split(":").map(Number);
    const late = inHour * 60 + inMinute > startHour * 60 + startMinute + (employee.graceMinutes ?? 15);

    await Attendance.findOneAndUpdate(
      { employee: employee._id, date: correction.date },
      { checkIn: checkInDate, checkOut: checkOutDate, status: late ? "late" : "present" },
      { upsert: true, new: true, setDefaultsOnInsert: true }
    );
  }

  correction.status = action === "approve" ? "approved" : "rejected";
  correction.reviewedBy = user._id;
  correction.reviewNote = reviewNote || "";
  await correction.save();

  req.session.flash = { type: "success", text: `Correction ${correction.status}.` };
  res.redirect("/dashboard");
});

// Error handler: stops one bad request from crashing the server
app.use((error, req, res, next) => {
    console.error(error);
  res.status(500).send("Something went wrong.");
});

app.listen(PORT, () => {
  console.log(`StaffHub running at http://localhost:${PORT}`);
});