// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PREVIEW_POST_MAX_WAIT_MS } from "../layers/dms-ui/app/entries/composables/block-preview/useMockupWorkbench";
import { MENU_ITEM, menuItem } from "./helpers/mockup-menu";
import { NEUTRAL_SURFACES } from "../layers/dms-ui/app/entries/utils/designColorEdits";
import {
  FAKE_PROJECT_DESIGN,
  type FakeDraftDesign,
  fakeDraftDesign,
} from "./helpers/mockup-design-drafts";
import {
  flush,
  mockupState,
  mountViewer,
  stubMockupRuntime,
  type MockupRuntime,
  type MountedViewer,
} from "./helpers/mockup-runtime";

let runtime: MockupRuntime;
let viewer: MountedViewer;
let design: FakeDraftDesign;

const find = (selector: string) =>
  viewer.host.querySelector<HTMLElement>(selector);
/** The undo button of the toolbar over the design canvas, which the other tabs have their own of. */
const UNDO = '[data-dms-mockup-mode-view="design"] [data-dms-canvas-undo]';

async function settle(): Promise<void> {
  for (let round = 0; round < 6; round += 1) await flush();
}

async function openDesign(): Promise<void> {
  find(
    '[data-dms-mockup-mode-switch] [aria-label="dms.mockup.mode_design"]',
  )?.click();
  await settle();
}

async function pickPalette(role: string, palette: string): Promise<void> {
  find(`[data-dms-design-role-row="${role}"] button[aria-expanded]`)?.click();
  await settle();
  find(
    `[data-dms-design-role-row="${role}"] [data-dms-design-palette="${palette}"]`,
  )?.click();
  await settle();
}

async function openDraft(): Promise<void> {
  find("[data-dms-design-draft-chip]")?.click();
  await settle();
}

function lastVariables() {
  const message = viewer.posted
    .filter((posted) => posted.type === "variables")
    .at(-1);
  return message?.type === "variables" ? message.variables : undefined;
}

beforeEach(async () => {
  design = fakeDraftDesign();
  runtime = stubMockupRuntime({ design });
  viewer = await mountViewer();
  await viewer.publish("state", mockupState());
  await viewer.say({ type: "ready" });
  await settle();
});

afterEach(() => {
  viewer.unmount();
  vi.unstubAllGlobals();
});

describe("the Design system mode in Draft mode", () => {
  it("writes a change to the mockup's draft, leaves design/ as it was, and keeps drawing the draft in the previews with its fonts (fails when a change reaches design/ or the previews settle back on design/)", async () => {
    await openDesign();
    const before = runtime.design.document;
    viewer.posted.length = 0;

    await pickPalette("primary", "violet");
    await new Promise((resolve) =>
      setTimeout(resolve, PREVIEW_POST_MAX_WAIT_MS),
    );
    await settle();

    expect(design.calls).toContain("PATCH /api/mockup-design?mockup=demo");
    expect(runtime.design.document).toBe(before);
    expect(design.draft?.theme).toMatchObject({ roles: { primary: "violet" } });
    const sent = lastVariables();
    expect(sent?.light?.["--ui-color-primary-500"]).toBeTypeOf("string");
    expect(sent?.assets?.faces).toMatch(
      /\/@dms-design\/drafts\/demo\/faces\.css\?v=/u,
    );
    expect(find("[data-dms-design-draft-chip]")?.outerHTML).toContain(
      "dms.mockup.design_system.draft.changes",
    );
  });

  it("applies the draft to design/ as one entry that one undo takes back (fails when the apply is not in the history)", async () => {
    await openDesign();
    await pickPalette("primary", "violet");
    await openDraft();

    find("[data-dms-design-draft-apply]")?.click();
    await settle();
    expect(design.calls).toContain(
      "POST /api/mockup-design/draft/apply?mockup=demo",
    );
    expect(runtime.design.document.theme).toMatchObject({
      roles: { primary: "violet" },
    });
    expect(design.draft).toBeUndefined();

    find(UNDO)?.click();
    await settle();
    expect(design.calls).toContain(
      "POST /api/mockup-design/draft/restore?mockup=demo",
    );
    expect(design.draft?.theme).toMatchObject({ roles: { primary: "violet" } });
  });

  it("asks a side for each value design/ changed too, and applies with the sides picked (fails when Apply is open before every overlap has a side)", async () => {
    design.overlaps = [
      {
        pointer: "/theme/roles/primary",
        base: "dms",
        project: "rose",
        draft: "violet",
      },
    ];
    await openDesign();
    await pickPalette("primary", "violet");
    await openDraft();

    const apply = find("[data-dms-design-draft-apply]");
    expect(
      find('[data-dms-design-draft-overlap="/theme/roles/primary"]'),
    ).not.toBeNull();
    expect(apply?.hasAttribute("disabled")).toBe(true);

    find('[data-dms-design-draft-keep="project"]')?.click();
    await settle();
    find("[data-dms-design-draft-apply]")?.click();
    await settle();
    expect(design.kept).toEqual({ "/theme/roles/primary": "project" });
  });

  it("shows the overlap design/ made since the chip opened when the apply is refused for it, with both sides and Apply closed until one is picked, without a reload (fails when a refused apply leaves the draft as first read)", async () => {
    await openDesign();
    await pickPalette("primary", "violet");
    await openDraft();
    design.overlaps = [
      {
        pointer: "/theme/roles/primary",
        base: "dms",
        project: "rose",
        draft: "violet",
      },
    ];

    find("[data-dms-design-draft-apply]")?.click();
    await settle();

    expect(design.draft).toBeDefined();
    expect(
      find('[data-dms-design-draft-overlap="/theme/roles/primary"]'),
    ).not.toBeNull();
    expect(
      find('[data-dms-design-draft-value="project"]')?.textContent?.trim(),
    ).toBe("rose");
    expect(
      find("[data-dms-design-draft-apply]")?.hasAttribute("disabled"),
    ).toBe(true);
  });

  it("discards the draft after a second click, and undo brings it back", async () => {
    await openDesign();
    await pickPalette("primary", "violet");
    await openDraft();

    find("[data-dms-design-draft-discard]")?.click();
    await settle();
    expect(design.draft).toBeDefined();
    find("[data-dms-design-draft-discard]")?.click();
    await settle();
    expect(design.draft).toBeUndefined();

    find(UNDO)?.click();
    await settle();
    expect(design.draft?.theme).toMatchObject({ roles: { primary: "violet" } });
  });
});

