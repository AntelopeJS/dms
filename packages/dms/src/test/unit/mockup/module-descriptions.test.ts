import { expect } from "chai";
import { describeWithinBudget } from "../../../mockup";
import {
  type DescribedCatalogEntry,
  onModulesChanged,
  type StoreCatalogEntry,
} from "../../../store";

const MAILING: StoreCatalogEntry = {
  id: "mailing",
  package: "@antelopejs/dms-mailing",
  icon: "i-ph-envelope-simple",
  category: "communication",
};

describe("[unit] the npm descriptions of a mockup's modules", () => {
  it("answers the descriptions npm gave within the budget, and signals nothing (fails when a fast answer is dropped or still announced as late)", async () => {
    let signals = 0;
    const stop = onModulesChanged(() => {
      signals += 1;
    });
    const described = await describeWithinBudget(
      [MAILING],
      "/project",
      1000,
      async (entries) =>
        entries.map((entry) => ({ ...entry, description: "Send e-mails" })),
    );
    stop();

    expect(described).to.deep.equal([
      { ...MAILING, description: "Send e-mails" },
    ]);
    expect(signals).to.equal(0);
  });

  it("answers the entries as they are when npm is slower than the budget, then tells the mockups to read the modules again once npm answers (fails when a slow registry holds the read back, or its late answer never reaches a mockup)", async () => {
    let answer: (entries: DescribedCatalogEntry[]) => void = () => undefined;
    const late = new Promise<DescribedCatalogEntry[]>((resolve) => {
      answer = resolve;
    });
    const signalled = new Promise<void>((resolve) => {
      const stop = onModulesChanged(() => {
        stop();
        resolve();
      });
    });

    const started = Date.now();
    const described = await describeWithinBudget(
      [MAILING],
      "/project",
      20,
      () => late,
    );

    expect(described).to.deep.equal([MAILING]);
    expect(Date.now() - started).to.be.lessThan(1000);
    answer([{ ...MAILING, description: "Send e-mails" }]);
    await signalled;
  });
});
