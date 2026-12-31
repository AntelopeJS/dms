import { computed, nextTick, ref, watch, type Ref } from "vue";
import type { MockupPageState } from "../../utils/mockup";
import type {
  MockupAnnotation,
  MockupAnnotationStatus,
} from "../../utils/mockupAnnotations";
import { flowsOfState, type MockupFlow } from "../../utils/mockupFlows";
import type { MockupMode } from "../../utils/mockupModes";
import type { MockupPageStateEntry } from "../../utils/mockupPageStateEntry";
import { pageStateOf } from "../../utils/mockupPageStates";
import { notePageState } from "../../utils/mockupPins";
import type { MockupFlows } from "./useMockupFlows";
import type { MockupOverview } from "./useMockupOverview";
import type { MockupPins } from "./useMockupPins";

/** A comment of the list: its note and number, its page and the state of it it was pinned in, and the flows that show it. */
interface MockupComment {
  note: MockupAnnotation;
  number: number;
  /** None once its page was removed. */
  page?: MockupPageState;
  state?: MockupPageStateEntry;
  flows: MockupFlow[];
}

interface CommentsOptions {
  annotations: Readonly<Ref<readonly MockupAnnotation[]>>;
  pages: Readonly<Ref<readonly MockupPageState[]>>;
  mode: Ref<MockupMode>;
  /** The space shown, which a comment on a page of another space switches. */
  space: Ref<string | undefined>;
  isOverview: Readonly<Ref<boolean>>;
  viewedPage: Readonly<Ref<MockupPageState | undefined>>;
  pageState: Readonly<Ref<MockupPageStateEntry | undefined>>;
  pins: Pick<MockupPins, "openId" | "openOn">;
  overview: Pick<MockupOverview, "pick" | "focus">;
  flows: Pick<
    MockupFlows,
    "all" | "flow" | "picked" | "open" | "showInDiagram"
  >;
  openPage: (page: string, record?: string, state?: string) => void;
}

/**
 * The Comments panel of the Diagram and Flows tabs: every comment of the
 * mockup, open or resolved, with its page, its state and the flows that show
 * it. A comment belongs to its page in the state it was pinned in, so the
 * diagram shows it on its page and every step that draws that state shows it
 * too. A click on one goes to it in the tab on screen: its step on the flow
 * shown, else on the first flow that shows it, in Flows; its page on the
 * diagram, or the page itself when a page is open, in Diagram. The panel opens
 * on the resolved comments when none is open.
 */
export function useMockupComments(options: CommentsOptions) {
  const { mode, pins, flows } = options;
  const isOpen = ref(false);
  const status = ref<MockupAnnotationStatus>("open");
  const pageById = computed(
    () => new Map(options.pages.value.map((page) => [page.id, page])),
  );
  const all = computed((): MockupComment[] =>
    options.annotations.value.map((note, index) => {
      const page =
        note.page === undefined ? undefined : pageById.value.get(note.page);
      const name = page && notePageState(note, page);
      return {
        note,
        number: index + 1,
        page,
        state: page && pageStateOf(page, name),
        flows: page ? flowsOfState(flows.all.value, page.id, name) : [],
      };
    }),
  );
  const hasOpen = computed(() =>
    options.annotations.value.some((note) => note.status === "open"),
  );
  watch(isOpen, (isShown) => {
    if (isShown) status.value = hasOpen.value ? "open" : "resolved";
  });
  watch(mode, (now) => {
    if (now !== "pages" && now !== "flows") isOpen.value = false;
  });

  async function showSpaceOf(page: MockupPageState): Promise<void> {
    const shown = options.space.value;
    if (shown === undefined || shown === page.space) return;
    options.space.value = page.space;
    await nextTick();
  }

  function goInFlows(comment: MockupComment, page: MockupPageState): void {
    const shown = flows.flow.value;
    const flow =
      comment.flows.find(({ id }) => id === shown?.id) ?? comment.flows[0];
    if (!flow) return;
    flows.open(flow.id, page.id, comment.state?.name);
    pins.openOn.value = flows.picked.value;
  }

  function goInDiagram(comment: MockupComment, page: MockupPageState): void {
    const state = comment.state?.name;
    if (!options.isOverview.value) {
      const isShown =
        options.viewedPage.value?.id === page.id &&
        options.pageState.value?.name === state;
      if (!isShown) options.openPage(page.id, undefined, state);
    } else if (mode.value === "pages") {
      options.overview.pick(page.id);
      options.overview.focus(page.id);
    } else {
      flows.showInDiagram(page.id);
    }
    pins.openOn.value = undefined;
  }

  async function go(comment: MockupComment): Promise<void> {
    const { page } = comment;
    pins.openId.value = comment.note.id;
    pins.openOn.value = undefined;
    if (!page) return;
    await showSpaceOf(page);
    if (mode.value === "flows" && comment.flows.length > 0) {
      goInFlows(comment, page);
    } else {
      goInDiagram(comment, page);
    }
  }

  return {
    isOpen,
    /** Which comments the panel lists: the open ones, or the resolved ones. */
    status,
    shown: computed(() =>
      all.value.filter(({ note }) => note.status === status.value),
    ),
    choose: (next: MockupAnnotationStatus) => {
      status.value = next;
    },
    toggle: () => {
      isOpen.value = !isOpen.value;
    },
    close: () => {
      isOpen.value = false;
    },
    go,
  };
}

export type MockupComments = ReturnType<typeof useMockupComments>;
