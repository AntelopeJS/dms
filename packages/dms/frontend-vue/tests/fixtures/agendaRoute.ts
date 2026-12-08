import { isFunction } from "../../layers/dms-core/app/utils/type-check";
import { isJsonValue } from "../../layers/dms-ui/app/entries/utils/json";
import type { ApiAnswer } from "../helpers/api-data-runtime";
import type {
  AgendaData,
  AgendaProposal,
} from "../../layers/dms-ui/app/types/full-agenda.generated";
import type {
  AgendaChange,
  AgendaSaveRequest,
  AgendaSaveResponse,
} from "../../layers/dms-ui/app/types/full-agenda-save.generated";

export const FETCH_URL = "/api/agenda";
export const SAVE_URL = "/api/agenda/save";
export const PROPOSE_URL = "/api/agenda/proposal";
export const GUESTS_URL = "/api/agenda/guests";
export const ACTION_URL = "/api/agenda/check-in";

/** A read of the block and its query. */
export interface RecordedRead {
  url: string;
  query: Record<string, string>;
}

type ReadAnswer = AgendaData | ((query: Record<string, string>) => AgendaData);

type SaveAnswer =
  | AgendaSaveResponse
  | Promise<AgendaSaveResponse>
  | ((request: AgendaSaveRequest) => AgendaSaveResponse);

type RelationParams = Record<string, string | number | string[]>;

interface FetchOptions {
  method?: string;
  query?: Record<string, string>;
  /** What the relation reads send: `ids` is a list. */
  params?: RelationParams;
  body?: AgendaSaveRequest;
}

function wire(
  answer: AgendaData | AgendaSaveResponse | AgendaProposal,
): ApiAnswer {
  const copy: unknown = JSON.parse(JSON.stringify(answer));
  if (!isJsonValue(copy)) throw new Error("The answer is not JSON.");
  return copy;
}

/** A proposal the route answers, or the failure it answers instead. */
type ProposalAnswer =
  AgendaProposal | { failure: string | undefined } | { body: ApiAnswer };

/** What a failed request looks like to the block: the status, and the sentence the route wrote when it wrote one. */
function failureOf(message?: string): Error {
  const status = message === undefined ? 500 : 404;
  return Object.assign(new Error("The request failed."), {
    statusCode: status,
    response: new Response(null, { status }),
    ...(message !== undefined && { data: { text: message } }),
  });
}

export class AgendaRoute {
  readonly reads: RecordedRead[] = [];
  readonly posts: AgendaSaveRequest[] = [];
  /** The calls of an event action's route. */
  readonly actionCalls: Array<{ url: string; method: string }> = [];
  /** The reads of the proposal route. */
  readonly proposalReads: RecordedRead[] = [];
  private readonly answers: SaveAnswer[] = [];
  private readonly proposals: ProposalAnswer[] = [];

  constructor(public data: ReadAnswer) {}

  /** The next POST is answered with this; a POST without one is answered `{}`. */
  willAnswer(answer: SaveAnswer): void {
    this.answers.push(answer);
  }

  /** The next read of the proposal route is answered with this. */
  willPropose(answer: AgendaProposal): void {
    this.proposals.push(answer);
  }

  /** The next read of the proposal route is answered with this body as it is, one the contract does not allow included. */
  willProposeBody(body: ApiAnswer): void {
    this.proposals.push({ body });
  }

  /**
   * The next read of the proposal route fails: a 404 carrying `message` when
   * the route has one to give, else a 500 with none.
   */
  willFailPropose(message?: string): void {
    this.proposals.push({ failure: message });
  }

  readonly fetch = async (
    url: string,
    options: FetchOptions = {},
  ): Promise<ApiAnswer> => {
    if (options.method === "POST" && url.startsWith(SAVE_URL)) {
      const request = options.body ?? {
        changes: [],
        from: "",
        to: "",
        view: "",
      };
      this.posts.push(request);
      const answer = this.answers.shift() ?? {};
      return wire(await (isFunction(answer) ? answer(request) : answer));
    }
    if (url.startsWith(GUESTS_URL)) return this.answerGuests(options.params);
    if (url.startsWith(ACTION_URL)) {
      this.actionCalls.push({ url, method: options.method ?? "GET" });
      return {};
    }
    const query = options.query ?? {};
    if (url.startsWith(PROPOSE_URL)) return this.answerProposal(url, query);
    this.reads.push({ url, query: { ...query } });
    return wire(isFunction(this.data) ? this.data(query) : this.data);
  };

  /** The reads of the relation route, with what each asked. */
  readonly guestReads: RelationParams[] = [];

  /**
   * The guests the relation route knows, as the rows it answers: `?ids=`
   * names the rows by the key `idKey` (`value` by default), and `?search=`
   * keeps the rows that hold the text.
   */
  guests: Array<Record<string, string>> = [];

  private answerGuests(params: RelationParams = {}): ApiAnswer {
    this.guestReads.push({ ...params });
    const { ids, search, idKey } = params;
    const results = this.guests.filter((guest) =>
      Array.isArray(ids)
        ? ids.includes(guest[String(idKey ?? "value")] ?? "")
        : Object.values(guest).some((text) =>
            text.toLowerCase().includes(String(search ?? "").toLowerCase()),
          ),
    );
    return { results, total: results.length };
  }

  private answerProposal(
    url: string,
    query: Record<string, string>,
  ): ApiAnswer {
    this.proposalReads.push({ url, query: { ...query } });
    const answer = this.proposals.shift();
    if (!answer) throw new Error("The agenda read a proposal nobody planned.");
    if ("failure" in answer) throw failureOf(answer.failure);
    if ("body" in answer) return answer.body;
    return wire(answer);
  }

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
