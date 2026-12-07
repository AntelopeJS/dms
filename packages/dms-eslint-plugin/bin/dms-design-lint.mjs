#!/usr/bin/env node
import { runDesignLint } from "./design-lint.mjs";

process.exitCode = await runDesignLint(process.argv.slice(2));
