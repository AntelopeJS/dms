import type {
  CustomerAnswer,
  CustomerComment,
  CustomerQuestionAnswer,
} from "./customerComments";
import { commentsCode } from "./customerComments";
import { type CustomerFileData, fillText } from "./customerFile";

/** The longest `mailto:` link every mail client opens whole: Windows and Outlook cut one past about 2,080 characters. */
const MAILTO_MAX_LENGTH = 2000;

const LINE = "\r\n";

/** `text` with the line ends a `mailto:` link and a mail take. */
const mailLines = (text: string) => text.replaceAll(/\r?\n/g, LINE);

/** The mail that sends the comments of a file. */
export interface CustomerMail {
  /** The mail as a reader sees it, the code that brings the comments back at its end. The text file holds the same. */
  text: string;
  /** Opens the mail written in full; none when it is too long for a link. */
  href?: string;
  /** Opens a mail that says the comments are attached. */
  attachHref: string;
  /** The name of the text file to attach. */
  fileName: string;
}

/** `count` comments, in the file's language. */
export function countedComments(
  { locale, texts }: Pick<CustomerFileData, "locale" | "texts">,
  count: number,
): string {
  const isOne = new Intl.PluralRules(locale).select(count) === "one";
  return fillText(isOne ? texts.comments_one : texts.comments_other, { count });
}

/** `title` as part of a file name: its letters and digits, the rest as dashes. */
export function fileNameOf(title: string): string {
  return (
    title
      .normalize("NFKD")
      .replaceAll(/\p{M}/gu, "")
      .replaceAll(/[^\p{L}\p{N}]+/gu, "-")
      .replaceAll(/^-|-$/g, "") || "mockup"
  );
}

/** What a customer sends back: their new comments, their answers to the team's replies, and their answers to the questions. */
export interface CustomerWritten {
  comments: readonly CustomerComment[];
  answers: readonly CustomerAnswer[];
  questions: readonly CustomerQuestionAnswer[];
}

/** The mail that sends `comments`, each numbered as its pin and under the title of its page or of its page's state, in the order of the pages, then `answers`, each under the comment it answers, then the answers to `questions`, each under its question in the order of the file. */
export function customerMail(
  file: CustomerFileData,
  { comments, answers, questions }: CustomerWritten,
): CustomerMail {
  const { texts, title, replyTo } = file;
  const fileName = `${fileNameOf(title)}-comments.txt`;
  const words = {
    title,
    comments: countedComments(
      file,
      comments.length + answers.length + questions.length,
    ),
    file: fileName,
  };
  const subject = fillText(texts.mail_subject, words);
  const hrefOf = (body: string) =>
    `mailto:${encodeURIComponent(replyTo).replaceAll("%40", "@")}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
  const listed = file.pages
    .flatMap((page) => [page, ...(page.states ?? [])])
    .flatMap((page) => {
      const own = comments.flatMap((comment, index) =>
        comment.page === page.id
          ? [`${index + 1}. ${comment.text.trim()}`]
          : [],
      );
      const heading =
        page.stateOf === undefined
          ? page.title
          : fillText(texts.mail_state, {
              page: page.stateOf,
              state: page.title,
            });
      return own.length ? [[heading, ...own].join(LINE)] : [];
    });
  const answered = answers.map(({ comment, text }) => {
    const first = file.conversations.find(({ id }) => id === comment)
      ?.messages[0]?.text;
    return [
      fillText(texts.mail_answer, { comment: first?.trim() ?? "" }),
      text.trim(),
    ].join(LINE);
  });
  const asked = new Map(questions.map((answer) => [answer.question, answer]));
  const replied = file.questions.flatMap((question) => {
    const answer = asked.get(question.id);
    return answer
      ? [
          [
            fillText(texts.mail_question, {
              number: question.number,
              question: question.text,
            }),
            answer.text.trim(),
          ].join(LINE),
        ]
      : [];
  });
  const text = mailLines(
    [
      fillText(texts.mail_hello, words),
      ...listed,
      ...answered,
      ...replied,
      texts.mail_code,
      commentsCode({
        mockup: file.mockup,
        ...(file.version !== undefined && { version: file.version }),
        ...(file.space !== undefined && { space: file.space.id }),
        comments: [...comments],
        answers: [...answers],
        questions: [...questions],
      }),
    ].join(LINE + LINE),
  );
  const href = hrefOf(text);
  return {
    text,
    ...(href.length <= MAILTO_MAX_LENGTH && { href }),
    attachHref: hrefOf(mailLines(fillText(texts.attach_mail, words))),
    fileName,
  };
}
