import { readFileSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod";

/**
 * The query keys the viewer reads itself and the ones it hands a page, which
 * the frontend's `mockupPageQuery` test reads too.
 */
export const viewerQueryKeys = z
  .object({ viewerOwned: z.array(z.string()), pageOwned: z.array(z.string()) })
  .parse(
    JSON.parse(
      readFileSync(
        join(
          __dirname,
          "../../../frontend-vue/tests/fixtures/viewer-query-keys.json",
        ),
        "utf8",
      ),
    ),
  );
