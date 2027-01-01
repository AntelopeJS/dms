import {
  defineComponent,
  h,
  onMounted,
  ref,
  type SetupContext,
  watch,
} from "vue";
import { COMMENT_MAX_LENGTH, type CustomerAnswer } from "../customerComments";
import {
  type CustomerConversation,
  type CustomerPage,
  fillText,
} from "../customerFile";
import type { CustomerTexts } from "../customerTexts";
import { button, tabButton } from "./controls";
import { OUTCOME_TONES, stateBadge } from "./stateBadge";
import type { NumberedComment } from "./CustomerPageView";
import type { OtherReply } from "../customerLive";

interface CommentListProps {
  comments: readonly NumberedComment[];
  /** Their earlier comments the team replied to. */
  conversations: readonly CustomerConversation[];
  answers: readonly CustomerAnswer[];
  /** On the staging Studio, the other members' replies on the conversations and on the members' comments, read only. */
  otherReplies: readonly OtherReply[];
  pages: ReadonlyMap<string, CustomerPage>;
  /** How many comments there are, in words. */
  heading: string;
  /** The comment whose text takes the focus as it becomes the current one. */
  current: string | undefined;
  /** Whether the browser keeps the comments. */
  isKept: boolean;
  /** Whether a page is open to pin a comment on. */
  canAdd: boolean;
  /** The number of the version the file shows, when it knows it. */
  version?: number;
  texts: CustomerTexts;
}

interface CommentListEvents {
  add: () => void;
  close: () => void;
  pick: (comment: string) => void;
  write: (comment: string, text: string) => void;
  focus: (comment: string) => void;
  /** The field of a comment was left: not when the window was, with the field still the focused one. */
  settle: (comment: string) => void;
  remove: (comment: string) => void;
  /** The answer to the conversation on `comment` changed. */
  answer: (comment: string, text: string) => void;
  open: (page: string) => void;
}

/** What the team's last reply on `conversation` did with it, unless it closed it and a member wrote on it since. */
function outcomeOf({ messages, status }: CustomerConversation) {
  const outcome = messages
    .filter((message) => message.from === "team")
    .at(-1)?.outcome;
  const closes = outcome === "fixed" || outcome === "refused";
  return status === "open" && closes ? undefined : outcome;
}

/** A conversation: its page, or that it was removed, what became of it, the customer's comment, the replies and answers after it, the version it was written on, then the field of the customer's answer. */
function conversationEntry(
  conversation: CustomerConversation,
  props: CommentListProps,
  emit: SetupContext<CommentListEvents>["emit"],
) {
  const outcome = outcomeOf(conversation);
  const { page, version } = conversation;
  const [first, ...rest] = conversation.messages;
  return h(
    "li",
    {
      key: conversation.id,
      class: "cf-entry cf-talk",
      "data-conversation": conversation.id,
    },
    [
      h("div", { class: "cf-entry-head" }, [
        button({
          label:
            (page && props.pages.get(page)?.title) ?? props.texts.page_removed,
          class: "cf-entry-page",
          isDisabled: page === undefined || !props.pages.has(page),
          onClick: () => {
            if (page !== undefined) emit("open", page);
          },
        }),
        outcome &&
          stateBadge(OUTCOME_TONES[outcome], props.texts[`outcome_${outcome}`]),
      ]),
      first &&
        h("p", { class: "cf-message", "data-from": "customer" }, first.text),
      ...rest.map(({ from, text }) =>
        h(
          "p",
          {
            class: ["cf-message", from === "team" && "cf-reply"],
            "data-from": from,
          },
          text,
        ),
      ),
      ...repliesOn(conversation.id, props),
      version !== undefined &&
        h(
          "p",
          { class: "cf-entry-foot" },
          fillText(props.texts.posted_on, { number: version }),
        ),
      replyField(conversation.id, props, emit),
    ],
  );
}

/** The other members' replies on the comment `comment`, each under who wrote it, to read only. */
function repliesOn(
  comment: string,
  { otherReplies, texts }: Pick<CommentListProps, "otherReplies" | "texts">,
) {
  return otherReplies
    .filter((reply) => reply.comment === comment)
    .flatMap(({ id, text, author }) => [
      h("p", { key: id, class: "cf-message cf-reply", "data-reply": id }, text),
      h("p", { class: "cf-entry-foot" }, author || texts.member),
    ]);
}

/** The field of the member's answer to the comment `comment`. */
function replyField(
  comment: string,
  { answers, texts }: Pick<CommentListProps, "answers" | "texts">,
  emit: SetupContext<CommentListEvents>["emit"],
) {
  return h("textarea", {
    class: "cf-field",
    rows: 2,
    value: answers.find((answer) => answer.comment === comment)?.text ?? "",
    maxlength: COMMENT_MAX_LENGTH,
    placeholder: texts.answer_placeholder,
    "aria-label": texts.answer_label,
    "data-answer": comment,
    onInput: ({ target }: Event) => {
      if (target instanceof HTMLTextAreaElement) {
        emit("answer", comment, target.value);
      }
    },
  });
}

/** The version a comment was pinned on, when it is older than the one the file shows. */
function olderVersion(
  { version }: NumberedComment,
  { version: shown, texts }: Pick<CommentListProps, "version" | "texts">,
) {
  return (
    version !== undefined &&
    shown !== undefined &&
    version < shown &&
    h(
      "p",
      { class: "cf-entry-foot", "data-posted-on": version },
      fillText(texts.posted_on, { number: version }),
    )
  );
}

