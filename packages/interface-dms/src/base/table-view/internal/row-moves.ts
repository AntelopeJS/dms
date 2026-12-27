import type { RequestContext } from "@antelopejs/interface-api";
import type {
  DataControllerCallback,
  DataControllerInstance,
} from "@antelopejs/interface-data-api";
import type {
  Parameters,
  Validation,
} from "@antelopejs/interface-data-api/components";
import { getRequestTenantId } from "../../../request-tenant";
import { moveRowBetween, type TableViewMoveResult } from "../data-functions";
import {
  authorizeAction,
  LIST_ACTION,
  requireAuthorizedRequestUser,
} from "./auth";
import { extractImportedIds, extractSingleParamId } from "./realtime";

const AFTER_KEY = "_after";
const BEFORE_KEY = "_before";
const FIELD_KEY = "sortKey";

/** The place an edit request moves its row to; none for an edit of the row's own fields. */
function requestedPlace({ url: { searchParams } }: RequestContext) {
  const after = searchParams.get(AFTER_KEY) ?? undefined;
  const before = searchParams.get(BEFORE_KEY) ?? undefined;
  if (after === undefined && before === undefined) return undefined;
  return { field: searchParams.get(FIELD_KEY) ?? "", after, before };
}

/**
 * The rows an `edit` wrote: the ones a move answers, else the one the request
 * names.
 *
 * @internal
 */
export const extractEditedIds: typeof extractSingleParamId = (args, answered) =>
  requestedPlace(args[0])
    ? extractImportedIds(args, answered)
    : extractSingleParamId(args, answered);

/**
 * `baseRoute`, the edit of one row, also serving the move of a row in a list
 * ordered by hand: a request naming the row it goes after (`_after`) or before
 * (`_before`) runs `baseRoute` once per position the move writes, so each row
 * meets the guards, the row rules and the audit of an edit. The caller needs the
 * `list` permission too, since a move reads the list around the row.
 *
 * @internal
 */
export const withRowMoves = <O, R>(
  baseRoute: DataControllerCallback<
    O,
    R,
    [RequestContext, Parameters.EditParameters, Validation.WrittenBody]
  >,
): DataControllerCallback<
  O,
  R | TableViewMoveResult,
  [RequestContext, Parameters.EditParameters, Validation.WrittenBody]
> => ({
  func: async function (
    this: DataControllerInstance,
    ctx: RequestContext,
    params: Parameters.EditParameters,
    body: Validation.WrittenBody,
  ) {
    const place = requestedPlace(ctx);
    if (!place) return baseRoute.func.call(this, ctx, params, body);
    const user = requireAuthorizedRequestUser(ctx);
    const permissions = await authorizeAction(
      this,
      LIST_ACTION,
      user,
      getRequestTenantId(ctx),
    );
    const move = {
      ...place,
      id: params.id,
      write: async ({
        id,
        value,
      }: TableViewMoveResult["positions"][number]) => {
        await baseRoute.func.call(
          this,
          ctx,
          { ...params, id },
          { [place.field]: value },
        );
      },
    };
    const positions = await moveRowBetween(this, ctx, move, user, permissions);
    return { ids: positions.map(({ id }) => id), positions };
  },
  args: baseRoute.args,
  method: baseRoute.method,
});
