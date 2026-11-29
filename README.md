# Construction Payroll System

A full-stack browser-based payroll management system for construction businesses (**Mistry / Helper** labours), built with **pure HTML & JavaScript (no CSS)** and a **Node.js + Express + MongoDB Atlas Cloud** backend.

---

## Folder Structure

```
Project -01/
├── index.html                  ← Main landing page
├── server.js                   ← Express + Mongoose backend server
├── package.json                ← Node.js dependencies
├── .env                        ← Your MongoDB Atlas connection string
├── .env.example                ← Sample environment config
├── README.md                   ← Documentation
├── models/
│   ├── Labour.js               ← Labour profile, Bank & UPI schema
│   ├── Attendance.js           ← Daily Hajzri & OT schema
│   ├── Advance.js              ← Advance / Kharcha schema
│   └── Transfer.js             ← Bank & UPI Payout Transfer schema
├── pages/
│   ├── admin.html              ← Admin Portal
│   └── supervisor.html         ← Supervisor Portal
└── js/
    ├── storage.js              ← MongoDB API sync + localStorage fallback
    ├── admin.js                ← Admin portal logic
    └── supervisor.js           ← Supervisor portal logic
```

---

## MongoDB Atlas Cloud Setup

1. Go to [MongoDB Atlas](https://www.mongodb.com/cloud/atlas) and create a free M0 cluster.
2. Create a Database User (username + password) and allow Network Access (`0.0.0.0/0` for development).
3. Click **Connect → Drivers** and copy your connection string (`mongodb+srv://...`).
4. Paste it into the `.env` file:
   ```
   MONGODB_URI=mongodb+srv://<username>:<password>@cluster0.xxxxx.mongodb.net/construction_payroll?retryWrites=true&w=majority
   PORT=3000
   ```
5. Start the backend server:
   ```bash
   npm start
   ```
6. Open `http://localhost:3000` in your browser.

> **Note:** If `MONGODB_URI` is not set yet, the server and frontend still work using `localStorage` as an automatic fallback.

---

## Login Credentials

| Portal     | Username     | Password   |
|------------|--------------|------------|
| Admin      | `admin`      | `admin123` |
| Supervisor | `supervisor` | `super123` |

---

## New Admin Portal Features
- **UPI Details**: UPI ID (`name@okaxis`) & UPI App (`Google Pay`, `PhonePe`, `Paytm`, `BHIM`).
- **Bank Account Details**: Account Holder Name, Bank Name, Account Number, IFSC Code, Branch Name, Preferred Payment Mode.
- **Bank & UPI Transfers Register**: Record salary/wage transfers with auto-preview of the labour's saved Bank A/C & UPI ID, UTR / Transaction Reference No., Transfer Status (`Completed`, `Pending`, `Failed`), and filterable transfer history.
- **Advance Payment Mode**: Record Cash / UPI / Bank Transfer advances with optional UTR reference.
