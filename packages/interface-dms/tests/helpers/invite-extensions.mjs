import {
  RegisterInviteExtension,
  internal,
} from "../../dist/invite-extensions/registry.js";
import {
  applyInviteExtension,
  revokeInviteExtension,
} from "../../dist/invite-extensions/internal/registry.js";

internal.RegisterInviteExtension.onHandlers(
  applyInviteExtension,
  revokeInviteExtension,
);

/**
 * @param {import("../../dist/invite-extensions/types.js").InviteExtensionOptions["schema"]} schema
 */
export function registerBilling(schema) {
  RegisterInviteExtension({
    key: "billing",
    component: {},
    schema,
    onAccept() {},
  });
}
