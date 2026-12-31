import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { expect } from "chai";
import { z } from "zod";
import {
  createQuestion,
  listQuestions,
  listQuestionsInSpec,
  type MockupEvent,
  mockupNameSchema,
  type QuestionDraft,
  type QuestionPatch,
  updateQuestion,
} from "../../../mockup";
import { eventually } from "../../helpers/mockup-events";
import {
  MOCKUP_API as BASE,
  serveMockupRoutes,
} from "../../helpers/mockup-routes";

const DESK = mockupNameSchema.parse("desk");

/** `desk`: a page `home`, a page `quotes`, and a flow `sell` over them. */
const SPEC = {
  version: 1,
  pages: [
    { id: "home", title: "Home", tree: [] },
    { id: "quotes", title: "Quotes", tree: [] },
  ],
  flows: [
    {
      id: "sell",
      role: "Seller",
      chapter: "Sell",
      title: "Sell a quote",
      description: "The seller turns a quote into an order.",
      steps: [{ page: "quotes", text: "Nora opens the quote." }],
    },
  ],
};

const questionSchema = z.object({
  id: z.number(),
  number: z.string(),
  text: z.string(),
  status: z.string(),
  by: z.string(),
  answeredAt: z.string().optional(),
  changedAt: z.string().optional(),
  answers: z
    .array(z.object({ text: z.string(), by: z.string(), question: z.string() }))
    .optional(),
});
const listSchema = z.object({
  questions: z.array(questionSchema),
  unreadable: z.array(z.string()),
});
const refusalSchema = z.object({ message: z.string() });
const numberSchema = z.object({ number: z.string() });

/** Serves `desk` with no question to each test of the suite, and the calls that read and write its questions. */
function useQuestions() {
  const served = serveMockupRoutes(JSON.stringify(SPEC));
  const mockups = () => join(served().dir, "mockups");
  const folder = () => join(mockups(), "desk", "questions");

  beforeEach(async () => {
    await writeFile(join(mockups(), "desk", "spec.json"), JSON.stringify(SPEC));
    await rm(folder(), { recursive: true, force: true });
  });

  const list = async () =>
    listSchema.parse((await served().owner.get(`${BASE}/desk/questions`)).data);
  const ask = async (body: QuestionDraft) =>
    questionSchema.parse(
      (await served().owner.post(`${BASE}/desk/questions`, body)).data,
    );
  const patch = (id: number, body: QuestionPatch) =>
    served().owner.patch(`${BASE}/desk/questions/${id}`, body);

  return { served, mockups, folder, list, ask, patch };
}

