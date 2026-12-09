import assert from "node:assert/strict";
import { test } from "node:test";
import { z } from "zod";
import { GetMetadata } from "@antelopejs/interface-core";
import { permissionGuards } from "@antelopejs/interface-dms/internal/permission-guards";
import { PageMetadata } from "@antelopejs/interface-dms/page";
import { AgendaBookingsController } from "./bookings/api";
import { PageAgendaBookings } from "./bookings/page";
import { AgendaBoxedController } from "./boxed/api";
import { PageAgendaBoxed } from "./boxed/page";
import { AgendaEmbeddedController } from "./embedded/api";
import { bookingsAgenda, PageAgendaEmbedded } from "./embedded/page";
import { AgendaLeaveController } from "./leave/api";
import { PageAgendaLeave } from "./leave/page";
import { AgendaPlanningController } from "./planning/api";
import { PageAgendaPlanning } from "./planning/page";
import { AgendaRosterController } from "./roster/api";
import { PageAgendaRoster } from "./roster/page";
import { AgendaTeamController } from "./team/api";
import { PageAgendaTeam } from "./team/page";

const DEMOS = [
  {
    controller: AgendaBookingsController,
    page: PageAgendaBookings,
    edit: PageAgendaBookings.agenda.editAction,
  },
  {
    controller: AgendaBoxedController,
    page: PageAgendaBoxed,
    edit: PageAgendaBoxed.agenda.editAction,
  },
  {
    controller: AgendaEmbeddedController,
    page: PageAgendaEmbedded,
    edit: bookingsAgenda.editAction,
  },
  {
    controller: AgendaLeaveController,
    page: PageAgendaLeave,
    edit: PageAgendaLeave.agenda.editAction,
  },
  {
    controller: AgendaPlanningController,
    page: PageAgendaPlanning,
    edit: PageAgendaPlanning.agenda.editAction,
  },
  {
    controller: AgendaRosterController,
    page: PageAgendaRoster,
    edit: PageAgendaRoster.agenda.editAction,
  },
  {
    controller: AgendaTeamController,
    page: PageAgendaTeam,
    edit: PageAgendaTeam.agenda.editAction,
  },
];

const LayoutOptions = z.object({
  headerActions: z.array(
    z.object({
      permission: z.string().optional(),
      target: z.object({ url: z.string().optional() }),
    }),
  ),
});

/** The `permission` of the one header button posting to a reset route. */
function resetPermission(
  page: (typeof DEMOS)[number]["page"],
): string | undefined {
  const { headerActions } = LayoutOptions.parse(
    GetMetadata(page, PageMetadata).layout?.options,
  );
  const reset = headerActions.filter((button) =>
    button.target.url?.endsWith("/reset"),
  );
  assert.equal(reset.length, 1);
  return reset[0]?.permission;
}

/** Resolves when every case has run. */
export const settled = Promise.all(
  DEMOS.map(({ controller, page, edit }) =>
    test(`${controller.name} reset: the route and its header button both need the agenda's edit action; fails when a role holding only the page can reset the demo`, () => {
      const guard = permissionGuards
        .values()
        .find((entry) => entry.site === `${controller.name}.reset`);
      assert.equal(guard?.target, edit);
      assert.equal(resetPermission(page), "agenda.edit");
    }),
  ),
);
