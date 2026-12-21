const mongoose = require("mongoose");

const miscExpenseSchema = new mongoose.Schema({
  id:        { type: String, required: true, unique: true },
  labourId:  { type: String, default: "COMPANY" },
  category:  { type: String, default: "Chai / Tea / Nashta" },
  amount:    { type: Number, required: true, min: 0 },
  date:      { type: String, required: true },
  note:      { type: String, default: "" },
  createdAt: { type: String, default: () => new Date().toISOString() }
});

module.exports = mongoose.model("MiscExpense", miscExpenseSchema);
