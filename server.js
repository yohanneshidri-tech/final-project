import "dotenv/config";
import express from "express";
import session from "express-session";
import bcrypt from "bcryptjs";
import connectDB from "./config/db.js";
import User from "./models/User.js";
import LeaveRequest from "./models/LeaveRequest.js";

const app = express();
const PORT = process.env.PORT || 3000;

await connectDB();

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

// 3. Make current user & flash messages available to all EJS templates
app.use(async (req, res, next) => {
  res.locals.currentUser = null;
  res.locals.flash = req.session.flash || null;
  delete req.session.flash;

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

// 6. Main Dashboard (Splits automatically between HR View & Employee View)
app.get("/dashboard", requireAuth, async (req, res) => {
  const user = res.locals.currentUser;

  if (user.role === "hr") {
    const staffList = await User.find({ role: "employee" }).sort({ name: 1 }).lean();
    const leaveRequests = await LeaveRequest.find()
      .populate("employee", "name department position leaveBalance")
      .populate("reviewedBy", "name")
      .sort({ createdAt: -1 })
      .lean();

    const stats = {
      totalStaff: staffList.length,
      pendingCount: leaveRequests.filter((r) => r.status === "pending").length,
      approvedCount: leaveRequests.filter((r) => r.status === "approved").length,
    };

    return res.render("hr-dashboard", {
      title: "HR Dashboard — StaffHub",
      staffList,
      leaveRequests,
      stats,
    });
  }

  // Employee Dashboard
  const myRequests = await LeaveRequest.find({ employee: user._id })
    .populate("reviewedBy", "name")
    .sort({ createdAt: -1 })
    .lean();

  res.render("employee-dashboard", {
    title: "My Portal — StaffHub",
    myRequests,
  });
});

// 7. Employee Action: Submit a Leave Request
app.post("/leaves", requireAuth, async (req, res) => {
  const user = res.locals.currentUser;
  const { leaveType, startDate, endDate, reason } = req.body;

  const start = new Date(startDate);
  const end = new Date(endDate);
  if (end < start) {
    req.session.flash = { type: "error", text: "End date cannot be earlier than start date." };
    return res.redirect("/dashboard");
  }

  const days = Math.ceil((end - start) / (1000 * 60 * 60 * 24)) + 1;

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
  });

  req.session.flash = { type: "success", text: `Leave request for ${days} day(s) submitted!` };
  res.redirect("/dashboard");
});
// 8. HR Action: Approve or Reject a Leave Request
app.post("/leaves/:id/review", requireAuth, requireHR, async (req, res) => {
  const { action, reviewNote } = req.body;
  const leave = await LeaveRequest.findById(req.params.id);

  if (!leave || leave.status !== "pending") {
    req.session.flash = { type: "error", text: "Leave request not found or already reviewed." };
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

// 9. HR Action: Add a New Employee
app.post("/staff", requireAuth, requireHR, async (req, res) => {
  const { name, email, password, department, position, leaveBalance } = req.body;

  const existing = await User.findOne({ email: email?.toLowerCase().trim() });
  if (existing) {
    req.session.flash = { type: "error", text: "An account with that email already exists." };
    return res.redirect("/dashboard");
  }

  const passwordHash = await bcrypt.hash(password, 10);
  await User.create({
    name,
    email,
    passwordHash,
    role: "employee",
    department,
    position,
    leaveBalance: Number(leaveBalance) || 20,
  });

  req.session.flash = { type: "success", text: `${name} added to StaffHub!` };
  res.redirect("/dashboard");
});

app.listen(PORT, () => {
  console.log(`StaffHub running at http://localhost:${PORT}`);
});