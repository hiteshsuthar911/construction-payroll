/**
 * seed_labours.js
 * Preloaded 52 Labours (31 Mistry & 21 Helper) with exact names, types, and daily wages.
 */

var PRESET_LABOURS_LIST = [
  { id: "LAB001", name: "SAMPAT",          type: "Mistry", dailyWage: 1650 },
  { id: "LAB002", name: "NARESH",          type: "Mistry", dailyWage: 1550 },
  { id: "LAB003", name: "NARAYAN",         type: "Mistry", dailyWage: 1550 },
  { id: "LAB004", name: "CHOTU",           type: "Mistry", dailyWage: 1500 },
  { id: "LAB005", name: "PINTU",           type: "Mistry", dailyWage: 1450 },
  { id: "LAB006", name: "SARVESH",         type: "Mistry", dailyWage: 1350 },
  { id: "LAB007", name: "SURESH",          type: "Mistry", dailyWage: 1350 },
  { id: "LAB008", name: "HIRALAL",         type: "Mistry", dailyWage: 1550 },
  { id: "LAB009", name: "DHARMENDRA",      type: "Mistry", dailyWage: 1000 },
  { id: "LAB010", name: "KHANAYA",         type: "Mistry", dailyWage: 1400 },
  { id: "LAB011", name: "SANDEEP",         type: "Mistry", dailyWage: 900  },
  { id: "LAB012", name: "SALMAN",          type: "Mistry", dailyWage: 1350 },
  { id: "LAB013", name: "RAJESH",          type: "Mistry", dailyWage: 900  },
  { id: "LAB014", name: "GULAM",           type: "Mistry", dailyWage: 1500 },
  { id: "LAB015", name: "CHIKU",           type: "Mistry", dailyWage: 1000 },
  { id: "LAB016", name: "SHARAFAT",        type: "Mistry", dailyWage: 1450 },
  { id: "LAB017", name: "IMRAN",           type: "Mistry", dailyWage: 1350 },
  { id: "LAB018", name: "SHARIF",          type: "Mistry", dailyWage: 1500 },
  { id: "LAB019", name: "SAHIL",           type: "Mistry", dailyWage: 1300 },
  { id: "LAB020", name: "SHAHNAWAZ",       type: "Mistry", dailyWage: 900  },
  { id: "LAB021", name: "RAJA",            type: "Mistry", dailyWage: 1200 },
  { id: "LAB022", name: "HIRA",            type: "Mistry", dailyWage: 1200 },
  { id: "LAB023", name: "NAUSAD",          type: "Mistry", dailyWage: 1400 },
  { id: "LAB024", name: "BABU BHAI",       type: "Mistry", dailyWage: 1500 },
  { id: "LAB025", name: "DINESH JII",      type: "Mistry", dailyWage: 1600 },
  { id: "LAB026", name: "SUJEET",          type: "Mistry", dailyWage: 925  },
  { id: "LAB027", name: "RAJU",            type: "Mistry", dailyWage: 1250 },
  { id: "LAB028", name: "BANU",            type: "Mistry", dailyWage: 1100 },
  { id: "LAB029", name: "NARAYAN UP",      type: "Mistry", dailyWage: 1100 },
  { id: "LAB030", name: "VINOD",           type: "Mistry", dailyWage: 1300 },
  { id: "LAB031", name: "VIVEK",           type: "Mistry", dailyWage: 750  },
  { id: "LAB032", name: "RAKESH",          type: "Helper", dailyWage: 800  },
  { id: "LAB033", name: "ROHIT",           type: "Helper", dailyWage: 750  },
  { id: "LAB034", name: "MANGRU",          type: "Helper", dailyWage: 750  },
  { id: "LAB035", name: "AJMUDEEN",        type: "Helper", dailyWage: 700  },
  { id: "LAB036", name: "CHANDAN",         type: "Helper", dailyWage: 750  },
  { id: "LAB037", name: "UMESH",           type: "Helper", dailyWage: 700  },
  { id: "LAB038", name: "SOHANLAL",        type: "Helper", dailyWage: 800  },
  { id: "LAB039", name: "MOHIT",           type: "Helper", dailyWage: 700  },
  { id: "LAB040", name: "JAY",             type: "Helper", dailyWage: 700  },
  { id: "LAB041", name: "RAM PARAS",       type: "Helper", dailyWage: 750  },
  { id: "LAB042", name: "JAY HIND",        type: "Helper", dailyWage: 750  },
  { id: "LAB043", name: "SHAHDAAT",        type: "Helper", dailyWage: 700  },
  { id: "LAB044", name: "ABDUL MALIK",     type: "Helper", dailyWage: 700  },
  { id: "LAB045", name: "UMAAR",           type: "Helper", dailyWage: 700  },
  { id: "LAB046", name: "SUNIL",           type: "Helper", dailyWage: 700  },
  { id: "LAB047", name: "RAKESH (WOOD H)", type: "Helper", dailyWage: 550  },
  { id: "LAB048", name: "AYUSH",           type: "Helper", dailyWage: 675  },
  { id: "LAB049", name: "HARI OM",         type: "Helper", dailyWage: 700  },
  { id: "LAB050", name: "BILAL KHAN",      type: "Helper", dailyWage: 700  },
  { id: "LAB051", name: "GOPI",            type: "Helper", dailyWage: 700  },
  { id: "LAB052", name: "AFTAB",           type: "Helper", dailyWage: 700  }
];

function buildPresetLabours() {
  var now = new Date().toISOString();
  return PRESET_LABOURS_LIST.map(function (item) {
    return {
      id: item.id,
      name: item.name,
      type: item.type,
      dailyWage: item.dailyWage,
      mobile: "",
      address: "",
      joining: "",
      aadhar: "",
      status: "Active",
      paymentMode: "Cash",
      upiId: "",
      upiApp: "",
      bankDetails: {
        accountHolderName: "",
        bankName: "",
        accountNumber: "",
        ifscCode: "",
        branchName: ""
      },
      createdAt: now
    };
  });
}

function seedPresetLaboursIfEmpty() {
  var existing = getAllLabours();
  if (existing.length === 0 && !localStorage.getItem("payroll_seed_cleared")) {
    var seeded = buildPresetLabours();
    saveLabours(seeded);
    apiRequest("POST", "/labours/bulk", seeded);
  }
}

function importAllPresetLabours() {
  var seeded = buildPresetLabours();
  localStorage.removeItem("payroll_seed_cleared");
  saveLabours(seeded);
  apiRequest("POST", "/labours/bulk", seeded);
  return seeded.length;
}
