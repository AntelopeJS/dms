import { afterEach, expect, it, vi } from "vitest";
import { ref } from "vue";
import { useSecurityFormat } from "../layers/dms-layout/app/build/composables/settings/security/useSecurityFormat";

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const NOW = Date.UTC(2026, 9, 17, 12);

afterEach(() => vi.unstubAllGlobals());

it.each([
  [59.4 * MINUTE, "59 minutes ago"],
  [59.6 * MINUTE, "1 hour ago"],
  [HOUR, "1 hour ago"],
  [30_000, "now"],
])("reads %d ms ago as %s", (elapsed, text) => {
  vi.stubGlobal("useI18n", () => ({ locale: ref("en") }));
  vi.stubGlobal("useApiErrorPresenter", () => ({}));
  const { formatRelative } = useSecurityFormat();
  expect(formatRelative(new Date(NOW - elapsed), NOW)).toBe(text);
});
