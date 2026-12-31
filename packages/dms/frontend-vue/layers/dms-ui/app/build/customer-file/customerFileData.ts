import type { MockupPageState } from "../utils/mockup";
import { overviewArrows } from "../utils/mockupOverviewArrows";
import {
  layoutOverview,
  type OverviewContent,
  type OverviewSectionTitle,
} from "../utils/mockupOverviewSections";
import { pageExits } from "../utils/mockupPageExits";
import { statePageId } from "../utils/mockupPageStates";
import type {
  CustomerDiagram,
  CustomerFileData,
  CustomerPage,
  CustomerPicture,
} from "./customerFile";

/** What a file is made of: the mockup as the Overview lays it out, the pictures of its pages, and the exporter's words. */
export interface CustomerFileSource extends Pick<
  CustomerFileData,
  | "id"
  | "mockup"
  | "title"
  | "locale"
  | "replyTo"
  | "exportedOn"
  | "texts"
  | "conversations"
> {
  content: Pick<OverviewContent, "pages" | "categories" | "modules">;
  pictures: ReadonlyMap<string, CustomerPicture>;
  /** The title of a section, in the exporter's language. */
  sectionText: (title: OverviewSectionTitle) => string;
  /** Reads a button's label in the exporter's language. */
  localize: (label: string) => string;
}

/**
 * What the file for a customer holds. Everything in it is named here, so
 * nothing else of the mockup leaves the Studio with it: no block, no fixture,
 * no build status and no comment of the team. The conversations hold the
 * customer's own comments, their answers and the replies already sent.
 */
export function customerFileData(source: CustomerFileSource): CustomerFileData {
  const { pictures, sectionText, localize } = source;
  const drawn: readonly MockupPageState[] = source.content.pages.filter(
    (page) => !page.generated,
  );
  const exits = new Map(drawn.map((page) => [page.id, pageExits(page)]));
  const { frames, labels } = layoutOverview({
    ...source.content,
    pages: drawn,
    heightOf: (page) => pictures.get(page)?.height,
  });
  const diagram: CustomerDiagram = {
    frames: frames.map(({ id, rect }) => ({ id, rect })),
    sections: labels.map(({ label, x, y, width }) => ({
      text: sectionText(label),
      x,
      y,
      width,
    })),
    arrows: overviewArrows(frames, drawn, { exits, localize }).map(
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
  const sections = new Map(
    labels.flatMap(({ label, pages }) =>
      pages.map((page) => [page, sectionText(label)] as const),
    ),
  );
  return {
    id: source.id,
    mockup: source.mockup,
    title: source.title,
    locale: source.locale,
    replyTo: source.replyTo,
    exportedOn: source.exportedOn,
    texts: source.texts,
    conversations: source.conversations,
    pages: drawn.map(({ id, title, states = [] }) => {
      const section = sections.get(id);
      const shown = (
        page: Pick<CustomerPage, "id" | "title" | "stateOf">,
      ): CustomerPage => {
        const picture = pictures.get(page.id);
        return {
          ...page,
          ...(section !== undefined && { section }),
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
    diagram,
  };
}
