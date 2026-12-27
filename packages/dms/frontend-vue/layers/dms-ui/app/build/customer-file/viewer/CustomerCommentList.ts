import {
  defineComponent,
  h,
  onMounted,
  ref,
  type SetupContext,
  watch,
} from "vue";
import { COMMENT_MAX_LENGTH } from "../customerComments";
import { type CustomerPage, fillText } from "../customerFile";
import type { CustomerTexts } from "../customerTexts";
import { button } from "./controls";
import type { NumberedComment } from "./CustomerPageView";

interface CommentListProps {
  comments: readonly NumberedComment[];
  pages: ReadonlyMap<string, CustomerPage>;
  /** How many comments there are, in words. */
  heading: string;
  /** The comment whose text takes the focus as it becomes the current one. */
  current: string | undefined;
  /** Whether the browser keeps the comments. */
  isKept: boolean;
  /** Whether a page is open to pin a comment on. */
  canAdd: boolean;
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
}

/**
 * Every comment of the file, in the order they were pinned, each written and
 * edited in place. One left without a text goes away.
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

    function onBlur(event: FocusEvent, id: string): void {
      if (document.activeElement !== event.target) emit("settle", id);
    }

    const entry = ({ id, number, page, text }: NumberedComment) =>
      h("li", { key: id, class: "cf-entry", "data-entry": id }, [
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
          onBlur: (event: FocusEvent) => onBlur(event, id),
        }),
      ]);

    return () =>
      h("aside", { class: "cf-comments", "aria-label": props.heading }, [
        h("div", { class: "cf-comments-head" }, [
          h("h2", props.heading),
          button({
            label: props.texts.close,
            icon: "close",
            isIconOnly: true,
            onClick: () => emit("close"),
          }),
        ]),
        !props.isKept &&
          h("p", { class: "cf-notice", role: "alert" }, props.texts.not_kept),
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
      ]);
  },
  {
    name: "CustomerCommentList",
    props: {
      comments: { type: Array, required: true },
      pages: { type: Map, required: true },
      heading: { type: String, required: true },
      current: String,
      isKept: { type: Boolean, required: true },
      canAdd: { type: Boolean, required: true },
      texts: { type: Object, required: true },
    },
    emits: ["add", "close", "pick", "write", "focus", "settle", "remove"],
  },
);
