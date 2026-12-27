// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PREVIEW_POST_MAX_WAIT_MS } from "../layers/dms-ui/app/entries/composables/block-preview/useMockupWorkbench";
import { fakeDesign, merged } from "./helpers/mockup-design-backend";
import { fakeComponentsCss } from "./helpers/mockup-design-values";
import {
  flush,
  mockupState,
  mountViewer,
  stubMockupRuntime,
  type MockupRuntime,
  type MountedViewer,
  type ViewerOptions,
} from "./helpers/mockup-runtime";
import { UCollapsible } from "./helpers/mockup-ui-stand-ins";

let runtime: MockupRuntime;
let viewer: MountedViewer;

const K = "dms.mockup.design_system";
const find = (selector: string) =>
  document.querySelector<HTMLElement>(selector);
const findAll = (selector: string) => [
  ...document.querySelectorAll<HTMLElement>(selector),
];

async function settle(): Promise<void> {
  for (let round = 0; round < 5; round += 1) await flush();
}

async function waitPosts(): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, PREVIEW_POST_MAX_WAIT_MS));
  await settle();
}

function sentVariables() {
  return viewer.posted.filter((message) => message.type === "variables");
}

async function openInspectorStarts(): Promise<HTMLElement | undefined> {
  find(
    '[data-dms-mockup-mode-switch] [aria-label="dms.mockup.mode_design"]',
  )?.click();
  await settle();
  find("[data-dms-design-menu-open]")?.click();
  await settle();
  return findAll("[data-dms-design-starts]").find(
    (list) => list.closest("[data-dms-design-inspector]") !== null,
  );
}

async function pickFromInspector(start: string): Promise<void> {
  const list = await openInspectorStarts();
  list
    ?.querySelector<HTMLElement>(`[data-dms-design-start="${start}"]`)
    ?.click();
  await settle();
}

async function readPasted(text: string): Promise<void> {
  const paste = find("textarea[data-dms-design-import-paste]");
  if (!(paste instanceof HTMLTextAreaElement)) throw new Error("no paste box");
  paste.value = text;
  paste.dispatchEvent(new Event("input"));
  await settle();
  find("[data-dms-design-import-read]")?.click();
  await settle();
}

async function openUnplaced(): Promise<void> {
  const summary = find(
    "[data-dms-design-import-unplaced] [data-dms-design-import-summary]",
  );
  if (!summary) throw new Error("no group");
  summary.click();
  await settle();
}

async function choose(row: string, choice: string): Promise<void> {
  const select = find(
    `[data-dms-design-import-row="${row}"] select[data-dms-design-import-choice]`,
  );
  if (!(select instanceof HTMLSelectElement)) throw new Error(`no ${row}`);
  select.value = choice;
  select.dispatchEvent(new Event("change"));
  await settle();
}

function confidenceOf(row: string): string | null | undefined {
  return find(
    `[data-dms-design-import-row="${row}"] [data-dms-design-import-confidence]`,
  )?.getAttribute("label");
}

function boardSide(): string | null | undefined {
  return find("[data-dms-design-start-board]")?.getAttribute(
    "data-dms-design-start-board",
  );
}

async function mount(theme = {}, options: ViewerOptions = {}): Promise<void> {
  runtime = stubMockupRuntime({
    design: fakeDesign({ theme, tokens: { base: {}, light: {}, dark: {} } }),
  });
  viewer = await mountViewer({ UCollapsible }, options);
  await viewer.publish("state", mockupState());
  await viewer.say({ type: "ready" });
  await settle();
}

afterEach(() => {
  viewer.unmount();
  vi.unstubAllGlobals();
});

describe("a role given to two rows of an import", () => {
  beforeEach(() => mount());

  it("sends a role to the row it was picked for last, the row the import proposed it for included (fails when the role stays with the row picked before)", async () => {
    await pickFromInspector("import-tailwind");
    await readPasted(":root { --primary: #8e51ff; }");
    await openUnplaced();

    await choose("--chart-1", "role:primary");
    await choose("--primary", "role:primary");
    expect(runtime.design.imports.at(-1)?.mapping).toEqual([
      { row: "--chart-1", choice: "role:primary" },
      { row: "--primary", choice: "role:primary" },
    ]);

    await choose("--chart-1", "role:primary");
    expect(runtime.design.imports.at(-1)?.mapping.at(-1)).toEqual({
      row: "--chart-1",
      choice: "role:primary",
    });
  });
});

