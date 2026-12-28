/**
 * The error texts of a page served to a visitor who is not signed in. The
 * browser starts with the messages the server render read (the renderer's own
 * `recordMessageReads`), and `useApiErrorPresenter` must still name a refusal.
 *
 * @packageDocumentation
 */
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { ref } from "vue";
import { createI18n } from "vue-i18n";
import {
  recordMessageReads,
  type MessageGroup,
} from "@antelopejs/dms-frontend/templates/vue/message-subset.js";
import { useDmsUserSession } from "#dms/frontend-module";
import errorTexts from "../layers/dms-core/app/plugins/error-texts";
import { useApiErrorPresenter } from "../layers/dms-core/app/composables/useApiErrorPresenter";
import { dmsAppContext, emptyApp } from "./fixtures/dmsAppContext";
import { useRealDataEngine } from "./fixtures/dataEngine";

const CATALOG: MessageGroup = {
  error: {
    read_only_demo: "Read-only demo",
    "500": { description: "Try again" },
  },
  shop: {
    errors: { closed: "The shop is closed" },
    form: { failed: "Could not order" },
  },
  plain: "A module of one message",
};

const composerOf = (
  messages: MessageGroup,
  missing?: (locale: string, key: string) => string,
) =>
  createI18n<[MessageGroup], string, false>({
    legacy: false,
    locale: "en",
    missing,
    messages: { en: messages },
  }).global;

type Composer = ReturnType<typeof composerOf>;

const translateWith = (i18n: Composer) =>
  vi.stubGlobal("getPluginI18n", () => ({ i18n }));

/** What the server render of a page leaves the browser, no message read by the page itself. */
async function servedMessages() {
  const recorder = recordMessageReads(CATALOG);
  const i18n = composerOf(recorder.messages);
  vi.stubGlobal("useDmsApp", () => ({ $i18n: i18n }));
  await errorTexts(dmsAppContext(emptyApp()));
  return recorder.subset();
}

const messageOf = (key: string, fallbackKey: string) =>
  useApiErrorPresenter().resolveError(
    { statusCode: 403, data: { message: key } },
    { fallbackKey },
  )?.message;

beforeEach(() => {
  useRealDataEngine();
  vi.stubGlobal("useDmsState", <State>(_key: string, init: () => State) =>
    ref(init()),
  );
  vi.stubGlobal("useToast", () => ({}));
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

it("names a core and a module refusal from the messages the page was served with (fails when the render leaves the error texts out)", async () => {
  translateWith(composerOf(await servedMessages()));

  expect(messageOf("error.read_only_demo", "shop.form.failed")).toBe(
    "Read-only demo",
  );
  expect(messageOf("shop.errors.closed", "shop.form.failed")).toBe(
    "The shop is closed",
  );
});

it("gives the general sentence for a text the page lacks, and asks for the whole catalog once (fails when it throws or never loads it)", async () => {
  const missing = vi.fn((_locale: string, _key: string) => "");
  translateWith(composerOf(await servedMessages(), missing));

  expect(messageOf("shop.unknown", "shop.form.failed")).toBe("Try again");
  expect(missing.mock.calls.map(([, key]) => key)).toEqual([
    "shop.form.failed",
  ]);
});

it("adds nothing to the page of a signed-in user, who gets the whole catalog", async () => {
  useDmsUserSession<{ _id: string }>().user.value = { _id: "user-1" };
  expect(await servedMessages()).toEqual({});
});
