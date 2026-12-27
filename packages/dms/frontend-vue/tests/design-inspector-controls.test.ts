// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  createApp,
  h,
  nextTick,
  ref,
  type App,
  type FunctionalComponent,
  type VNode,
} from "vue";
import TunerInherited from "../layers/dms-ui/app/entries/components/block-preview/design-system/tuner/TunerInherited";
import TunerPad from "../layers/dms-ui/app/entries/components/block-preview/design-system/tuner/TunerPad";
import TunerReach from "../layers/dms-ui/app/entries/components/block-preview/design-system/tuner/TunerReach";
import TunerStep from "../layers/dms-ui/app/entries/components/block-preview/design-system/tuner/TunerStep";
import type { TunerRung } from "../layers/dms-ui/app/entries/utils/designTuner";
import { UButton, UIcon } from "./helpers/mockup-runtime";

const UTooltip: FunctionalComponent = (_props, { slots }) => slots.default?.();

let app: App | undefined;
let host: HTMLElement;

async function mount(render: () => VNode): Promise<void> {
  host = document.createElement("div");
  document.body.append(host);
  app = createApp({ render });
  app.component("UButton", UButton);
  app.component("UIcon", UIcon);
  app.component("UTooltip", UTooltip);
  app.mount(host);
  await nextTick();
}

const find = (selector: string): HTMLElement => {
  const found = host.querySelector<HTMLElement>(selector);
  if (!found) throw new Error(`nothing matches ${selector}`);
  return found;
};

beforeEach(() => {
  vi.stubGlobal("useI18n", () => ({
    t: (key: string, values?: Record<string, string | number>) =>
      values ? `${key} ${JSON.stringify(values)}` : key,
  }));
});

afterEach(() => {
  app?.unmount();
  host.remove();
  vi.unstubAllGlobals();
});

describe("Apply to", () => {
  const RUNGS: TunerRung[] = [
    {
      id: "variant",
      label: "Primary, solid buttons",
      short: "This variant",
      count: 2,
    },
    { id: "role", label: "All primary buttons", short: "Primary", count: 3 },
    { id: "atom", label: "All buttons", short: "All buttons", count: 9 },
  ];

  it("reports the choice under the pointer and names what it reaches, then lets go when the pointer leaves the control (fails when the canvas keeps outlining after the pointer left)", async () => {
    const previews: (number | undefined)[] = [];
    await mount(() =>
      h(TunerReach, {
        rungs: RUNGS,
        modelValue: 0,
        onPreview: (index: number | undefined) => previews.push(index),
      }),
    );
    const summary = () => find("[data-dms-tuner-reach-summary]").textContent;
    expect(summary()).toContain("Primary, solid buttons");

    find("[data-dms-tuner-rung=atom]").dispatchEvent(new Event("pointerenter"));
    await nextTick();
    expect(summary()).toContain("All buttons");

    find("[data-dms-tuner-reach]").dispatchEvent(new Event("pointerleave"));
    await nextTick();
    expect(previews).toEqual([2, undefined]);
    expect(summary()).toContain("Primary, solid buttons");
  });

  it("keeps the preview while the pointer goes from a choice to the line under it (fails when the off-screen chip vanishes before the pointer reaches it)", async () => {
    const previews: (number | undefined)[] = [];
    await mount(() =>
      h(TunerReach, {
        rungs: RUNGS,
        modelValue: 0,
        offscreen: 4,
        onPreview: (index: number | undefined) => previews.push(index),
      }),
    );

    find("[data-dms-tuner-rung=role]").dispatchEvent(new Event("pointerenter"));
    find("[role=radiogroup]").dispatchEvent(new Event("pointerleave"));
    find("[data-dms-tuner-offscreen]").dispatchEvent(new Event("pointerenter"));
    await nextTick();

    expect(previews).toEqual([1]);
  });

  it("says how much of what a choice reaches is off the canvas and fits it on a click, never on its own (fails when off-screen outlines go unsaid, or a hover moves the canvas)", async () => {
    const fits: string[] = [];
    const offscreen = ref(0);
    await mount(() =>
      h(TunerReach, {
        rungs: RUNGS,
        modelValue: 0,
        offscreen: offscreen.value,
        onFit: () => fits.push("fit"),
      }),
    );
    expect(host.querySelector("[data-dms-tuner-offscreen]")).toBeNull();

    offscreen.value = 13;
    await nextTick();
    expect(fits).toEqual([]);
    expect(find("[data-dms-tuner-offscreen]").textContent).toContain(
      '{"count":13}',
    );

    find("[data-dms-tuner-offscreen]").click();
    expect(fits).toEqual(["fit"]);
  });

  it("hands the focus back to the choice previewed once the chip has fitted the canvas (fails when the focus goes with the chip, which leaves the control and drops the outlines before they can be seen)", async () => {
    const previews: (number | undefined)[] = [];
    const offscreen = ref(5);
    await mount(() =>
      h(TunerReach, {
        rungs: RUNGS,
        modelValue: 0,
        offscreen: offscreen.value,
        onPreview: (index: number | undefined) => previews.push(index),
        onFit: () => (offscreen.value = 0),
      }),
    );
    find("[data-dms-tuner-rung=atom]").dispatchEvent(new Event("pointerenter"));
    const chip = find("[data-dms-tuner-offscreen]");
    chip.focus();

    chip.click();
    await nextTick();

    expect(host.querySelector("[data-dms-tuner-offscreen]")).toBeNull();
    expect(document.activeElement).toBe(find("[data-dms-tuner-rung=atom]"));
    expect(previews).toEqual([2]);
  });

  it("puts no native tooltip on a choice whose name is on it, and keeps that name as the choice's own (fails when a title tooltip comes back and covers the off-screen chip)", async () => {
    await mount(() =>
      h(TunerReach, { rungs: RUNGS, modelValue: 0, offscreen: 13 }),
    );

    const choices = [
      ...host.querySelectorAll<HTMLElement>("[data-dms-tuner-rung]"),
    ];
    expect(choices.map((choice) => choice.getAttribute("title"))).toEqual([
      null,
      null,
      null,
    ]);
    expect(choices.map((choice) => choice.textContent?.trim())).toEqual([
      "This variant",
      "Primary",
      "All buttons",
    ]);
  });

  it("says what an atom with a single reach reaches, with no choice to make (fails when a lone reach draws a one-option control)", async () => {
    await mount(() => h(TunerReach, { rungs: RUNGS.slice(2), modelValue: 0 }));

    expect(host.querySelector("[role=radiogroup]")).toBeNull();
    expect(find("[data-dms-tuner-reach-summary]").textContent).toContain(
      "All buttons",
    );
  });
});

