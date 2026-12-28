import assert from "node:assert/strict";
import test from "node:test";
import { IsHTTPResult } from "@antelopejs/interface-api";
import { GetMetadata, ImplementInterface } from "@antelopejs/interface-core";
import { DataAPIMeta } from "@antelopejs/interface-data-api/metadata";
import { StringType } from "../dist/base/data-types/default/numbers.js";
import { fetchRowForGuard } from "../dist/base/table-view/data-functions.js";
import { withColumnConditions } from "../dist/base/table-view/internal/column-conditions.js";
import { TableViewMeta } from "../dist/base/table-view/meta.js";

/** @typedef {import("../dist/component-options/form-field.js").FieldCondition} FieldCondition */

const HTTP_BAD_REQUEST = 400;
const INHERITED = ["constructor", "toString", "valueOf", "hasOwnProperty"];
const WHEN_LOST = { field: "stage", in: ["lost"] };

/**
 * @param {Record<string, { visibleWhen?: FieldCondition; disabledWhen?: FieldCondition }>} conditions
 * @param {string[]} mandatoryOnNew
 */
const controllerWith = (conditions, mandatoryOnNew = []) => {
  class Controller {}
  const view = GetMetadata(Controller, TableViewMeta);
  const data = GetMetadata(Controller, DataAPIMeta);
  for (const [key, when] of Object.entries(conditions)) {
    view.setColumn(key, { type: new StringType(), ...when });
    data.field(key);
  }
  for (const key of mandatoryOnNew) {
    data.field(key).mandatory = new Set(["new"]);
  }
  return new Controller();
};

/** @param {string[]} fields */
const refusesFields = (fields) => (/** @type {unknown} */ error) =>
  IsHTTPResult(error) &&
  error.getStatus() === HTTP_BAD_REQUEST &&
  JSON.parse(error.getBody()).fields.join() === fields.join();

const recordingRoute = () => {
  /** @type {object[]} */
  const written = [];
  return {
    written,
    route: {
      func: async (
        /** @type {object} */ _ctx,
        /** @type {object} */ _params,
        /** @type {object} */ body,
      ) => {
        written.push(body);
      },
      args: [],
      method: "post",
    },
  };
};

/** @param {object} row */
const storedRow = (row) =>
  ImplementInterface(
    { fetchRowForGuard },
    { fetchRowForGuard: async () => row },
  );

await test("a column hidden by its condition leaves the body, and a stored value it held is cleared on edit", async () => {
  const controller = controllerWith({
    stage: {},
    reason: { visibleWhen: WHEN_LOST },
  });
  storedRow({ stage: "lost", reason: "price" });
  const { written, route } = recordingRoute();
  await withColumnConditions(route, "edit").func.call(
    controller,
    {},
    { id: "deal-1" },
    { stage: "open", reason: "ignored" },
  );
  assert.deepEqual(written, [{ stage: "open", reason: null }]);
});

await test("a visible mandatory column left empty is reported as missing", async () => {
  const controller = controllerWith(
    { stage: {}, reason: { visibleWhen: WHEN_LOST } },
    ["reason"],
  );
  const { written, route } = recordingRoute();
  await assert.rejects(
    withColumnConditions(route, "new").func.call(
      controller,
      {},
      {},
      { stage: "lost" },
    ),
    refusesFields(["reason"]),
  );
  assert.deepEqual(written, []);
});

/** A deal's `rival` shows under its `cause`, which shows under its `stage`. */
const CHAIN = {
  rival: { visibleWhen: { field: "cause", in: ["competitor"] } },
  cause: { visibleWhen: WHEN_LOST },
  stage: {},
};

await test("a column hidden because the same write hid the column its condition reads is cleared too (fails when the conditions are read once, on the row as sent)", async () => {
  const controller = controllerWith(CHAIN);
  storedRow({ stage: "lost", cause: "competitor", rival: "Acme" });
  const { written, route } = recordingRoute();
  await withColumnConditions(route, "edit").func.call(
    controller,
    {},
    { id: "deal-1" },
    { stage: "won" },
  );
  await withColumnConditions(route, "new").func.call(
    controller,
    {},
    {},
    { stage: "won", cause: "competitor", rival: "Acme" },
  );
  assert.deepEqual(written, [
    { stage: "won", cause: null, rival: null },
    { stage: "won" },
  ]);
});

await test("a mandatory column that shows once another is hidden is asked for (fails when hiding a column can only hide more)", async () => {
  const controller = controllerWith(
    {
      stage: {},
      cause: { visibleWhen: WHEN_LOST },
      note: { visibleWhen: { not: { field: "cause", in: ["price"] } } },
    },
    ["note"],
  );
  const { route } = recordingRoute();
  await assert.rejects(
    withColumnConditions(route, "new").func.call(
      controller,
      {},
      {},
      { stage: "won", cause: "price" },
    ),
    refusesFields(["note"]),
  );
});

