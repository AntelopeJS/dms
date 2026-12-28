import { InterfaceFunction } from "@antelopejs/interface-core";
import type { ColumnDisplay, TabsChoice } from "./mapping";
import type { ResourceRef } from "./resources";
import type { OpResult } from "./results";

/** Whether a proposed choice follows from the catalog alone, or is a judgement to check. */
export type ProposedKind = "fact" | "default";

/** A choice the analysis made, with the rule that made it. */
export interface Proposed<T> {
  value: T;
  /**
   * The rule's id, e.g. `R6`, `L1`, `F5`; `mapped` in what `GetMapping` reads.
   *
   * Relations. The first that applies decides, in the order R1, R4, R3, R2,
   * then R5 to R9:
   * - R1: the catalog says it cannot be mapped. Excluded.
   * - R4: a framework's or a migration tool's table. Excluded.
   * - R3: no rows. Excluded.
   * - R2: no key. Stats only, no page.
   * - R5: keyed by its two references, with one other column at most. Stats
   *   only.
   * - R6: a column can name its rows. A TableView.
   * - R7: no such column, but another relation refers to it. A TableView
   *   labelled by its key.
   * - R8: neither, but it has a time axis. Stats only.
   * - R9: anything else. A `purpose` question.
   *
   * The rest:
   * - L1: the label column. L2: a title, from a short comment, else the name.
   * - F1: no field type reads the column. F2: it is named like a secret. Both
   *   leave it out.
   * - F3: the first declaration the column accepts.
   * - F4: a relation column from a declared foreign key. F5: one whose values
   *   are all found in the other relation's key.
   * - FL: listable, filterable, sortable and searchable.
   * - D1: a badge, for text with 2 to 10 values that cover every row that has
   *   one. D2: a price, for a number column whose name ends in `total`,
   *   `amount`, `price`, `cost`, `revenue` or `subtotal`. Its currency is the
   *   one ISO 4217 code of the column's comment, else the code a sibling
   *   currency column holds in every row. D3: a relation column's label, from
   *   the title of the relation it points at.
   * - T1: the column the tabs come from. Of the filterable badge columns with 2
   *   to 6 values, the first named like `status`, `state`, `stage` or `type`,
   *   else the one with the fewest values.
   * - W1: read-only.
   */
  rule: string;
  /** `default` marks the choices a person should check. */
  kind: ProposedKind;
}

/** A declaration the analysis chose, and why it does not round-trip when it does not. */
export interface ProposedDeclaration extends Proposed<string> {
  /** What reading and writing back loses; absent when it loses nothing. */
  lossy?: string;
}

/** A relation column the analysis chose; `implied` when the database declares no foreign key. */
export interface ProposedRelationColumn extends Proposed<string> {
  /**
   * `true` when only the data says so: every value of the column is found in
   * the other relation's key.
   */
  implied: boolean;
}

/** The ends of a number, date or enum column. Dates are ISO strings. */
export interface ProposedRange {
  min: number | string;
  max: number | string;
}

/** A category of a column with few distinct values, with its rows. */
export interface ProposedCategory {
  value: string | number | boolean;
  /** How many of the profiled rows hold the value. */
  rows: number;
}

/**
 * What the column's profile measured, for the person deciding: aggregates, never a row. A measure
 * that timed out, failed or does not suit the column is absent.
 */
export interface ProposedColumnProfile {
  /**
   * What the column looks like: `enum-like`, `identifier-like`,
   * `label-candidate`, `time-axis` or `measure`.
   */
  traits: string[];
  /** Rows without a value, out of `ProposedResource.profiledRows`. */
  nulls?: number;
  /** A lower bound when the profile sampled the relation. */
  distinct?: number;
  range?: ProposedRange;
  /** The values with their rows; the ones too rare to report are left out. */
  categories?: ProposedCategory[];
}

/** One column of a proposed relation, each aspect with its rule. */
export interface ProposedField {
  /** The column's name in the database. */
  column: string;
  /** The column's native type. */
  native: string;
  /** Every declaration the column accepts, the proposed one among them. */
  accepts: string[];
  /** The first of `accepts`; `string` for a relation column. */
  declared: ProposedDeclaration;
  /**
   * The column's title: its comment when that is short, else its name in plain
   * words. A relation column without such a comment takes the title of the
   * relation it points at, in the singular.
   */
  label: Proposed<string>;
  /**
   * Whether lists show it: the label, enum-like, relation, boolean, date and
   * number columns, and text of 80 characters at most on average.
   */
  listable: Proposed<boolean>;
  /** True for enum-like, relation, boolean and date columns. */
  filterable: Proposed<boolean>;
  /** True for the label, dates and numbers. */
  sortable: Proposed<boolean>;
  /** True for the label and for text that looks like an identifier. */
  searchable: Proposed<boolean>;
  /** How the column is drawn (D1, D2); absent when it is plain. */
  display?: Proposed<ColumnDisplay>;
  /** `"schema.name"` of the relation this column refers to, when it becomes a relation column. */
  relation?: ProposedRelationColumn;
  /** Absent from what `GetMapping` reads, which profiles only the items of the badges. */
  profile?: ProposedColumnProfile;
}

