/** @type {import("../.dependency-cruiser.cjs").Area} */
module.exports = {
  forbidden: [
    {
      name: "dms-design-standalone",
      severity: "error",
      from: { path: "^packages/dms-design/" },
      to: { path: "^packages/(?!dms-design/)" },
    },
  ],
};
