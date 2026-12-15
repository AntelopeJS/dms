import { shallowRef } from "vue";
import {
  previewModulesMessage,
  previewNavigateMessage,
  previewSectionEditMessage,
  previewTenantMessage,
  type PreviewNavigation,
  type PreviewRenderMessage,
} from "../../utils/blockPreviewMessages";
import type { PreviewHeader } from "../../utils/previewHeader";
import type { PreviewPageLayout } from "../../utils/previewPageLayout";
import type { MockupSectionEdit } from "../../utils/mockupSections";
import { postToParent } from "./previewParent";

/**
 * The language of the preview, which its user menu changes in place of the
 * user's settings: a pick shows in the preview alone, and is never stored.
 */
export interface PreviewPreferences {
  setLocale: (locale: string) => void;
}

/**
 * Whether sketches are drawn in their frame, hatched and labelled New component,
 * which tells them from blocks while the mockup is edited. The embedding page
 * turns it off while it previews the page, by turning inspecting off, so the
 * page and its sidebar draw their sketches bare, as the built app will.
 */
export const previewSketchesFramed = shallowRef(true);

/** Set while the page is a preview embedded in another page, which owns the user's settings. */
export const previewPreferences = shallowRef<PreviewPreferences>();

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

/**
 * Whether the embedding page selected the page header, which the preview keeps
 * outlined. Only ever written in the browser, from a message.
 */
export const previewHeaderSelected = shallowRef(false);

/**
 * The layout the last `render` asked the preview to draw the page in, read by
 * the preview and its layout. Only ever written in the browser, from a message.
 */
export const previewPageLayout = shallowRef<PreviewPageLayout>();

/**
 * Whether the preview's layout pads the page off the edges of its frame, as
 * `?state=` or the last `render` that named it said; padded when neither did.
 * Only ever written in the browser.
 */
export const previewPadding = shallowRef<boolean>();

/** Takes the sidebar, header and layout `message` asks for, in place of the last render's, and its padding when it names one. */
export function takeRenderChrome(message: PreviewRenderMessage): void {
  previewNavigation.value = message.navigation;
  previewHeader.value = message.header;
  previewPageLayout.value = message.pageLayout;
  previewPadding.value = message.padding ?? previewPadding.value;
}

/** Marks the page header, whose click selects it while inspecting. */
export const PREVIEW_HEADER_ATTRIBUTE = "data-dms-preview-header";

/** Marks the page header while it is the selection, which outlines it. */
export const PREVIEW_HEADER_SELECTED_ATTRIBUTE =
  "data-dms-preview-header-selected";

/** Marks the sidebar and the module store, whose clicks reach them even while inspecting. */
export const PREVIEW_NAVIGATION_ATTRIBUTE = "data-dms-preview-navigation";

/** Marks the element holding the sidebar and the blocks, whose height the preview reports. */
export const PREVIEW_FRAME_ATTRIBUTE = "data-dms-preview-frame";

/** Tells the embedding page the page `id` was picked, on the row `record` when a link names one. */
export function requestPreviewPage(id: string, record?: string): void {
  postToParent(previewNavigateMessage(id, record));
}

/** Hands the embedding page a change of the sidebar's sections, which it writes to the spec. */
export function requestSectionEdit(edit: MockupSectionEdit): void {
  postToParent(previewSectionEditMessage(edit));
}

/** Tells the embedding page the sidebar's Modules button, or its Back entry in a module, was picked: it opens the module store. */
export function requestModuleStore(): void {
  postToParent(previewModulesMessage());
}

/** Tells the embedding page the workspace switcher picked the tenant `id`. */
export function requestPreviewTenant(id: string): void {
  postToParent(previewTenantMessage(id));
}
