// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { crmPages, CRM_CATEGORIES } from "./helpers/crm-mockup";
import {
  mountOverviewViewer,
  overviewDriver,
  remountOverviewViewer,
} from "./helpers/mockup-overview";
import {
  flush,
  mockupState,
  type MountedViewer,
} from "./helpers/mockup-runtime";

const CONTROL = "[data-dms-mockup-overview-grouping]";
const ZONE = "[data-dms-mockup-overview-zone]";
const crm = () =>
  mockupState({ pages: crmPages(), categories: CRM_CATEGORIES });

describe("Group by on the Overview", () => {
  let viewer: MountedViewer;
  const driver = overviewDriver(() => viewer);
  const { find, findAll, frameRect } = driver;

  const option = (label: string) =>
    findAll(`${CONTROL} [role="radio"]`).find(
      (radio) => radio.textContent.trim() === label,
    );
  const chosen = () =>
    find(`${CONTROL} [role="radio"][aria-checked="true"]`)?.textContent.trim();
  const choose = async (label: string) => {
    option(label)?.click();
    await flush();
  };
  const inOneColumn = () =>
    new Set(
      ["leads", "lead", "lead-new", "lead-edit"].map((id) => frameRect(id).x),
    ).size === 1;

  beforeEach(async () => {
    localStorage.clear();
    ({ viewer } = await mountOverviewViewer(0, [], {}, crmPages()));
    await viewer.publish("state", crm());
    await driver.measure();
  });

  afterEach(() => {
    viewer.unmount();
    localStorage.clear();
    vi.unstubAllGlobals();
  });

  it("starts by category, and by domain draws a zone for each section with every page still in view (fails when the choice moves nothing, or the camera stays where the other layout was)", async () => {
    expect(chosen()).toBe("dms.mockup.overview_group_category");
    expect(findAll(ZONE)).toHaveLength(0);
    expect(inOneColumn()).toBe(false);
    expect(findAll("[data-dms-mockup-overview-parent]")).not.toHaveLength(0);

    await choose("dms.mockup.overview_group_domain");

    expect(chosen()).toBe("dms.mockup.overview_group_domain");
    expect(
      findAll(ZONE).map((zone) =>
        zone.getAttribute("data-dms-mockup-overview-zone"),
      ),
    ).toEqual(["", "sales", "customers", "billing", "service"]);
    expect(inOneColumn()).toBe(true);
    expect(findAll("[data-dms-mockup-overview-parent]")).toHaveLength(0);
    expect(driver.frameIds()).toHaveLength(28);
    for (const { id } of crmPages()) expect(driver.isInView(id)).toBe(true);
  });

  it("is kept across a reload, and a value it does not know falls back to category (fails when the choice is held in memory only, or a stale value breaks the Overview)", async () => {
    await choose("dms.mockup.overview_group_domain");
    viewer = await remountOverviewViewer(viewer, 0, crm());
    await driver.measure();
    expect(chosen()).toBe("dms.mockup.overview_group_domain");
    expect(inOneColumn()).toBe(true);

    localStorage.setItem("dms-mockup-overview-grouping", "by-colour");
    viewer = await remountOverviewViewer(viewer, 0, crm());
    await driver.measure();
    expect(chosen()).toBe("dms.mockup.overview_group_category");
  });

  it("moves between its choices with the arrow keys without panning the canvas (fails when the key reaches the canvas too)", async () => {
    option("dms.mockup.overview_group_category")?.focus();
    const canvas = find("[data-dms-mockup-overview]");
    const heard = vi.fn();
    canvas?.addEventListener("keydown", heard);

    await driver.press("ArrowRight");

    expect(chosen()).toBe("dms.mockup.overview_group_domain");
    expect(heard).not.toHaveBeenCalled();
  });

  it("picks a page, lights its arrows with their labels, and Focus keeps the pages they reach, by domain too; grouping again shows every page (fails when a pick or Focus only works by category, or a grouping keeps the pages hidden)", async () => {
    await choose("dms.mockup.overview_group_domain");

    await driver.click('[data-dms-mockup-overview-frame="quote"]');
    const lit = findAll(
      '[data-dms-mockup-overview-arrow-label][data-state="lit"]',
    ).map((label) => label.textContent.trim());
    expect(new Set(lit)).toEqual(
      new Set(["Edit", "Invoice it", "Quote to sign", "Turn into order"]),
    );

    await driver.click("[data-dms-selection-isolate]");
    expect(new Set(driver.frameIds())).toEqual(
      new Set([
        "dashboard",
        "invoice",
        "order",
        "quote",
        "quote-edit",
        "quotes",
      ]),
    );
    expect(findAll(ZONE)).toHaveLength(0);

    await choose("dms.mockup.overview_group_category");
    expect(driver.frameIds()).toHaveLength(28);
  });
});
