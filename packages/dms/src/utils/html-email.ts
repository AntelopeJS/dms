import { Send } from "@antelopejs/interface-email";
import { emailPlainText } from "./email-plain-text";

/** A rendered email, ready to leave. */
interface HtmlEmail {
  to: string;
  subject: string;
  html: string;
}

/**
 * Sends a rendered email as two alternatives: its HTML, and the plain-text
 * reading of that HTML, so the message is not an HTML part alone.
 */
export function sendHtmlEmail(email: HtmlEmail): ReturnType<typeof Send> {
  return Send({ ...email, text: emailPlainText(email.html) });
}
