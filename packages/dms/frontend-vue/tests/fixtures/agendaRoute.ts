/**
 * The route behind an agenda: it answers the block's `fetchUrl` with
 * `AgendaData`, records each read with its query, and records each POST to
 * the `saveUrl` before it answers it (`{}` unless the test queued an answer).
 *
 * @packageDocumentation
 */
import { isFunction } from "../../layers/dms-core/app/utils/type-check";
import type { ApiAnswer } from "../helpers/api-data-runtime";
import type { AgendaData } from "../../layers/dms-ui/app/types/full-agenda.generated";
import type {
  AgendaChange,
  AgendaSaveRequest,
  AgendaSaveResponse,
} from "../../layers/dms-ui/app/types/full-agenda-save.generated";

export const FETCH_URL = "/api/agenda";
export const SAVE_URL = "/api/agenda/save";

/** A read of the block and its query. */
export interface RecordedRead {
  url: string;
  query: Record<string, string>;
}

/** What the route answers a read with: the data, or a function of the query. */
type ReadAnswer = AgendaData | ((query: Record<string, string>) => AgendaData);

/** What the route answers a POST with: a response, a promise of one, or a function of the request. */
type SaveAnswer =
  | AgendaSaveResponse
  | Promise<AgendaSaveResponse>
  | ((request: AgendaSaveRequest) => AgendaSaveResponse);

/** What `$authFetch` is called with. */
interface FetchOptions {
  method?: string;
  query?: Record<string, string>;
  body?: AgendaSaveRequest;
}

/** The deep copy of a JSON answer, as the network hands it over. */
const wire = (answer: AgendaData | AgendaSaveResponse): ApiAnswer =>
  JSON.parse(JSON.stringify(answer));

export class AgendaRoute {
  readonly reads: RecordedRead[] = [];
  readonly posts: AgendaSaveRequest[] = [];
  private readonly answers: SaveAnswer[] = [];

  constructor(public data: ReadAnswer) {}

  /** The next POST is answered with this; a POST without one is answered `{}`. */
  willAnswer(answer: SaveAnswer): void {
    this.answers.push(answer);
  }

  readonly fetch = async (
    url: string,
    options: FetchOptions = {},
  ): Promise<ApiAnswer> => {
    if (options.method === "POST" && url.startsWith(SAVE_URL)) {
      const request: AgendaSaveRequest = JSON.parse(
        JSON.stringify(options.body ?? { changes: [] }),
      );
      this.posts.push(request);
      const answer = this.answers.shift() ?? {};
      return wire(await (isFunction(answer) ? answer(request) : answer));
    }
    const query = options.query ?? {};
    this.reads.push({ url, query: { ...query } });
    return wire(isFunction(this.data) ? this.data(query) : this.data);
  };

  /** The last read of the route. */
  get lastRead(): RecordedRead {
    const read = this.reads.at(-1);
    if (!read) throw new Error("The agenda made no read.");
    return read;
  }

  /** The last POST of the route. */
  get lastPost(): AgendaSaveRequest {
    const post = this.posts.at(-1);
    if (!post) throw new Error("The agenda posted nothing.");
    return post;
  }
}

/** The one change of a POST, which the test expects to hold exactly one. */
export function onlyChange(request: AgendaSaveRequest): AgendaChange {
  const [change, ...others] = request.changes;
  if (!change || others.length > 0)
    throw new Error("The post does not hold exactly one change.");
  return change;
}
