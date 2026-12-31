import {
  computed,
  defineComponent,
  h,
  onScopeDispose,
  ref,
  type VNodeChild,
} from "vue";
import { groupBy } from "../../utils/groupBy";
import {
  type CustomerFileData,
  type CustomerPage,
  fillText,
} from "../customerFile";
import {
  countedComments,
  type CustomerMail,
  customerMail,
} from "../customerMail";
import { button } from "./controls";
import { CustomerCommentList } from "./CustomerCommentList";
import { CustomerDiagram } from "./CustomerDiagram";
import {
  CustomerPageView,
  type PageViewActions,
  type PinPlace,
} from "./CustomerPageView";
import { CustomerSendDialog, saveMail } from "./CustomerSendDialog";
import { useKeptComments } from "./useKeptComments";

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

/** The comments of the file, numbered, and the one being written or read. */
function useComments(
  file: CustomerFileData,
  page: Readonly<Ref<CustomerPage | undefined>>,
  open: (page: string) => void,
) {
  const kept = useKeptComments(file);
  const current = ref<string>();
  const isListOpen = ref(file.conversations.length > 0);
  return {
    kept,
    current,
    isListOpen,
    numbered: computed(() =>
      kept.comments.value.map((comment, at) => ({
        ...comment,
        number: at + 1,
      })),
    ),
    counts: computed(
      () =>
        new Map(
          [...groupBy(kept.comments.value, (comment) => comment.page)].map(
            ([id, comments]) => [id, comments.length],
          ),
        ),
    ),
    heading: computed(() =>
      countedComments(
        file,
        kept.comments.value.length + kept.answers.value.length,
      ),
    ),
    pin: (place: PinPlace): void => {
      const id = page.value?.id;
      if (id === undefined) return;
      isListOpen.value = true;
      current.value = kept.add({ page: id, ...place });
    },
    pick: (id: string): void => {
      const comment = kept.comments.value.find((entry) => entry.id === id);
      if (!comment) return;
      if (comment.page !== page.value?.id) open(comment.page);
      isListOpen.value = true;
      current.value = id;
    },
    settle: (id: string): void => {
      if (current.value === id) current.value = undefined;
      kept.settle(id);
    },
  };
}

function fileHeader(file: CustomerFileData, actions: VNodeChild[]) {
  return h("header", { class: "cf-header" }, [
    h("div", { class: "cf-brand" }, [
      h("span", {
        class: "cf-logo",
        role: "img",
        "aria-label": "AntelopeJS DMS",
      }),
      h("span", { class: "cf-badge" }, "Studio"),
    ]),
    h("div", { class: "cf-project" }, [
      h("h1", file.title),
      h("p", fillText(file.texts.exported_on, { date: file.exportedOn })),
    ]),
    h("div", { class: "cf-actions" }, actions),
  ]);
}

function pageBar(
  pages: readonly CustomerPage[],
  { texts }: CustomerFileData,
  index: number,
  open: (page: string) => void,
) {
  const step = (label: string, icon: "previous" | "next", to: number) =>
    button({
      label,
      icon,
      isIconOnly: true,
      isDisabled: !pages[to],
      onClick: () => open(pages[to]?.id ?? ""),
    });
  const section = pages[index]?.section;
  const stateOf = pages[index]?.stateOf;
  return [
    button({ label: texts.diagram, icon: "back", onClick: () => open("") }),
    h("p", { class: "cf-where" }, [
      section && h("span", `${section}, `),
      stateOf && h("span", `${stateOf}, `),
      h("strong", pages[index]?.title),
    ]),
    h("div", { class: "cf-steps" }, [
      step(texts.previous_page, "previous", index - 1),
      h("span", `${index + 1} / ${pages.length}`),
      step(texts.next_page, "next", index + 1),
    ]),
  ];
}

/**
 * The file a customer opens: the diagram of the mockup, each page at its full
 * size, the comments pinned on them, the replies of the team to their earlier
 * ones, which open the list, and the mail that sends comments and answers back. A
 * comment stands out while its field has the focus, and goes away when it
 * loses it with nothing written.
 */
export const CustomerFile = defineComponent(
  ({ file }: { file: CustomerFileData }) => {
    const { texts } = file;
    const inTurn = pagesInTurn(file);
    const pages = new Map(inTurn.map((page) => [page.id, page]));
    const { index, open } = useOpenPage(inTurn);
    const page = computed(() => inTurn[index.value]);
    const { kept, current, isListOpen, numbered, counts, heading, ...on } =
      useComments(file, page, open);
    const mail = ref<CustomerMail>();
    const view = ref<PageViewActions>();

    const hasWritten = computed(
      () => kept.written.value.length + kept.answers.value.length > 0,
    );

    function send(): void {
      const next = customerMail(file, kept.written.value, kept.answers.value);
      mail.value = next;
      if (next.href === undefined) saveMail(next);
      else location.href = next.href;
    }

    const actions = () => [
      button({
        label: heading.value,
        icon: "comment",
        look: "outline",
        isPressed: isListOpen.value,
        onClick: () => {
          isListOpen.value = !isListOpen.value;
        },
      }),
      button({
        label: texts.send,
        icon: "send",
        look: "main",
        isDisabled: !hasWritten.value,
        onClick: send,
      }),
    ];

    const list = () =>
      h(CustomerCommentList, {
        comments: numbered.value,
        conversations: file.conversations,
        answers: kept.answers.value,
        pages,
        heading: heading.value,
        current: current.value,
        isKept: kept.isKept.value,
        canAdd: page.value !== undefined,
        texts,
        onAdd: () => {
          if (current.value !== undefined) on.settle(current.value);
          view.value?.pinInView();
        },
        onClose: () => {
          isListOpen.value = false;
        },
        onPick: on.pick,
        onWrite: kept.write,
        onFocus: (id: string) => {
          current.value = id;
        },
        onSettle: on.settle,
        onRemove: kept.remove,
        onAnswer: kept.answer,
        onOpen: open,
      });

    return () => {
      const shown = page.value;
      return h("div", { class: "cf-app" }, [
        fileHeader(file, actions()),
        h("nav", { class: "cf-bar" }, [
          shown && pageBar(inTurn, file, index.value, open),
          h(
            "p",
            { class: "cf-hint" },
            shown ? texts.hint_page : texts.hint_diagram,
          ),
        ]),
        h("main", { class: "cf-main" }, [
          h(CustomerDiagram, {
            hidden: Boolean(shown),
            diagram: file.diagram,
            pages,
            counts: counts.value,
            texts,
            onOpen: open,
          }),
          shown &&
            h(CustomerPageView, {
              ref: view,
              page: shown,
              comments: numbered.value.filter(
                (comment) => comment.page === shown.id,
              ),
              current: current.value,
              texts,
              onPin: on.pin,
              onPick: on.pick,
            }),
          isListOpen.value && list(),
        ]),
        mail.value &&
          h(CustomerSendDialog, {
            file,
            mail: mail.value,
            onClose: () => {
              mail.value = undefined;
            },
          }),
      ]);
    };
  },
  { name: "CustomerFile", props: { file: { type: Object, required: true } } },
);
