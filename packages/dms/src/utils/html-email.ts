import { Send } from "@antelopejs/interface-email";
import { emailPlainText } from "./email-plain-text";

/** A rendered email, ready to leave. */
interface HtmlEmail {
  to: string;
  subject: string;
  html: string;
}

const LINE_BREAKS = /[\r\n]+/g;

/** `subject` on one line, whatever the names written in it hold. */
export function emailSubjectLine(subject: string): string {
  return subject.replace(LINE_BREAKS, " ");
}

/**
 * Sends a rendered email as two alternatives: its HTML, and the plain-text
 * reading of that HTML, so the message is not an HTML part alone.
 */
export function sendHtmlEmail(email: HtmlEmail): ReturnType<typeof Send> {
  return Send({
    ...email,
    subject: emailSubjectLine(email.subject),
    text: emailPlainText(email.html),
  });
}
