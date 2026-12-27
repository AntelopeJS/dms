import {
  Controller,
  HTTPResult,
  JSONBody,
  Post,
} from "@antelopejs/interface-api";
import { AuthOwnerOnly } from "@antelopejs/interface-dms/auth";
import type { User } from "@antelopejs/interface-dms/auth/db";
import { formSchema } from "@antelopejs/interface-dms/base/form";
import type { JsonValue } from "@antelopejs/interface-dms/base/types";
import { DEMO_CONTACT_API, DemoModuleFormPage } from "./form-page";

const HTTP_BAD_REQUEST = 400;
const JSON_TYPE = "application/json";

interface ContactReceipt {
  success: true;
  receivedFrom: string;
}

/** Takes the Contact Form's message; the demo keeps nothing. */
export class DemoModuleContactApiController extends Controller(
  DEMO_CONTACT_API,
) {
  @AuthOwnerOnly()
  declare user: User;

  @Post("")
  async send(
    @JSONBody() body: Record<string, JsonValue>,
  ): Promise<ContactReceipt> {
    const parsed = await formSchema(DemoModuleFormPage.form).safeParseAsync(
      body,
    );
    if (!parsed.success) {
      throw new HTTPResult(
        HTTP_BAD_REQUEST,
        JSON.stringify(parsed.error.issues),
        JSON_TYPE,
      );
    }
    return { success: true, receivedFrom: String(parsed.data.name) };
  }
}
