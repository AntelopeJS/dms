import { InterfaceFunction } from "@antelopejs/interface-core";
import type { CategoryRef, PageRef } from "./addressing";
import type { CellDisplay, ColumnPresentation, ResourceRef } from "./resources";
import type { OpResult } from "./results";
import type { TableViewSettings } from "./table-view";

/** The semantic tones of the dashboard, which a status pill and a tab are drawn in. */
export type DisplayTone =
  | "neutral"
  | "primary"
  | "secondary"
  | "success"
  | "warning"
  | "error"
  | "info";

/** One value of a badge column: the value the database holds, its label and the tone it is drawn in. */
export interface BadgeItem {
  value: string;
  /** The DMS writes the value in plain words, and keeps a code in capitals, such as `EUR`. */
  label: string;
  /**
   * The DMS picks it from the value, whatever its case:
   *
   * - `success`: `paid`, `active`, `done`, `completed`, `shipped`, `delivered`, `approved`.
   * - `warning`: `pending`, `draft`, `processing`, `waiting`, `review`.
   * - `error`: `failed`, `cancelled`, `canceled`, `refunded`, `rejected`, `error`, `blocked`.
   * - `info`: `new`, `open`.
   *
   * The other values take `primary`, `secondary`, `info` and `neutral` in turn.
   */
  tone: DisplayTone;
}

/**
 * How a column is drawn beyond its declaration. A `badge` is a string column of few values, drawn
 * as a status pill and filtered by a list of those values; a `price` is a number column drawn as an
 * amount, in `currency` (an ISO 4217 code such as `USD`) and in the project's currency (the DMS
 * config's `currency`, euros by default) when it states none. A price's `unit` says how the column
 * stores its amounts: `minor`, a whole number of minor units (1234 is €12.34), or `major`, a
 * decimal amount (12.34). Left out, the Builder writes `minor` when the database declares the
 * column an integer and `major` otherwise, and always writes the unit on the price type it emits.
 *
 * The `items` of a badge are not written: the DMS reads the values from the column's rows when it
 * serves the page. `GetMapping` profiles the relation of such a badge to read its items back, and
 * answers none when the profile cannot be read. Their number only helps propose the tabs of a
 * relation not mapped before, when it leaves `tabs` out.
 *
 * In a relation with a currency column, such as `currency` or `order_currency`, the `currency` of
 * a price is written only when the comment of the price's column states the same code. Otherwise
 * the page reads the code from the currency column, when there is one only and it is mapped, or
 * the price takes the project's currency.
 */
export type ColumnDisplay =
  | { kind: "badge"; items: BadgeItem[] }
  | { kind: "price"; currency?: string; unit?: "minor" | "major" };

/** Tabs above a TableView: "All", then one tab per value of the column's badge. */
export interface TabsChoice {
  /**
   * A column of the relation whose `display` is a badge. One that is not `filterable` is made so,
   * with a `field_flag_set` warning.
   */
  column: string;
}

/** One column of a mapped relation, as the integrator chose to show it. */
export interface MappedField extends Omit<ColumnPresentation, "display"> {
  /**
   * The column's name in the database. A name the relation does not have refuses the relation, and
   * `_id` is skipped.
   */
  column: string;
  /** One of the column's `accepts`; the first when omitted. */
  declared?: string;
  /**
   * The column's header. Sent, it is written as sent.
   *
   * Left out, a plain column takes its name, humanized. A relation column takes the label its
   * controller holds when its relation was mapped before and held the column, and otherwise the
   * title of the relation it points at, in singular ("Customer", not "Customer id", D3), unless
   * the database commented the column with a short first sentence, which titles it instead (L2).
   * The target's title is the `title` it is mapped with, else its page's title when it was mapped
   * before, else its name humanized.
   */
  label?: string;
  /** Listed by the list route of the relation's controller. Default true. */
  listable?: boolean;
  /**
   * Whether the TableView can filter the column. Default false. A view, a footer figure, a tab or
   * a grouping that needs it sets it, with a `field_flag_set` warning.
   */
  filterable?: boolean;
  /**
   * Whether the TableView can sort by the column. Default false. A view or a grouping that needs
   * it sets it, with a `field_flag_set` warning.
   */
  sortable?: boolean;
  /** Whether the search of the TableView reads the column. Default false. */
  searchable?: boolean;
  /**
   * How the column is drawn: a badge needs a `string` declaration and a price a `number` one. A
   * relation column takes none, and neither does the primary key. A badge or a price sent on a
   * column it does not suit is not written, with a `display_dropped` warning.
   *
   * Left out, a column of a relation mapped before keeps the display its controller holds, and a
   * column of a relation not mapped before takes the one the analysis proposes (D1, D2), read from
   * the column's profile at map time, else from the connection's last analysis, else from its name
   * alone, which proposes a price but no badge; a warning `display_not_proposed` says when no
   * profile or analysis was there. A kept or proposed display the column's declaration does not
   * suit is dropped, not refused. Null writes the column plain, over any display it had.
   *
   * A cell display of the TableView, `{ type, options }`, draws the cells instead, over a column
   * written without a badge or a price. Left out, a column of a relation mapped before keeps the
   * cell display its controller holds, as it keeps its other presentation options.
   */
  display?: ColumnDisplay | CellDisplay | null;
  /**
   * `"schema.name"` of another mapped relation this column refers to, by that relation's
   * single-column key: the column becomes a relation column showing the target's `label`.
   *
   * Left out, a column the database declares a foreign key onto a relation of this call or one
   * mapped before, with a TableView and a single-column key that the foreign key uses, becomes a
   * relation column onto it. Null writes the column plain, as its own value.
   *
   * A module cannot load two relations that point at each other, directly or through others. The
   * column that would close such a circle is written plain, with a `display_dropped` warning.
   */
  relation?: string | null;
}

