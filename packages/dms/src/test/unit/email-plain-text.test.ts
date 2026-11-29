import { expect } from "chai";
import { emailPlainText } from "../../utils/email-plain-text";

const SIGNUP_LINK =
  "https://console.example.com/auth/signup?token=abc123&email=ada%40example.com";

/** A password-reset email as the render service lays one out: nested tables, a head, a hidden preview line. */
const RESET_PASSWORD_HTML = `<!DOCTYPE html>
<html lang="en">
  <head>
    <title>Reset Your Password</title>
    <style>.card { padding: 32px }</style>
  </head>
  <body style="background:#f6f9fc">
    <div style="display:none;overflow:hidden;max-height:0">Your code is inside&nbsp;&zwnj;</div>
    <table role="presentation"><tbody><tr><td>
      <img src="https://console.example.com/logo.png" alt="Logo" />
      <h1 style="font-size:24px">Reset Your Password</h1>
      <p>Hello Ada&nbsp;Lovelace,</p>
      <p>We received a request to reset your password.
         Enter the verification code below:</p>
      <table><tbody><tr><td>
        <p>Your verification code is:</p>
        <p style="letter-spacing:8px">K7QX2M</p>
      </td></tr></tbody></table>
      <p>This code expires in
        24 hours.</p>
      <hr />
      <p>If you didn&#39;t request a password reset, you can safely ignore this email.</p>
    </td></tr></tbody></table>
  </body>
</html>`;

const RESET_PASSWORD_TEXT = [
  "Reset Your Password",
  "Hello Ada Lovelace,",
  "We received a request to reset your password. Enter the verification code below:",
  "Your verification code is:",
  "K7QX2M",
  "This code expires in 24 hours.",
  "If you didn't request a password reset, you can safely ignore this email.",
].join("\n\n");

describe("[unit] the plain-text reading of an HTML email", () => {
  it("reads each block as a paragraph and leaves out the head, the styles, the image and the hidden preview line", () => {
    expect(emailPlainText(RESET_PASSWORD_HTML)).to.equal(RESET_PASSWORD_TEXT);
  });

  it("keeps the address of a button after its label, since plain text cannot hide it behind the label", () => {
    const html = `<p>Click the button below to create your account:</p>
      <table><tr><td><a href="${SIGNUP_LINK.replaceAll("&", "&amp;")}" style="display:inline-block"><span>Create Account</span></a></td></tr></table>`;

    expect(emailPlainText(html)).to.equal(
      `Click the button below to create your account:\n\nCreate Account: ${SIGNUP_LINK}`,
    );
  });

  it("writes a link whose label is its address once, and a link without a label as its address", () => {
    const html = `<p><a href="${SIGNUP_LINK.replaceAll("&", "&amp;")}">${SIGNUP_LINK.replaceAll("&", "&amp;")}</a></p><p><a href="https://example.com/a"></a></p>`;

    expect(emailPlainText(html)).to.equal(
      `${SIGNUP_LINK}\n\nhttps://example.com/a`,
    );
  });

  it("adds no address for a link that does not open a web page", () => {
    const html = `<p><a href="javascript:alert(1)">Open</a> or <a href="mailto:help@example.com">write to us</a></p>`;

    expect(emailPlainText(html)).to.equal("Open or write to us");
  });

  it("breaks a line at a line break and keeps the words of inline elements on their line", () => {
    const html = `<p>First <strong>bold</strong> <em>words</em><br>second line</p>`;

    expect(emailPlainText(html)).to.equal("First bold words\nsecond line");
  });

  it("reads text that is no markup at all as that text", () => {
    expect(emailPlainText("Just words & more")).to.equal("Just words & more");
  });

  it("reads nothing in an email that shows nothing", () => {
    expect(emailPlainText("<style>p{}</style><script>1</script>")).to.equal(
      "",
    );
  });
});
