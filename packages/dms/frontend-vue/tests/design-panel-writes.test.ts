// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { type FakeDesign, fakeDesign } from "./helpers/mockup-design-backend";
import { MODULE_COMPONENTS } from "./helpers/component-blocks";
import { LOYALTY_BANNER, openComponents } from "./helpers/components-focus";
import { designModeDriver } from "./helpers/mockup-design-mode";
import {
  mockupState,
  mountViewer,
  stubMockupRuntime,
  type MountedViewer,
} from "./helpers/mockup-runtime";
import { USlider } from "./helpers/mockup-ui-stand-ins";

const KPI_CARD_STAND_IN = { name: "KpiCardStandIn", render: () => null };

let viewer: MountedViewer;
let design: FakeDesign;
const { find, settle, openDesign } = designModeDriver(() => viewer.host);

function need(selector: string): HTMLElement {
  const found = find(selector);
  if (!found) throw new Error(`nothing matches ${selector}`);
  return found;
}

function field(selector: string): HTMLInputElement {
  const found = need(selector);
  if (!(found instanceof HTMLInputElement)) throw new Error("not a field");
  return found;
}

/** Holds each write sent to the design until `land` lets the oldest one through, as a slow server does. */
function slowWrites() {
  const { answer } = design;
  const waiting: (() => void)[] = [];
  design.answer = (url, init) =>
    init?.method === "PATCH"
      ? new Promise<void>((resolve) => waiting.push(resolve)).then(() =>
          answer(url, init),
        )
      : answer(url, init);
  return {
    land: async () => {
      waiting.shift()?.();
      await settle();
    },
  };
}

async function undo(): Promise<void> {
  need('[data-dms-mockup-mode-view="design"] [data-dms-canvas-undo]').click();
  await settle();
}

/** Lets a control rest, so what it holds is written. */
async function rest(): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, 80));
  await settle();
}

async function openAdvanced(): Promise<void> {
  need(
    '[data-dms-design-level] [aria-label="dms.mockup.design_system.level_advanced"]',
  ).click();
  await settle();
}

async function selectButton(): Promise<void> {
  need("[data-dms-workshop-sample='button:neutral-outline:rest']").click();
  await settle();
}

async function start(document?: FakeDesign["document"]): Promise<void> {
  design = fakeDesign(document);
  stubMockupRuntime({ design });
  viewer = await mountViewer({ DmsKpiCard: KPI_CARD_STAND_IN, USlider });
  await viewer.publish("state", mockupState());
  await viewer.say({ type: "ready" });
  await settle();
  await openDesign();
}

afterEach(() => {
  viewer.unmount();
  vi.unstubAllGlobals();
});

describe("a token typed in the Advanced level", () => {
  const TOKEN = '[data-dms-design-token="--ui-on-primary"]';

  async function type(text: string): Promise<void> {
    const input = field(`${TOKEN} input`);
    input.value = text;
    input.dispatchEvent(new Event("input", { bubbles: true }));
    input.dispatchEvent(new Event("change", { bubbles: true }));
    await settle();
  }

  it("ends on the value typed last when that is the one it had before a write still under way (fails when the old value, still shown, is taken for no change and the design keeps the first one)", async () => {
    await start();
    await openAdvanced();
    const before = field(`${TOKEN} input`).value;
    const { land } = slowWrites();

    await type("#123456");
    await type(before);
    await land();
    await land();

    const written = JSON.stringify(design.document.tokens);
    expect(written).toContain(before);
    expect(written).not.toContain("#123456");
  });

  it("is given back in both schemes by one Reset that one Undo takes back (fails when each scheme's file is an undo of its own)", async () => {
    const colour = (hex: string) => ({
      $type: "color",
      $value: { colorSpace: "srgb", components: [0, 0, 0], hex },
    });
    const own = (hex: string) => ({ dms: { "accent-fill": colour(hex) } });
    await start({
      theme: {},
      tokens: { base: {}, light: own("#111111"), dark: own("#eeeeee") },
    });
    const { tokens } = design.document;
    await openAdvanced();

    need(
      '[data-dms-design-token="--dms-accent-fill"] [data-dms-design-token-reset]',
    ).click();
    await settle();
    expect(JSON.stringify(design.document.tokens)).not.toContain("hex");

    await undo();
    expect(design.document.tokens).toEqual(tokens);
  });
});

