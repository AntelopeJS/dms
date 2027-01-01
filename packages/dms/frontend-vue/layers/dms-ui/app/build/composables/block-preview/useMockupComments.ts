import { computed, nextTick, ref, watch, type Ref } from "vue";
import type { MockupPageState, MockupSpace } from "../../utils/mockup";
import {
  isCustomerNote,
  type MockupAnnotation,
  type MockupAnnotationPatch,
} from "../../utils/mockupAnnotations";
import { flowsOfState, type MockupFlow } from "../../utils/mockupFlows";
import type { MockupMode } from "../../utils/mockupModes";
import type { MockupPageStateEntry } from "../../utils/mockupPageStateEntry";
import { pageStateOf } from "../../utils/mockupPageStates";
import { notePageState } from "../../utils/mockupPins";
import type { MockupFlows } from "./useMockupFlows";
import type { MockupOverview } from "./useMockupOverview";
import type { MockupPins } from "./useMockupPins";
import type { MockupSession } from "./useMockupSession";

/** Which comments the panel lists: the open ones of the team, the open ones of the customer, or every resolved one. */
export type MockupCommentsFilter = "team" | "customer" | "resolved";

/** Where a reply to a customer's comment leaves: in the next customer file of every space, in the next one of the space titled `title`, in none the Studio can export now, or with the next deployment to the staging the comment came from. */
export type MockupReplyFile =
  | { kind: "every" }
  | { kind: "space"; title: string }
  | { kind: "none" }
  | { kind: "staging" };

/** A comment of the list: its note and number, its page and the state of it it was pinned in, and the flows that show it. */
export interface MockupComment {
  note: MockupAnnotation;
  number: number;
  /** None once its page was removed. */
  page?: MockupPageState;
  state?: MockupPageStateEntry;
  flows: MockupFlow[];
  /** On a customer's comment, the file its replies leave in; none when the mockup has no spaces to tell apart and the comment came from a file of every space. */
  replyFile?: MockupReplyFile;
}

interface CommentsOptions {
  /** The notes of the mockup, and the request that sends a reply to a customer's comment. */
  session: Pick<
    MockupSession,
    "annotations" | "updateAnnotation" | "hasRequestFailed"
  >;
  pages: Readonly<Ref<readonly MockupPageState[]>>;
  /** The spaces of the mockup, which a file of one space is exported for once there are two. */
  spaces: Readonly<Ref<readonly MockupSpace[]>>;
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

/** Where a reply to the customer's comment `note` leaves: a file holds only the comments written in a file exported as it is, the Studio exports a file of one space only once the mockup has two, and a comment fetched from the staging goes back there. */
function replyFileOf(
  note: MockupAnnotation,
  spaces: readonly MockupSpace[],
): MockupReplyFile | undefined {
  if (!isCustomerNote(note)) return undefined;
  if (note.workspace !== undefined) return { kind: "staging" };
  const canPick = spaces.length > 1;
  if (note.fileSpace === undefined) {
    return canPick ? { kind: "every" } : undefined;
  }
  const space = canPick
    ? spaces.find(({ id }) => id === note.fileSpace)
    : undefined;
  return space ? { kind: "space", title: space.title } : { kind: "none" };
}

/** The list a note belongs to. */
function filterOf(note: MockupAnnotation): MockupCommentsFilter {
  if (note.status === "resolved") return "resolved";
  return isCustomerNote(note) ? "customer" : "team";
}

/** Goes to a comment in the tab on screen, as {@link useMockupComments} says, and opens its pin's card. */
function goingToComments(
  options: CommentsOptions,
): (comment: MockupComment) => Promise<void> {
  const { mode, pins, flows } = options;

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

  return async function go(comment: MockupComment): Promise<void> {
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
  };
}

/**
 * The Comments panel of the Diagram and Flows tabs: every comment of the
 * mockup, open or resolved, with its page, its state and the flows that show
 * it. A comment belongs to its page in the state it was pinned in, so the
 * diagram shows it on its page and every step that draws that state shows it
 * too. A click on one goes to it in the tab on screen: its step on the flow
 * shown, else on the first flow that shows it, in Flows; its page on the
 * diagram, or the page itself when a page is open, in Diagram. A customer's
 * comment opens its conversation too, where the user sends a reply. The panel
 * opens on the team's open comments, else the customer's, else the resolved
 * ones.
 */
export function useMockupComments(options: CommentsOptions) {
  const { mode, flows, session } = options;
  const isOpen = ref(false);
  const filter = ref<MockupCommentsFilter>("team");
  const talking = ref<string>();
  const pageById = computed(
    () => new Map(options.pages.value.map((page) => [page.id, page])),
  );
  const all = computed((): MockupComment[] =>
    session.annotations.value.map((note, index) => {
      const page =
        note.page === undefined ? undefined : pageById.value.get(note.page);
      const name = page && notePageState(note, page);
      return {
        note,
        number: index + 1,
        page,
        state: page && pageStateOf(page, name),
        flows: page ? flowsOfState(flows.all.value, page.id, name) : [],
        replyFile: replyFileOf(note, options.spaces.value),
      };
    }),
  );
  const counts = computed(() => {
    const counted: Record<MockupCommentsFilter, number> = {
      team: 0,
      customer: 0,
      resolved: 0,
    };
    for (const note of session.annotations.value) counted[filterOf(note)] += 1;
    return counted;
  });
  watch(isOpen, (isShown) => {
    if (!isShown) talking.value = undefined;
    if (!isShown || talking.value !== undefined) return;
    const { team, customer } = counts.value;
    filter.value = team ? "team" : customer ? "customer" : "resolved";
  });
  watch(mode, (now) => {
    if (now !== "pages" && now !== "flows") isOpen.value = false;
  });
  const go = goingToComments(options);

  return {
    isOpen,
    filter,
    /** How many comments each list holds. */
    counts,
    shown: computed(() =>
      all.value.filter(({ note }) => filterOf(note) === filter.value),
    ),
    /** The customer's comment whose conversation the panel shows. */
    conversation: computed(() =>
      all.value.find(({ note }) => note.id === talking.value),
    ),
    choose: (next: MockupCommentsFilter) => {
      filter.value = next;
    },
    /** Goes to `comment`, and shows its conversation when it is a customer's. */
    pick: async (comment: MockupComment): Promise<void> => {
      if (isCustomerNote(comment.note)) talking.value = comment.note.id;
      await go(comment);
    },
    /** Opens the panel on the conversation of the customer's comment `id`, as a click on its pin's card asks. */
    converse: (id: string): void => {
      const note = session.annotations.value.find((entry) => entry.id === id);
      if (!note || !isCustomerNote(note)) return;
      filter.value = filterOf(note);
      talking.value = id;
      isOpen.value = true;
    },
    /** Back to the list from a conversation. */
    leave: () => {
      talking.value = undefined;
    },
    /** Sends the user's reply to a customer's comment; false when it was not saved. */
    reply: async (
      id: string,
      reply: NonNullable<MockupAnnotationPatch["reply"]>,
    ): Promise<boolean> => {
      await session.updateAnnotation(id, { reply });
      return !session.hasRequestFailed.value;
    },
    toggle: () => {
      isOpen.value = !isOpen.value;
    },
    close: () => {
      isOpen.value = false;
    },
  };
}

export type MockupComments = ReturnType<typeof useMockupComments>;
