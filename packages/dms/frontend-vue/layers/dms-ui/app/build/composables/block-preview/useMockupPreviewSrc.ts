import { computed, type Ref } from "vue";
import type { MockupPageState } from "../../utils/mockup";
import { mockupPreviewPath } from "../../utils/mockupPreview";

/**
 * The preview frame's document. A mockup always draws its fixtures, a page
 * converted from a live page included, on a document that loads no live
 * resource. The frame's document
 * follows the page the frame is handed, `framePage`, and keeps the one it has
 * while none is, so opening a page and coming back to the Overview boots
 * nothing.
 */
export function useMockupPreviewSrc(
  framePage: Readonly<Ref<MockupPageState | undefined>>,
) {
  const previewSrc = computed<string>((held) =>
    framePage.value || held === undefined ? mockupPreviewPath("page") : held,
  );
  return { previewSrc };
}
