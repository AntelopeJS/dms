import {
  computed,
  type ComputedRef,
  defineComponent,
  h,
  onScopeDispose,
  type Ref,
  ref,
  shallowReactive,
  watch,
} from "vue";
import {
  type CustomerFileData,
  type CustomerPage,
  type CustomerPicture,
  fillText,
} from "../customerFile";
import { type CustomerMail, customerMail } from "../customerMail";
import { followPointer, liveVersion, onLiveFeedback } from "./live";
import { cursorVersion } from "./cursors";
import { type FileTool, useFileTool } from "./canvasTool";
import { button } from "./controls";
import { CustomerCommentList } from "./CustomerCommentList";
import { CustomerDiagram } from "./CustomerDiagram";
import { fileHeader, fileNav, type FileMode } from "./CustomerFileBars";
import { CustomerFlows } from "./CustomerFlows";
import {
  CustomerPageView,
  type PageViewActions,
  type PinPlace,
} from "./CustomerPageView";
import { CustomerQuestions } from "./CustomerQuestions";
import { CustomerSendDialog, saveMail } from "./CustomerSendDialog";
import type { CustomerLive } from "../customerLive";
import type { PagePoint } from "./pagePoint";
import { useComments } from "./useComments";

const pageOfHash = () => {
  try {
    return decodeURIComponent(location.hash.slice(1));
  } catch {
    return "";
  }
};

/** The pages one opens in turn: each page, then each of its states. */
function pagesInTurn(file: CustomerFileData): CustomerPage[] {
  return file.pages.flatMap((page) => [page, ...(page.states ?? [])]);
}

function useOpenPage(pages: ComputedRef<CustomerPage[]>) {
  const id = ref(pageOfHash());
  const onHashChange = () => {
    id.value = pageOfHash();
  };
  addEventListener("hashchange", onHashChange);
  onScopeDispose(() => removeEventListener("hashchange", onHashChange));
  return {
    index: computed(() =>
      pages.value.findIndex((page) => page.id === id.value),
    ),
    open: (page: string): void => {
      id.value = page;
      location.hash = encodeURIComponent(page);
    },
  };
}

/** `page` and its states with the pictures of a version sent before, by id: one that version did not have shows none. */
function inVersion(
  page: CustomerPage,
  pictures: Readonly<Record<string, CustomerPicture>>,
): CustomerPage {
  const { picture: _now, states, ...rest } = page;
  const picture = Object.hasOwn(pictures, page.id)
    ? pictures[page.id]
    : undefined;
  return {
    ...rest,
    ...(picture && { picture }),
    ...(states && {
      states: states.map((state) => inVersion(state, pictures)),
    }),
  };
}

const NO_VIEW = {
  pages: [],
  diagram: { frames: [], sections: [], arrows: [] },
  spaces: [],
  flows: [],
};

/**
 * The version shown, none for the file's own, and the file as it shows it.
 * A version sent before shows the file's pages with its pictures, and says a
 * page was not in it. On the staging, an older version shows its own title,
 * pages, diagram, spaces and flows, which the Studio sends once it is picked,
 * and nothing while they come or when the Studio did not draw it.
 */
function useVersionShown(file: CustomerFileData, isLive: boolean) {
  const latest = new Map(pagesInTurn(file).map((page) => [page.id, page]));
  const version = ref<number>();
  const old = computed(() =>
    file.versions.find(({ number }) => number === version.value),
  );
  const isUndrawn = computed(() => isLive && old.value?.drawn === false);
  const view = computed(() => {
    const shown = old.value;
    return isLive && shown?.drawn ? liveVersion(shown.number) : undefined;
  });
  const shownFile = computed((): CustomerFileData => {
    const sent = old.value;
    if (!sent) return file;
    if (isLive) return { ...file, ...NO_VIEW, ...view.value };
    return {
      ...file,
      pages: file.pages.map((page) => inVersion(page, sent.pictures)),
    };
  });
  const inTurn = computed(() => pagesInTurn(shownFile.value));
  return {
    latest,
    version,
    old,
    isUndrawn,
    /** On the staging, an older version whose view has not come, or that has none. */
    isBlank: computed(() => isLive && old.value !== undefined && !view.value),
    file: shownFile,
    inTurn,
    pages: computed(() => new Map(inTurn.value.map((page) => [page.id, page]))),
    texts: computed(() => {
      const shown = old.value;
      if (!shown || isLive) return file.texts;
      return {
        ...file.texts,
        no_picture: fillText(file.texts.not_in_version, {
          number: shown.number,
        }),
      };
    }),
  };
}