/** A column the analysis leaves out, and why. */
export interface ProposedLeftOut {
  column: string;
  /** A sentence for the person deciding, such as `named like a secret`. */
  reason: string;
  /** `F1` or `F2`, as {@link Proposed} lists them. */
  rule: string;
}

/**
 * What the analysis's connection may write to a relation: the rights of the database account, not
 * the access the project gives the connection.
 */
export interface ProposedWrites {
  insert: boolean;
  update: boolean;
  delete: boolean;
}

/** One relation the analysis proposes to map, in the shape `MapResources` takes. */
export interface ProposedResource {
  /** `"schema.name"`. */
  relation: string;
  /** Whether it gets a page; without one it only feeds stats. */
  tableView: Proposed<boolean>;
  /**
   * Always `false` in a proposal (W1). From `GetMapping`, `true` when its
   * controller serves every route.
   */
  writable: Proposed<boolean>;
  /** The column relation columns pointing here show; null when no column is one. */
  label: Proposed<string | null>;
  /**
   * The table's comment when that is short, else its name in plain words. From
   * `GetMapping`, the title of its page.
   */
  title: Proposed<string>;
  /** The tabs of its TableView (T1); absent when no column suits them. */
  tabs?: Proposed<TabsChoice>;
  fields: ProposedField[];
  /** Always empty from `GetMapping`. */
  leftOut: ProposedLeftOut[];
  writes: ProposedWrites;
  /** Its rows, counted by the profile or estimated; absent when neither is known. */
  rows?: number;
  /**
   * The rows its column profiles were measured on: the sample's, when the profile sampled the
   * relation, else its rows. A column's `nulls` is out of these.
   */
  profiledRows?: number;
}

/** A relation the analysis does not propose, and why. */
export interface ProposedExclusion {
  /** `"schema.name"`. */
  relation: string;
  /** A sentence for the person deciding, such as `it has no rows`. */
  reason: string;
  /** `R1`, `R3` or `R4`, as {@link Proposed} lists them. */
  rule: string;
}

/**
 * The kinds of question the rules leave open. A `field-type` item asks which declaration reads a
 * column whose values have several native types, none covering enough of them: unanswered, the
 * column is left out.
 */
export type OpenItemKind =
  | "schemas"
  | "purpose"
  | "label"
  | "reference"
  | "field-type";

/** One answer an open item offers. */
export interface OpenItemOption {
  /**
   * By the item's kind:
   * - `schemas`: a schema's name, for `AnalyseDatabaseInput.schemas`.
   * - `purpose`: `tableView`, `statsOnly` or `excluded`.
   * - `label`: a column's name.
   * - `reference`: the `"schema.name"` the column refers to, or `null` for a
   *   plain column.
   * - `field-type`: a declaration, or `null` to leave the column out.
   */
  value: unknown;
  /** The answer in words, for the person deciding. */
  title: string;
}

/** A question the rules could not decide, with its options. */
export interface OpenItem {
  /** Stable across runs, e.g. `label:erp.customers`. */
  id: string;
  kind: OpenItemKind;
  /** `"schema.name"`; absent for `schemas`. */
  relation?: string;
  /** Set for `reference` and `field-type` only. */
  column?: string;
  /** A sentence for the person deciding. */
  question: string;
  options: OpenItemOption[];
  /**
   * What the proposal holds meanwhile: the label column of a `label` item,
   * `null` for every other kind.
   */
  proposed: unknown;
  /** For a `purpose` item, the relation as it would be mapped should the answer be to map it. */
  resource?: ProposedResource;
  /**
   * For a `purpose` item, the questions its `resource` leaves open, to answer should the answer be
   * to map it. Absent when it leaves none.
   */
  open?: OpenItem[];
}

/** The connected database, as the analysis's connection sees it. */
export interface ProposalDatabase {
  /** The engine's name and version, such as `postgresql 17.5`. */
  engine: string;
  /** The account the connection logs in with. */
  role: string;
  /**
   * How many of the proposed relations the account may write. Relations the
   * proposal excludes or leaves open do not count.
   */
  writes: "none" | "some" | "all";
}

