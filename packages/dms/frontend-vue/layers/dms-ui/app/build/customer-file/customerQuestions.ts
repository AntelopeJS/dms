import type { MockupQuestion } from "../utils/mockupQuestions";
import type { CustomerQuestion } from "./customerFile";

/** The ids of the pages and the flows of a file, or of its mockup. */
interface Targets {
  pages: ReadonlySet<string>;
  flows: ReadonlySet<string>;
}

const isIn = (
  link: NonNullable<MockupQuestion["link"]>,
  { pages, flows }: Targets,
) => ("page" in link ? pages.has(link.page) : flows.has(link.flow));

/**
 * The questions a customer file holds: every one the team agreed to, never a
 * draft, with its last answer once one came. A question about a page or a flow
 * the file left out, as one of another space, stays out; one about a page or a
 * flow the mockup no longer has goes without its link.
 */
export function customerQuestions(
  questions: readonly MockupQuestion[],
  file: Targets,
  mockup: Targets,
): CustomerQuestion[] {
  return questions.flatMap((question): CustomerQuestion[] => {
    if (question.status === "draft") return [];
    const { link } = question;
    const isInFile = link !== undefined && isIn(link, file);
    if (link && !isInFile && isIn(link, mockup)) return [];
    const answer = question.answers?.at(-1)?.text;
    return [
      {
        id: question.id,
        number: question.number,
        text: question.text,
        ...(question.detail && { detail: question.detail }),
        ...(question.addressee && { addressee: question.addressee }),
        ...(isInFile && link && { link }),
        status: question.status,
        ...(question.status !== "open" && answer !== undefined && { answer }),
      },
    ];
  });
}
