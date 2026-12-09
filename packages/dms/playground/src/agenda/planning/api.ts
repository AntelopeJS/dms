import {
  Context,
  Controller,
  Get,
  JSONBody,
  Post,
  type RequestContext,
} from "@antelopejs/interface-api";
import type { User } from "@antelopejs/interface-dms/auth/db";
import type { AgendaData } from "@antelopejs/interface-dms/base/full-agenda-types";
import type { AgendaSaveResponse } from "@antelopejs/interface-dms/base/full-agenda-save";
import { AuthUserWithPermission } from "@antelopejs/interface-dms/guards";
import { eventsFor } from "../query";
import {
  readAgendaQuery,
  readAgendaSaveRequest,
} from "@antelopejs/interface-dms/base/full-agenda";
import { AgendaStore } from "../store";
import { AGENDA_PLANNING_API, PageAgendaPlanning } from "./page";
import { completeTask, refuseTask, seedPlanning } from "./tasks";

const store = new AgendaStore(seedPlanning, {
  idPrefix: "planning",
  refuse: refuseTask,
  complete: completeTask,
});

/**
 * The routes of the "Resource schedule" demo: tasks planned on people by
 * slot. The save writes a move across people or slots, and refuses a task
 * dropped on a person who already holds one in that slot.
 */
export class AgendaPlanningController extends Controller(AGENDA_PLANNING_API) {
  @AuthUserWithPermission(PageAgendaPlanning)
  declare user: User;

  @Get("events")
  list(@Context() ctx: RequestContext): AgendaData {
    const query = readAgendaQuery(ctx.url.searchParams);
    return { events: store.answer(eventsFor(store.events, query)) };
  }

  @Post("save")
  save(
    @JSONBody() body: unknown,
    @AuthUserWithPermission(PageAgendaPlanning.agenda.editAction) _user: User,
  ): AgendaSaveResponse {
    return store.save(readAgendaSaveRequest(body));
  }

  @Post("reset")
  reset(
    @AuthUserWithPermission(PageAgendaPlanning.agenda.editAction) _user: User,
  ) {
    store.reset();
    return { reset: true };
  }
}