describe("a value set at a wider reach", () => {
  it("says where it is set, with no changed mark, and goes there on a click (fails when an inherited value says nothing of where it comes from)", async () => {
    const jumps: string[] = [];
    await mount(() =>
      h(TunerInherited, {
        reach: "All buttons",
        onJump: () => jumps.push("jump"),
      }),
    );

    expect(find("[data-dms-tuner-inherited]").textContent).toContain(
      "All buttons",
    );
    expect(host.querySelector("[data-dms-tuner-changed]")).toBeNull();
    find("[data-dms-tuner-inherited] button").click();
    expect(jumps).toEqual(["jump"]);
  });
});

describe("a control's changed mark", () => {
  it("shows on a value the design system sets and resets that control alone (fails when a changed value offers no way back, or the mark moves the slider)", async () => {
    const events: string[] = [];
    await mount(() =>
      h(TunerStep, {
        label: "Corner radius",
        count: 5,
        index: 4,
        readout: "pill",
        isSet: true,
        onReset: () => events.push("reset"),
        onChange: () => events.push("change"),
      }),
    );

    find("[data-dms-tuner-changed]").click();
    expect(events).toEqual(["reset"]);
  });

  it("is absent from a value the theme draws (fails when every control looks changed)", async () => {
    await mount(() =>
      h(TunerStep, {
        label: "Text size",
        count: 5,
        index: 2,
        readout: "14px",
        isSet: false,
      }),
    );

    expect(host.querySelector("[data-dms-tuner-changed]")).toBeNull();
  });
});

describe("the spacing pad", () => {
  it("moves the handle to a press of the main button and leaves it for a right click (fails when any button of the mouse starts a drag)", async () => {
    const events: string[] = [];
    await mount(() =>
      h(TunerPad, {
        columns: 5,
        rows: 5,
        x: 0,
        y: 0,
        label: "8px",
        onStart: () => events.push("start"),
        onChange: (x: number, y: number) => events.push(`${x},${y}`),
        onEnd: () => events.push("end"),
      }),
    );
    const pad = find("[data-dms-tuner-pad]");
    Object.assign(pad, {
      setPointerCapture: () => undefined,
      getBoundingClientRect: () => new DOMRect(0, 0, 100, 100),
    });
    const click = (button: number) => {
      const at = { button, clientX: 95, clientY: 5, pointerId: 1 };
      pad.dispatchEvent(new PointerEvent("pointerdown", at));
      pad.dispatchEvent(new PointerEvent("pointerup", at));
    };

    click(2);
    expect(events).toEqual([]);
    click(0);
    expect(events).toEqual(["start", "4,4", "end"]);
  });
});