describe("the status once the draft is gone", () => {
  const status = () => find("[data-dms-design-status]")?.textContent?.trim();

  it("says the draft was applied (fails when the status reads Kept in this mockup's draft after Apply)", async () => {
    await openDesign();
    await pickPalette("primary", "violet");
    await openDraft();
    find("[data-dms-design-draft-apply]")?.click();
    await settle();

    expect(status()).toBe("dms.mockup.design_system.done_apply_draft");
  });

  it("says the draft was discarded (fails when the status reads Kept in this mockup's draft after Discard)", async () => {
    await openDesign();
    await pickPalette("primary", "violet");
    await openDraft();
    find("[data-dms-design-draft-discard]")?.click();
    await settle();
    find("[data-dms-design-draft-discard]")?.click();
    await settle();

    expect(status()).toBe("dms.mockup.design_system.done_discard_draft");
  });
});

describe("the draft as the Design system mode shows it", () => {
  it("shows the chip only while the mockup holds a draft (fails when an empty chip stands in the header)", async () => {
    await openDesign();
    expect(find("[data-dms-design-draft-chip]")).toBeNull();

    await pickPalette("primary", "violet");
    expect(find("[data-dms-design-draft-chip]")).not.toBeNull();
  });

  it("shows each side of an overlap as a person reads it: a role's palette by name with its swatch, no JSON (fails when a value reads with quotes)", async () => {
    design.overlaps = [
      {
        pointer: "/theme/roles/primary",
        base: "dms",
        project: "rose",
        draft: "violet",
      },
    ];
    await openDesign();
    await pickPalette("primary", "violet");
    await openDraft();

    const project = find('[data-dms-design-draft-value="project"]');
    expect(project?.textContent?.trim()).toBe("rose");
    expect(
      find('[data-dms-design-draft-overlap="/theme/roles/primary"]')
        ?.textContent,
    ).not.toContain('"');
    expect(
      find('[data-dms-design-draft-value="draft"] span[style]'),
    ).not.toBeNull();
  });

  it("counts the settings a draft changes, not its values, and lists each with its value before and after and the values it writes (fails when the Neutral palette's 37 values count 37)", async () => {
    design.changes = [
      "/theme/roles/neutral",
      ...Object.entries(NEUTRAL_SURFACES).flatMap(([scheme, surfaces]) =>
        Object.keys(surfaces).map(
          (path) => `/tokens/${scheme}/${path.replaceAll(".", "/")}`,
        ),
      ),
      "/theme/roles/primary",
    ];
    await openDesign();
    await pickPalette("primary", "violet");

    expect(find("[data-dms-design-draft-chip]")?.getAttribute("label")).toBe(
      "dms.mockup.design_system.draft.changes 2",
    );
    expect(viewer.host.textContent).toContain(
      "dms.mockup.design_system.draft_settings dms.mockup.design_system.role_primary, dms.mockup.design_system.role_neutral",
    );
    await openDraft();
    const rows = [
      ...(find("[data-dms-design-draft-settings]")?.querySelectorAll(
        "[data-dms-design-draft-setting]",
      ) ?? []),
    ].map((row) => row.getAttribute("data-dms-design-draft-setting"));
    expect(rows).toEqual(["role:primary", "neutral"]);
    const primary = find('[data-dms-design-draft-setting="role:primary"]');
    expect(
      primary?.querySelector("[data-dms-design-draft-setting-after]")
        ?.textContent,
    ).toContain("violet");

    find(
      '[data-dms-design-draft-setting="neutral"] [data-dms-design-draft-setting-values]',
    )?.click();
    await settle();
    expect(
      find(
        '[data-dms-design-draft-setting="neutral"] [data-dms-design-draft-setting-pointers]',
      )?.querySelectorAll("li"),
    ).toHaveLength(37);
  });

  it("marks a draft with overlaps by its icon, in the editor's neutral colour, not the project's warning role (fails when the chip takes a role of the design it edits)", async () => {
    design.overlaps = [
      {
        pointer: "/theme/roles/primary",
        base: "dms",
        project: "rose",
        draft: "violet",
      },
    ];
    await openDesign();
    await pickPalette("primary", "violet");

    const chip = find("[data-dms-design-draft-chip]");
    expect(chip?.getAttribute("color")).toBe("neutral");
    expect(chip?.getAttribute("icon")).toBe("i-ph-warning");
  });

  it("draws the chip, the buttons of its popover, the header's starts button, the notice's close and the footer's Export on the project's radius scale (fails when one keeps the theme's fixed 6px corner of an xs button)", async () => {
    localStorage.clear();
    await openDesign();
    await pickPalette("primary", "violet");
    await openDraft();

    const corners = [
      find("[data-dms-design-draft-chip]"),
      find("[data-dms-design-starts-open]"),
      find("[data-dms-design-draft-notice-close]"),
      find("[data-dms-design-export]"),
      ...(find("[data-dms-design-draft-panel]")?.querySelectorAll<HTMLElement>(
        "button",
      ) ?? []),
    ].map((element) => element?.className.split(" ") ?? []);
    expect(corners).toHaveLength(7);
    for (const corner of corners) expect(corner).toContain("rounded-md");
  });

  it("remembers that the notice was closed for this project, not for every project of the browser (fails when the key names no project)", async () => {
    localStorage.clear();
    await openDesign();
    await pickPalette("primary", "violet");
    find("[data-dms-design-draft-notice-close]")?.click();
    await settle();

    expect(
      localStorage.getItem(
        `dms.mockup.design-draft-notice:${FAKE_PROJECT_DESIGN}`,
      ),
    ).toBe("seen");
    expect(localStorage.getItem("dms.mockup.design-draft-notice")).toBeNull();
    expect(find("[data-dms-design-draft-notice]")).toBeNull();
  });
});