/** What the file shows while no page is open, and in which space and flow, of the version `shown`. */
function useFileView(shown: ComputedRef<CustomerFileData>) {
  const mode = ref<FileMode>(shown.value.flows.length > 0 ? "flows" : "pages");
  const space = ref<string>();
  const flow = ref<string>();
  return {
    mode,
    space,
    flow,
    flows: computed(() =>
      shown.value.flows.filter(
        (entry) =>
          space.value === undefined || entry.spaces?.includes(space.value),
      ),
    ),
    diagram: computed(
      () =>
        shown.value.spaces.find(({ id }) => id === space.value)?.diagram ??
        shown.value.diagram,
    ),
  };
}

interface FileState {
  file: CustomerFileData;
  live: CustomerLive | undefined;
  page: ComputedRef<CustomerPage | undefined>;
  open: (page: string) => void;
  comments: ReturnType<typeof useComments>;
  shown: ReturnType<typeof useVersionShown>;
  view: ReturnType<typeof useFileView>;
  pageView: Ref<PageViewActions | undefined>;
  tool: FileTool;
}

/**
 * Keeps a file shown live as a reload would show it: the conversations, the
 * other members' words, and the member's own that changed elsewhere, each
 * time the Studio sends them; and tells the Studio where the member points on
 * the version shown, whose cursors alone it draws.
 */
function followLive(
  file: CustomerFileData,
  live: CustomerLive,
  { kept }: ReturnType<typeof useComments>,
  shown: ReturnType<typeof useVersionShown>,
): void {
  const version = computed(() => shown.old.value?.number ?? file.version ?? 0);
  watch(
    version,
    (number) => {
      cursorVersion.value = number;
    },
    { immediate: true },
  );
  onScopeDispose(
    onLiveFeedback((next) => {
      file.conversations = next.conversations;
      live.others = next.others;
      kept.apply(next.own);
    }),
  );
  followPointer(() => version.value);
}

/** The comments of the file and the conversations on earlier ones, beside what it shows. */
function commentList({
  file,
  live,
  page,
  open,
  comments,
  shown,
  pageView,
}: FileState) {
  const { kept } = comments;
  return h(CustomerCommentList, {
    comments: comments.numbered.value,
    conversations: file.conversations,
    answers: kept.answers.value,
    otherReplies: live?.others.replies ?? [],
    pages: shown.latest,
    heading: comments.heading.value,
    current: comments.current.value,
    isKept: kept.isKept.value,
    canAdd: page.value !== undefined && !shown.old.value,
    version: file.version,
    texts: file.texts,
    onAdd: () => {
      const { current } = comments;
      if (current.value !== undefined) comments.settle(current.value);
      pageView.value?.pinInView();
    },
    onClose: () => {
      comments.isListOpen.value = false;
    },
    onPick: comments.pick,
    onWrite: kept.write,
    onFocus: (id: string) => {
      comments.current.value = id;
    },
    onSettle: comments.settle,
    onRemove: kept.remove,
    onAnswer: kept.answer,
    onOpen: open,
  });
}

/** The page open at its full size, read only in a version sent before. */
function pageShown(state: FileState, page: CustomerPage) {
  const { comments, shown } = state;
  const isOld = Boolean(shown.old.value);
  return h(CustomerPageView, {
    ref: state.pageView,
    page,
    comments: isOld
      ? []
      : comments.numbered.value.filter((entry) => entry.page === page.id),
    current: comments.current.value,
    isReadOnly: isOld,
    texts: shown.texts.value,
    onPin: (place: PinPlace) => comments.pin({ page: page.id, ...place }),
    onPick: comments.pick,
  });
}

/** What the canvases of All pages and Flows draw and do besides their pages: the pins, on the version the file was made with alone, the tool, and the comments they place and pick. */
function canvasOf({ comments, shown, tool }: FileState) {
  const isOld = Boolean(shown.old.value);
  return {
    pages: shown.pages.value,
    counts: comments.counts.value,
    comments: isOld ? [] : comments.numbered.value,
    currentComment: comments.current.value,
    tool,
    canComment: !isOld,
    texts: shown.texts.value,
    onPin: (point: PagePoint) => comments.pin(point),
  };
}

