// @vitest-environment jsdom
/**
 * The controls the playground's Foundations pages draw by hand: the
 * `[role=button]` spans of the radio rows and the switch that saves at once.
 *
 * @packageDocumentation
 */
import {
  computed,
  createApp,
  defineComponent,
  h,
  nextTick,
  ref,
  type Component,
} from "vue";
import { afterEach, expect, it, vi } from "vitest";
import { MOCKUP_UI_STUBS } from "./helpers/mockup-ui-stubs";
import { defined } from "./helpers/defined";

/** Draws every slot it is given, and its save `state`. */
const Frame = defineComponent({
  props: { state: { type: String, default: undefined } },
  setup:
    (props, { slots }) =>
    () =>
      h(
        "div",
        { "data-state": props.state },
        Object.values(slots).map((slot) => slot?.()),
      ),
});
const FRAMES = [
  "DmsCardPanel",
  "DmsCodeSnippet",
  "DmsFieldRow",
  "DmsInstantSaveBadge",
  "DmsMeterBar",
  "DmsNavCard",
  "DmsRadioRow",
  "DmsRecordCard",
  "DmsSaveBar",
  "DmsSectionHeader",
  "DmsSectionPanel",
  "DmsSegmentedControl",
  "DmsStatusPill",
];

let unmount: (() => void) | undefined;

afterEach(() => {
  unmount?.();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

function mountDemo(demo: Component): HTMLElement {
  const host = document.createElement("div");
  const app = createApp({ render: () => h(demo) });
  for (const name of FRAMES) app.component(name, Frame);
  app.component(
    "DmsSaveStatus",
    defineComponent({
      props: { state: { type: String, required: true } },
      setup: (props) => () => h("output", props.state),
    }),
  );
  for (const [name, stub] of Object.entries(MOCKUP_UI_STUBS))
    if (!FRAMES.includes(name)) app.component(name, stub);
  app.mount(host);
  unmount = () => app.unmount();
  return host;
}

it.each(["Enter", " "])(
  "runs a [role=button] span of a radio row with the key %j (fails when only Enter does, or Space scrolls the page)",
  async (key) => {
    const { default: FoundationsRadioRows } =
      await import("../../playground/frontend-vue/app/components/foundations/FoundationsRadioRows.vue");
    const host = mountDemo(FoundationsRadioRows);
    const press = new KeyboardEvent("keydown", {
      key,
      bubbles: true,
      cancelable: true,
    });
    for (const span of host.querySelectorAll('span[role="button"]'))
      span.dispatchEvent(press);
    await nextTick();

    expect(press.defaultPrevented).toBe(true);
    expect(host.textContent).toContain(
      "Custom clicked: Media Comfortable, Leading Comfortable, Media Compact, Leading Compact",
    );
  },
);

it("shows each save of the digest switch to its end (fails when the timer of an earlier save clears a later one)", async () => {
  const { default: FoundationsSurfaces } =
    await import("../../playground/frontend-vue/app/components/foundations/FoundationsSurfaces.vue");
  vi.useFakeTimers();
  const host = mountDemo(FoundationsSurfaces);
  const digest = defined(
    host.querySelector<HTMLButtonElement>('[aria-label="Weekly digest"]'),
  );
  const stateAfter = async (ms: number) => {
    await vi.advanceTimersByTimeAsync(ms);
    return defined(host.querySelector("output")).textContent;
  };

  digest.click();
  expect(await stateAfter(1000)).toBe("saved");
  expect(await stateAfter(1000)).toBe("saved");

  digest.click();
  expect(await stateAfter(800)).toBe("saving");
  expect(await stateAfter(200)).toBe("saved");
  expect(await stateAfter(2000)).toBe("idle");
});

it("says a modal that closed itself closed, not that someone confirmed it (fails when every value reads as a confirmation)", async () => {
  vi.useFakeTimers();
  const { promise, resolve } = Promise.withResolvers<{ auto: boolean }>();
  const open = () => ({ result: promise, patch: () => {}, close: resolve });
  vi.stubGlobal("ref", ref);
  vi.stubGlobal("useDrawer", () => ({ open }));
  vi.stubGlobal("useModal", () => ({ open }));
  const { default: DrawerModalDemo } =
    await import("../../playground/frontend-vue/app/components/DrawerModalDemo.vue");
  const host = mountDemo(DrawerModalDemo);
  defined(
    host.querySelector<HTMLButtonElement>(
      'button[label="Open a modal that closes itself"]',
    ),
  ).click();
  await vi.advanceTimersByTimeAsync(3000);

  expect(defined(host.querySelector('[role="alert"]')).textContent).toBe(
    'Modal closed with {"auto":true}',
  );
});

it("names the file a source snippet does not load (fails on an empty code block)", async () => {
  vi.stubGlobal("computed", computed);
  const { default: SourceSnippet } =
    await import("../../playground/frontend-vue/app/components/showcase/SourceSnippet.vue");
  const codeOf = (path: string) =>
    defined(
      mountDemo({ render: () => h(SourceSnippet, { path }) }).querySelector(
        "[code]",
      ),
    ).getAttribute("code");

  expect(codeOf("plugins/side-panel-demo.ts")).toContain("SIDE_PANEL_DEMO_ID");
  expect(codeOf("plugins/missing.ts")).toContain("app/plugins/missing.ts");
});
