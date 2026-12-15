/**
 * The STUDIO button is in the header for the platform owner alone, opens the
 * Studio, and shows engaged on any page of the Studio.
 *
 * @packageDocumentation
 */
import { computed, reactive, ref, type Ref } from "vue";
import { createI18n } from "vue-i18n";
import type { useDmsState } from "#dms/frontend-module";
import { beforeEach, expect, it, vi } from "vitest";
import en from "../layers/dms-layout/app/entries/i18n/locales/layout-en-GB.json";
import fr from "../layers/dms-layout/app/entries/i18n/locales/layout-fr-FR.json";
import { dmsAppContext, emptyApp } from "./fixtures/dmsAppContext";

let actions: Ref<unknown> | undefined;
const isOwner = ref(false);
const push = vi.fn(async () => undefined);
const route = reactive({ path: "/dashboard" });

vi.stubGlobal("computed", computed);
vi.stubGlobal(
  "useDmsState",
  (_key: string, init: NonNullable<Parameters<typeof useDmsState>[1]>) =>
    (actions ??= ref(init())),
);
vi.stubGlobal("defineDmsPlugin", <T>(setup: T) => setup);
vi.stubGlobal("useIsOwner", () => computed(() => isOwner.value));
vi.stubGlobal("useDmsRouter", () => ({ push }));
vi.stubGlobal("useDmsRoute", () => route);

const { registerHeaderAction, useHeaderActions } =
  await import("../layers/dms-layout/app/composables/useHeaderActions");
vi.stubGlobal("registerHeaderAction", registerHeaderAction);

const { default: plugin } =
  await import("../layers/dms-layout/app/entries/mockups/header-action");

const i18n = createI18n({
  legacy: false,
  locale: "fr",
  fallbackLocale: "en",
  messages: { en, fr },
});

beforeEach(async () => {
  actions = undefined;
  isOwner.value = false;
  push.mockClear();
  route.path = "/dashboard";
  await plugin(dmsAppContext(emptyApp()));
});

const mockupsAction = () =>
  useHeaderActions().actions.value.find(({ id }) => id === "dms-mockups");

it("shows the button only while the viewer owns the platform, read when the header draws (fails on a button for every signed-in user, or on the owner read once at registration)", () => {
  expect(mockupsAction()).toBeUndefined();
  isOwner.value = true;
  expect(mockupsAction()?.order).toBe(90);
  isOwner.value = false;
  expect(mockupsAction()).toBeUndefined();
});

it("is a text button reading Studio (fails on an icon-only action, which the header draws as an icon)", () => {
  isOwner.value = true;
  expect(mockupsAction()?.text).toBe("Studio");
});

it("shows engaged on every page of the Studio and on no other, read when the header draws (fails on an `isActive` that matches `/mockups` only, or that read the route once at registration)", () => {
  isOwner.value = true;
  expect(mockupsAction()?.isActive?.()).toBe(false);
  for (const path of ["/studio", "/studio/new", "/studio/orders"]) {
    route.path = path;
    expect(mockupsAction()?.isActive?.()).toBe(true);
  }
  route.path = "/studiofy";
  expect(mockupsAction()?.isActive?.()).toBe(false);
});

it("opens the Studio, labelled in the viewer's language by a name that holds the visible word (fails on opening `/mockup`, the viewer of one mockup, which needs a name, or on a label in one language only)", () => {
  isOwner.value = true;
  mockupsAction()?.onSelect?.();
  expect(push).toHaveBeenCalledWith("/studio");
  const label = mockupsAction()?.label.slice(1) ?? "";
  expect(i18n.global.t(label)).toBe("Ouvrir le Studio");
  expect(i18n.global.t(label, {}, { locale: "en" })).toBe("Open the Studio");
});