/** What the file shows under its bars: the view picked or the page open, then the comments. On the staging, an older version without a view shows only that it has no pictures. */
function mainContent(state: FileState) {
  const { file, live, open, comments, shown, view } = state;
  const page = state.page.value;
  const mode = view.mode.value;
  const flowsById = new Map(file.flows.map((entry) => [entry.id, entry]));
  const old = shown.old.value;
  if (shown.isBlank.value && mode !== "questions") {
    return [
      h("div", { class: "cf-stage cf-blank" }, [
        shown.isUndrawn.value &&
          old &&
          h(
            "p",
            { class: "cf-empty", "data-undrawn": "" },
            fillText(file.texts.version_undrawn, { number: old.number }),
          ),
      ]),
      comments.isListOpen.value && commentList(state),
    ];
  }
  return [
    mode === "flows" &&
      !page &&
      h(CustomerFlows, {
        ...canvasOf(state),
        flows: view.flows.value,
        current: view.flow.value,
        onPick: (id: string) => {
          view.flow.value = id;
        },
        onPickComment: comments.show,
        onOpen: open,
      }),
    h(CustomerDiagram, {
      ...canvasOf(state),
      isShown: !page && mode === "pages",
      diagram: view.diagram.value,
      onPick: comments.show,
      onOpen: open,
    }),
    mode === "questions" &&
      !page &&
      h(CustomerQuestions, {
        questions: file.questions,
        answers: comments.kept.questionAnswers.value,
        otherAnswers: live?.others.answers ?? [],
        flows: flowsById,
        pages: shown.latest,
        texts: file.texts,
        onAnswer: comments.kept.answerQuestion,
        onFlow: (id: string) => {
          view.space.value = undefined;
          view.flow.value = id;
          view.mode.value = "flows";
          open("");
        },
        onPage: open,
      }),
    page && pageShown(state, page),
    comments.isListOpen.value && commentList(state),
  ];
}

/** The notice over an older version, sent before or on the staging made before, with the way back to the file's own. */
function versionBanner({ file, live, shown }: FileState) {
  const old = shown.old.value;
  const { texts } = file;
  const made = shown.isUndrawn.value
    ? texts.version_undrawn_notice
    : texts.version_made_notice;
  const notice = live ? made : texts.version_notice;
  return (
    old &&
    h("div", { class: "cf-banner", role: "status" }, [
      h(
        "p",
        fillText(notice, {
          number: old.number,
          date: old.sentOn,
        }),
      ),
      button({
        label: file.texts.version_see_latest,
        look: "outline",
        onClick: () => {
          shown.version.value = undefined;
        },
      }),
    ])
  );
}

/**
 * The file a customer opens: the flows by role, every page on the diagram,
 * the questions, each page at its full size with the comments pinned on it,
 * the replies of the team to their earlier comments, the versions sent before,
 * and the mail that sends comments and answers back. A comment made from a
 * flow and one made from All pages are one comment on the same page and state.
 * Shown `live` on the staging Studio, it sends no mail: the Studio saves each
 * comment, reply and answer as it changes, and it shows the other members'.
 */
export const CustomerFile = defineComponent(
  (props: { file: CustomerFileData; live?: CustomerLive }) => {
    const live = props.live && shallowReactive({ ...props.live });
    const file = live ? shallowReactive({ ...props.file }) : props.file;
    const shown = useVersionShown(file, live !== undefined);
    const { inTurn } = shown;
    const { index, open } = useOpenPage(inTurn);
    const view = useFileView(shown.file);
    const page = computed(() => inTurn.value[index.value]);
    const comments = useComments(file, page, open, live);
    const { kept } = comments;
    if (live) followLive(file, live, comments, shown);
    const tool = useFileTool({
      isCanvasShown: () =>
        !page.value &&
        !shown.isBlank.value &&
        (view.mode.value === "pages" || view.mode.value === "flows"),
      canComment: () => !shown.old.value,
    });
    const mail = ref<CustomerMail>();
    const state: FileState = {
      file,
      live,
      page,
      open,
      comments,
      shown,
      view,
      pageView: ref<PageViewActions>(),
      tool,
    };
    const hasWritten = computed(
      () =>
        kept.written.value.length +
          kept.answers.value.length +
          kept.questionAnswers.value.length >
        0,
    );

    function send(): void {
      const next = customerMail(file, {
        comments: kept.written.value,
        answers: kept.answers.value,
        questions: kept.questionAnswers.value,
      });
      mail.value = next;
      if (next.href === undefined) saveMail(next);
      else location.href = next.href;
    }

    return () =>
      h("div", { class: "cf-app" }, [
        fileHeader(file, {
          version: shown.version.value,
          comments: comments.heading.value,
          replies: comments.replies,
          isListOpen: comments.isListOpen.value,
          canSend: hasWritten.value,
          isLive: live !== undefined,
          onVersion: (number) => {
            shown.version.value = number;
          },
          onComments: () => {
            comments.isListOpen.value = !comments.isListOpen.value;
          },
          onSend: send,
        }),
        fileNav(shown.file.value, {
          mode: view.mode.value,
          space: view.space.value,
          page: page.value && { inTurn: inTurn.value, index: index.value },
          isPlacing: tool.isPlacing.value,
          onMode: (next) => {
            view.mode.value = next;
          },
          onSpace: (next) => {
            view.space.value = next;
          },
          open,
        }),
        versionBanner(state),
        h("main", { class: "cf-main" }, mainContent(state)),
        mail.value &&
          h(CustomerSendDialog, {
            file,
            mail: mail.value,
            onClose: () => {
              mail.value = undefined;
            },
          }),
      ]);
  },
  {
    name: "CustomerFile",
    props: { file: { type: Object, required: true }, live: Object },
  },
);
