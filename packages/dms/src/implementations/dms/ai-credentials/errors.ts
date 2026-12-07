/** Why a member's credential was refused; the page shows a message for each. */
export type AiCredentialRefusalCode =
  | "invalid-secret"
  | "invalid-url"
  | "no-sign-in"
  | "sign-in-expired"
  | "state-mismatch"
  | "exchange-failed";

/** A credential or a Codex sign-in the member gave was refused. The message holds no secret. */
export class AiCredentialRefusal extends Error {
  readonly code: AiCredentialRefusalCode;

  constructor(code: AiCredentialRefusalCode, message: string) {
    super(message);
    this.name = "AiCredentialRefusal";
    this.code = code;
  }
}