/** One relation to map, as the integrator chose to show it. */
export interface MappedResource {
  /** `"schema.name"`. */
  relation: string;
  /**
   * Defaults to the class the relation is mapped to already, else to the
   * PascalCase singular of its name. One the generated files use for something
   * else, such as `Table` or `Column`, refuses the relation: send another.
   */
  className?: string;
  /** The column relation columns pointing here show, and the TableView's `labelKey`. */
  label?: string;
  /**
   * The page's title and the TableView's caption. Left out or blank, a new page takes the relation's
   * name, humanized, and a page mapped before keeps its title.
   */
  title?: string;
  /**
   * The icon the menu shows beside the page, an icon name such as `i-ph-shopping-cart`. Left out,
   * a new page has none and a page mapped before keeps its own.
   */
  icon?: string;
  /** What the page is for, in a sentence. Left out, a new page has none and a page mapped before keeps its own. */
  description?: string;
  /**
   * Where the page sorts among its category's pages, lowest first; pages with the same order sort
   * by title. Left out, a new page takes 100 and a page mapped before keeps its own. Pages
   * written by hand or by the assistant leave the order at 0 unless they set one, so a dashboard
   * created in the connection's category comes before the mapped tables; give a dashboard an
   * order below 100 to be sure of it.
   */
  order?: number;
  /**
   * The category of the menu the page is written in: the id of a category made with
   * `CreateCategory` in the same `module` the tables are mapped into, since a module can only use
   * its own declarations. A category that does not exist, or that another module declares,
   * refuses the relation, naming it.
   *
   * Left out, a new page goes in the connection's category and a page mapped before stays where
   * it is, in whatever category it was moved to. Sent on a page mapped before, the page moves to
   * the category, which changes its route.
   */
  category?: CategoryRef;
  /**
   * Displays, views and footer figures written to the page's TableView by the same checks as
   * `ConfigureTableView`: a refused choice is a warning `page_not_written` and the page keeps
   * what it had. Left out, the page keeps its own. Column names are the ones mapped here.
   */
  tableOptions?: TableViewSettings;
  /**
   * False maps the relation for stats only: its controller serves no route, so queries can name
   * it as a resource, and it gets no TableView or page. Forced false without a key. The call is
   * `unsupported` when a relation mapped before and left out of it points at this one.
   */
  tableView: boolean;
  /**
   * False serves the TableView without new, edit and delete, every field read-only.
   *
   * True, on a relation with a TableView, is `invalid_config` when dms-database grants the
   * connection `read` access. When the database account may insert, update and delete no row of
   * the relation, true is mapped as false, with a `relation_read_only` warning.
   */
  writable: boolean;
  /** The columns to declare; key columns are added when left out. */
  fields: MappedField[];
  /**
   * Tabs on the TableView's rows by a badge column, written to the page's TableView over any
   * `tabs` it holds. The column must be drawn as a badge, whether it was sent or taken as its
   * `display` default, else the tabs are left out with a `display_dropped` warning.
   *
   * Left out, a page already mapped keeps the tabs it has, and a relation not mapped before is
   * tabbed by the column the analysis proposes (T1) among its filterable badge columns, when one
   * suits. Null writes none: it adds no tabs to a new relation, and removes from a page already
   * mapped the tabs a mapping wrote from a badge, as a `display` of null removes the badge. Tabs
   * edited by hand are kept.
   */
  tabs?: TabsChoice | null;
}

