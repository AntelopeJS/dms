import type { AxiosInstance } from "axios";
import { expect } from "chai";
import { authorizedClient, registerUser } from "../helpers/auth";
import { resetDatabase } from "../helpers/db";

const LOCATION = "/api/grouped-order/orders";
const HTTP_OK = 200;
const HTTP_BAD_REQUEST = 400;
const LIFE_ORDER = ["draft", "sent", "received", "cancelled"];
/** The order asked: the life of an order, "cancelled" left out. */
const ASKED = ["draft", "sent", "received"];

interface Order {
  reference: string;
  status?: string | null;
}

/** Two orders per status, and one with none. */
const ORDERS: Order[] = [
  { reference: "A1", status: "cancelled" },
  { reference: "A2", status: "cancelled" },
  { reference: "B1", status: "received" },
  { reference: "B2", status: "received" },
  { reference: "C1", status: "draft" },
  { reference: "C2", status: "draft" },
  { reference: "D1", status: "sent" },
  { reference: "D2", status: "sent" },
  { reference: "F1" },
];

describe("[integration] table view group order", () => {
  let client: AxiosInstance;

  before(async () => {
    await resetDatabase();
    const owner = await registerUser({ owner: true });
    client = authorizedClient(owner.accessToken);
    for (const order of ORDERS) {
      const created = await client.post(`${LOCATION}/new`, order);
      expect(created.status, JSON.stringify(created.data)).to.equal(HTTP_OK);
    }
  });

  async function list(params: Record<string, string | number>) {
    const response = await client.get<{ results: Order[]; total: number }>(
      `${LOCATION}/list`,
      {
        params: { sortKey: "status", ...params },
        validateStatus: () => true,
      },
    );
    return response;
  }

  async function statuses(
    params: Record<string, string | number>,
  ): Promise<(string | null | undefined)[]> {
    const response = await list(params);
    expect(response.status, JSON.stringify(response.data)).to.equal(HTTP_OK);
    return response.data.results.map((order) => order.status);
  }

  const groupOrder = JSON.stringify(ASKED);

  it("lists the groups in the order given, then the rows with another value or none", async () => {
    const listed = await statuses({ groupOrder, limit: 50 });
    expect(listed.slice(0, 6)).to.deep.equal([
      "draft",
      "draft",
      "sent",
      "sent",
      "received",
      "received",
    ]);
    expect(listed.slice(6).map((status) => status ?? null)).to.have.members([
      "cancelled",
      "cancelled",
      null,
    ]);
  });

  it("cuts the pages across the groups in that order", async () => {
    const first = await statuses({ groupOrder, offset: 0, limit: 3 });
    const second = await statuses({ groupOrder, offset: 3, limit: 3 });
    expect(first).to.deep.equal(["draft", "draft", "sent"]);
    expect(second).to.deep.equal(["sent", "received", "received"]);
    const response = await list({ groupOrder, offset: 0, limit: 3 });
    expect(response.data.total).to.equal(ORDERS.length);
  });

  it("keeps the filters: a group the filter empties is skipped", async () => {
    expect(
      await statuses({ groupOrder, filter_status: "is:sent", limit: 50 }),
    ).to.deep.equal(["sent", "sent"]);
  });

  it("reverses the groups on a descending sort", async () => {
    const listed = await statuses({
      groupOrder,
      sortDirection: "desc",
      limit: 4,
    });
    expect(listed).to.deep.equal(["received", "received", "sent", "sent"]);
  });

  it("still sorts on the stored value without a group order", async () => {
    const listed = await statuses({ limit: 50 });
    const known = listed.filter(
      (status): status is string => !!status && LIFE_ORDER.includes(status),
    );
    expect(known.slice(0, 2)).to.deep.equal(["cancelled", "cancelled"]);
  });

  it("refuses a group order on no sort, or one that is not a list of values", async () => {
    const unsorted = await client.get(`${LOCATION}/list`, {
      params: { groupOrder },
      validateStatus: () => true,
    });
    expect(unsorted.status).to.equal(HTTP_BAD_REQUEST);
    const malformed = await list({ groupOrder: '{"a":1}' });
    expect(malformed.status).to.equal(HTTP_BAD_REQUEST);
  });
});