describe("[unit] mockup questions: drafts and answers", () => {
  const { mockups, ask, patch } = useQuestions();

  it("takes the AI's question as a draft the user agrees to, refuses an answer to a draft and lets only the team agree (fails when a draft can be answered, so it reached a customer, or the AI publishes its own)", async () => {
    const drafted = await createQuestion(
      DESK,
      { text: "Who signs a refund?", link: { flow: "sell" } },
      "ai",
      mockups(),
    );
    if (drafted.kind !== "saved") throw new Error(drafted.kind);
    const { id } = drafted.question;

    const answered = await patch(id, { answer: "Lucas" });
    const byAi = await updateQuestion(
      DESK,
      id,
      { status: "open" },
      "ai",
      mockups(),
    );
    const agreed = questionSchema.parse(
      (await patch(id, { status: "open" })).data,
    );

    expect(drafted.question).to.include({
      status: "draft",
      by: "ai",
      number: "1",
    });
    expect(answered.status).to.equal(409);
    expect(refusalSchema.parse(answered.data).message).to.equal(
      "$dms.refusals.mockup.question_draft_answer",
    );
    expect(byAi).to.deep.equal({ kind: "refused", reason: "team_only" });
    expect(agreed.status).to.equal("open");
  });

  it("lets the AI reword its draft and relink a question the user agreed to, never reword it (fails when the AI changes words the customer may have read)", async () => {
    const drafted = await createQuestion(
      DESK,
      { text: "Refunds?" },
      "ai",
      mockups(),
    );
    if (drafted.kind !== "saved") throw new Error(drafted.kind);
    const { id } = drafted.question;

    const reworded = await updateQuestion(
      DESK,
      id,
      { text: "Who signs a refund?" },
      "ai",
      mockups(),
    );
    await patch(id, { status: "open" });
    const relinked = await updateQuestion(
      DESK,
      id,
      { link: { page: "quotes" } },
      "ai",
      mockups(),
    );
    const rewordedAgain = await updateQuestion(
      DESK,
      id,
      { text: "Refunds" },
      "ai",
      mockups(),
    );
    const [kept] = (await listQuestions(DESK, mockups()))?.questions ?? [];

    expect(reworded).to.have.property("kind", "saved");
    expect(relinked).to.have.property("kind", "saved");
    expect(rewordedAgain).to.deep.equal({
      kind: "refused",
      reason: "team_only",
    });
    expect(kept).to.include({ text: "Who signs a refund?", status: "open" });
    expect(kept?.link).to.deep.equal({ page: "quotes" });
  });

  it("turns an answer the user writes down into To process, which the AI marks answered, and keeps what each answer answered when it is asked again (fails when an answer skips To process or loses its question)", async () => {
    const { id } = await ask({
      text: "Who signs a refund?",
      addressee: "Lucas",
    });
    const early = await updateQuestion(
      DESK,
      id,
      { status: "answered" },
      "ai",
      mockups(),
    );

    const answered = questionSchema.parse(
      (await patch(id, { answer: "The manager" })).data,
    );
    const done = await updateQuestion(
      DESK,
      id,
      { status: "answered" },
      "ai",
      mockups(),
    );
    const again = questionSchema.parse(
      (
        await patch(id, {
          status: "open",
          text: "Who signs a refund over 500 euros?",
        })
      ).data,
    );

    expect(early).to.deep.equal({ kind: "refused", reason: "status" });
    expect(answered.status).to.equal("to_process");
    expect(answered.answers).to.deep.equal([
      { text: "The manager", by: "team", question: "Who signs a refund?" },
    ]);
    expect(done.kind === "saved" && done.question.answeredAt).to.be.a("string");
    expect(again).to.include({
      status: "open",
      text: "Who signs a refund over 500 euros?",
    });
    expect(again.answeredAt).to.equal(undefined);
    expect(again.changedAt).to.be.a("string");
    expect(again.answers?.[0]?.question).to.equal("Who signs a refund?");
  });
});

describe("[unit] mockup questions: answers a customer brings back", () => {
  const { served, list, ask } = useQuestions();
  const bring = (...answers: unknown[]) =>
    served().owner.post(`${BASE}/desk/questions/answers`, { answers });

  it("adds each answer to the question it names by id, to process, once, keeps the one the customer wrote last whichever mail comes in last, and takes none on a draft (fails when an answer lands by number on another question, comes in twice, or an older mail wins)", async () => {
    const first = await ask({ text: "Who signs a refund?" });
    const second = await ask({ text: "Can a refund be cash?" });
    const draft = await createQuestion(
      DESK,
      { text: "Who pays the delivery?" },
      "ai",
      join(served().dir, "mockups"),
    );
    if (draft.kind !== "saved") throw new Error(draft.kind);
    const newer = {
      question: second.id,
      text: "Yes, up to 50 euros.",
      at: "2026-12-31T12:00:00.000Z",
    };
    const older = { ...newer, text: "No.", at: "2026-12-31T10:00:00.000Z" };

    const brought = await bring(newer, {
      question: draft.question.id,
      text: "The customer",
      at: "2026-12-31T12:00:00.000Z",
    });
    const again = await bring(newer, older);
    const firstMail = await bring({ ...older, question: first.id });
    const secondMail = await bring({ ...newer, question: first.id });
    const { questions } = await list();
    const byId = new Map(questions.map((entry) => [entry.id, entry]));

    expect(brought.data).to.deep.equal({
      answered: [second.id],
      unchanged: [],
      missing: [draft.question.id],
    });
    expect(again.data).to.deep.equal({
      answered: [],
      unchanged: [second.id, second.id],
      missing: [],
    });
    expect([firstMail.data, secondMail.data]).to.deep.equal([
      { answered: [first.id], unchanged: [], missing: [] },
      { answered: [first.id], unchanged: [], missing: [] },
    ]);
    expect(byId.get(first.id)?.answers).to.deep.equal([
      {
        text: "Yes, up to 50 euros.",
        by: "customer",
        question: "Who signs a refund?",
      },
    ]);
    expect(byId.get(second.id)).to.deep.include({ status: "to_process" });
    expect(byId.get(second.id)?.answers).to.deep.equal([
      {
        text: "Yes, up to 50 euros.",
        by: "customer",
        question: "Can a refund be cash?",
      },
    ]);
    expect(byId.get(draft.question.id)?.answers).to.equal(undefined);
  });
});

