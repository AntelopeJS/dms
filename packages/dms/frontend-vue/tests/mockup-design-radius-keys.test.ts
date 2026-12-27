// @vitest-environment jsdom
import { SliderRange, SliderRoot, SliderThumb, SliderTrack } from "reka-ui";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { defineComponent, h } from "vue";
import {
  designApplied,
  designSystemChanged,
} from "../layers/dms-ui/app/entries/utils/designRevision";
import {
  fakeDesign,
  holdWrites,
  merged,
} from "./helpers/mockup-design-backend";
import { designModeDriver } from "./helpers/mockup-design-mode";
import {
  mockupState,
  mountViewer,
  stubMockupRuntime,
  type MockupRuntime,
  type MountedViewer,
} from "./helpers/mockup-runtime";

/**
 * Nuxt UI's slider as its `Slider.vue` wires reka-ui's: one number in and
 * out, and `change` on reka's value commit with an event that carries no
 * value. reka commits a key before it moves the model, and a drag after.
 */
const USlider = defineComponent({
  name: "USlider",
  inheritAttrs: false,
  props: {
    modelValue: { type: Number, required: true },
    min: { type: Number, required: true },
    max: { type: Number, required: true },
    step: { type: Number, required: true },
    disabled: { type: Boolean, default: false },
  },
  emits: ["update:modelValue", "change"],
  setup(props, { emit, attrs }) {
    return () =>
      h(
        SliderRoot,
        {
          modelValue: [props.modelValue],
          min: props.min,
          max: props.max,
          step: props.step,
          disabled: props.disabled,
          "onUpdate:modelValue": (value: number[] | undefined) =>
            emit("update:modelValue", value?.[0]),
          onValueCommit: () => emit("change", new Event("change")),
        },
        () => [
          h(SliderTrack, () => h(SliderRange)),
          h(SliderThumb, { "aria-label": attrs["aria-label"] }),
        ],
      );
  },
});

let runtime: MockupRuntime;
let viewer: MountedViewer;

const { find, settle, openDesign } = designModeDriver(() => viewer.host);

const rem = (value: number) => ({
  $type: "dimension",
  $value: { value, unit: "rem" },
});

/** The track's width in px: the radius slider's 32 steps, 10 px each. */
const TRACK_PX = 320;

/** Presses the radius slider's track at `x` px, moves through `path` and lets go at its end, as a pointer does; jsdom lays nothing out, so the track is given its width and the thumb its place, 1 px before the press. */
async function drag(x: number, ...path: number[]): Promise<void> {
  const track = find('[data-dms-design-slider="radius"] [data-orientation]');
  if (!track) throw new Error("no radius track");
  const captured = new Set<number>();
  Object.assign(track, {
    getBoundingClientRect: () => new DOMRect(0, 0, TRACK_PX, 8),
    setPointerCapture: (id: number) => captured.add(id),
    hasPointerCapture: (id: number) => captured.has(id),
    releasePointerCapture: (id: number) => captured.delete(id),
  });
  const thumb = track.querySelector('[role="slider"]');
  if (!thumb) throw new Error("no radius thumb");
  Object.assign(thumb, {
    getBoundingClientRect: () => new DOMRect(x - 1, 0, 0, 8),
  });
  const send = async (type: string, clientX: number): Promise<void> => {
    const at = { clientX, pointerId: 1, bubbles: true };
    track.dispatchEvent(new PointerEvent(type, at));
    await settle();
  };
  await send("pointerdown", x);
  for (const step of path) await send("pointermove", step);
  await send("pointerup", path.at(-1) ?? x);
}

/** Points primary at rose, as an agent does. */
async function repaintByAgent(): Promise<void> {
  const { design } = runtime;
  design.document = merged(design.document, {
    action: "",
    theme: { roles: { primary: "rose" } },
  });
  design.version += 1;
  designApplied();
  designSystemChanged("default");
  await settle();
}

const systemColour = () =>
  find("[data-dms-design-system-swatch]")?.style.background;

async function press(key: string): Promise<void> {
  const thumb = find('[data-dms-design-slider="radius"] [role="slider"]');
  if (!thumb) throw new Error("no radius thumb");
  thumb.focus();
  thumb.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true }));
  await settle();
}

const readout = () =>
  find('[data-dms-design-readout="radius"]')?.textContent?.replace(/\s+/g, " ");

