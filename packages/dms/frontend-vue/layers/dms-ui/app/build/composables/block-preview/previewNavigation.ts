import { shallowRef, type Ref } from "vue";
import type { PreviewTheme } from "../../utils/blockPreview";
import {
  previewNavigateMessage,
  previewSectionEditMessage,
  previewTenantMessage,
  type PreviewHeader,
  type PreviewNavigation,
} from "../../utils/blockPreviewMessages";
import type { MockupSectionEdit } from "../../utils/mockupSections";

/** A color mode the user menu offers: a theme, or the system's. */
export type PreviewColorMode = PreviewTheme | "system";

/**
 * The theme and language of the preview, which its user menu changes in
 * place of the user's settings: a pick shows in the preview alone, and is
 * never stored.
 */
export interface PreviewPreferences {
  colorMode: Readonly<Ref<PreviewColorMode | undefined>>;
  setColorMode: (mode: PreviewColorMode) => void;
  setLocale: (locale: string) => void;
}

/** Set while the page is a preview embedded in another page, which owns the user's settings. */
export const previewPreferences = shallowRef<PreviewPreferences>();

/** Marks an open menu, popover or dialog of the page. */
export const DISMISSABLE_LAYER = "[data-dismissable-layer]";

/**
 * The sidebar the last `render` asked the preview to draw, read by the
 * preview's layout. Only ever written in the browser, from a message.
 */
export const previewNavigation = shallowRef<PreviewNavigation>();

/**
 * The page header the last `render` asked the preview to draw, read by the
 * preview and its layout. Only ever written in the browser, from a message.
 */
export const previewHeader = shallowRef<PreviewHeader>();

/** Marks the page header, whose click picks the page while inspecting. */
export const PREVIEW_HEADER_ATTRIBUTE = "data-dms-preview-header";

/** Marks the sidebar, whose clicks reach it even while inspecting. */
export const PREVIEW_NAVIGATION_ATTRIBUTE = "data-dms-preview-navigation";

/** Marks the element holding the sidebar and the blocks, whose height the preview reports. */
export const PREVIEW_FRAME_ATTRIBUTE = "data-dms-preview-frame";

/** Tells the embedding page the page `id` was picked, on the row `record` when a link names one. */
export function requestPreviewPage(id: string, record?: string): void {
  if (window.parent === window) return;
  window.parent.postMessage(previewNavigateMessage(id, record), "*");
}

/** Hands the embedding page a change of the sidebar's sections, which it writes to the spec. */
export function requestSectionEdit(edit: MockupSectionEdit): void {
  if (window.parent === window) return;
  window.parent.postMessage(previewSectionEditMessage(edit), "*");
}

/** Tells the embedding page the workspace switcher picked the tenant `id`. */
export function requestPreviewTenant(id: string): void {
  if (window.parent === window) return;
  window.parent.postMessage(previewTenantMessage(id), "*");
}
