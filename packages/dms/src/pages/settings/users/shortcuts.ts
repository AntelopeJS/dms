import {
  accountSettingsCategory,
  PageController,
  RegisterPage,
} from "@antelopejs/interface-dms/page";
import { CustomComponent } from "@antelopejs/interface-dms/base/custom";

@RegisterPage()
export class ShortcutsSettingsController extends PageController("shortcuts", {
  displayName: "$menu.shortcuts",
  category: accountSettingsCategory,
  icon: "i-ph-keyboard",
  order: 6,
  description: "$page.settings.description.shortcuts",
}) {
  static shortcutsComponent = CustomComponent("DmsSettingsShortcuts").meta({
    name: "$menu.shortcuts",
    icon: "i-ph-keyboard",
  });
}