/** A relation the integrator decided not to map, so an analysis does not propose it again. */
export interface ExcludedRelation {
  /** `"schema.name"`. */
  relation: string;
  /** Saved in the module's `package.json`, under `dmsBuilder.database.excludedTables`. */
  reason: string;
}

/** Which relations of a connection to map, into which module of the project. */
export interface MapResourcesInput {
  /**
   * The project module the tables are written into, bound to the connection's database. One that
   * holds the tables of another connection is refused.
   */
  module: string;
  /**
   * The id of the builder's catalog connection to the database, also used in routes and as the
   * pages' category.
   */
  connection: string;
  /** Relations to map, or to map again: a mapped relation is rewritten from the new choices. */
  resources: MappedResource[];
  /** Relations recorded as left out. Mapping one later removes it from the record. */
  excluded?: ExcludedRelation[];
  /**
   * The pages a person approved removing, as `PreviewMapResources` answered them. When present,
   * `MapResources` plans on the state it finds, writes nothing and refuses with `invalid_config`
   * naming the pages when that plan removes a page not in this list; an empty list approves none.
   * Left out, `MapResources` removes the pages the choices no longer call for, as before.
   * `PreviewMapResources` ignores it.
   */
  approvedPageRemovals?: PageRef[];
}

/** A column a TableView does not show, and why. The table class declares it, the controller does not. */
export interface LeftOutColumn {
  /** `"schema.name"`. */
  relation: string;
  column: string;
  /**
   * A sentence for a person: the column's name is not an identifier, a controller member has that
   * name, or a TableView does not show its type.
   */
  reason: string;
}

/** What was written for one mapped relation. */
export interface MappedResult {
  /** `"schema.name"`. */
  relation: string;
  /** The resource queries name it by, TableView or not. */
  ref: ResourceRef;
  /** Absent for a relation without a TableView, and when the page could not be written. */
  page?: PageRef;
  /** The three files of the resource, as `ResourceFiles` names them. The page's file is not here. */
  files: string[];
}

/** What `MapResources` wrote, and what it left off the TableViews. */
export interface MapResourcesResult {
  /** The relations written. One that was refused is in a `relation_skipped` warning instead. */
  resources: MappedResult[];
  leftOut: LeftOutColumn[];
  /** The connection's category in the module, which the pages are in and stats pages go under. */
  category?: CategoryRef;
}

/** What `MapResources` would remove for the same input, answered by `PreviewMapResources`. */
export interface MapResourcesPreview {
  /**
   * The pages of relations already mapped with a TableView that the input maps with `tableView`
   * false, which `MapResources` removes. Empty when the call removes no page.
   */
  pagesToRemove: PageRef[];
}

/**
 * Writes table classes, models, DataAPI controllers and TableView pages over relations of a
 * database the project does not own, into a module bound to it. Names are the database's own,
 * verbatim; `_id` is declared only where the relation has a key; nothing creates or alters a
 * table. The builder reads the relations' descriptions through its catalog connection, and
 * checks every choice in `input` against them.
 *
 * A relation already mapped is rewritten from the new choices: its table class and controller,
 * and its page, which is created, kept or removed as `tableView` says.
 *
 * A relation with a refused choice is left out with a `relation_skipped` warning, and the others
 * are written. The call fails when every relation is refused, when one is listed twice, and when
 * two share a class name. A relation whose name differs from a mapped one's only in case or
 * punctuation is refused: both would take the same folder and route.
 *
 * The pages go in the category `pages.<connection>`, which the call creates when it is missing.
 * When the connection's name cannot name a category, or another module declares that category, a
 * relation that needs a new page and sends no `category` is refused.
 * The module's `package.json` records the connection and the `excluded` relations. The write routes
 * of each controller answer 403 while dms-database reports `read` access for the connection.
 */
export const MapResources =
  InterfaceFunction<
    (input: MapResourcesInput) => Promise<OpResult<MapResourcesResult>>
  >();

/**
 * Answers which pages `MapResources` would remove for `input`, and writes nothing. It plans the
 * mapping as `MapResources` does and refuses what that refuses, so a caller can ask a person
 * before a mapping that removes a page.
 */
export const PreviewMapResources =
  InterfaceFunction<
    (input: MapResourcesInput) => Promise<OpResult<MapResourcesPreview>>
  >();
