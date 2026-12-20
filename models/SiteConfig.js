const mongoose = require("mongoose");

const siteConfigSchema = new mongoose.Schema({
  key:             { type: String, required: true, unique: true, default: "default" },
  siteName:        { type: String, default: "MTS DECOR Construction Site" },
  latitude:        { type: Number, default: null },
  longitude:       { type: Number, default: null },
  radiusMeters:    { type: Number, default: 150, min: 10 },
  requireLocation: { type: Boolean, default: true },
  updatedAt:       { type: String, default: () => new Date().toISOString() }
});

module.exports = mongoose.model("SiteConfig", siteConfigSchema);
