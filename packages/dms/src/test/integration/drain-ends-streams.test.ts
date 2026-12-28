import { resolve } from "node:path";
import { isFunction } from "@antelopejs/interface-dms/utils/internal/type-check";
import { expect } from "chai";
import { z } from "zod";
import { registerUser } from "../helpers/auth";
import { resetDatabase } from "../helpers/db";
import { RealtimeClient } from "../helpers/realtime-client";

/** The module's `main`, which the core loads and calls as it stops. */
const MODULE_ENTRY = resolve(__dirname, "../../index.js");

const ModuleEntry = z.object({
  drain: z.custom<() => Promise<void>>(isFunction).optional(),
});

describe("[integration] the streams open when the server drains", () => {
  it("end before the module stops (fails when a stop waits out the server's grace period for an open tab)", async () => {
    await resetDatabase();
    const { accessToken } = await registerUser({ owner: true });
    const tabs = [
      await RealtimeClient.open(accessToken),
      await RealtimeClient.open(accessToken),
    ];
    const entry = ModuleEntry.parse(await import(MODULE_ENTRY));

    await entry.drain?.();

    expect(await Promise.all(tabs.map((tab) => tab.ends()))).to.deep.equal([
      true,
      true,
    ]);
  });
});