/** The member's own comment: its page, its words written and edited in place, the version it was pinned on when older, and the replies on it. */
function ownEntry(
  comment: NumberedComment,
  props: CommentListProps,
  emit: SetupContext<CommentListEvents>["emit"],
) {
  const { id, number, page, text } = comment;
  return h("li", { key: id, class: "cf-entry", "data-entry": id }, [
    h("div", { class: "cf-entry-head" }, [
      h("span", { class: "cf-number", "aria-hidden": "true" }, number),
      button({
        label: props.pages.get(page)?.title ?? "",
        class: "cf-entry-page",
        onClick: () => emit("pick", id),
      }),
      button({
        label: props.texts.delete,
        icon: "remove",
        isIconOnly: true,
        onClick: () => emit("remove", id),
      }),
    ]),
    h("textarea", {
      class: "cf-field",
      rows: 3,
      value: text,
      maxlength: COMMENT_MAX_LENGTH,
      placeholder: props.texts.comment_placeholder,
      "aria-label": fillText(props.texts.comment_label, { number }),
      "data-comment": id,
      onInput: ({ target }: Event) => {
        if (target instanceof HTMLTextAreaElement) {
          emit("write", id, target.value);
        }
      },
      onFocus: () => emit("focus", id),
      onBlur: (event: FocusEvent) => {
        if (document.activeElement !== event.target) emit("settle", id);
      },
    }),
    olderVersion(comment, props),
    ...repliesOn(id, props),
  ]);
}

/** Another member's comment on the staging Studio: its page, its words and who wrote it, to read only, the version it was pinned on when older, the replies on it, and the field of the member's own reply. */
function othersEntry(
  comment: NumberedComment,
  props: CommentListProps,
  emit: SetupContext<CommentListEvents>["emit"],
) {
  const { id, number, page, text, author } = comment;
  return h("li", { key: id, class: "cf-entry", "data-entry": id }, [
    h("div", { class: "cf-entry-head" }, [
      h("span", { class: "cf-number", "aria-hidden": "true" }, number),
      button({
        label: props.pages.get(page)?.title ?? "",
        class: "cf-entry-page",
        onClick: () => emit("pick", id),
      }),
    ]),
    h("p", { class: "cf-message", "data-from": "customer" }, text),
    h("p", { class: "cf-entry-foot" }, author || props.texts.member),
    olderVersion(comment, props),
    ...repliesOn(id, props),
    replyField(id, props, emit),
  ]);
}

/**
 * The comments of the file under To send, in the order they were pinned, each
 * written and edited in place, one left without a text going away; and under
 * Replied, the customer's earlier comments the team replied to, each with what
 * became of it and a field to answer it. A comment pinned shows To send. On
 * the staging Studio, the other members' comments and replies show among
 * them with who wrote them, to read only, and the member answers another
 * member's comment as they answer a conversation.
 */
export const CustomerCommentList = defineComponent(
  (props: CommentListProps, { emit }: SetupContext<CommentListEvents>) => {
    const list = ref<HTMLElement>();
    function focusCurrent(): void {
      const field = [...(list.value?.querySelectorAll("textarea") ?? [])].find(
        (entry) => entry.dataset.comment === props.current,
      );
      field?.focus();
      field?.scrollIntoView({ block: "nearest" });
    }
    watch(() => props.current, focusCurrent, { flush: "post" });
    onMounted(focusCurrent);

    const entry = (comment: NumberedComment) =>
      comment.author === undefined
        ? ownEntry(comment, props, emit)
        : othersEntry(comment, props, emit);

    const tab = ref<"send" | "replied">(
      props.conversations.length > 0 && props.comments.length === 0
        ? "replied"
        : "send",
    );
    watch(
      () => props.current,
      (current) => {
        if (current !== undefined) tab.value = "send";
      },
    );

    const tabs = () =>
      props.conversations.length > 0 &&
      h("div", { class: "cf-tabs", role: "tablist" }, [
        tabButton(
          `${props.texts.tab_to_send} ${props.comments.length}`,
          tab.value === "send",
          () => {
            tab.value = "send";
          },
        ),
        tabButton(
          `${props.texts.tab_replied} ${props.conversations.length}`,
          tab.value === "replied",
          () => {
            tab.value = "replied";
          },
        ),
      ]);

    const yours = () => [
      props.comments.length
        ? h("ol", { ref: list, class: "cf-list" }, props.comments.map(entry))
        : h("p", { class: "cf-empty" }, props.texts.empty),
      props.canAdd &&
        button({
          label: props.texts.add_comment,
          icon: "plus",
          look: "outline",
          class: "cf-add",
          keepsFocus: true,
          onClick: () => emit("add"),
        }),
    ];

    return () =>
      h("aside", { class: "cf-comments", "aria-label": props.heading }, [
        tabs(),
        h("div", { class: "cf-comments-head" }, [
          tab.value === "send" && h("h2", props.heading),
          button({
            label: props.texts.close,
            icon: "close",
            isIconOnly: true,
            onClick: () => emit("close"),
          }),
        ]),
        !props.isKept &&
          h("p", { class: "cf-notice", role: "alert" }, props.texts.not_kept),
        tab.value === "replied" && props.conversations.length > 0
          ? h(
              "ol",
              { class: "cf-list" },
              props.conversations.map((conversation) =>
                conversationEntry(conversation, props, emit),
              ),
            )
          : yours(),
      ]);
  },
  {
    name: "CustomerCommentList",
    props: {
      comments: { type: Array, required: true },
      conversations: { type: Array, required: true },
      answers: { type: Array, required: true },
      otherReplies: { type: Array, required: true },
      pages: { type: Map, required: true },
      heading: { type: String, required: true },
      current: String,
      isKept: { type: Boolean, required: true },
      canAdd: { type: Boolean, required: true },
      version: { type: Number, required: false },
      texts: { type: Object, required: true },
    },
    emits: [
      "add",
      "close",
      "pick",
      "write",
      "focus",
      "settle",
      "remove",
      "answer",
      "open",
    ],
  },
);
