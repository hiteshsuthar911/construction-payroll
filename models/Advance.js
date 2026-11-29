const mongoose = require("mongoose");

const advanceSchema = new mongoose.Schema({
  id:          { type: String, required: true, unique: true },
  labourId:    { type: String, required: true },
  amount:      { type: Number, required: true, min: 0 },
  date:        { type: String, required: true },
  paymentMode: { type: String, default: "Cash" },
  utrNumber:   { type: String, default: "" },
  note:        { type: String, default: "" },
  createdAt:   { type: String, default: () => new Date().toISOString() }
});

module.exports = mongoose.model("Advance", advanceSchema);
