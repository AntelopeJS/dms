import { expect } from "chai";
import { describeCatalog, type StoreCatalogEntry } from "../../../store";

const MAILING: StoreCatalogEntry = {
  id: "mailing",
  package: "@antelopejs/dms-mailing",
  icon: "i-ph-envelope-simple",
  category: "communication",
};
const MEDIA: StoreCatalogEntry = {
  id: "media",
  package: "@antelopejs/dms-media",
  icon: "i-ph-images",
  category: "content",
};

describe("[unit] store catalog descriptions", () => {
  it("gives each entry the npm description of its package and leaves an entry npm cannot describe as it is (fails when a module npm cannot describe gets an empty description, or the descriptions land on the wrong entry)", async () => {
    const asked: string[] = [];
    const described = await describeCatalog(
      [MAILING, MEDIA],
      "/project",
      "cached",
      async (packageName, projectPath) => {
        asked.push(`${packageName}@${projectPath}`);
        return packageName === MAILING.package ? "Send e-mails" : undefined;
      },
    );

    expect(described).to.deep.equal([
      { ...MAILING, description: "Send e-mails" },
      MEDIA,
    ]);
    expect(described[1]).to.not.have.property("description");
    expect(asked).to.have.members([
      "@antelopejs/dms-mailing@/project",
      "@antelopejs/dms-media@/project",
    ]);
  });
});
