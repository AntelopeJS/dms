// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { CALENDARS } from "./fixtures/agendaData";
import { AgendaRoute } from "./fixtures/agendaRoute";
import {
  clickAt,
  mountAgenda,
  one,
  useAgendaHarness,
} from "./fixtures/agendaHarness";

useAgendaHarness();

const route = () => new AgendaRoute({ events: [], calendars: CALENDARS });

const CREATE = { trigger: "click" as const };

describe("the title of the drawer of a new event", () => {
  it.each(["drawer", "modal"] as const)(
    "is the block's create button label, as the toolbar button reads it, in a %s; fails on a title fixed to the default words",
    async (container) => {
      const { el, overlay } = await mountAgenda(route(), {
        views: ["week"],
        details: { container },
        create: { ...CREATE, buttonLabel: "New booking" },
      });
      expect(one(el, "[data-agenda-create]").textContent).toContain(
        "New booking",
      );
      await clickAt(one(el, "[data-agenda-create]"), { x: 0, y: 0 });
      expect(overlay.titles).toEqual(["New booking"]);
    },
  );

  it("is the toolbar button's default label when the block sets none; fails on a title that differs from the button", async () => {
    const { el, overlay } = await mountAgenda(route(), {
      views: ["week"],
      details: { container: "drawer" },
      create: CREATE,
    });
    expect(one(el, "[data-agenda-create]").textContent).toContain(
      "dms.agenda.toolbar.new",
    );
    await clickAt(one(el, "[data-agenda-create]"), { x: 0, y: 0 });
    expect(overlay.titles).toEqual(["dms.agenda.toolbar.new"]);
  });
});
