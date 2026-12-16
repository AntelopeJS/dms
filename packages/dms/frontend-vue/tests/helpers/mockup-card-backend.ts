import { z } from "zod";
import type {
  MockupCardImages,
  MockupSummary,
} from "../../layers/dms-ui/app/entries/utils/mockup";
import type { FetchOptions } from "./fake-builder";
import { fakeDesign } from "./mockup-design-backend";
import { mockupPage, mockupState } from "./mockup-runtime";

/** The id of the first page of every mockup the fake holds. */
export const FIRST_PAGE = "home";

/** One mockup of the list, as `GET /api/mockup` sends it: a draft of one page. */
export interface CardRow {
  name: string;
  title: string;
  pages: number;
  openComments: number;
  updatedAt: string;
  captures: MockupCardImages;
  status: "draft";
  relatedPages: MockupSummary["relatedPages"];
}

export function cardRow(
  name: string,
  overrides: Partial<CardRow> = {},
): CardRow {
  return {
    name,
    title: name,
    pages: 1,
    openComments: 0,
    updatedAt: "2026-11-13T10:00:00.000Z",
    captures: {},
    status: "draft",
    relatedPages: [],
    ...overrides,
  };
}

const scheme = z.enum(["light", "dark"]);

/** What one `PUT` of an image sent. */
export interface CardUpload {
  name: string;
  query: FetchOptions["query"];
  body: FetchOptions["body"];
}

/** What one `DELETE` of an image sent. */
export interface CardDeletion {
  name: string;
  scheme: string | undefined;
}

/**
 * The mockups of a project as the Mockups page and the card redraws meet them:
 * the list, each mockup's state, its design, and the stored image of each
 * scheme, which a `PUT` makes current and a `DELETE` removes. It records what it
 * was asked, and refuses what a test says it refuses.
 */
export class FakeCardBackend {
  readonly rows: Map<string, CardRow>;
  /** The mockups whose state was read, in order, once per read. */
  readonly stateReads: string[] = [];
  readonly uploads: CardUpload[] = [];
  readonly deletions: CardDeletion[] = [];
  /** The mockups whose state the server cannot read. */
  readonly unreadable: ReadonlySet<string>;
  /** The mockups whose spec holds no page. */
  readonly withoutPage: ReadonlySet<string>;
  /** Whether the server refuses every image sent, as for a spec that changed meanwhile. */
  refusesUploads = false;
  private stored = 0;
  private readonly design = fakeDesign();

  constructor(
    rows: readonly CardRow[],
    broken: {
      unreadable?: readonly string[];
      withoutPage?: readonly string[];
    } = {},
  ) {
    this.rows = new Map(rows.map((row) => [row.name, structuredClone(row)]));
    this.unreadable = new Set(broken.unreadable);
    this.withoutPage = new Set(broken.withoutPage);
  }

  /** The list as the server answers it now, each row a copy. */
  list(): CardRow[] {
    return [...this.rows.values()].map((row) => structuredClone(row));
  }

  /** Changes a mockup's spec, as an edit does: the list says it changed. */
  edit(name: string, updatedAt: string): void {
    const row = this.rows.get(name);
    if (row) row.updatedAt = updatedAt;
  }

  /** Answers a request of the dashboard, as `$authFetch` does. */
  answer = async (url: string, init?: FetchOptions): Promise<object> => {
    const [path = ""] = url.split("?");
    const target = /^\/api\/mockup\/([^/]+)(\/capture)?$/.exec(path);
    const name = decodeURIComponent(target?.[1] ?? "");
    if (target?.[2]) return this.image(name, init);
    if (target) return this.state(name);
    if (path.startsWith("/api/mockup-design")) {
      return this.design.answer(url, init);
    }
    return { pages: [] };
  };

  private image(name: string, init: FetchOptions | undefined) {
    if (init?.method === "PUT") return this.upload(name, init);
    this.deletions.push({ name, scheme: init?.query?.scheme });
    const row = this.rows.get(name);
    if (row) row.captures = {};
    return { deleted: true };
  }

  private upload(name: string, init: FetchOptions) {
    this.uploads.push({ name, query: init.query, body: init.body });
    if (this.refusesUploads) throw new Error("capture_stale");
    this.stored += 1;
    const capturedAt = `2026-11-14T10:00:${String(this.stored).padStart(2, "0")}.000Z`;
    const row = this.rows.get(name);
    if (row) {
      row.captures = {
        ...row.captures,
        [scheme.parse(init.query?.scheme)]: {
          capturedAt,
          isCurrent: true,
          locale: init.query?.locale,
        },
      };
    }
    return { capturedAt };
  }

  private state(name: string) {
    this.stateReads.push(name);
    if (this.unreadable.has(name)) throw new Error("not found");
    return mockupState({
      name,
      firstPageDrawing: `drawing-${name}`,
      pages: this.withoutPage.has(name)
        ? []
        : [mockupPage({ id: FIRST_PAGE, title: "Home", options: {} })],
    });
  }
}
