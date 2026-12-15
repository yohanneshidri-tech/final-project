# StaffHub

StaffHub is a web-based staff and leave management system. It gives a company one place to keep staff records and handle leave requests, instead of using paper or messages. Users must sign in, and what they can see and do depends on their role.

## Features

**Everyone**
- Secure sign in and sign out (passwords are hashed with bcrypt)
- Sessions that keep users signed in for 4 hours

**Employee**
- See remaining leave balance, position and total requests
- Request leave (Annual, Sick, Personal or Unpaid) with dates and a reason
- See leave history with the status (pending, approved or rejected) and HR's note
**Line Manager**
- See their team and the team's leave requests
- Approve a request (it goes on to HR) or reject it with a reason
- Request their own leave, which goes to HR

**HR**
- See all leave requests in one queue
- Approve or reject a request with an optional note (approving automatically reduces the employee's balance)
- Add new employee accounts
- View the staff directory and dashboard totals

**Access control**
- Pages are closed to users who are not signed in
- HR-only actions are blocked for employees

## Technologies used

- Node.js and Express (server and routes)
- EJS (HTML pages built on the server)
- MongoDB Atlas with Mongoose (database)
- express-session (sign-in sessions)
- bcryptjs (password hashing)
- dotenv (environment settings)
- HTML and CSS
- Git and GitHub

## Project structure

```
config/db.js          database connection
models/User.js        user rules (name, email, role, leave balance...)
models/LeaveRequest.js leave request rules
views/                EJS pages (sign in, employee and HR dashboards)
public/css/style.css  styles
server.js             routes, sessions and access guards
seed.js               adds starting data
```

## How to run it

You need Node.js (version 18 or newer), Git and a free MongoDB Atlas account.

1. Clone the project and install the packages:

```bash
git clone https://github.com/yohanneshidri-tech/final-project.git
cd final-project
npm install
```

2. Create a file named `.env` in the project folder with these five settings (use your own values):

```
PORT=3000
MONGODB_URI=your-atlas-connection-string-ending-with-/staffhub
SESSION_SECRET=a-long-random-sentence
HR_EMAIL=your-hr-email
HR_PASSWORD=your-hr-password
```

`.env.example` shows the same names. The real `.env` is never uploaded to GitHub.

3. In MongoDB Atlas, create a database user and add your IP address under Network Access.

4. Add the starting data (1 HR user, 3 employees and 3 leave requests). Warning: this deletes all existing users and leave requests.

```bash
npm run seed
```

5. Start the app:

```bash
npm run dev
```

6. Open http://localhost:3000 in your browser.

## Demo accounts

| Role | Email | Password |
|---|---|---|
| HR | the `HR_EMAIL` from your `.env` (for example `nb@stuffhub.com`) | the `HR_PASSWORD` from your `.env` |
| Employee | `alice@staffhub.ug` | `Staff123!` |
| Employee | `brian@staffhub.ug` | `Staff123!` |
| Employee | `clara@staffhub.ug` | `Staff123!` |
| Line Manager | `david@staffhub.ug` | `Staff123!` |

## Rules enforced by the app
- Leave goes to the employee's line manager first, then to HR. Employees with no manager go straight to HR

- Leave is counted in working days (Monday to Friday)
- A leave request cannot overlap an existing pending or approved request
- Leave cannot exceed the available balance (except Unpaid leave)
- A request can be reviewed only once, and a rejection must have a reason
- Failed requests return an error message instead of stopping the server

## Known limitations

This is a learning project, and I know about these limits:
- Public holidays are not excluded from working days
- Past dates are accepted
- Passwords are not checked for minimum length on the server
- Forms have no protection against forged requests (CSRF)
- Sessions are kept in memory, so they are lost when the server restarts
- The seed script deletes all users and leave requests when run
- Only HR, Line Manager and Employee roles are built so far

## Planned improvements

Line Manager role, attendance, assets, recruitment, payroll and offboarding, as described in the StaffHub system guide.

## Author

Built by Yohannes Hidri as a project for a web development course.