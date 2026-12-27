import { expect, it } from "vitest";
import * as plugin from "@antelopejs/dms-eslint-plugin";
import * as published from "@antelopejs/dms/eslint-plugin";

it("exports everything the plugin does, which an entry that re-exports the default alone drops", () => {
  expect({ ...published }).toEqual({ ...plugin });
});
