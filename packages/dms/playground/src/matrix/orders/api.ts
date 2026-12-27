import {
  Context,
  Controller,
  Get,
  HTTPResult,
  JSONBody,
  Parameter,
  Post,
  Put,
  type RequestContext,
} from "@antelopejs/interface-api";
import type { User } from "@antelopejs/interface-dms/auth/db";
import {
  readMatrixQuery,
  readSaveRequest,
} from "@antelopejs/interface-dms/base/matrix";
import type { MatrixSaveResponse } from "@antelopejs/interface-dms/base/matrix-types";
import { AuthUserWithPermission } from "@antelopejs/interface-dms/guards";
import { PublishMessage } from "@antelopejs/interface-dms/realtime";
import { z } from "zod";
import { saveMatrixChanges } from "../save";
import {
  ORDER_FIELDS,
  ORDERS_API,
  ORDERS_TOPIC,
  orderById,
  ordersStore,
} from "./data";
import { PageMatrixOrders } from "./page";
import { listOrders } from "./query";

const ORDERS_SAVED_EVENT = "orders.saved";
const HTTP_BAD_REQUEST = 400;
const HTTP_NOT_FOUND = 404;
const JSON_TYPE = "application/json";

const OrderEditSchema = z.object(ORDER_FIELDS).partial().strict();

interface Refusal {
  message: string;
  field?: string;
}

function refuse(status: number, refusal: Refusal): HTTPResult {
  return new HTTPResult(status, JSON.stringify(refusal), JSON_TYPE);
}

function orderOrNotFound(id: string) {
  const order = orderById(id);
  if (!order) throw refuse(HTTP_NOT_FOUND, { message: "Order not found" });
  return order;
}

/** The routes of the "Orders" grid: its rows, its save, and the order form of its drawer. */
export class MatrixOrdersController extends Controller(ORDERS_API) {
  @Get("/")
  list(
    @Context() ctx: RequestContext,
    @AuthUserWithPermission(PageMatrixOrders.grid) _user: User,
  ) {
    return listOrders(readMatrixQuery(ctx.url.searchParams));
  }

  @Post("save")
  async save(
    @JSONBody() body: unknown,
    @AuthUserWithPermission(PageMatrixOrders.grid.editAction) _user: User,
  ): Promise<MatrixSaveResponse> {
    const { response, written } = saveMatrixChanges(
      readSaveRequest(body, PageMatrixOrders.grid),
      ordersStore,
    );
    if (written.length > 0) {
      await PublishMessage(ORDERS_TOPIC, ORDERS_SAVED_EVENT);
    }
    return response;
  }

  @Get("/:id")
  get(
    @Parameter("id", "param") id: string,
    @AuthUserWithPermission(PageMatrixOrders.grid) _user: User,
  ) {
    return orderOrNotFound(id);
  }

  @Put("/:id")
  async edit(
    @Parameter("id", "param") id: string,
    @JSONBody() body: z.input<typeof OrderEditSchema>,
    @AuthUserWithPermission(PageMatrixOrders.grid.editAction) _user: User,
  ) {
    const order = orderOrNotFound(id);
    const parsed = OrderEditSchema.safeParse(body);
    if (!parsed.success) {
      const [issue] = parsed.error.issues;
      throw refuse(HTTP_BAD_REQUEST, {
        field: String(issue?.path[0] ?? ""),
        message: issue?.message ?? "This order is refused.",
      });
    }
    Object.assign(order, parsed.data);
    await PublishMessage(ORDERS_TOPIC, ORDERS_SAVED_EVENT);
    return order;
  }
}
