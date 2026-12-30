import assert from "node:assert/strict";
import test from "node:test";
import { CalendarSchema } from "../dist/base/calendar.js";

/** @param {unknown[]} fields */
const parseFields = (fields) =>
  CalendarSchema.safeParse({
    source: { fetchUrl: "/calendar/events" },
    editing: { fields },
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

await test("known event fields refuse a kind that does not match their value, naming the field", () => {
  const mismatches = [
    ["start", "text"],
    ["end", "text"],
    ["allDay", "text"],
    ["allDay", "select"],
    ["resourceIds", "boolean"],
    ["resourceIds", "text"],
    ["categoryId", "boolean"],
    ["categoryId", "datetime"],
  ];
  for (const [id, kind] of mismatches) {
    const result = parseFields([{ id, kind }]);
    assert.equal(result.success, false, `${id} with kind ${kind} was accepted`);
    const messages = result.error.issues.map((issue) => issue.message).join();
    assert.ok(
      messages.includes(`\`${id}\``),
      `The refusal does not name \`${id}\`: ${messages}`,
    );
  }
});

await test("known event fields accept no kind or the kind of their value", () => {
  const matches = [
    ["start", "datetime"],
    ["end", "datetime"],
    ["allDay", "boolean"],
    ["resourceIds", "select"],
    ["categoryId", "select"],
  ];
  for (const [id, kind] of matches) {
    assert.equal(parseFields([{ id }]).success, true);
    assert.equal(parseFields([{ id, kind }]).success, true);
  }
});
