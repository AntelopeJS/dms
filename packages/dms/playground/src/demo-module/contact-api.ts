import { Controller, JSONBody, Post } from "@antelopejs/interface-api";
import { AuthOwnerOnly } from "@antelopejs/interface-dms/auth";
import type { User } from "@antelopejs/interface-dms/auth/db";

export const DEMO_CONTACT_API = "/api/demo-module/contact";

interface ContactMessage {
  name?: string;
  subject?: string;
}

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
  send(@JSONBody() body: ContactMessage): ContactReceipt {
    return { success: true, receivedFrom: body.name ?? "" };
  }
}
