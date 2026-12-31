import { defineComponent, h, type SetupContext } from "vue";
import { groupBy } from "../../utils/groupBy";
import {
  ANSWER_MAX_LENGTH,
  type CustomerQuestionAnswer,
} from "../customerComments";
import {
  type CustomerFlow,
  type CustomerPage,
  type CustomerQuestion,
  fillText,
} from "../customerFile";
import type { CustomerTexts } from "../customerTexts";
import { button } from "./controls";
import type { OtherAnswer } from "../customerLive";
import { stateBadge } from "./stateBadge";

interface QuestionsProps {
  questions: readonly CustomerQuestion[];
  /** The customer's answers not sent yet. */
  answers: readonly CustomerQuestionAnswer[];
  /** On the staging Studio, the other members' answers, read only. */
  otherAnswers: readonly OtherAnswer[];
  flows: ReadonlyMap<string, CustomerFlow>;
  pages: ReadonlyMap<string, CustomerPage>;
  texts: CustomerTexts;
}

interface QuestionsEvents {
  answer: (question: number, text: string) => void;
  flow: (flow: string) => void;
  page: (page: string) => void;
}

/** The link of `question` to the flow or the page it is about, which opens it; none when the file holds neither. */
function linkOf(
  { link }: CustomerQuestion,
  props: QuestionsProps,
  emit: SetupContext<QuestionsEvents>["emit"],
) {
  if (!link) return undefined;
  if ("flow" in link) {
    const flow = props.flows.get(link.flow);
    return (
      flow &&
      button({
        label: fillText(props.texts.question_flow, { title: flow.title }),
        class: "cf-question-link",
        onClick: () => emit("flow", link.flow),
      })
    );
  }
  const page = props.pages.get(link.page);
  return (
    page &&
    button({
      label: fillText(props.texts.question_page, { title: page.title }),
      class: "cf-question-link",
      onClick: () => emit("page", link.page),
    })
  );
}

function openQuestion(
  question: CustomerQuestion,
  props: QuestionsProps,
  emit: SetupContext<QuestionsEvents>["emit"],
) {
  const field = `cf-question-${question.id}`;
  const answer = props.answers.find((entry) => entry.question === question.id);
  return h(
    "article",
    { key: question.id, class: "cf-question", "data-question": question.id },
    [
      h("label", { for: field, class: "cf-question-text" }, [
        h("span", { class: "cf-question-number" }, `${question.number}. `),
        question.text,
      ]),
      question.detail &&
        h("p", { class: "cf-question-detail" }, question.detail),
      linkOf(question, props, emit),
      ...props.otherAnswers
        .filter((other) => other.question === question.id)
        .flatMap(({ text, author }) => [
          h("p", { class: "cf-reply" }, text),
          h("p", { class: "cf-entry-foot" }, author || props.texts.member),
        ]),
      h("textarea", {
        id: field,
        class: "cf-field",
        rows: 2,
        value: answer?.text ?? "",
        maxlength: ANSWER_MAX_LENGTH,
        placeholder: props.texts.question_placeholder,
        "data-question-answer": question.id,
        onInput: ({ target }: Event) => {
          if (target instanceof HTMLTextAreaElement) {
            emit("answer", question.id, target.value);
          }
        },
      }),
    ],
  );
}

function answeredQuestion(question: CustomerQuestion, props: QuestionsProps) {
  const isDone = question.status === "answered";
  return h(
    "article",
    { key: question.id, class: "cf-question", "data-question": question.id },
    [
      h("div", { class: "cf-question-head" }, [
        h("p", { class: "cf-question-text" }, [
          h("span", { class: "cf-question-number" }, `${question.number}. `),
          question.text,
        ]),
        stateBadge(
          isDone ? "success" : "info",
          isDone
            ? props.texts.question_answered
            : props.texts.question_to_process,
        ),
      ]),
      question.answer && h("p", { class: "cf-reply" }, question.answer),
    ],
  );
}

/**
 * The Questions tab: the questions to answer, by who must answer them, each
 * with a field for the answer, which leaves with the comments, and a link to
 * the flow or the page it is about; then the questions answered, with the
 * last answer and where it stands.
 */
export const CustomerQuestions = defineComponent(
  (props: QuestionsProps, { emit }: SetupContext<QuestionsEvents>) =>
    () => {
      const open = props.questions.filter(({ status }) => status === "open");
      const answered = props.questions.filter(
        ({ status }) => status !== "open",
      );
      const filled = open.filter(({ id }) =>
        props.answers.some((answer) => answer.question === id),
      ).length;
      const byWho = groupBy(open, ({ addressee }) => addressee ?? "");
      return h("section", { class: "cf-questions" }, [
        h("div", { class: "cf-questions-body" }, [
          h("h2", props.texts.tab_questions),
          h("p", { class: "cf-questions-intro" }, [
            props.texts.questions_intro,
            " ",
            fillText(props.texts.questions_filled, {
              filled,
              count: open.length,
            }),
          ]),
          [...byWho].map(([who, questions]) =>
            h("div", { key: who, class: "cf-question-group" }, [
              h(
                "h3",
                who
                  ? fillText(props.texts.questions_for, { name: who })
                  : props.texts.questions_others,
              ),
              questions.map((question) => openQuestion(question, props, emit)),
            ]),
          ),
          answered.length > 0 &&
            h("div", { class: "cf-question-group" }, [
              h("h3", props.texts.questions_answered),
              answered.map((question) => answeredQuestion(question, props)),
            ]),
        ]),
      ]);
    },
  {
    name: "CustomerQuestions",
    props: {
      questions: { type: Array, required: true },
      answers: { type: Array, required: true },
      otherAnswers: { type: Array, required: true },
      flows: { type: Map, required: true },
      pages: { type: Map, required: true },
      texts: { type: Object, required: true },
    },
    emits: ["answer", "flow", "page"],
  },
);
