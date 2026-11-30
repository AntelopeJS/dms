import { z } from "zod";
import { mockupBuiltSchema, mockupSourceSchema } from "./model";

const summarySchema = z
  .object({
    title: z.string().optional().catch(undefined),
    pages: z.array(z.unknown()).catch([]),
    source: mockupSourceSchema.optional().catch(undefined),
    built: mockupBuiltSchema.optional().catch(undefined),
  })
  .catch({ pages: [] });

type SummaryFields = z.infer<typeof summarySchema>;

/** What a spec's text reads cleanly of its summary: nothing when it is not JSON. */
export function readSummaryFields(text: string): SummaryFields {
  try {
    return summarySchema.parse(JSON.parse(text));
  } catch {
    return summarySchema.parse(undefined);
  }
}
