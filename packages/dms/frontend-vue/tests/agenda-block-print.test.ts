// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { CALENDARS, SPRINT } from "./fixtures/agendaData";
import { AgendaRoute } from "./fixtures/agendaRoute";
import {
  all,
  clickAt,
  mountAgenda,
  one,
  useAgendaHarness,
} from "./fixtures/agendaHarness";

useAgendaHarness();

const route = () => new AgendaRoute({ events: [SPRINT], calendars: CALENDARS });

const OPTIONS = { views: ["week" as const] };

const pageRules = () =>
  [...document.head.querySelectorAll("style")].filter((style) =>
    style.textContent.includes("@page"),
  );

describe("an agenda whose toolbar has no print part", () => {
  afterEach(() => vi.restoreAllMocks());

  it("draws no Print button, marks no root and adds no @page rule, so printing the page keeps its own sheet; fails on an agenda that always takes over the printed sheet", async () => {
    const { el } = await mountAgenda(route(), {
      ...OPTIONS,
      toolbar: { refresh: true },
    });
    expect(el.querySelector("[data-agenda-print]")).toBeNull();
    expect(el.querySelector("[data-agenda-printable]")).toBeNull();
    expect(pageRules()).toHaveLength(0);
  });

  it("does the same with print switched off; fails on a print part that defaults to on", async () => {
    const { el } = await mountAgenda(route(), {
      ...OPTIONS,
      toolbar: { print: false },
    });
    expect(el.querySelector("[data-agenda-print]")).toBeNull();
    expect(pageRules()).toHaveLength(0);
  });
});

describe("an agenda whose toolbar has the print part", () => {
  afterEach(() => vi.restoreAllMocks());

  it("draws the Print button, which prints the page; fails on a button that does nothing", async () => {
    const print = vi.spyOn(window, "print").mockImplementation(() => {});
    const { el } = await mountAgenda(route(), {
      ...OPTIONS,
      toolbar: { print: true },
    });
    const button = one(el, "[data-agenda-print]");
    expect(button.getAttribute("aria-label")).toBe("dms.agenda.toolbar.print");
    await clickAt(button, { x: 0, y: 0 });
    expect(print).toHaveBeenCalledTimes(1);
  });

  it("marks its root so the print stylesheet reaches this agenda only; fails on a root left unmarked", async () => {
    const { el } = await mountAgenda(route(), {
      ...OPTIONS,
      toolbar: { print: true },
    });
    expect(
      all(el, "[data-dms-full-agenda][data-agenda-printable]"),
    ).toHaveLength(1);
  });

  it("adds one A4 landscape @page rule while it is mounted and takes it away when it is gone; fails on a rule left behind for the next page", async () => {
    const { unmount } = await mountAgenda(route(), {
      ...OPTIONS,
      toolbar: { print: true },
    });
    const [rule, ...others] = pageRules();
    expect(others).toHaveLength(0);
    expect(rule?.textContent).toContain("A4 landscape");
    unmount();
    expect(pageRules()).toHaveLength(0);
  });
});
