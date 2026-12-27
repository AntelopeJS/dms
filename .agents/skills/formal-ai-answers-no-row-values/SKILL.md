---
name: formal-ai-answers-no-row-values
description: Generated-input check of the MCP tool registry of @antelopejs/dms (packages/dms/src/mcp), run on the real tools: with canary values in a connected database and mapped into the project, no tool answers a canary, every tool that writes refuses `{ $hidden }` sent back, and with Read set to structure (`ai.analyst: "structure"`) no block a model reads holds a row value. Use when a change touches a file in its coverage record, adds or changes an MCP tool, or changes how a mapping, a diff or a page check reaches the AI, and needs proof that no row value does.
---

# Formal check: the AI gets the shape of a connected database, never its values

The AI that drives the builder reads tool answers, and they end up at its provider, in `state.json` and in the chat. A value read from a connected database's rows must not be in any of them. #1065 redacted the database tools, and #1073 found that `builder_resource_structure`, `builder_page_structure` and `changes[].diff` still carried row values: one path was left. This check does not name tools one by one. It calls every tool of `MCP_TOOLS`.

Verification here is a generated-input test of the real code, not a hand model: no model checker runs on this TypeScript, and the property is about what the tools answer, not about an order of steps.

- `packages/dms/src/test/formal/ai-answers-no-row-values.test.ts` holds the property.
- `packages/dms/src/test/formal/helpers/schema-arbitrary.ts` turns a tool's own `inputSchema` into a fast-check arbitrary: every required property, each optional one when drawn, strings drawn from the project's real refs, paths, columns and names or invented, free keys beside an object's named ones when its schema allows them, and a free-form position holding any JSON value. A tool that changes its schema changes what is generated.
- `packages/dms/src/test/formal/helpers/mapped-project.ts` connects the `erp` database, analyses it, maps `erp.orders` and keeps that state to restore after each write.
- `packages/dms/src/test/unit/builder/helpers/row-values-database.ts` holds the canaries (`ROW_VALUES`: `zq_paid`, `JPY`, `4471.5`, `1987-03-14`, `2031-07`...) in the profile of the connected database, shared with `tool-row-values.test.ts`.
- `packages/dms/src/test/formal/helpers/member-sales.ts` seeds a fresh workspace with 25 sales rows holding canaries (`MEMBER_ROW_VALUES`) and an owner as an MCP member: the `data` tools are called as that member. A second workspace, seeded the same way, hides the sales' `amount` from AI (`MEMBER_AMOUNT_VALUES`). A third seeds 3 vault entries into a workspace that hides nothing: the vault model declares its `code` `hiddenFromAi` (`MEMBER_CODE_VALUES`), and two table views over it, `vault` and `strongbox`, set no `ai` option on any column (`packages/dms/src/test/sales-host/tables.ts`). A fourth is seeded like the first, its member's token `read-write`, and the DMS runs with `ai.actions: true` and Read set to structure, `ai.analyst: "structure"`, through `applyAiConfig` (`packages/dms/src/config/ai.ts`), so that only the structure setting keeps the row and action tools from it. Strict mode is the old name of that setting, and the property names below keep it.
- `packages/dms/src/test/formal/helpers/strict-session.ts` and `strict-checks.ts` drive that workspace through `answerMcpMessage` with a member session over the registry and the action tools, and a channel that declares `user-content` or not, so the availability gate and the content blocks are those of `/dms/mcp`. A block annotated `audience: ["user"]` alone is the user's; every other block is the model's.
- `packages/dms/src/test/formal/helpers/verify-reports.ts` generates `page_verify` reports whose every quoting place holds a canary.

## The property and the harm

