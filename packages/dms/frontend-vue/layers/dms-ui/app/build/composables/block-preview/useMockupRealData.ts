import { computed, ref, type Ref } from "vue";
import type { MockupDataMode, MockupPageState } from "../../utils/mockup";
import {
  liveApisOf,
  mockupPreviewPath,
  readsRealData,
} from "../../utils/mockupRealData";

/**
 * Whether the page on screen reads its live routes, and the preview frame's
 * document for it. A page converted from a live page reads them unless the
 * developer turns Real data off; any other page reads its fixtures alone, on
 * a document that refuses every live route. Switching Real data replaces the
 * frame, so no tree is drawn in the document of the other mode. On the
 * Overview the switch covers every page of the board, which draws each by the
 * same rule through `choice`. The frame's document follows the page the frame
 * is handed, `framePage`, and keeps the one it has while none is, which is
 * the fixtures-only document until a page was handed: opening a page and
 * coming back to the Overview boot nothing, and only a page that reads the
 * other mode than the last one handed replaces the document.
 */
export function useMockupRealData(
  currentPage: Readonly<Ref<MockupPageState | undefined>>,
  framePage: Readonly<Ref<MockupPageState | undefined>>,
  pages: Readonly<Ref<readonly MockupPageState[]>>,
  isOverview: Readonly<Ref<boolean>>,
  initial: MockupDataMode | undefined,
) {
  const choice = ref(initial);
  const shown = computed(() =>
    isOverview.value
      ? pages.value
      : currentPage.value
        ? [currentPage.value]
        : [],
  );
  const hasRealData = computed(() =>
    shown.value.some((page) => page.realTree !== undefined),
  );
  const realData = computed({
    get: () => shown.value.some((page) => readsRealData(page, choice.value)),
    set: (isOn: boolean) => {
      choice.value = isOn ? "real" : "sample";
    },
  });
  const liveApis = computed((held: string[] | undefined) => {
    const next = liveApisOf(pages.value);
    return held && held.join() === next.join() ? held : next;
  });
  const previewSrc = computed<string>((held) =>
    framePage.value
      ? mockupPreviewPath(
          readsRealData(framePage.value, choice.value),
          "page",
          liveApis.value,
        )
      : (held ?? mockupPreviewPath(false, "page", liveApis.value)),
  );
  return { choice, hasRealData, realData, previewSrc };
}
