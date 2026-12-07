/** @type {import("../.dependency-cruiser.cjs").Area} */
module.exports = {
  forbidden: [
    {
      name: "dms-eslint-plugin-standalone",
      severity: "error",
      from: { path: "^packages/dms-eslint-plugin/" },
      to: { path: "^packages/(?!dms-eslint-plugin/)" },
    },
  ],
};
