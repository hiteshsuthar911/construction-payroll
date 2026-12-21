const mongoose = require("mongoose");

const challanSchema = new mongoose.Schema({
  id:        { type: String, required: true, unique: true },
  challanNo: { type: String, required: true },
  date:      { type: String, required: true },
  partyName: { type: String, required: true },
  vehicleNo: { type: String, default: "" },
  material:  { type: String, required: true },
  quantity:  { type: String, default: "" },
  amount:    { type: Number, default: 0, min: 0 },
  status:    { type: String, enum: ["Received", "Pending", "Verified"], default: "Received" },
  photo:     { type: String, default: "" },
  note:      { type: String, default: "" },
  createdAt: { type: String, default: () => new Date().toISOString() }
});

module.exports = mongoose.model("Challan", challanSchema);
