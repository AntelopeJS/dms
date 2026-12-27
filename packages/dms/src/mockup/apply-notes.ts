export type WiringReason =
  | "data"
  | "link"
  | "custom-component"
  | "built-by"
  | "table"
  | "held-block"
  | "move"
  | "parent"
  | "locked"
  | "type"
  | "name"
  | "placement"
  | "header-actions"
  | "layout";

/** What each wiring reason asks of whoever builds the rest, as the tool describes it. */
export const WIRING_REASONS: Readonly<Record<WiringReason, string>> = {
  data: "it reads data the live page does not serve: a fixture: reference standing for none of the page's liveRoutes, or a static* option its live block lacks. Wire it to a route or a query.",
  link: "an option links to a page of the mockup, page:<id>, which the live page has no such address for. Write the path of the live page that spec page is built into.",
  "custom-component":
    "a New component sketch that is new, edited, or put in place of a block. Build it as a custom component, or with blocks.",
  "built-by":
    "a Composition the custom component its builtBy names builds on the real page, and no live block stands for it: place that component on the page under the node's id, so the next apply pairs them.",
  table:
    "a table the mockup added, retyped, or whose columns, rows or source changed. Bind it to its resource with builder_configure_table_view.",
  "held-block":
    "a block held in an option of its parent, such as a ChartCard's chart, changed or was removed. The option keeps its live value.",
  move: "a live block the mockup moved to another parent, where the builder cannot rewrite it. It stays at kept: move it with builder_move_block.",
  parent:
    "kept is a block the mockup removed, left in place with everything in it because the block of the node at pointer could not move out of it (that node's 'move' note says where it stays). Remove kept once that block is moved.",
  locked:
    "a change the page's source locks: an option set in code, the type of such a block, or the order, slot or span of its children.",
  type: "a type the builder cannot write here: one no block registers, or a real block put in place of a live sketch.",
  name: "a new block whose id gives it the block name of another block at its place. Give the node an id of its own.",
  placement:
    "a slot or colSpan on a block at the page's top level, which the builder lays out in order only: the block was written without it.",
  "header-actions":
    "the page's headerActions, the buttons right of its title: the builder cannot write a page's layout. Declare them in the page's DefaultLayout({ headerActions }), each with the target its button needs and the confirm the spec writes: a 'page:<id>' target opens the live page that spec page is built into.",
  layout:
    "the page's layout, the frame it is drawn in: the builder cannot write a page's layout. Declare it as the page's layout argument, the factory the layout names (DefaultLayout, FormPageLayout, SettingsLayout or EmptyLayout) called with its options. A custom layout, { type: 'custom', id }, is a layout of the project: write it as a Vue layout component and the factory returning its ComponentInfo, from the sketch regions the spec's layouts entry of that id draws (header, aside, footer), never in interface-dms, and declare the page with that factory.",
};

/**
 * A node of the mockup the apply did not write, and why: a `parent` note is
 * about the block at `kept` instead, and a `placement` note's node was
 * written, without its slot or span.
 */
export type WiringNote = {
  /** The node's JSON pointer into `spec.json`, `/pages/<i>/tree/...`. */
  pointer: string;
  id?: string;
  type?: string;
  reason: WiringReason;
  /** The builder path of the live block left as it was, when one was. */
  kept?: string;
};