describe("[unit] mockup questions: merged branches, links and unreadable files", () => {
  const { mockups, folder, list, ask } = useQuestions();

  it("keeps both questions two branches added under one number once merged, the younger under the next number, which the next question added leaves as it is (fails when one is lost, two show one number, or the number shown moves)", async () => {
    await createQuestion(
      DESK,
      { text: "Who signs a refund?" },
      "team",
      mockups(),
      new Date("2026-12-31T09:00:00.000Z"),
    );
    const ours = await createQuestion(
      DESK,
      { text: "Can a refund be cash?" },
      "team",
      mockups(),
      new Date("2026-12-31T10:00:00.000Z"),
    );
    if (ours.kind !== "saved") throw new Error(ours.kind);
    const oursFile = join(folder(), `${ours.question.id}.json`);
    const oursText = await readFile(oursFile, "utf8");
    await rm(oursFile);
    const theirs = await createQuestion(
      DESK,
      { text: "Who pays the delivery?" },
      "team",
      mockups(),
      new Date("2026-12-31T11:00:00.000Z"),
    );
    if (theirs.kind !== "saved") throw new Error(theirs.kind);
    await writeFile(oursFile, oursText);

    const merged = await list();
    await createQuestion(
      DESK,
      { text: "Who answers the phone?" },
      "team",
      mockups(),
      new Date("2026-12-31T12:00:00.000Z"),
    );
    const after = await list();
    const stored = numberSchema.parse(
      JSON.parse(
        await readFile(join(folder(), `${theirs.question.id}.json`), "utf8"),
      ),
    );

    expect([ours.question.number, theirs.question.number]).to.deep.equal([
      "2",
      "2",
    ]);
    expect(
      merged.questions.map(({ text, number }) => [number, text]),
    ).to.deep.equal([
      ["1", "Who signs a refund?"],
      ["2", "Can a refund be cash?"],
      ["3", "Who pays the delivery?"],
    ]);
    expect(after.questions.map(({ number }) => number)).to.deep.equal([
      "1",
      "2",
      "3",
      "4",
    ]);
    expect(stored.number).to.equal("3");
  });

  it("keeps a question whose page or flow was renamed or removed, its link marked missing for the AI, and follows a new page title (fails when the question or its link is dropped)", async () => {
    await ask({ text: "Which quotes expire?", link: { page: "quotes" } });
    await ask({ text: "Who sells?", link: { flow: "sell" } });
    await ask({
      text: "Who edits the profile?",
      link: { page: "settings.user.profile" },
    });
    await ask({ text: "What does home show?", link: { page: "home" } });
    const renamed = {
      ...SPEC,
      pages: [
        { id: "home", title: "Dashboard", tree: [] },
        { id: "offers", title: "Quotes", tree: [] },
      ],
      flows: [],
    };
    await writeFile(
      join(mockups(), "desk", "spec.json"),
      JSON.stringify(renamed),
    );

    const read = await listQuestionsInSpec(DESK, mockups());

    expect(read?.questions.map(({ link }) => link)).to.deep.equal([
      { page: "quotes", missing: true },
      { flow: "sell", missing: true },
      { page: "settings.user.profile" },
      { page: "home" },
    ]);
  });

  it("reports a question file it cannot read, as one a newer DMS wrote, and never writes over it (fails when a question is silently dropped or overwritten)", async () => {
    await mkdir(folder(), { recursive: true });
    const newer = JSON.stringify({
      id: 1,
      number: "1",
      text: "Who signs?",
      status: "waiting",
      by: "team",
      createdAt: "2026-12-31T10:00:00.000Z",
    });
    await writeFile(join(folder(), "1.json"), newer);

    const created = await ask({ text: "Who pays?" });
    const read = await list();

    expect(read.unreadable).to.deep.equal(["1.json"]);
    expect(read.questions.map(({ text }) => text)).to.deep.equal(["Who pays?"]);
    expect(created.id).to.not.equal(1);
    expect(await readFile(join(folder(), "1.json"), "utf8")).to.equal(newer);
  });
});

