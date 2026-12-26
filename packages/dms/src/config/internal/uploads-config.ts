export interface UploadsConfig {
  /**
   * Maximum size in bytes accepted by the presign endpoint. `0` (or less)
   * disables the cap entirely — the opt-out for deployments that legitimately
   * upload files larger than the default.
   */
  maxSize: number;
  /**
   * Optional global mimetype allowlist enforced at presign time (exact match).
   * Empty means no global mimetype restriction; when set, mimetypes not in the
   * list (including the empty mimetype of unknown-extension files) are rejected.
   * Per-field allowed mimetypes remain enforced at record-save time regardless.
   */
  allowedMimetypes: string[];
  /**
   * What the fields make of a file whose type can run a script when a browser
   * opens it: HTML, SVG and other XML. `"allowed"` treats it as any other type.
   * `"listed"` takes it only in a field whose `allowedMimetypes` names the type
   * in full, so `image/*` or no list leaves it out. Files already saved stay.
   */
  scriptableTypes: "allowed" | "listed";
}