await test("a condition reads the value a disabled column keeps, not the one sent (fails when it is read on the row as sent)", async () => {
  const controller = controllerWith({
    stage: {},
    amount: { disabledWhen: WHEN_LOST },
    approver: { visibleWhen: { field: "amount", atLeast: 100 } },
  });
  storedRow({ stage: "lost", amount: 500, approver: "Ada" });
  const { written, route } = recordingRoute();
  await withColumnConditions(route, "edit").func.call(
    controller,
    {},
    { id: "deal-1" },
    { amount: 1 },
  );
  assert.deepEqual(written, [{}]);
});

await test("columns that each show while the other is empty are read on the row as sent (fails when the count of columns decides which reading wins)", async () => {
  const pair = {
    email: { visibleWhen: { field: "phone", in: [null] } },
    phone: { visibleWhen: { field: "email", in: [null] } },
  };
  for (const columns of [pair, { ...pair, name: {} }]) {
    const { written, route } = recordingRoute();
    const create = withColumnConditions(route, "new").func;
    const controller = controllerWith(columns);
    await create.call(controller, {}, {}, { email: "a@b.c" });
    await create.call(controller, {}, {}, { email: "a@b.c", phone: "1" });
    assert.deepEqual(written, [{ email: "a@b.c" }, {}]);
  }
});

for (const name of INHERITED) {
  await test(`a column named ${name} that the body lacks counts as empty when it is mandatory under a condition`, async () => {
    const controller = controllerWith(
      { stage: {}, [name]: { visibleWhen: WHEN_LOST } },
      [name],
    );
    const { written, route } = recordingRoute();
    await assert.rejects(
      withColumnConditions(route, "new").func.call(
        controller,
        {},
        {},
        { stage: "lost" },
      ),
      refusesFields([name]),
    );
    assert.deepEqual(written, []);
  });

  await test(`a condition reading ${name} sees a field the row lacks as empty`, async () => {
    const controller = controllerWith({
      stage: {},
      note: { disabledWhen: { field: name, in: [null] } },
    });
    const { written, route } = recordingRoute();
    await withColumnConditions(route, "new").func.call(
      controller,
      {},
      {},
      { stage: "open", note: "kept?" },
    );
    assert.deepEqual(written, [{ stage: "open" }]);
  });

  await test(`a hidden column named ${name} that the stored row lacks is not written as cleared`, async () => {
    const controller = controllerWith({
      stage: {},
      [name]: { visibleWhen: WHEN_LOST },
    });
    storedRow({ stage: "lost" });
    const { written, route } = recordingRoute();
    await withColumnConditions(route, "edit").func.call(
      controller,
      {},
      { id: "deal-1" },
      { stage: "open" },
    );
    assert.deepEqual(written, [{ stage: "open" }]);
  });
}

/**
 * @param {ReturnType<typeof controllerWith>} controller
 * @param {object} body
 */
const editWritten = async (controller, body) => {
  const { written, route } = recordingRoute();
  await withColumnConditions(route, "edit").func.call(
    controller,
    {},
    { id: "deal-1" },
    body,
  );
  return written;
};

await test("an edit leaves a condition on a computed or joined column to the form (fails when the column reads as empty, which erases the field it shows)", async () => {
  const controller = controllerWith({
    title: {},
    tier: {},
    country: {},
    approver: { visibleWhen: { field: "tier", in: ["big"] } },
    vat: { visibleWhen: { field: "country", in: ["BE"] } },
  });
  const data = GetMetadata(controller.constructor, DataAPIMeta);
  data.setComputed("tier", (row) => row.key("amount"));
  data.field("country").joined = {
    table: "clients",
    localKey: "client",
    remoteField: "country",
    remoteIndex: "_id",
  };
  data.field("approver").mandatory = new Set(["edit"]);
  storedRow({ title: "Old", approver: "Ann", vat: "BE1" });

  assert.deepEqual(await editWritten(controller, { title: "New" }), [
    { title: "New" },
  ]);
  assert.deepEqual(await editWritten(controller, { approver: "Bob" }), [
    { approver: "Bob" },
  ]);
});

await test("an edit reads its conditions and clears a hidden field at the names the columns are stored under (fails when the stored row is read by column key)", async () => {
  const controller = controllerWith({
    title: {},
    stage: {},
    reason: { visibleWhen: WHEN_LOST },
  });
  const data = GetMetadata(controller.constructor, DataAPIMeta);
  data.field("stage").dbName = "deal_stage";
  data.field("reason").dbName = "loss_reason";
  storedRow({ title: "Old", deal_stage: "lost", loss_reason: "price" });

  assert.deepEqual(await editWritten(controller, { title: "New" }), [
    { title: "New" },
  ]);
  assert.deepEqual(await editWritten(controller, { stage: "open" }), [
    { stage: "open", reason: null },
  ]);
});
