import { z } from "zod";
import { defaultMockupsDir } from "../../mockup";
import { defineTool } from "../tool";
import {
  mockupArgument,
  saveSpec,
  specArgument,
  summaryArgument,
  withMockup,
  writeGroupArgument,
} from "./mockup-support";

/** `mockup_write_spec`: replaces a mockup's whole spec once it validates. */
export const mockupWriteSpecTool = defineTool({
  name: "mockup_write_spec",
  title: "Write a mockup spec",
  description:
    "Writes mockups/<mockup>/spec.json, the whole spec, creating the mockup when it is new. Every page the project has built that your spec neither copies (livePage.ref) nor extends is added to it before the write, converted from its built page, linked with livePage and filed under its sidebar section, so read the spec back (mockup_read_spec) before you write it again, and keep those pages. The spec is checked first exactly as the /studio page checks it: nothing is written unless it has zero errors, and a refused write leaves the existing file untouched. A write that changes or removes a block another viewer of the /studio page is editing is refused too, with an error at the block's path naming who holds it: leave that block as it is, or retry once it is free. Answers { ok, done, errors: [{ path, message }], warnings: [{ path, message, fix }] } where path is a JSON pointer into your spec ('' is the whole file). On ok: false, fix each error at its pointer and call again. A warning never refuses the write, but the mockup is done only at done: true, once no warning remains: apply each warning's fix, with mockup_patch_spec, until the answer is done: true. A warning on a flow step names a page or a state the mockup no longer has: propose its fix to the user, and write it once they agree. Every page needs a description, one sentence saying what it is for, except a page that extends another one. A warning names a fixture a block reads through fetchUrl 'fixture:<key>' but cannot draw, such as a ChartCard's series written as [{ label, value }] where it reads [{ name, data: [{ x, y }] }] or [{ x, y }], or a list block's fixture written as a bare array where it reads { items }, or a KpiCard or ChartCard fixture with delta or previousValue on a page holding no PeriodSelector, whose built page shows no change figure. Each such warning's path is the fixture and its message says which block reads it, what that block reads and what it got: fix the fixture, else the block draws no data. A warning also names a key a block does not know, at the key's path, such as to on a KpiCard: the block draws nothing from it, so remove the key or move what it says to an option the block has. On ok: true the dev-only /studio page re-renders by itself; then call mockup_annotations to read what the reviewer left. To change a few nodes of an existing spec, prefer mockup_patch_spec, and read the parts you need with mockup_read_spec. A block's id anchors the reviewer notes on it, so keep it when you move or rewrite the block.",
  effect: "builder",
  designContext: true,
  input: z.object({
    mockup: mockupArgument,
    spec: specArgument,
    summary: summaryArgument,
    writeGroup: writeGroupArgument,
  }),
  run: ({ mockup, spec, summary, writeGroup }, _sessionId, client) =>
    withMockup(mockup, (name) =>
      saveSpec(
        defaultMockupsDir(),
        name,
        client === "chat" ? { ...spec, source: "chat" } : spec,
        { summary, group: writeGroup },
      ),
    ),
});