| Rule (test title) | Plain sentence | Harm when it breaks |
| --- | --- | --- |
| `<tool> answers no value of a row for the arguments it accepts` | With canaries seeded and mapped, no tool answers a canary, for generated valid arguments. A tool that writes is called twice with the same arguments, so a confirmation gate lets it run, and the project is restored after. | A row value reaches the provider, `state.json` or the chat. |
| `<tool> refuses a $hidden value sent back and writes nothing` | A tool that writes answers an error and leaves the project's files as they were when the arguments hold `{ $hidden }` at a free-form position. | An edit overwrites the code's real value with the placeholder the AI was shown. |
| `page_verify answers a report of a page no value of a row, whatever the page quoted` | `redactVerifyReport` leaves no canary of a generated report, which quotes them in targets, details, console text, request URLs, sources and notes. | The page check quotes what a page showed. |
| `<data tool> answers no value of a row for the arguments it accepts` | A `data` tool other than `data_read_rows` and `data_compute`, called as the seeded member, answers no canary of their rows: once with the plain page, table and dataset name, which must answer without an error, then for generated arguments. `data_load` answers counts and typed columns, never a row. | A row leaves the DMS for the AI provider when no one asked to see it. |
| `data_read_rows answers a member at most 20 rows a call for the arguments it accepts` | Over 25 rows, a plain call answers 20 rows and `total` 25, a `limit` of 21 is refused, and no generated call answers more than 20. `data_read_rows` and `data_compute` are left out of the first rule: they answer the rows or the result a user asked for. | More rows reach the AI provider than a user asked to see. |
| `every data tool answers no value of a field the member's workspace hides from AI, the rows and results it exists to answer included` | Called as the member whose workspace hides `amount`, `data_describe_page` marks it `redacted`, and no answer of any `data` tool, `data_read_rows` and `data_compute` included, holds an amount canary: once for the plain describe, read, load and three scripts over the loaded dataset (the dataset, its amounts, its fields), each of which must answer without an error, then for generated arguments. | A field the workspace hides from AI reaches the provider. |
| `every data tool answers no value of a field its model declares hiddenFromAi, in each table view over the model, to a member whose workspace hides nothing, the rows and results it exists to answer included` | Called as the member of the workspace that hides nothing, once for each of the two table views over the vault model, `data_describe_page` marks `code` `redacted`, and no answer of any `data` tool, `data_read_rows` and `data_compute` included, holds a code canary: the same plain calls and generated arguments as the rule above. | A field the model keeps from AI reaches the provider through a table view that does not set `ai: false` on it. |
| `data_read_rows and the action tools are not offered to a workspace in strict mode, which is offered them before strict mode, and are refused when it calls them` | The fourth workspace's member lists the same tools with `ai.analyst: "data"` and then `"structure"`, each set through `applyAiConfig`: `data_read_rows`, `list_actions`, `propose_action` and `execute_action` are listed before, none after, and a call to each is refused as not available, while the tools that answer structure stay. | A tool that answers rows or previews them with their values is offered to the AI. |
| `data_compute and every other data tool answer the model of a workspace in strict mode no value of a row in any block it reads, whether the client shows the user their block or not, and the user's block of a script holds the value it returned` | Called as the fourth workspace's member through the protocol, with `ai.analyst: "structure"`: a plain list, describe and load (after a load of one row), eight scripts (the dataset, its amounts, its fields, a grouping keyed by labels, `throw new Error(sales[0].label)`, an `Object.prototype.toJSON` that forges the sandbox's failure answer with a label, a script that returns nothing and one whose result is too long), then generated arguments of every tool the workspace is listed. No block without `audience: ["user"]` holds a canary. With a client that declares `user-content`, a script has exactly one block for the user, which holds a canary when the script returned or threw one; with a client that does not, or a call with no channel, it has one block and none for the user. On each channel, the eight scripts answer the model the same error flag and text, the load of one row answers it what the load of every row does, and every generated `data_load` or `data_compute` call served without an error answers the model what the plain load or the first script did. | A value, a grouping key or an error message that quotes a row reaches the AI provider in a workspace that asked for none, or a script or a load picks its answer's type, count, failure or limit from a row and sends the model a value bit by bit. |
| `names every tool of the registry as driven here or driven apart` | `page_verify` and `page_verify_submit`, which need a browser and share one answer function, are the only tools driven through it. | A tool skips the check. |

A tool whose generated calls all fail its own argument check fails the test (`no generated call of <tool> passed its argument check`), so a generator that stops reaching a tool cannot pass silently. `TAKES_NO_FREE_FORM_VALUE` lists the 23 tools that write and have no free-form position; the test fails when a tool is in the list and takes one, or is out of it and takes none.

## Run it

From the repository root, with Node 24 and `pnpm install` done:

```sh
node .agents/skills/formal-ai-answers-no-row-values/check.mjs
```

It builds `packages/dms` (skipped when `DMS_PREBUILT` is set), then runs the one test file with `ajs module test`, which boots the module against an in-memory MongoDB (the first run downloads the binary; see `packages/dms/TESTING.md`). It prints nothing when the property holds. About 2 minutes on a desktop.

- Exit 0: every rule holds for the generated cases.
- Exit 1: `BROKEN <tool>` per failed test, then the runner's output, with fast-check's seed and the counterexample arguments of the first failure.
- Exit 2: the build or the runner could not run.

CI runs it in the `formal-generated` job, and each `BROKEN` line is a violated rule.

## When to run it

Run it when a change touches a file in the coverage record below, adds or edits an MCP tool, changes a tool's input schema, or changes how a mapping writes code from rows. A `BROKEN` line fails the check. Explain it in the reply.

## Real bug or modeling error

