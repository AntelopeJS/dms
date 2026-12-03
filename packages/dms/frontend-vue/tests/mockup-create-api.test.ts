import { expect, it, vi } from "vitest";
import { createMockup } from "../layers/dms-ui/app/entries/mockups/manage";

it("posts the title and the template to the mockups API and answers the name the server gave (fails on a PATCH or a per-mockup URL, a body that drops the template, or answering the title instead of the server's name)", async () => {
  const fetch = vi.fn().mockResolvedValue({ name: "order-desk-2" });

  const name = await createMockup(fetch, {
    title: "Order desk",
    template: "example",
  });

  expect(name).toBe("order-desk-2");
  expect(fetch).toHaveBeenCalledExactlyOnceWith("/api/mockup", {
    method: "POST",
    body: { title: "Order desk", template: "example" },
  });
});

it("refuses an answer with no name (fails on opening a viewer at an undefined name)", async () => {
  for (const answer of [{}, { name: 3 }, null, [], "ok"]) {
    await expect(
      createMockup(vi.fn().mockResolvedValue(answer), {
        title: "Desk",
        template: "blank",
      }),
    ).rejects.toThrow("Unexpected answer");
  }
});
