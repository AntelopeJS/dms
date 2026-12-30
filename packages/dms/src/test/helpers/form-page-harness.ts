import type { ControllerClass } from "@antelopejs/interface-api";
import { GetMetadata, ImplementInterface } from "@antelopejs/interface-core";
import * as pageInterface from "@antelopejs/interface-dms/page";
import { PageMetadata } from "@antelopejs/interface-dms/page";
import * as permissionsInterface from "@antelopejs/interface-dms/permissions";
import * as realtimeInterface from "@antelopejs/interface-dms/realtime";
import * as pageImpl from "../../implementations/dms/page";
import * as permissionsImpl from "../../implementations/dms/permissions";
import * as realtimeImpl from "../../implementations/dms/realtime";

function settle(): Promise<void> {
  return new Promise((resolve) => setImmediate(resolve));
}

export function installFormPageHooks(pages: ControllerClass[]): void {
  before(async () => {
    ImplementInterface(permissionsInterface, permissionsImpl);
    ImplementInterface(realtimeInterface, realtimeImpl);
    ImplementInterface(pageInterface, pageImpl);
    await settle();
  });

  after(() => {
    for (const page of pages) {
      const { pageInfo } = GetMetadata(page, PageMetadata);
      if (pageInfo) pageInterface.internal.RegisterPage.unregister(pageInfo);
    }
  });
}
