import {
  computed,
  type ComputedRef,
  defineComponent,
  h,
  onScopeDispose,
  type Ref,
  ref,
} from "vue";
import {
  type CustomerFileData,
  type CustomerPage,
  type CustomerPicture,
  fillText,
} from "../customerFile";
import { type CustomerMail, customerMail } from "../customerMail";
import { button } from "./controls";
import { CustomerCommentList } from "./CustomerCommentList";
import { CustomerDiagram } from "./CustomerDiagram";
import { fileHeader, fileNav, type FileMode } from "./CustomerFileBars";
import { CustomerFlows } from "./CustomerFlows";
import { CustomerPageView, type PageViewActions } from "./CustomerPageView";
import { CustomerQuestions } from "./CustomerQuestions";
import { CustomerSendDialog, saveMail } from "./CustomerSendDialog";
import type { CustomerLive } from "../customerLive";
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

function useOpenPage(pages: readonly CustomerPage[]) {
  const id = ref(pageOfHash());
  const onHashChange = () => {
    id.value = pageOfHash();
  };
  addEventListener("hashchange", onHashChange);
  onScopeDispose(() => removeEventListener("hashchange", onHashChange));
  return {
    index: computed(() => pages.findIndex((page) => page.id === id.value)),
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

/** The version shown, none for the file's own: the pages with its pictures, and the words that say a page was not in it, or on the staging that the version came before the Studio drew versions. */
function useVersionShown(
  file: CustomerFileData,
  inTurn: readonly CustomerPage[],
  isLive: boolean,
) {
  const latest = new Map(inTurn.map((page) => [page.id, page]));
  const version = ref<number>();
  const old = computed(() =>
    file.versions.find(({ number }) => number === version.value),
  );
  const isUndrawn = computed(
    () =>
      isLive &&
      old.value !== undefined &&
      Object.keys(old.value.pictures).length === 0,
  );
  return {
    latest,
    version,
    old,
    isUndrawn,
    pages: computed(() => {
      const sent = old.value;
      return sent
        ? new Map(
            inTurn.map((page) => [page.id, inVersion(page, sent.pictures)]),
          )
        : latest;
    }),
    texts: computed(() => {
      const shown = old.value;
      if (!shown) return file.texts;
      return {
        ...file.texts,
        no_picture: fillText(
          isUndrawn.value
            ? file.texts.version_undrawn
            : file.texts.not_in_version,
          { number: shown.number },
        ),
      };
    }),
  };
}

/** What the file shows while no page is open, and in which space and flow. */
function useFileView(file: CustomerFileData) {
  const mode = ref<FileMode>(file.flows.length > 0 ? "flows" : "pages");
  const space = ref<string>();
  const flow = ref<string>();
  return {
    mode,
    space,
    flow,
    flows: computed(() =>
      file.flows.filter(
        (entry) =>
          space.value === undefined || entry.spaces?.includes(space.value),
      ),
    ),
    diagram: computed(
      () =>
        file.spaces.find(({ id }) => id === space.value)?.diagram ??
        file.diagram,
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
    onPin: comments.pin,
    onPick: comments.pick,
  });
}

/** What the file shows under its bars: the view picked or the page open, then the comments. */
function mainContent(state: FileState) {
  const { file, live, open, comments, shown, view } = state;
  const page = state.page.value;
  const mode = view.mode.value;
  const flowsById = new Map(file.flows.map((entry) => [entry.id, entry]));
  return [
    mode === "flows" &&
      !page &&
      h(CustomerFlows, {
        flows: view.flows.value,
        current: view.flow.value,
        pages: shown.pages.value,
        counts: comments.counts.value,
        texts: shown.texts.value,
        onPick: (id: string) => {
          view.flow.value = id;
        },
        onOpen: open,
      }),
    h(CustomerDiagram, {
      hidden: Boolean(page) || mode !== "pages",
      diagram: view.diagram.value,
      pages: shown.pages.value,
      counts: comments.counts.value,
      texts: shown.texts.value,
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
  ({ file, live }: { file: CustomerFileData; live?: CustomerLive }) => {
    const inTurn = pagesInTurn(file);
    const { index, open } = useOpenPage(inTurn);
    const shown = useVersionShown(file, inTurn, live !== undefined);
    const view = useFileView(file);
    const page = computed(() => {
      const id = inTurn[index.value]?.id;
      return id === undefined ? undefined : shown.pages.value.get(id);
    });
    const comments = useComments(file, page, open, live);
    const { kept } = comments;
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
        fileNav(file, {
          mode: view.mode.value,
          space: view.space.value,
          page: page.value && { inTurn, index: index.value },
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
