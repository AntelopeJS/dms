import type { Component } from "vue";
import { PUBLIC_COMPONENT_SLOTS } from "./publicComponents.generated";

/**
 * The internal components the DMS's own pages name: the sections and inputs
 * of its settings pages. A page may name these and the public components,
 * and no other component of the DMS layers.
 */
export const DMS_PAGE_SECTIONS: ReadonlySet<string> = new Set([
  "DmsAgentConsent",
  "DmsAiExclusionEditor",
  "DmsAppearanceAccessibility",
  "DmsAppearanceScale",
  "DmsAppearanceSidebar",
  "DmsAppearanceTheme",
  "DmsAuditEventDrawer",
  "DmsMemberRolePicker",
  "DmsNotificationInboxDisplay",
  "DmsNotificationPreferencesForm",
  "DmsProfileAccountData",
  "DmsProfilePersonalInfo",
  "DmsProfilePreferencesSummary",
  "DmsProfileSecuritySummary",
  "DmsRegionFormatPreview",
  "DmsRegionTimeZoneInput",
  "DmsSecurityEmail",
  "DmsSecurityPassword",
  "DmsSecurityProviders",
  "DmsSecuritySessions",
  "DmsSecurityStatus",
  "DmsSecurityTwoFactor",
]);

const internalComponents = new WeakSet<Component>();

/**
 * Records `component`, registered under `name` from a layer's `app/build/`,
 * as one a page may not draw, unless `name` is one of the
 * {@link DMS_PAGE_SECTIONS}. A component a module registers under the same
 * name is another object, and stays drawable.
 */
export function markInternalComponent(
  name: string,
  component: Component,
): void {
  if (!DMS_PAGE_SECTIONS.has(name)) internalComponents.add(component);
}

/** Whether a page may not draw `component`: an internal component of the DMS layers. */
export function isInternalComponent(component: Component): boolean {
  return internalComponents.has(component);
}

function normalizedName(name: string): string {
  return name
    .replace(/^lazy/i, "")
    .replace(/[^a-z0-9]/gi, "")
    .toLowerCase();
}

const SLOTS_BY_NAME: ReadonlyMap<string, readonly string[] | null> = new Map(
  Object.entries(PUBLIC_COMPONENT_SLOTS).map(([name, slots]) => [
    normalizedName(name),
    slots,
  ]),
);

/**
 * Whether a page may fill `slot` of the component registered as `name`: a
 * slot the public component renders, or any slot when the component names
 * its slots at run time or is no public component of the DMS layers.
 */
export function isDeclaredSlot(
  name: string | undefined,
  slot: string,
): boolean {
  const slots = name ? SLOTS_BY_NAME.get(normalizedName(name)) : undefined;
  return !slots || slots.includes(slot);
}
