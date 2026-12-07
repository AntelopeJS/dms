#!/usr/bin/env node
import { checkNoSuppressions } from "./no-suppressions.mjs";

try {
  if (process.argv.length > 2)
    throw new Error(
      `takes no argument, it reads the whole repository: ${process.argv.slice(2).join(" ")}`,
    );
  process.exitCode = checkNoSuppressions();
} catch (error) {
  process.stderr.write(
    `dms-no-suppressions: ${error instanceof Error ? error.message : String(error)}\n`,
  );
  process.exitCode = 2;
}
