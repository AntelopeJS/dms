/**
 * A fake Claude credential of `kind` that ends in `label`, put together when
 * the test runs, so the sources hold no string shaped like a real key.
 */
export function fakeClaudeSecret(
  kind: "oauth-token" | "api-key",
  label: string,
): string {
  return ["sk", "ant", kind === "oauth-token" ? "oat01" : "api03", label].join(
    "-",
  );
}
