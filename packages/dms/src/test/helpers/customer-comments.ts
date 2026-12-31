import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import type { AxiosInstance } from "axios";
import { z } from "zod";
import { mockupNameSchema } from "../../mockup";
import { MOCKUP_API as BASE, serveMockupRoutes } from "./mockup-routes";

/** The spec of the mockup `desk`: a page `home` with one block, and an empty page `quotes`. */
export const DESK_SPEC = JSON.stringify({
  version: 1,
  pages: [
    {
      id: "home",
      title: "Home",
      tree: [{ id: "kpi", type: "KpiCard", options: { title: "Revenue" } }],
    },
    { id: "quotes", title: "Quotes", tree: [] },
  ],
});

/** Where a comment sits on its page. */
export const ON_PAGE = { x: 0.4, y: 0.6 };

const notesSchema = z.object({
  annotations: z.array(
    z.object({
      id: z.string(),
      text: z.string(),
      importedText: z.string().optional(),
      status: z.string(),
      page: z.string().optional(),
      path: z.string().optional(),
      offset: z.object({ x: z.number(), y: z.number() }),
      state: z.string().optional(),
      messages: z
        .array(
          z.object({
            from: z.string(),
            text: z.string(),
            outcome: z.string().optional(),
            sentAt: z.string().optional(),
          }),
        )
        .optional(),
      proposal: z.object({ text: z.string() }).optional(),
    }),
  ),
});

export const DESK = mockupNameSchema.parse("desk");

/** A customer's comment `id` on page `page`, as the customer file sends it. */
export const comment = (id: string, page: string, text: string) => ({
  id,
  page,
  text,
  offset: ON_PAGE,
});

/** Serves the mockup `desk` with no note before each test, and answers its owner and the calls that import comments into it and read its notes. */
export function useImport() {
  const served = serveMockupRoutes(DESK_SPEC);
  let owner: AxiosInstance;
  let dir: string;

  before(() => {
    ({ owner, dir } = served());
  });

  beforeEach(async () => {
    await writeFile(
      join(dir, "mockups", "desk", "annotations.json"),
      JSON.stringify({ version: 3, annotations: [] }),
    );
  });

  return {
    owner: () => owner,
    mockups: () => join(dir, "mockups"),
    send: (...comments: unknown[]) =>
      owner.post(`${BASE}/desk/annotations/import`, { comments }),
    answer: (...answers: unknown[]) =>
      owner.post(`${BASE}/desk/annotations/import`, { comments: [], answers }),
    reply: (comment: string, reply: { text: string; outcome?: string }) =>
      owner.patch(`${BASE}/desk/annotations/customer-${comment}`, { reply }),
    notes: async () =>
      notesSchema.parse((await owner.get(`${BASE}/desk/annotations`)).data)
        .annotations,
  };
}
