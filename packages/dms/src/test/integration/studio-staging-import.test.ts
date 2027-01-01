import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { DEFAULT_TENANT_ID } from "@antelopejs/interface-dms/constants";
import { expect } from "chai";
import { applyConfig } from "../../config";
import type { ImportedAnnotations } from "../../mockup";
import { STUDIO_PERMISSION_ID } from "../../mockup/staging";
import { memberHolding } from "../helpers/auth";
import { ON_PAGE, useImport } from "../helpers/customer-comments";
import { MOCKUP_API } from "../helpers/mockup-routes";

const HTTP_OK = 200;
const QUESTION = 1_798_756_648_367;
/** More than the default 1 MiB body once sent: 600 comments of 1900 characters. */
const COMMENTS = 600;
const COMMENT_LENGTH = 1900;
/** One more than the 500 answers an import took before the staging. */
const ANSWERS = 501;
const STAGING = "https://staging.example.com";

describe("[integration] the Studio imports the staging's comments in one request, and says whether it has a staging", () => {
  const { owner, mockups } = useImport();

  after(() => {
    applyConfig({ studio: { stagingUrl: "" } });
  });

  it("takes one import of comments over 1 MiB, and one import of more than 500 answers to questions (fails when an import route keeps the default 1 MiB body, or the import of answers keeps its cap of 500)", async () => {
    const at = new Date().toISOString();
    const comments = Array.from({ length: COMMENTS }, (_, index) => ({
      id: `comment-${String(index).padStart(4, "0")}`,
      page: "home",
      text: "x".repeat(COMMENT_LENGTH),
      offset: ON_PAGE,
      at,
      workspace: DEFAULT_TENANT_ID,
    }));
    await mkdir(join(mockups(), "desk", "questions"), { recursive: true });
    await writeFile(
      join(mockups(), "desk", "questions", `${QUESTION}.json`),
      JSON.stringify({
        id: QUESTION,
        by: "team",
        createdAt: at,
        number: "1",
        text: "Who approves a refund?",
        status: "open",
      }),
    );
    const answers = Array.from({ length: ANSWERS }, (_, index) => ({
      id: `answer-${index}`,
      question: QUESTION,
      text: `Answer ${index}`,
      at,
      workspace: DEFAULT_TENANT_ID,
    }));

    const notes = await owner().post<ImportedAnnotations>(
      `${MOCKUP_API}/desk/annotations/import`,
      { staging: true, comments },
    );
    const given = await owner().post(`${MOCKUP_API}/desk/questions/answers`, {
      answers,
    });

    expect(JSON.stringify({ comments }).length).to.be.above(1024 * 1024);
    expect([notes.status, given.status]).to.deep.equal([HTTP_OK, HTTP_OK]);
    expect(notes.data.added).to.have.length(COMMENTS);
  });

  it("tells the platform owner whether studio.stagingUrl is set, never the address, and no one else (fails when the answer holds the address, says a staging is set without one, or answers a member)", async () => {
    const route = `${MOCKUP_API}/desk/staging`;
    const member = await memberHolding([STUDIO_PERMISSION_ID]);

    applyConfig({ studio: { stagingUrl: STAGING } });
    const set = await owner().get(route);
    const byMember = await member.get(route);
    applyConfig({ studio: { stagingUrl: "" } });
    const unset = await owner().get(route);

    expect([set.data, unset.data]).to.deep.equal([
      { isSet: true },
      { isSet: false },
    ]);
    expect(JSON.stringify(set.data)).not.to.include("staging.example");
    expect(byMember.status).not.to.equal(HTTP_OK);
  });
});
