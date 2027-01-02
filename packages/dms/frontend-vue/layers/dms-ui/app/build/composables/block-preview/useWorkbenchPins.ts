import { computed, type Ref } from "vue";
import type { PreviewBlockRect } from "../../utils/blockPreviewMessages";
import type { MockupPageState } from "../../utils/mockup";
import type { MockupMode } from "../../utils/mockupModes";
import type { MockupPageStateEntry } from "../../utils/mockupPageStateEntry";
import type { PinCanvas } from "../../utils/mockupPins";
import type { MockupSpecDocument } from "../../utils/mockupSpec";
import type { MockupFlows } from "./useMockupFlows";
import type { MockupOverview } from "./useMockupOverview";
import type { useMockupPageFrame } from "./useMockupPageFrame";
import { useMockupPins, type MockupPins } from "./useMockupPins";
import type { MockupSession } from "./useMockupSession";
import type { MockupVersions } from "./useMockupVersions";

type PageFrame = Pick<
  ReturnType<typeof useMockupPageFrame>,
  "frameWidth" | "frameHeight" | "pageHeightOf" | "sketchStates" | "toFrame"
>;

interface WorkbenchPinsOptions {
  session: MockupSession;
  spec: Readonly<Ref<MockupSpecDocument | undefined>>;
  mode: Readonly<Ref<MockupMode>>;
  pages: Readonly<Ref<readonly MockupPageState[]>>;
  isOverview: Readonly<Ref<boolean>>;
  viewedPage: Readonly<Ref<MockupPageState | undefined>>;
  pageState: Readonly<Ref<MockupPageStateEntry | undefined>>;
  history: Pick<MockupVersions, "previewing">;
  overview: Pick<MockupOverview, "canvases" | "toFrame" | "heightOf">;
  flows: Pick<MockupFlows, "canvases" | "toFrame">;
  /** Where the blocks of the page in view sit. */
  rects: Readonly<Ref<readonly PreviewBlockRect[]>>;
  /** The frame of the page in view, which is made after its pins. */
  frame: () => PageFrame;
  /** Shows the conversation on a customer's comment in the Comments panel, which is made after the pins. */
  converse: (id: string) => void;
}

/** Where the pins draw on each view: the steps of the flow shown in Flows, every page on the diagram, else the page in view. */
export function useWorkbenchPins(options: WorkbenchPinsOptions): MockupPins {
  const { mode, isOverview, overview, flows } = options;
  const isFlows = computed(() => mode.value === "flows");
  return useMockupPins({
    session: options.session,
    spec: options.spec,
    pages: options.pages,
    canvases: computed((): readonly PinCanvas[] => {
      if (isFlows.value) return flows.canvases.value;
      if (isOverview.value) return overview.canvases.value;
      const page = options.viewedPage.value;
      if (!page) return [];
      const frame = options.frame();
      return [
        {
          page,
          blocks: options.rects.value,
          width: frame.frameWidth.value,
          height: frame.frameHeight.value,
          pageHeight: frame.pageHeightOf(overview.heightOf(page.id)),
          states: frame.sketchStates.of(page.id),
          pageState: options.pageState.value?.name,
        },
      ];
    }),
    toFrame: (client) => {
      if (isFlows.value) return flows.toFrame(client);
      return isOverview.value
        ? overview.toFrame(client)
        : options.frame().toFrame(client);
    },
    previewed: computed(() => options.history.previewing.value?.annotations),
    converse: options.converse,
  });
}
