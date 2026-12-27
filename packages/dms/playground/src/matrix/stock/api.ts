import { Controller, Get, JSONBody, Post } from "@antelopejs/interface-api";
import type { User } from "@antelopejs/interface-dms/auth/db";
import { readSaveRequest } from "@antelopejs/interface-dms/base/matrix";
import type { MatrixSaveResponse } from "@antelopejs/interface-dms/base/matrix-types";
import { AuthUserWithPermission } from "@antelopejs/interface-dms/guards";
import { saveMatrixChanges } from "../save";
import { STOCK_API, listStock, stockStore } from "./data";
import { PageMatrixStock } from "./page";

/** The routes of the "Stock by size" grid: its rows, and its save. */
export class MatrixStockController extends Controller(STOCK_API) {
  @Get("/")
  list(@AuthUserWithPermission(PageMatrixStock.grid) _user: User) {
    const results = listStock();
    return { results, total: results.length };
  }

  @Post("save")
  save(
    @JSONBody() body: unknown,
    @AuthUserWithPermission(PageMatrixStock.grid.editAction) _user: User,
  ): MatrixSaveResponse {
    return saveMatrixChanges(
      readSaveRequest(body, PageMatrixStock.grid),
      stockStore,
    ).response;
  }
}