describe("an import from the design system inspector", () => {
  beforeEach(() => mount());

  it("shows the placed values first with their place and confidence, the values without a place in a group closed until opened, the palettes and what it left out, and writes nothing (fails when unplaced rows fill the table or the screen writes design/)", async () => {
    await pickFromInspector("import-tailwind");
    await readPasted(":root { --primary: #8e51ff; }");

    expect(runtime.design.imports).toEqual([
      {
        format: "tailwind",
        files: [{ name: "pasted.css", text: ":root { --primary: #8e51ff; }" }],
        mapping: [],
      },
    ]);
    const rows = findAll("[data-dms-design-import-row]").map((row) =>
      row.getAttribute("data-dms-design-import-row"),
    );
    expect(rows).toEqual(["--primary", "--background", "--card"]);
    expect(
      findAll("[data-dms-design-import-confidence]").map((badge) =>
        badge.getAttribute("label"),
      ),
    ).toEqual([
      `${K}.import_confidence_high`,
      `${K}.import_confidence_high`,
      `${K}.import_confidence_medium`,
    ]);
    expect(
      find("[data-dms-design-import-unplaced] [data-dms-design-import-summary]")
        ?.textContent,
    ).toContain(`${K}.import_unplaced`);
    expect(find('[data-dms-design-import-row="--chart-1"]')).toBeNull();
    await openUnplaced();
    expect(confidenceOf("--chart-1")).toBe(`${K}.import_confidence_low`);
    expect(find('[data-dms-design-import-palette="red"]')).not.toBeNull();
    expect(
      find(
        "[data-dms-design-import-leftovers] [data-dms-design-import-summary]",
      )?.textContent,
    ).toContain(`${K}.import_leftovers`);
    expect(findAll("[data-dms-design-import-warnings] li")).toHaveLength(2);
    expect(boardSide()).toBe("after");
    expect(runtime.design.writes).toEqual([]);
  });

  it("sends each place the person picks back with the source, and forgets one set back to the import's own (fails when a pick is lost or the proposal is sent back as input)", async () => {
    await pickFromInspector("import-tailwind");
    await readPasted(":root { --primary: #8e51ff; }");
    await openUnplaced();

    await choose("--chart-1", "token:ui.text");
    expect(runtime.design.imports.at(-1)?.mapping).toEqual([
      { row: "--chart-1", choice: "token:ui.text" },
    ]);
    expect(confidenceOf("--chart-1")).toBe(`${K}.import_confidence_yours`);

    await choose("--primary", "none");
    expect(runtime.design.imports.at(-1)?.mapping).toEqual([
      { row: "--chart-1", choice: "token:ui.text" },
      { row: "--primary", choice: "none" },
    ]);
    expect(runtime.design.imports.at(-1)).not.toHaveProperty("proposal");

    await choose("--chart-1", "none");
    expect(runtime.design.imports.at(-1)?.mapping).toEqual([
      { row: "--primary", choice: "none" },
    ]);
  });

  it("draws the after side in the page previews while it shows, and the design as it is on Before (fails when the previews never see the import, or keep it)", async () => {
    await pickFromInspector("import-tailwind");
    await readPasted(":root { --primary: #8e51ff; }");
    await waitPosts();

    expect(sentVariables().at(-1)).toMatchObject({
      variables: {
        light: { "--ui-color-primary-500": "#8e51ff" },
        dark: { "--ui-color-primary-500": "#8e51ff" },
      },
    });

    find(
      '[data-dms-design-start-side] [aria-label="dms.mockup.design_system.start_before"]',
    )?.click();
    await settle();
    await waitPosts();

    expect(boardSide()).toBe("before");
    expect(sentVariables().at(-1)).toMatchObject({ variables: {} });
  });

  it("applies the import as one history entry, and one undo of the design history gives the design back (fails when Apply writes more than one entry)", async () => {
    await pickFromInspector("import-tailwind");
    await readPasted(":root { --primary: #8e51ff; }");

    find("[data-dms-design-start-apply]")?.click();
    await settle();

    expect(runtime.design.writes).toHaveLength(1);
    expect(runtime.design.writes[0]).toMatchObject({
      action:
        "Design system mode: Start the design system from import-tailwind",
      theme: { roles: { primary: "violet" } },
      expectedVersion: "v1",
    });
    expect(runtime.design.document.theme).toEqual({
      roles: { primary: "violet" },
    });
    expect(find("[data-dms-design-start-modal]")).toBeNull();

    find(
      '[data-dms-mockup-mode-switch] [aria-label="dms.mockup.mode_design"]',
    )?.click();
    await settle();
    find(
      '[data-dms-mockup-mode-view="design"] [data-dms-canvas-undo]',
    )?.click();
    await settle();

    expect(runtime.design.writes).toHaveLength(2);
    expect(runtime.design.writes[1]?.action).toMatch(/^Undo: /);
    expect(runtime.design.document.theme).toEqual({});
  });

  it("closes on Cancel with nothing written and the previews back on the design (fails when Cancel leaves the import drawn)", async () => {
    await pickFromInspector("import-tailwind");
    await readPasted(":root { --primary: #8e51ff; }");

    find("[data-dms-design-start-cancel]")?.click();
    await settle();
    await waitPosts();

    expect(find("[data-dms-design-start-modal]")).toBeNull();
    expect(runtime.design.writes).toEqual([]);
    expect(sentVariables().at(-1)).toMatchObject({ variables: {} });
  });
});

