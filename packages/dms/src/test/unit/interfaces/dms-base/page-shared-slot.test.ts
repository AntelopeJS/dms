import { GetMetadata } from "@antelopejs/interface-core";
import { expect } from "chai";
import {
  PageMetadata,
  RootPageController,
} from "@antelopejs/interface-dms/page";
import { Card } from "@antelopejs/interface-dms/base/card";
import { HStack } from "@antelopejs/interface-dms/base/stack";
import { Tab } from "@antelopejs/interface-dms/base/tab";
import type { Component } from "@antelopejs/interface-dms/component";
import { captureWarnings } from "../../../helpers/logging";

const PAGE = "shared-slot";

async function warningsOfRegistering(component: Component): Promise<string[]> {
  class SharedSlotPage extends RootPageController(PAGE, {
    displayName: "Shared slot",
    publicAccess: true,
  }) {}
  const meta = GetMetadata(SharedSlotPage, PageMetadata);
  meta.SetComponent("block", component);
  const captured = captureWarnings();
  try {
    await meta.Register();
    await meta.Register();
  } finally {
    captured.restore();
  }
  return captured.messages.filter((message) => message.includes("its slot"));
}

describe("[unit] interfaces/dms/page — children sharing a slot", () => {
  it("warns once, naming the page, the block and the slot, for two children in one Card slot (fails when nothing is said, or on every registration)", async () => {
    const warnings = await warningsOfRegistering(
      Card().child(
        "card",
        Card()
          .child("sync", HStack(), { slot: "footer" })
          .child("export", HStack(), { slot: "footer" }),
      ),
    );
    expect(warnings).to.have.length(1);
    expect(warnings[0]).to.include(PAGE);
    expect(warnings[0]).to.include(".block.card");
    expect(warnings[0]).to.include('slot "footer"');
    expect(warnings[0]).to.include('only "export" shows');
  });

  it("stays silent for one child per slot and any number without one (fails when unslotted children count as sharing)", async () => {
    const warnings = await warningsOfRegistering(
      Tab({
        items: [
          { label: "A", slot: "a" },
          { label: "B", slot: "b" },
        ],
      })
        .child("first", HStack(), { slot: "a" })
        .child("second", HStack(), { slot: "b" })
        .child("third", HStack())
        .child("fourth", HStack()),
    );
    expect(warnings).to.deep.equal([]);
  });
});
