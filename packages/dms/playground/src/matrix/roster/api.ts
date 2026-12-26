import { Controller, Get, JSONBody, Post } from "@antelopejs/interface-api";
import type { User } from "@antelopejs/interface-dms/auth/db";
import { readSaveRequest } from "@antelopejs/interface-dms/base/matrix";
import type { MatrixSaveResponse } from "@antelopejs/interface-dms/base/matrix-types";
import { AuthUserWithPermission } from "@antelopejs/interface-dms/guards";
import { saveMatrixChanges } from "../save";
import { ROSTER_API, listRoster, rosterStore } from "./data";
import { PageMatrixRoster } from "./page";

/** The routes of the "Weekly roster" grid: its rows, and its save. */
export class MatrixRosterController extends Controller(ROSTER_API) {
  @Get("/")
  list(@AuthUserWithPermission(PageMatrixRoster.grid) _user: User) {
    const results = listRoster();
    return { results, total: results.length };
  }

  @Post("save")
  save(
    @JSONBody() body: unknown,
    @AuthUserWithPermission(PageMatrixRoster.grid.editAction) _user: User,
  ): MatrixSaveResponse {
    return saveMatrixChanges(
      readSaveRequest(body, PageMatrixRoster.grid),
      rosterStore,
    ).response;
  }
}