describe("the Direct switch in the top bar's menu", () => {
  it("is refused with a toast while the mockup holds a draft, and switches once none does (fails when Direct turns on over a draft)", async () => {
    await openDesign();
    await pickPalette("primary", "violet");

    menuItem(viewer.host, MENU_ITEM.designEdits)?.click();
    await settle();
    expect(design.calls).toContain("PUT /api/mockup-design/edits");
    expect(design.edits).toBe("draft");
    expect(runtime.toasts.at(-1)).toMatchObject({
      color: "error",
      fallbackKey: "dms.mockup.design_edits_refused_own",
      params: { title: "demo" },
    });

    design.draft = undefined;
    menuItem(viewer.host, MENU_ITEM.designEdits)?.click();
    await settle();
    expect(design.edits).toBe("direct");
  });

  it("forgets the undo and redo of Direct edits once the editor writes drafts again, so undo writes nothing into the draft (fails when a design/ change is undone into the mockup's draft)", async () => {
    await openDesign();
    menuItem(viewer.host, MENU_ITEM.designEdits)?.click();
    await settle();
    expect(design.edits).toBe("direct");
    await pickPalette("primary", "violet");
    expect(runtime.design.document.theme).toMatchObject({
      roles: { primary: "violet" },
    });

    menuItem(viewer.host, MENU_ITEM.designEdits)?.click();
    await settle();
    expect(design.edits).toBe("draft");
    const before = design.calls.length;
    find(UNDO)?.click();
    await settle();

    expect(
      design.calls.slice(before).filter((call) => call.startsWith("PATCH")),
    ).toEqual([]);
    expect(design.draft).toBeUndefined();
    expect(runtime.design.document.theme).toMatchObject({
      roles: { primary: "violet" },
    });
  });
});
