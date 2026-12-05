#!/usr/bin/env node
import { checkNoSuppressions } from "./no-suppressions.mjs";

try {
  const directories = process.argv.slice(2);
  process.exitCode = checkNoSuppressions(
    directories.length === 0 ? undefined : directories,
  );
} catch (error) {
  process.stderr.write(
    `dms-no-suppressions: ${error instanceof Error ? error.message : String(error)}\n`,
  );
  process.exitCode = 2;
}
