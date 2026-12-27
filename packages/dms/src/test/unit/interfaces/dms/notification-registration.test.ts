import { RunWithModuleContext } from "@antelopejs/interface-core/modules";
import {
  NotificationCategory,
  NotificationSubject,
} from "@antelopejs/interface-dms/notifications";
import { internal } from "@antelopejs/interface-dms/notifications/internal";
import { expect } from "chai";
import {
  categoryRegistry,
  subjectRegistry,
} from "../../../../implementations/dms-notifications";

const CATEGORY_ID = "shared-category";
const SUBJECT_ID = "shared-subject";
const FULL_SUBJECT_ID = `${CATEGORY_ID}:${SUBJECT_ID}`;
const FIRST = "notification-first-module";
const SECOND = "notification-second-module";

function registerAs(module: string): void {
  RunWithModuleContext({ module }, () => {
    const category = NotificationCategory(CATEGORY_ID, {
      labelKey: module,
      icon: "i-ph-gear",
    });
    NotificationSubject(SUBJECT_ID, { category, labelKey: module });
  });
}

function unload(module: string): void {
  internal.RegisterNotificationSubject.unregisterModule(module);
  internal.RegisterNotificationCategory.unregisterModule(module);
}

const answers = () => [
  categoryRegistry.get(CATEGORY_ID)?.labelKey,
  subjectRegistry.get(FULL_SUBJECT_ID)?.labelKey,
];

describe("[unit] interfaces/dms — two modules registering one notification category and subject", () => {
  afterEach(() => {
    unload(FIRST);
    unload(SECOND);
  });

  it("keeps the first registration when the ignored one unloads, and removes it with its own module", () => {
    registerAs(FIRST);
    registerAs(SECOND);

    unload(SECOND);
    expect(answers()).to.deep.equal([FIRST, FIRST]);

    unload(FIRST);
    expect(answers()).to.deep.equal([undefined, undefined]);
  });
});