describe("the Tuner's controls", () => {
  const slider = (name: string) => field(`[data-dms-tuner-${name}] input`);

  async function slide(name: string, step: number): Promise<void> {
    const input = slider(name);
    input.value = String(step);
    input.dispatchEvent(new Event("input"));
    await rest();
  }

  it("keep the step picked while an earlier write lands (fails when the second control jumps back to its old step until its own write is read)", async () => {
    await start();
    await selectButton();
    const { land } = slowWrites();
    const last = Number(slider("text").max);

    await slide("radius", Number(slider("radius").max));
    await slide("text", last);
    await land();

    expect(design.writes).toHaveLength(1);
    expect(slider("text").value).toBe(String(last));
  });

  it.each<{
    section: string;
    button: string;
    scope: string;
    settings: Record<string, string>;
  }>([
    {
      section: "Shape",
      button: "[data-dms-tuner-reset]",
      scope: "neutral-outline",
      settings: { padX: "4", radius: "full" },
    },
    {
      section: "Defaults",
      button: "[data-dms-tuner-defaults-reset]",
      scope: "*",
      settings: { fill: "ghost", color: "success" },
    },
  ])(
    "come back together with one Undo after a Reset of the $section section (fails when each setting is an undo of its own)",
    async ({ button, scope, settings }) => {
      const theme = { components: { button: { [scope]: settings } } };
      await start({ theme, tokens: { base: {}, light: {}, dark: {} } });
      await selectButton();

      need(button).click();
      await settle();
      expect(design.document.theme).toEqual({
        components: { button: { [scope]: {} } },
      });

      await undo();
      expect(design.document.theme).toEqual(theme);
    },
  );

  it("read a full corner in the reader's language (fails when the readout is the English word in every language)", async () => {
    await start();
    const cell = need(
      "[data-dms-workshop-sample='button:neutral-outline:rest']",
    );
    const drawn = cell.firstElementChild;
    if (!(drawn instanceof HTMLElement)) throw new Error("no sample");
    drawn.style.borderTopLeftRadius = "9999px";
    await selectButton();

    expect(
      need("[data-dms-tuner-radius] [data-dms-tuner-readout]").textContent,
    ).toContain("dms.mockup.design_system.value_pill");
  });

  it("name the spacing pad and give it a value of its own (fails when a screen reader hears the value as the name, and no position)", async () => {
    await start();
    await selectButton();
    const pad = need("[data-dms-tuner-pad]");
    const key = async (name: string) => {
      pad.dispatchEvent(
        new KeyboardEvent("keydown", { key: name, bubbles: true }),
      );
      await rest();
      return Number(pad.getAttribute("aria-valuenow"));
    };

    expect(pad.getAttribute("aria-label")).toBe(
      "dms.mockup.design_system.tuner.spacing",
    );
    const across = await key("ArrowRight");
    const up = await key("ArrowUp");
    expect(up).toBeGreaterThan(across);
    expect(Number(pad.getAttribute("aria-valuemax"))).toBeGreaterThanOrEqual(
      up,
    );
  });
});

describe("the Google Fonts form", () => {
  it("closes on the family already shown, which it pins (fails when the form waits for a family that never changes)", async () => {
    await start();
    const row = '[data-dms-design-font="heading"]';
    const select = need(`${row} select`);
    if (!(select instanceof HTMLSelectElement)) throw new Error("no select");
    select.value = "google";
    select.dispatchEvent(new Event("change"));
    await settle();
    const input = field(`${row} form input`);
    input.value = "Geist";
    input.dispatchEvent(new Event("input"));
    await settle();
    need(`${row} form`).dispatchEvent(
      new Event("submit", { cancelable: true }),
    );
    await settle();

    expect(design.document.tokens.base).toMatchObject({
      font: { heading: { $value: ["Geist"] } },
    });
    expect(find(`${row} form`)).toBeNull();
  });
});

describe("the component inspector's scroll", () => {
  const body = () => need("[data-dms-components-inspector] .overflow-y-auto");
  const modules = () => ({
    moduleComponents: MODULE_COMPONENTS.map((component) => ({ ...component })),
  });

  async function select(card: string): Promise<number> {
    need(`[data-dms-component-card="${card}"]`).click();
    await settle();
    const opened = body().scrollTop;
    body().scrollTop = 120;
    return opened;
  }

  it("stays where it was when the mockup is saved (fails when a save, which builds the cards again, counts as another selection)", async () => {
    ({ viewer } = await openComponents(undefined, [], [], modules()));
    await select("component:SeatQuotaBanner");

    await viewer.publish("state", mockupState({ ...modules(), revision: 2 }));
    await settle();

    expect(body().scrollTop).toBe(120);
  });

  it("starts over on another card and on another composition (fails when two compositions, which share one card, count as one selection)", async () => {
    ({ viewer } = await openComponents(undefined, [], [LOYALTY_BANNER]));

    expect(await select("block:KpiCard")).toBe(0);
    expect(await select("composition:tier-pill")).toBe(0);
    expect(await select("composition:loyalty-banner")).toBe(0);
  });
});
