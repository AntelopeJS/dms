import assert from "node:assert/strict";
import test from "node:test";
import { FullAgendaSchema } from "../dist/base/full-agenda.js";

/** @param {unknown[]} fields */
const parseFields = (fields) =>
  FullAgendaSchema.safeParse({ fetchUrl: "/agenda/events", fields });

await test("a start or end field that is not a datetime is refused, naming the field", () => {
  for (const id of ["start", "end"]) {
    const result = parseFields([{ id, kind: "text" }]);
    assert.equal(result.success, false, `${id} with kind text was accepted`);
    const messages = result.error.issues.map((issue) => issue.message).join();
    assert.ok(
      messages.includes(`\`${id}\``),
      `The refusal does not name \`${id}\`: ${messages}`,
    );
  }
});

await test("a start or end field with no kind, or the datetime kind, is accepted", () => {
  for (const id of ["start", "end"]) {
    assert.equal(parseFields([{ id }]).success, true);
    assert.equal(parseFields([{ id, kind: "datetime" }]).success, true);
  }
});

await test("a field of another id keeps any kind", () => {
  assert.equal(
    parseFields([
      { id: "description", kind: "richText" },
      { id: "starting", kind: "text" },
    ]).success,
    true,
  );
});
