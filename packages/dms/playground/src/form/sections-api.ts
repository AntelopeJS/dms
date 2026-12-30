import { Controller, Get, JSONBody, Put } from "@antelopejs/interface-api";
import type { User } from "@antelopejs/interface-dms/auth/db";
import { formSchema } from "@antelopejs/interface-dms/base/form";
import { AuthUserWithPermission } from "@antelopejs/interface-dms/guards";
import { checkedOrRefused, type DemoRecord } from "./demo-record-api";
import { PageFormSections } from "./sections/page";
import { z } from "zod";

/** The values the "Sections" form saves, as its form schema parses them. */
const SettingsSchema = z.object({
  profileName: z.string(),
  agent: z.enum(["claude", "codex"]),
  thinking: z.enum(["off", "low", "medium", "high"]).nullable(),
  approvalMode: z.enum(["ask", "edits", "plan"]),
  alwaysAsk: z.array(z.enum(["delete", "dependencies", "blocks"])).nullable(),
  workspaceRoot: z.string(),
  allowedHosts: z.string().nullable(),
  skillsEnabled: z.boolean().nullable(),
  skillsPath: z.string().nullable(),
  retentionDays: z.number(),
  notify: z.boolean().nullable(),
});

/** The demo's settings, kept in memory: a restart puts the defaults back. */
const settings: z.infer<typeof SettingsSchema> = {
  profileName: "Default profile",
  agent: "claude",
  thinking: "medium",
  approvalMode: "ask",
  alwaysAsk: ["delete"],
  workspaceRoot: "/srv/acme",
  allowedHosts: "github.com",
  skillsEnabled: true,
  skillsPath: "",
  retentionDays: 30,
  notify: true,
};

export class FormSectionsAPIController extends Controller(
  "/api/form-sections",
) {
  @AuthUserWithPermission(PageFormSections)
  declare user: User;

  @Get("get")
  get() {
    return settings;
  }

  @Put("save")
  async save(@JSONBody() body: DemoRecord) {
    const parsed = checkedOrRefused(
      await formSchema(PageFormSections.form).partial().safeParseAsync(body),
    );
    Object.assign(settings, SettingsSchema.partial().parse(parsed));
    return settings;
  }
}
