import { expect, it, vi } from "vitest";
import { createMockup } from "../layers/dms-ui/app/entries/mockups/manage";

it("posts the title, the connection and the references to the mockups API and answers the name the server gave with the paths it stored (fails on a PATCH or a per-mockup URL, a body that keeps the template or drops the connection or the references, answering the title instead of the server's name, or dropping the stored paths the request to the assistant names)", async () => {
  const fetch = vi.fn().mockResolvedValue({
    name: "order-desk-2",
    references: ["mockups/order-desk-2/references/sketch.png"],
  });

  const created = await createMockup(fetch, {
    title: "Order desk",
    connection: { id: "erp", access: "read-write" },
    references: [{ name: "sketch.png", data: "cG5n" }],
  });

  expect(created).toEqual({
    name: "order-desk-2",
    references: ["mockups/order-desk-2/references/sketch.png"],
  });
  expect(fetch).toHaveBeenCalledExactlyOnceWith("/api/mockup", {
    method: "POST",
    body: {
      title: "Order desk",
      connection: { id: "erp", access: "read-write" },
      references: [{ name: "sketch.png", data: "cG5n" }],
    },
  });
});

it("answers no references when the server names none, or names something that is not a path (fails on an undefined references list, or a number passed to the prompt as a path)", async () => {
  for (const answer of [
    { name: "desk" },
    { name: "desk", references: [3] },
    { name: "desk", references: "mockups/desk/references/a.png" },
  ]) {
    await expect(
      createMockup(vi.fn().mockResolvedValue(answer), { title: "Desk" }),
    ).resolves.toEqual({ name: "desk", references: [] });
  }
});

it("refuses an answer with no name (fails on opening a viewer at an undefined name)", async () => {
  for (const answer of [{}, { name: 3 }, null, [], "ok"]) {
    await expect(
      createMockup(vi.fn().mockResolvedValue(answer), { title: "Desk" }),
    ).rejects.toThrow("Unexpected answer");
  }
});
