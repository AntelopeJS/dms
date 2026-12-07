// @vitest-environment jsdom
/**
 * The FullAgenda block in its place: the height its parent gives it, and the
 * keys it takes on the shared shortcut layer while it has the focus.
 *
 * @packageDocumentation
 */
import { describe, expect, it } from "vitest";
import { CALENDARS, SPRINT } from "./fixtures/agendaData";
import { AgendaRoute, onlyChange } from "./fixtures/agendaRoute";
import {
  mountAgenda,
  one,
  onePress,
  settle,
  useAgendaHarness,
} from "./fixtures/agendaHarness";

useAgendaHarness();

const route = () => new AgendaRoute({ events: [SPRINT], calendars: CALENDARS });
const heightOf = (el: HTMLElement) => {
  const root = one(el, "[data-dms-full-agenda]");
  return { drawn: root.getAttribute("data-height"), style: root.style.height };
};

describe("the height of the block", () => {
  it("takes the height its parent gives when the block fills; fails on a block that keeps the 44rem it has elsewhere", async () => {
    const { el } = await mountAgenda(route(), {}, { fillsHeight: true });
    expect(heightOf(el)).toEqual({ drawn: "fill", style: "" });
  });

  it("fills a drawer or a modal body; fails on a block that does not read its container", async () => {
    const { el } = await mountAgenda(route(), {}, { container: true });
    expect(heightOf(el)).toEqual({ drawn: "fill", style: "" });
  });

  it("takes height: fill from the page that fills and 44rem where nothing gives it height; fails on a fill that collapses", async () => {
    const filling = await mountAgenda(
      route(),
      { height: "fill" },
      { fillsHeight: true },
    );
    expect(heightOf(filling.el).drawn).toBe("fill");
    const alone = await mountAgenda(route(), { height: "fill" });
    expect(heightOf(alone.el)).toEqual({ drawn: "44rem", style: "44rem" });
  });

  it("takes its CSS length otherwise, the default being 44rem, a length winning over the page's fill", async () => {
    const plain = await mountAgenda(route(), {});
    expect(heightOf(plain.el)).toEqual({ drawn: "44rem", style: "44rem" });
    const sized = await mountAgenda(
      route(),
      { height: "30rem" },
      { fillsHeight: true },
    );
    expect(heightOf(sized.el)).toEqual({ drawn: "30rem", style: "30rem" });
  });
});

describe("the keys of the agenda that has the focus", () => {
  it("moves the range with the arrows, goes back to today with T and switches the view with a letter; fails on keys that are not bound", async () => {
    const seen = route();
    await mountAgenda(seen, { views: ["week", "month"] });
    onePress("ArrowRight");
    await settle();
    expect(seen.lastRead.query).toMatchObject({
      from: "2026-11-02",
      view: "week",
    });
    onePress("ArrowLeft");
    onePress("ArrowLeft");
    await settle();
    expect(seen.lastRead.query).toMatchObject({ from: "2026-10-19" });
    onePress("t");
    await settle();
    expect(seen.lastRead.query).toMatchObject({ from: "2026-10-26" });
    onePress("m");
    await settle();
    expect(seen.lastRead.query).toMatchObject({ view: "month" });
  });

  it("leaves the keys to a text field outside the agenda; fails on keys read page-wide", async () => {
    const seen = route();
    await mountAgenda(seen, { views: ["week"] });
    const field = document.createElement("input");
    document.body.append(field);
    field.focus();
    onePress("ArrowRight", field);
    await settle();
    expect(seen.reads).toHaveLength(1);
    field.remove();
  });

  it("asks before Delete removes the event that has the focus, and posts a delete once the user agrees; fails on a delete without the question", async () => {
    const seen = route();
    const { el, overlay } = await mountAgenda(seen, { views: ["week"] });
    overlay.confirmAnswer = false;
    one(el, "[data-agenda-occurrence=e1]").focus();
    onePress("Delete");
    await settle();
    expect(overlay.confirms).toHaveLength(1);
    expect(seen.posts).toHaveLength(0);
    overlay.confirmAnswer = true;
    one(el, "[data-agenda-occurrence=e1]").focus();
    onePress("Delete");
    await settle();
    expect(onlyChange(seen.lastPost)).toMatchObject({
      kind: "delete",
      id: "e1",
      revision: "r1",
    });
  });
});
