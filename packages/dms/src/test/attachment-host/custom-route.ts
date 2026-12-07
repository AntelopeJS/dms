import { Get } from "@antelopejs/interface-api";
import { Card } from "@antelopejs/interface-dms/base";
import {
  RegisterPage,
  RootPageController,
} from "@antelopejs/interface-dms/page";

@RegisterPage()
export class CustomRoutePage extends RootPageController("custom-route-tools", {
  displayName: "Custom route tools",
  hidden: true,
}) {
  static notes = Card({ title: "Custom route notes" });

  /** A custom route that declares no guard of its own. */
  @Get("ping")
  async ping(): Promise<{ ok: true }> {
    return { ok: true };
  }
}
