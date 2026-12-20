const mongoose = require("mongoose");

const attendanceSchema = new mongoose.Schema({
  date:        { type: String, required: true }, // YYYY-MM-DD
  labourId:    { type: String, required: true },
  status:      { type: String, enum: ["Present", "Absent"], default: "Absent" },
  shift:       { type: String, enum: ["Absent", "Half Day", "Full Day", "1.5 Day"], default: "Absent" },
  dayValue:    { type: Number, default: 0 }, // 0, 0.5, 1, 1.5
  hoursWorked: { type: Number, default: 0 }, // 0, 4, 8, 12
  halfDay:     { type: Boolean, default: false },
  otHours:     { type: Number, default: 0 },
  otWage:      { type: Number, default: 0 },
  wageEarned:  { type: Number, default: 0 },
  note:        { type: String, default: "" },
  inTime:      { type: String, default: "" },
  outTime:     { type: String, default: "" },
  inPhoto:     { type: String, default: "" },
  outPhoto:    { type: String, default: "" },
  inLocation:  {
    lat:            { type: Number, default: null },
    lng:            { type: Number, default: null },
    distanceMeters: { type: Number, default: null }
  },
  outLocation: {
    lat:            { type: Number, default: null },
    lng:            { type: Number, default: null },
    distanceMeters: { type: Number, default: null }
  }
});

attendanceSchema.index({ date: 1, labourId: 1 }, { unique: true });

module.exports = mongoose.model("Attendance", attendanceSchema);
