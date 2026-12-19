const mongoose = require("mongoose");

const labourSchema = new mongoose.Schema({
  id:        { type: String, required: true, unique: true },
  name:      { type: String, required: true },
  type:      { type: String, enum: ["Mistry", "Helper"], required: true },
  dailyWage: { type: Number, required: true, min: 0 },
  mobile:    { type: String, default: "" },
  address:   { type: String, default: "" },
  joining:   { type: String, default: "" },
  aadhar:    { type: String, default: "" },
  photo:     { type: String, default: "" },
  status:    { type: String, enum: ["Active", "Inactive"], default: "Active" },

  // Payment, UPI & Bank Account Details
  paymentMode: { type: String, enum: ["Cash", "UPI", "Bank Transfer"], default: "Cash" },
  upiId:       { type: String, default: "" },
  upiApp:      { type: String, default: "" },
  bankDetails: {
    accountHolderName: { type: String, default: "" },
    bankName:          { type: String, default: "" },
    accountNumber:     { type: String, default: "" },
    ifscCode:          { type: String, default: "" },
    branchName:        { type: String, default: "" }
  },

  createdAt: { type: String, default: () => new Date().toISOString() }
});

module.exports = mongoose.model("Labour", labourSchema);
