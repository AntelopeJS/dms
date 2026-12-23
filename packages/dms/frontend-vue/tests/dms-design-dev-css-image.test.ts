import { mkdirSync, symlinkSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, it } from "vitest";
import {
  dirs,
  fsUrl,
  serve,
  useDesignProjects,
} from "./helpers/dms-design-server";

useDesignProjects();

const LAYER = fileURLToPath(new URL("..", import.meta.url));
const IMPORTER = join(
  LAYER,
  "layers/dms-ui/app/build/utils/designSystemView.ts",
);

it("serves dms-design/css-image, linked from a checkout, to the server render and to the browser; serving its CommonJS file as ES module source fails it", async () => {
  const scope = join(dirs.root, "node_modules/@antelopejs");
  mkdirSync(scope, { recursive: true });
  symlinkSync(LAYER, join(scope, "dms-frontend-vue"), "junction");
  const server = await serve();

  await expect(server.ssrLoadModule(IMPORTER)).resolves.toHaveProperty(
    "contrastRatio",
  );

  const client = await server.environments.client.transformRequest(
    fsUrl(IMPORTER),
  );
  expect(client?.code).toMatch(/\/deps\/[^"]*css-image\.js/u);
});
