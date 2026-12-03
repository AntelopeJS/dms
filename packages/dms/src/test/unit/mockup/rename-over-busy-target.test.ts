import { expect } from "chai";
import { parseFsError, renameOverBusyTarget } from "../../../mockup";

function failing(code: string, times: number) {
  const calls: string[] = [];
  const rename = async (from: string, to: string): Promise<void> => {
    calls.push(`${from}>${to}`);
    if (calls.length <= times) {
      throw Object.assign(new Error(code), { code });
    }
  };
  return { calls, rename };
}

describe("[unit] mockup files: a rename over a busy target", () => {
  it("tries again while the target answers EPERM, so a reader holding the spec for a moment does not fail the write (fails when the first EPERM rejects)", async () => {
    const { calls, rename } = failing("EPERM", 2);

    await renameOverBusyTarget("a.tmp", "a", rename);

    expect(calls).to.have.length(3);
  });

  it("rejects with the busy error when the target stays busy (fails when it retries without end)", async () => {
    const { calls, rename } = failing("EBUSY", Infinity);
    let code: unknown;

    await renameOverBusyTarget("a.tmp", "a", rename).catch((error: unknown) => {
      code = parseFsError(error).code;
    });

    expect(code).to.equal("EBUSY");
    expect(calls).to.have.length(6);
  });

  it("rejects at once on an error that is not a busy target (fails when every error is retried)", async () => {
    const { calls, rename } = failing("ENOENT", Infinity);

    await renameOverBusyTarget("a.tmp", "a", rename).catch(() => undefined);

    expect(calls).to.have.length(1);
  });
});