async function mount(document = fakeDesign().document): Promise<void> {
  const design = fakeDesign(document);
  design.systems = [{ name: "default", platform: true, seq: 1 }];
  runtime = stubMockupRuntime({ design });
  viewer = await mountViewer({ USlider });
  await viewer.publish("state", mockupState());
  await viewer.say({ type: "ready" });
  await settle();
  await openDesign();
}

beforeEach(() => {
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
});

afterEach(() => {
  viewer.unmount();
  vi.unstubAllGlobals();
});

describe("a key on the corner radius slider", () => {
  beforeEach(() => mount());

  it("keeps the focus while its write is under way, and the keys pressed meanwhile make one write (fails when the panel locks during a write, or when each key held down queues its own)", async () => {
    const release = holdWrites(runtime.design);
    for (let count = 0; count < 4; count += 1) await press("ArrowRight");

    const thumb = find('[data-dms-design-slider="radius"] [role="slider"]');
    expect(thumb?.getAttribute("tabindex")).toBe("0");
    expect(readout()).toContain("9 px");
    release();
    await settle();
    await settle();

    expect(
      runtime.design.writes.map((write) => write.phrases?.[0]?.values?.to),
    ).toEqual([6, 9]);
    expect(readout()).toContain("9 px");
  });

  it("writes the value End moves the slider to, once, and names it in the history entry (fails when the commit reads the value from before the key moved it)", async () => {
    await press("End");

    expect(readout()).toContain("32 px");
    expect(runtime.design.writes).toHaveLength(1);
    expect(runtime.design.writes[0]).toMatchObject({
      action: "Design system mode: Set the corner radius to 32 px",
      phrases: [{ kind: "radius", values: { from: 5, to: 32 } }],
    });
    expect(runtime.design.document.tokens.base).toMatchObject({
      ui: { radius: rem(2) },
      dms: { "radius-card": rem(2) },
    });
  });

  it.each([
    ["Home", 0],
    ["ArrowRight", 6],
    ["ArrowLeft", 4],
    ["PageUp", 15],
  ])(
    "writes the value %s moves the slider to (fails when a key other than End commits the old value)",
    async (key, px) => {
      await press(key);

      expect(readout()).toContain(`${px} px`);
      expect(runtime.design.writes.at(-1)?.phrases).toEqual([
        { kind: "radius", values: { from: 5, to: px } },
      ]);
      expect(runtime.design.document.tokens.base).toMatchObject({
        ui: { radius: rem(px / 16) },
      });
    },
  );
});

describe("a drag of the corner radius slider", () => {
  beforeEach(() =>
    mount({
      theme: {},
      tokens: { base: { ui: { radius: rem(0.5) } }, light: {}, dark: {} },
    }),
  );

  it("lets go less than one step from Medium and writes Medium, which lights up (fails when a drag commits the step it let go on)", async () => {
    await drag(50);

    expect(
      find('[data-dms-design-radius="medium"]')?.getAttribute("aria-pressed"),
    ).toBe("true");
    expect(runtime.design.writes).toHaveLength(1);
    expect(runtime.design.writes[0]?.phrases).toEqual([
      { kind: "radius", values: { from: 8, to: 5 } },
    ]);
    expect(runtime.design.document.tokens.base).not.toHaveProperty("ui.radius");
  });

  it("stops previewing once let go where it started, and the design's later changes show (fails when only a drag that changed the value ends the preview, or when this one writes a card radius)", async () => {
    const before = systemColour();

    await drag(81, 81, 150, 81);
    expect(runtime.design.previews.length).toBeGreaterThan(0);
    expect(runtime.design.writes).toHaveLength(0);
    await repaintByAgent();

    expect(systemColour()).not.toBe(before);
  });
});

describe("a radius or density preset the design refuses", () => {
  beforeEach(() => mount());

  it("lights up the preset the design still holds once the write is refused (fails when the preset picked stays lit until the design changes)", async () => {
    runtime.design.refusal = { code: "invalid", detail: "no" };

    find('[data-dms-design-density="compact"]')?.click();
    await settle();

    expect(runtime.design.writes).toHaveLength(1);
    expect(
      find('[data-dms-design-density="regular"]')?.getAttribute("aria-pressed"),
    ).toBe("true");
  });
});
