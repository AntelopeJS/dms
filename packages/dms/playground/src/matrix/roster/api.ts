import { Controller, Get, JSONBody, Post } from "@antelopejs/interface-api";
import type { User } from "@antelopejs/interface-dms/auth/db";
import type {
  MatrixSaveRequest,
  MatrixSaveResponse,
} from "@antelopejs/interface-dms/base/matrix-types";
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
    @JSONBody() request: MatrixSaveRequest,
    @AuthUserWithPermission(PageMatrixRoster.grid.editAction) _user: User,
  ): MatrixSaveResponse {
    return saveMatrixChanges(request, rosterStore).response;
  }
}