describe("[unit] mockup questions: the numbers a customer saw", () => {
  const { folder, list, ask } = useQuestions();

  it("keeps the number a customer saw on a question sent under it, when a merged branch brings an older question under that number too, which takes the next free one (fails when a sent question shows another number than the one the customer answers by)", async () => {
    const stored = (
      at: string,
      number: string,
      text: string,
      sentAt?: string,
    ) => ({
      id: Date.parse(at),
      number,
      text,
      status: "open",
      by: "team",
      createdAt: at,
      ...(sentAt !== undefined && { sentAt }),
    });
    const files = [
      stored("2026-12-31T08:00:00.000Z", "1", "Who signs a refund?"),
      stored("2026-12-31T09:00:00.000Z", "2", "Can a refund be cash?"),
      stored(
        "2026-12-31T10:00:00.000Z",
        "2",
        "Who pays the delivery?",
        "2026-12-31T10:30:00.000Z",
      ),
    ];
    await mkdir(folder(), { recursive: true });
    for (const file of files) {
      await writeFile(join(folder(), `${file.id}.json`), JSON.stringify(file));
    }

    const merged = await list();
    await ask({ text: "Who answers the phone?" });
    const numberIn = async (id: number) =>
      numberSchema.parse(
        JSON.parse(await readFile(join(folder(), `${id}.json`), "utf8")),
      ).number;

    expect(
      merged.questions.map(({ text, number }) => [number, text]),
    ).to.deep.equal([
      ["1", "Who signs a refund?"],
      ["3", "Can a refund be cash?"],
      ["2", "Who pays the delivery?"],
    ]);
    expect([
      await numberIn(files[1].id),
      await numberIn(files[2].id),
    ]).to.deep.equal(["3", "2"]);
  });
});

describe("[unit] mockup questions: viewers", () => {
  const { served, mockups } = useQuestions();

  it("sends a watched mockup's viewers the questions once one is written, by the Studio or the AI (fails when the questions folder is not watched)", async () => {
    await createQuestion(DESK, { text: "Refunds?" }, "team", mockups());
    const events: MockupEvent[] = [];
    const unsubscribe = await served().engine.store.subscribe(DESK, (event) =>
      events.push(event),
    );
    await createQuestion(
      DESK,
      { text: "Who signs a refund?" },
      "ai",
      mockups(),
    );

    const sent = await eventually(() =>
      events.some(
        (event) =>
          event.event === "questions" &&
          event.data.questions.some(
            ({ text }) => text === "Who signs a refund?",
          ),
      ),
    );
    unsubscribe?.();

    expect(sent).to.equal(true);
  });
});
