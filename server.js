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

app.listen(PORT, () => {
  console.log(`StaffHub running at http://localhost:${PORT}`);
});