/**
 * @typedef {import("@antelopejs/dms/e2e").Ctx} Ctx
 */

/** The postMessage channel of /dms-preview. */
export const CHANNEL = "dms-preview";
/** The KpiCard tree the preview journeys draw. */
export const KPI = { type: "KpiCard", options: { title: "Revenue", staticValue: 48200, staticDelta: 12.4, showDelta: true } };

/** `state` as the `?state=` parameter of /dms-preview. */
export function stateParam(state) {
  return Buffer.from(JSON.stringify(state)).toString("base64url");
}

/** A signed-out tab, the visitor of the public preview page. */
export async function previewTab(/** @type {Ctx} */ ctx) {
  return ctx.tab("stranger", "preview");
}
