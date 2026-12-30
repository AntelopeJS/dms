import {
  Controller,
  Get,
  HTTPResult,
  JSONBody,
  Put,
} from "@antelopejs/interface-api";
import type { User } from "@antelopejs/interface-dms/auth/db";
import { formSchema } from "@antelopejs/interface-dms/base/form";
import { AuthUserWithPermission } from "@antelopejs/interface-dms/guards";
import {
  checkedOrRefused,
  type DemoRecord,
  JSON_TYPE,
} from "./demo-record-api";
import { PageFormInstant } from "./instant/page";
import { z } from "zod";

const HTTP_CONFLICT = 409;
const HTTP_UNAVAILABLE = 503;
const TAKEN_NAME = "taken";
const OFFLINE_NAME = "offline";

/** The values the "Instant save" form saves, as its form schema parses them. */
const PreferencesSchema = z.object({
  name: z.string(),
  website: z.string().nullable(),
  digest: z.enum(["never", "daily", "weekly"]).nullable(),
  mentions: z.boolean().nullable(),
  retention: z.number().nullable(),
});

/** The demo's preferences, kept in memory: a restart puts them back. */
const preferences: z.infer<typeof PreferencesSchema> = {
  name: "Acme",
  website: "https://acme.example",
  digest: "weekly",
  mentions: true,
  retention: 30,
};

/** Loads the "Instant save" demo form and saves one field at a time. */
export class FormInstantAPIController extends Controller("/api/form-instant") {
  @AuthUserWithPermission(PageFormInstant)
  declare user: User;

  @Get("get")
  get() {
    return preferences;
  }

  @Put("save")
  async save(@JSONBody() body: DemoRecord) {
    if (body.name === TAKEN_NAME) {
      throw new HTTPResult(
        HTTP_CONFLICT,
        JSON.stringify({
          field: "name",
          message: "This name is already taken.",
        }),
        JSON_TYPE,
      );
    }
    if (body.name === OFFLINE_NAME) {
      throw new HTTPResult(HTTP_UNAVAILABLE, "Service unavailable");
    }
    const parsed = checkedOrRefused(
      await formSchema(PageFormInstant.form).partial().safeParseAsync(body),
    );
    Object.assign(preferences, PreferencesSchema.partial().parse(parsed));
    return preferences;
  }
}