A `BROKEN <tool>` for the first rule is a real leak when the answer text printed with it holds a canary that the tool took from rows: read where the value sits in the answer, and find the code that left it in. It is a modeling error only when the canary reached the answer from the arguments (a generated string that equals a canary), which the pools do not produce: the pools hold refs, paths, columns and names. For the second rule, read the answer printed with the failure: a tool that wrote `{ $hidden }` into the project, or answered without an error, is real. A tool that refuses for another reason passes.

Replay a failure with the seed and counterexample fast-check prints, by calling the tool with those arguments in `tool-row-values.test.ts`'s fixture.

## Findings on the code

None stand. The check passes on `next` at the sync commit.

## Changing the check

- A new tool needs nothing, unless it is driven apart from `call`, or takes a string no pool in `options()` names: add a pattern to `grounding` so generated calls reach its work, and keep the "passed its argument check" assertion green.
- A new canary goes in `ROW_VALUES` and in the profile or mapping that holds it.
- Never weaken a rule to make the check pass. A fixed finding needs no record: the test passes.
- After you confirm that the check describes the code at a newer commit, move the sync commit forward. Do it only then.

## Coverage record

| Part of the check | Code |
| --- | --- |
| Every tool called through `call` | `MCP_TOOLS` (`packages/dms/src/mcp/tools/index.ts`), `defineTool` and its `$hidden` refusal (`packages/dms/src/mcp/tool.ts`, `packages/dms/src/mcp/hidden-values.ts`) |
| Row values hidden in code | `packages/dms/src/mcp/redact.ts`, `packages/dms/src/mcp/hidden-values.ts`, `packages/dms/src/implementations/dms-builder/engine/mapped-modules.ts`, `packages/dms/src/mcp/tools/builder-shared.ts` |
| Tools that read or write the mapped code | `packages/dms/src/mcp/tools/builder-pages.ts`, `builder-resources.ts`, `builder-compose.ts`, `builder-project.ts`, `builder-queries.ts`, `builder-table-view.ts`, `database.ts` |
| `data` tools | `packages/dms/src/mcp/tools/data.ts`, `packages/dms/src/mcp/data/constants.ts` |
| Read set to structure: the setting | `packages/dms/src/config/ai.ts` (`applyAiConfig`, `structureOnly`), `packages/dms/src/config/internal/state.ts` (`DmsAiConfig`) |
| Read set to structure: what the model is offered | `packages/dms/src/mcp/actions/availability.ts` (`mayAct`), the `available` of `data_read_rows` in `packages/dms/src/mcp/tools/data.ts`, `packages/dms/src/mcp/protocol.ts` (lists and refuses by availability) |
| Read set to structure: what `data_compute` and `data_load` answer | `packages/dms/src/mcp/data/strict-answer.ts`, `packages/dms/src/mcp/data/sandbox-protocol.ts`, `sandbox-worker.ts` and `sandbox.ts` (the stage a script failed at: only a compile failure reaches the model), the strict branches of `data_load` and `data_compute` in `packages/dms/src/mcp/tools/data.ts`, the strict notes of `packages/dms/src/mcp/data/constants.ts` |
| Read set to structure: who the user's block goes to | `packages/dms/src/mcp/bridge.ts` (`USER_CONTENT_CAPABILITY`, `declaresCapability`), `packages/dms/src/mcp/channel.ts`, `packages/dms/src/mcp/route.ts`, `packages/dms/src/mcp/event-stream/index.ts`, `packages/dms/src/mcp/tool.ts` and `protocol.ts` (a block's `annotations`) |
| Fields hidden from AI | `packages/dms/src/mcp/data/exclusions.ts`, `catalog.ts`, `layouts.ts`, `rows-request.ts`, `as-member.ts`, `packages/dms/src/db/models/aiExclusions.model.ts` |
| Fields hidden in the model | `packages/interface-dms/src/base/table-view/internal/meta-helpers.ts` (`buildTableConfig` serializes `ai: false`), `packages/interface-dms/src/base/table-view/internal/hidden-fields.ts` (the columns that read a `hiddenFromAi` field), `packages/dms/src/mcp/actions/hidden.ts`, the fixtures of `packages/dms/src/test/sales-host/tables.ts` and the seed of `packages/dms/src/test/formal/helpers/member-sales.ts` |
| `page_verify`, `page_verify_submit` | `packages/dms/src/mcp/tools/page-verify.ts`, `packages/dms/src/mcp/page-verify/redact-report.ts` |

The sync commit is `daa3203f4` on AntelopeJS/dms `next`.

## Bounds and what is left out