describe("the start screen in the editor chrome", () => {
  beforeEach(() => mount());

  it("marks the chip's popover, the starts popover and the start screen as editor chrome, which they leave the editor root for (fails when a dialog or popover drawn outside the root is left unmarked)", async () => {
    find("[data-dms-design-chip]")?.click();
    await settle();
    expect(
      find("[data-dms-design-chip-panel]")?.closest("[data-dms-chrome]"),
    ).not.toBeNull();

    find(
      '[data-dms-mockup-mode-switch] [aria-label="dms.mockup.mode_design"]',
    )?.click();
    await settle();
    find("[data-dms-design-menu-open]")?.click();
    await settle();
    const inspectorList = findAll("[data-dms-design-starts]").find(
      (list) => list.closest("[data-dms-design-inspector]") !== null,
    );
    expect(inspectorList?.closest("[data-dms-chrome]")).not.toBeNull();

    inspectorList
      ?.querySelector<HTMLElement>('[data-dms-design-start="import-tailwind"]')
      ?.click();
    await settle();
    expect(
      find("[data-dms-design-start-modal]")?.closest("[data-dms-chrome]"),
    ).not.toBeNull();
  });
});

describe("a starting point", () => {
  beforeEach(() =>
    mount({
      roles: { secondary: "rose" },
      brand: { name: "Harbor" },
      components: { nav: { "*": { active: "outline" } } },
    }),
  );

  it("previews the DMS default by its name, then writes the answered document in one entry: roles and style gone, brand kept (fails when the client builds the document itself and keeps the components, or sends the preset's patches)", async () => {
    await pickFromInspector("dms-default");

    expect(runtime.design.previews.at(-1)).toEqual({
      action: "",
      preset: "dms-default",
    });
    expect(boardSide()).toBe("after");

    find("[data-dms-design-start-apply]")?.click();
    await settle();

    expect(runtime.design.writes).toHaveLength(1);
    expect(runtime.design.writes[0]?.expectedVersion).toBe("v1");
    expect(runtime.design.document.theme).toEqual({
      brand: { name: "Harbor" },
    });
  });

  it("previews a preset by its name, draws the document the server answered, and Apply writes it in one versioned entry named after the preset (fails when the preset's name is not sent, the board draws the design now, or Apply writes more than one request)", async () => {
    await pickFromInspector("preset-editorial");

    expect(runtime.design.previews.at(-1)).toEqual({
      action: "",
      preset: "editorial",
    });
    expect(runtime.design.writes).toEqual([]);
    expect(
      find("[data-dms-design-start-modal]")?.dataset.dmsDesignStartModal,
    ).toBe("preset-editorial");
    expect(find("[data-dms-design-start-board]")).not.toBeNull();

    find("[data-dms-design-start-apply]")?.click();
    await settle();

    expect(runtime.design.writes).toHaveLength(1);
    expect(runtime.design.writes[0]).toMatchObject({
      action:
        "Design system mode: Start the design system from preset-editorial",
      phrases: [{ kind: "start", values: { start: "preset-editorial" } }],
      expectedVersion: "v1",
    });
    expect(runtime.design.document.theme).toEqual({
      brand: { name: "Harbor" },
      components: { nav: { "*": { active: "solid" } } },
    });
    expect(runtime.design.document.tokens.base).toHaveProperty(
      "border-width.thin",
    );
  });

  it("opens the after side of a dark-only preset in dark, with light disabled and the mode switch's reason, and Before back in the canvas's light (fails when the board draws the preset in a mode it does not support, or lets the person pick it)", async () => {
    await pickFromInspector("preset-terminal");
    const scheme = (value: string) =>
      find(
        `[data-dms-design-start-scheme] [role="radio"][aria-label="${K}.scheme_${value}"]`,
      );
    const boardScheme = () =>
      find("[data-dms-design-start-board]")?.dataset.dmsDesignBoard;

    expect(boardSide()).toBe("after");
    expect(boardScheme()).toBe("dark");
    expect(scheme("dark")?.getAttribute("aria-checked")).toBe("true");
    expect(scheme("light")?.hasAttribute("disabled")).toBe(true);
    expect(
      find("[data-dms-design-start-scheme-reason]")?.textContent?.trim(),
    ).toBe("dms.mockup.canvas_fixed_dark");

    scheme("light")?.click();
    await settle();
    expect(boardScheme()).toBe("dark");

    find(
      `[data-dms-design-start-side] [role="radio"][aria-label="${K}.start_before"]`,
    )?.click();
    await settle();
    expect(boardSide()).toBe("before");
    expect(boardScheme()).toBe("light");
    expect(scheme("light")?.hasAttribute("disabled")).toBe(false);
    expect(find("[data-dms-design-start-scheme-reason]")).toBeNull();
  });

  it("writes nothing when the preset is cancelled (fails when a preset is written before Apply)", async () => {
    await pickFromInspector("preset-pastel");
    find("[data-dms-design-start-cancel]")?.click();
    await settle();

    expect(runtime.design.writes).toEqual([]);
    expect(runtime.design.document.theme).toMatchObject({
      components: { nav: { "*": { active: "outline" } } },
    });
  });

  it("shows why a preset cannot be read, and Apply stays off (fails when a refused preview leaves Apply on)", async () => {
    runtime.design.previewRefusal = {
      code: "invalid",
      message: "no such preset",
    };
    await pickFromInspector("preset-clean");

    expect(find("[data-dms-design-start-problem]")?.textContent).toContain(
      "no such preset",
    );
    expect(
      find("[data-dms-design-start-apply]")?.hasAttribute("disabled"),
    ).toBe(true);
  });

  it("offers the DMS default, the six presets, then the three imports, and no Blank start (fails when the list offers a start the DMS default already covers or the presets come last)", async () => {
    const list = await openInspectorStarts();

    const starts = [
      ...(list?.querySelectorAll("[data-dms-design-start]") ?? []),
    ].map((start) => start.getAttribute("data-dms-design-start"));
    expect(starts).toEqual([
      "dms-default",
      "preset-clean",
      "preset-editorial",
      "preset-brutalist",
      "preset-pastel",
      "preset-terminal",
      "preset-glass",
      "import-tailwind",
      "import-figma",
      "import-tokens-studio",
    ]);
  });
});

