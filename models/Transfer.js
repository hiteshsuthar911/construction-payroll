const mongoose = require("mongoose");

const transferSchema = new mongoose.Schema({
  id:           { type: String, required: true, unique: true },
  labourId:     { type: String, required: true },
  labourName:   { type: String, default: "" },
  month:        { type: String, default: "" }, // YYYY-MM
  amount:       { type: Number, required: true, min: 0 },
  date:         { type: String, required: true },
  paymentMode:  { type: String, enum: ["Bank Transfer", "UPI", "Cash"], required: true },
  utrNumber:    { type: String, default: "" },
  bankSnapshot: { type: String, default: "" }, // Account/IFSC or UPI ID used
  status:       { type: String, enum: ["Completed", "Pending", "Failed"], default: "Completed" },
  note:         { type: String, default: "" },
  createdAt:    { type: String, default: () => new Date().toISOString() }
});

module.exports = mongoose.model("Transfer", transferSchema);