/**
 * A mapping of a connection's relations into a module, proposed from the catalog by fixed rules.
 * Every choice names its rule. It writes nothing: settling it and sending it to `MapResources` is
 * the caller's.
 */
export interface MappingProposal {
  /** The id of the builder's catalog connection. */
  connection: string;
  module: string;
  database: ProposalDatabase;
  resources: ProposedResource[];
  excluded: ProposedExclusion[];
  /** The questions to answer before mapping; empty when the rules decided all. */
  open: OpenItem[];
  /**
   * The relations read (`"schema.name"`, sorted) that the module maps already, which the proposal
   * leaves out. A proposal with no resource and no open item but some mapped relations means every
   * table is mapped already, not that the account reads none.
   */
  mapped: string[];
}

/** Which connection to analyse, for which module, optionally limited to some schemas. */
export interface AnalyseDatabaseInput {
  /** The id of the builder's catalog connection. */
  connection: string;
  /**
   * The module the mapping is for; relations mapped or excluded there are not proposed again.
   * A local module, not the project's own.
   */
  module: string;
  /**
   * Every schema when absent. Then, with more than 200 relations left to map,
   * the analysis reads none and its proposal holds one `schemas` question: run
   * it again with the schemas picked.
   */
  schemas?: string[];
}

/** How far an analysis has come. */
export interface AnalysisProgress {
  /** Relations the module has neither mapped nor excluded. */
  relations: number;
  /**
   * Relations whose columns were read. The ones the module maps already count
   * too, so it can exceed `relations`.
   */
  described: number;
  /** Relations to profile; 0 until every relation is described. */
  toProfile: number;
  /** Relations profiled, the ones whose earlier profile is reused included. */
  profiled: number;
  /** Measures that did not finish in their time. */
  timeouts: number;
}

/** `done` comes with a `proposal`, `failed` with an `error`. */
export type AnalysisStatus = "running" | "done" | "failed";

/** An analysis job: its progress, then its proposal or its failure. */
export interface AnalysisState {
  /** What `GetAnalysis` takes to read this job again. */
  id: string;
  /** The id of the builder's catalog connection. */
  connection: string;
  status: AnalysisStatus;
  progress: AnalysisProgress;
  /** Set once `status` is `done`. */
  proposal?: MappingProposal;
  /** The failure's message, set once `status` is `failed`. */
  error?: string;
}

/**
 * Starts an analysis of a connection's database, and answers its job at once. Profiling is
 * slow, so the proposal comes later through `GetAnalysis`. One job runs per connection; starting
 * another while one runs answers the running one. A new job reads the catalog again and reuses
 * the measures kept on disk, across restarts, while the module's mapping, the schemas and the
 * catalog are unchanged. A measure that timed out or failed is taken again.
 *
 * Refused with `invalid_config` for a connection the builder does not have, for a module the
 * project does not have, and for the project's own module.
 */
export const AnalyseDatabase =
  InterfaceFunction<
    (input: AnalyseDatabaseInput) => Promise<OpResult<AnalysisState>>
  >();

/**
 * An analysis job's progress, then its proposal. A finished job is kept until the next one on
 * its connection, or a restart. An id with no job is `not_found`.
 */
export const GetAnalysis =
  InterfaceFunction<(id: string) => Promise<OpResult<AnalysisState>>>();

/**
 * The latest analysis of a connection: the running one, or else the last to finish. `not_found`
 * when none ran since the start.
 *
 * Owner path only: no MCP tool exposes it, so only an owner-authenticated entry calls it.
 */
export const GetLatestAnalysis =
  InterfaceFunction<(connection: string) => Promise<OpResult<AnalysisState>>>();

/**
 * A relation a module maps, read back from its code as its current choices, in a proposal's shape:
 * every choice cites the rule `mapped`.
 */
export interface MappedRelation {
  /** The name queries and the resource operations use for the relation. */
  ref: ResourceRef;
  resource: ProposedResource;
  /** The columns the module declares; the rest of `resource.fields` are the catalog's others. */
  included: string[];
}

/**
 * The relations a module maps for a connection, as their current choices, to change and map again.
 * A relation the database no longer shows gets a `relation_missing` warning.
 * `invalid_config` for a connection the builder does not have.
 */
export const GetMapping =
  InterfaceFunction<
    (connection: string, module: string) => Promise<OpResult<MappedRelation[]>>
  >();