describe("the specimen of the start screen", () => {
  beforeEach(() =>
    mount({
      roles: { secondary: "rose" },
      brand: { name: "Harbor" },
      components: { nav: { "*": { active: "outline" } } },
    }),
  );

  it("draws the shell of the real components in each side's board, under the atom rules of the side shown: the after answer's on After, the written design's on Before (fails when the board has no style region, the shell's card is not one the atom rules select, or the rules stay on the design now while After shows)", async () => {
    await pickFromInspector("preset-pastel");

    const rules = () =>
      document.head.querySelector("style[data-dms-design-surface-rules]")
        ?.textContent;
    const shell = () =>
      find('[data-dms-design-start-board] [data-dms-design-group="style"]');
    const selecting = (element: Element | null | undefined) =>
      [
        ...(rules() ?? "").matchAll(
          /^\s*(\[data-dms-design-surface\][^{]+)\{/gmu,
        ),
      ]
        .map((match) => match[1]?.trim() ?? "")
        .filter((selector) => element?.matches(selector));
    const afterRules = fakeComponentsCss(
      merged(runtime.design.document, { action: "", preset: "pastel" }),
    );
    const writtenRules = fakeComponentsCss(runtime.design.document);
    expect(afterRules).not.toBe(writtenRules);

    expect(boardSide()).toBe("after");
    const board = find("[data-dms-design-start-board]");
    expect(board?.hasAttribute("data-dms-design-surface")).toBe(true);
    expect(shell()?.closest("[data-dms-design-start-board]")).toBe(board);
    expect(shell()?.querySelector("nav.dms-sidebar")).not.toBeNull();
    expect(shell()?.querySelector("[variant=stat]")).not.toBeNull();
    expect(shell()?.querySelector("[type=column]")).not.toBeNull();
    expect(rules()).toBe(afterRules);
    expect(
      selecting(shell()?.querySelector('[data-dms-atom~="card"]')),
    ).toEqual([
      '[data-dms-design-surface] :is(.dms-atom--card, [data-dms-atom~="card"])',
    ]);

    find(
      '[data-dms-design-start-side] [aria-label="dms.mockup.design_system.start_before"]',
    )?.click();
    await settle();

    expect(boardSide()).toBe("before");
    expect(shell()?.querySelector("nav.dms-sidebar")).not.toBeNull();
    expect(rules()).toBe(writtenRules);
    expect(
      selecting(shell()?.querySelector('[data-dms-atom~="card"]')),
    ).toEqual([]);
  });
});

describe("a design system from a logo", () => {
  const PROMPT = `${K}.logo_prompt demo`;

  function expectLogoFirst(list: HTMLElement | null | undefined): void {
    const first = list?.querySelector("li");
    expect(first?.querySelector("[data-dms-design-from-logo]")).not.toBeNull();
    expect(first?.textContent).toContain(`${K}.start_logo_hint`);
  }

  it("comes first in the inspector's list of starting points, with its hint, and the chip lists no starting point (fails when it moves below a starting point or loses its hint, or the chip edits)", async () => {
    await mount();
    find("[data-dms-design-chip]")?.click();
    await settle();
    expect(
      find("[data-dms-design-chip-panel] [data-dms-design-starts]"),
    ).toBeNull();

    expectLogoFirst(await openInspectorStarts());
  });

  it("opens the assistant on a new conversation with the prompt typed and unsent, and writes nothing (fails when it sends the prompt or falls back to the copy dialog)", async () => {
    const startConversation = vi.fn();
    const assistant = { isAvailable: true, startConversation };
    await mount({}, { assistant });
    const list = await openInspectorStarts();

    list?.querySelector<HTMLElement>("[data-dms-design-from-logo]")?.click();
    await settle();

    expect(startConversation).toHaveBeenCalledExactlyOnceWith(PROMPT);
    expect(find("[data-dms-mockup-prompt]")).toBeNull();
    expect(runtime.design.writes).toEqual([]);
  });

  it("without an assistant, shows the prompt to copy with the line to attach the logo, and writes nothing (fails when the dialog drops the line or copies it with the prompt)", async () => {
    await mount();
    const list = await openInspectorStarts();

    list?.querySelector<HTMLElement>("[data-dms-design-from-logo]")?.click();
    await settle();

    expect(find("[data-dms-mockup-prompt]")?.textContent?.trim()).toBe(PROMPT);
    expect(find("[data-dms-mockup-prompt-note]")?.textContent?.trim()).toBe(
      `${K}.logo_prompt_attach`,
    );
    expect(runtime.design.writes).toEqual([]);
  });
});