A pass covers these bounds only: seed 1065, 12 generated calls per tool that reads, 6 per tool that writes, 30 per tool for `$hidden`, 200 reports for `page_verify`, one mapped table (`erp.orders`) with a badge, a price and a date column, and one mapping state; for the `data` tools, one sales table of 25 rows, not searchable and with no sortable column, read once as a workspace that hides nothing and once as one that hides `amount`; and one vault model of 3 entries, with its `code` hidden by the model, read through two table views by a workspace that hides nothing; and, for strict mode, one sales table of 25 rows in one workspace in strict mode, one member holding every permission with a `read-write` token, the platform's agent actions on, eight scripts (the dataset, its amounts, its fields, a grouping keyed by labels, a throw quoting a label, a forged failure answer quoting a label, no result, a result too long), and three channels (one that declares `user-content`, one that does not, none). A joined column, a foreign column, a relation whose related row joins a model-hidden field, and a `dbName` alias that reach a model-hidden field are covered by `table-view-hidden-fields.test.ts` and `mcp-model-hidden-fields.test.ts`, not by this check.

The check leaves out:

- a sequence of calls. Each write call starts from the mapped project, so a leak that needs two different writes in a row is not reached.
- a value that does not equal a canary. A transformed value (a hash, a prefix) passes; only a change to `ROW_VALUES` extends it.
- where an answer goes after the tool: the SSE stream, `state.json` and the chat store.
- the browser run of `page_verify`: its report is generated, so what the browser reads from a page is out of scope.
- tools in another access mode than the one the call takes: the tools are called directly, without the MCP protocol's access filter. The strict rules go through `answerMcpMessage` with a member session, which filters and gates them as `/dms/mcp` does.
- the HTTP route's reading of the `mcp-client-capabilities` header: `mcp-strict-mode.test.ts` covers it. The strict rules hand the protocol a channel.
- a script that outruns the time, memory or stack limit, which takes seconds: `mcp-strict-mode.test.ts` runs one of each with Read set to structure.
- what the session's and the process's dataset caps answer: a `dataset_cap` refusal and `evicted` reach the model with Read set to structure, and depend on how many rows and bytes the datasets hold.
- what the client does with the user's block: whether it shows it to the user and keeps it from its model is the client's contract, not the DMS's.
- a database other than the stubbed catalog connection: the real drivers are not run.

## Confirm the check can fail

On the code before #1065 (`14d34c5e3`, the parent of `525d45c41`), with the test copied in and its mapping written the way that code took it (badge `items`, price `currency`), the check fails with eight tests broken: `builder_page_structure`, `builder_resource_structure`, `builder_remove_field` (the diff), `builder_mapping`, `database_profile`, `page_verify` (the report was answered whole, so the generated report keeps its canaries), `builder_compose_page` and `mockup_write_spec` (they accept `{ $hidden }`).

With three loaded rows put back in the `data_load` answer as `samples` (`packages/dms/src/mcp/tools/data.ts`), the check fails with `BROKEN data_load`.

With `aiReadableFields` (`packages/dms/src/mcp/data/catalog.ts`) keeping the redacted columns in each row, the check fails with `BROKEN every data tool answers no value of a field the member's workspace hides from AI…`: `data_read_rows` answered an amount canary.

With the derivation of `buildTableConfig` turned off (`hiddenFromAi.has(key)` replaced by `false`, so a column serializes `ai: false` only from its own option), the check fails with `BROKEN every data tool answers no value of a field its model declares hiddenFromAi…`: `data_describe_page` does not mark `code` `redacted`.

With the structure branch of `data_compute` turned off (`packages/dms/src/mcp/tools/data.ts`, `const strict = structureOnly()` in its handler replaced by `false`, so every call gets the plain answer), the check ends with `98 passing`, `1 failing` and `BROKEN data_compute`: `AssertionError: return datasets; answered the model zq_sale_00: expected '{"result":{"sales":[{"_id":"718174a9-…' to not include 'zq_sale_00'`.

With the setting ignored (`structureOnly` in `packages/dms/src/config/ai.ts` always answering `false`), the check ends with `97 passing`, `2 failing`, `BROKEN data_read_rows` and `BROKEN data_compute`: `AssertionError: data_read_rows is offered in strict mode: expected [ 'data_list_pages', …(7) ] to not include 'data_read_rows'`, and the same `zq_sale_00` assertion.

On the current code, a scratch change that turns off `defineTool`'s refusal of `$hidden` (`packages/dms/src/mcp/tool.ts`, the `containsHiddenValue` test replaced by `false`) makes `builder_compose_page` and `mockup_write_spec` fail with `BROKEN`; the other write tools still refuse `{ $hidden }` through their own checks. Dropping the scratch change puts the check back to passing.
