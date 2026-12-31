import type { MockupPageState, MockupSpace } from "../utils/mockup";
import { overviewArrows } from "../utils/mockupOverviewArrows";
import {
  layoutOverview,
  type OverviewContent,
  type OverviewSectionTitle,
} from "../utils/mockupOverviewSections";
import {
  flowsInSpace,
  type MockupFlow,
  stepPictureId,
} from "../utils/mockupFlows";
import { pageExits } from "../utils/mockupPageExits";
import { statePageId } from "../utils/mockupPageStates";
import type { MockupQuestion } from "../utils/mockupQuestions";
import type {
  CustomerDiagram,
  CustomerFileData,
  CustomerFlow,
  CustomerPage,
  CustomerPicture,
} from "./customerFile";
import { customerQuestions } from "./customerQuestions";

/** What a file is made of: the mockup as the Overview lays it out, the pictures of its pages, and the exporter's words. */
export interface CustomerFileSource extends Pick<
  CustomerFileData,
  | "id"
  | "mockup"
  | "title"
  | "locale"
  | "replyTo"
  | "exportedOn"
  | "version"
  | "texts"
  | "conversations"
  | "versions"
> {
  content: Pick<OverviewContent, "pages" | "categories" | "modules">;
  /** The pages the drawing drew, by id: a file of one space holds its pages and those its flows step on. */
  drawn: ReadonlySet<string>;
  flows: readonly MockupFlow[];
  spaces: readonly MockupSpace[];
  /** The space the file was exported for; every page without one. */
  space?: string;
  /** Every question of the mockup, drafts too: the file keeps those it may hold. */
  questions: readonly MockupQuestion[];
  pictures: ReadonlyMap<string, CustomerPicture>;
  /** The title of a section, in the exporter's language. */
  sectionText: (title: OverviewSectionTitle) => string;
  /** Reads a button's label in the exporter's language. */
  localize: (label: string) => string;
}

/** `pages` laid out as the Overview lays them out, with the arrows between them. */
function diagramOf(
  source: CustomerFileSource,
  pages: readonly MockupPageState[],
): CustomerDiagram {
  const { pictures, sectionText, localize } = source;
  const exits = new Map(pages.map((page) => [page.id, pageExits(page)]));
  const { frames, labels } = layoutOverview({
    ...source.content,
    pages,
    heightOf: (page) => pictures.get(page)?.height,
  });
  return {
    frames: frames.map(({ id, rect }) => ({ id, rect })),
    sections: labels.map(({ label, x, y, width }) => ({
      text: sectionText(label),
      x,
      y,
      width,
    })),
    arrows: overviewArrows(frames, pages, { exits, localize }).map(
      ({ from, to, kind, isTwoWay, points, label }) => ({
        from,
        to,
        kind,
        isTwoWay,
        points: [...points],
        ...(label && { label: { text: label.text, at: label.at } }),
      }),
    ),
  };
}

/** The flows of the file, each step by the picture it shows, and the spaces each shows in when the file has several. */
function flowsOf(
  source: CustomerFileSource,
  spaces: readonly MockupSpace[],
): CustomerFlow[] {
  const spaceOf = new Map(
    source.content.pages.map((page) => [page.id, page.space]),
  );
  const kept = new Set(flowsInSpace(source.flows, spaceOf, source.space));
  const shownIn = new Map(
    spaces.map(({ id }) => [
      id,
      new Set(flowsInSpace(source.flows, spaceOf, id)),
    ]),
  );
  const steps = (list: MockupFlow["steps"]) =>
    list.map((step) => ({ page: stepPictureId(step), text: step.text }));
  return source.flows
    .filter((flow) => kept.has(flow))
    .map((flow) => ({
      id: flow.id,
      role: flow.role,
      chapter: flow.chapter,
      title: flow.title,
      ...(flow.description && { description: flow.description }),
      ...(flow.rules?.length && { rules: flow.rules }),
      steps: steps(flow.steps),
      ...(flow.branches?.length && {
        branches: flow.branches.map(({ after, when, steps: taken }) => ({
          after,
          when,
          steps: steps(taken),
        })),
      }),
      ...(spaces.length > 0 && {
        spaces: spaces.flatMap(({ id }) =>
          shownIn.get(id)?.has(flow) ? [id] : [],
        ),
      }),
    }));
}

/**
 * What the file for a customer holds. Everything in it is named here, so
 * nothing else of the mockup leaves the Studio with it: no block, no fixture,
 * no database, no design system, no build status, no comment of the team and
 * no draft. It holds the flows, every page the drawing drew with its
 * pictures, the questions, the versions sent before, and the conversations on
 * the customer's own comments with the replies sent. All pages lists the
 * pages of the space the file was exported for, or every page, with a
 * diagram per space when the mockup has several.
 */
export function customerFileData(source: CustomerFileSource): CustomerFileData {
  const { pictures, drawn } = source;
  const pages: readonly MockupPageState[] = source.content.pages.filter(
    (page) => !page.generated && drawn.has(page.id),
  );
  const listed = pages.filter(
    (page) => source.space === undefined || page.space === source.space,
  );
  const held = source.spaces.filter(({ id }) =>
    pages.some((page) => page.space === id),
  );
  const spaces = source.space === undefined && held.length > 1 ? held : [];
  const { labels } = layoutOverview({
    ...source.content,
    pages,
    heightOf: (page) => pictures.get(page)?.height,
  });
  const flows = flowsOf(source, spaces);
  const sections = new Map(
    labels.flatMap(({ label, pages: inSection }) =>
      inSection.map((page) => [page, source.sectionText(label)] as const),
    ),
  );
  return {
    id: source.id,
    mockup: source.mockup,
    title: source.title,
    locale: source.locale,
    replyTo: source.replyTo,
    exportedOn: source.exportedOn,
    ...(source.version !== undefined && { version: source.version }),
    ...(source.space !== undefined && {
      space: {
        id: source.space,
        title:
          source.spaces.find(({ id }) => id === source.space)?.title ??
          source.space,
      },
    }),
    texts: source.texts,
    conversations: source.conversations,
    versions: source.versions,
    pages: pages.map(({ id, title, space, states = [] }) => {
      const section = sections.get(id);
      const shown = (
        page: Pick<CustomerPage, "id" | "title" | "stateOf">,
      ): CustomerPage => {
        const picture = pictures.get(page.id);
        return {
          ...page,
          ...(section !== undefined && { section }),
          ...(spaces.length > 0 && space !== undefined && { space }),
          ...(picture && { picture }),
        };
      };
      return {
        ...shown({ id, title }),
        ...(states.length > 0 && {
          states: states.map((state) =>
            shown({
              id: statePageId(id, state.name),
              title: state.title,
              stateOf: title,
            }),
          ),
        }),
      };
    }),
    diagram: diagramOf(source, listed),
    spaces: spaces.map(({ id, title }) => ({
      id,
      title,
      diagram: diagramOf(
        source,
        pages.filter((page) => page.space === id),
      ),
    })),
    flows,
    questions: customerQuestions(
      source.questions,
      {
        pages: new Set(pages.map(({ id }) => id)),
        flows: new Set(flows.map(({ id }) => id)),
      },
      {
        pages: new Set(source.content.pages.map(({ id }) => id)),
        flows: new Set(source.flows.map(({ id }) => id)),
      },
    ),
  };
}
