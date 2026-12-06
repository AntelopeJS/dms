import { computed, ref, type Ref } from "vue";
import type { MockupDataMode, MockupPageState } from "../../utils/mockup";
import { mockupPreviewPath } from "../../utils/mockupRealData";

/**
 * The data the mockup's frames draw, and the preview frame's document for it.
 * A mockup always draws its fixtures, a page converted from a live page
 * included, on a document that loads no live resource. The frame's document
 * follows the page the frame is handed, `framePage`, and keeps the one it has
 * while none is, so opening a page and coming back to the Overview boots
 * nothing.
 */
export function useMockupRealData(
  framePage: Readonly<Ref<MockupPageState | undefined>>,
) {
  const choice = ref<MockupDataMode>("sample");
  const realData = computed(() => false);
  const previewSrc = computed<string>((held) =>
    framePage.value || held === undefined
      ? mockupPreviewPath(false, "page")
      : held,
  );
  return { choice, realData, previewSrc };
}
