import type {
  ExportEntity,
  ExportGroup,
  ExportPlan,
  ExportScreen,
} from "./plan";

/** The PNG of each screen, keyed by its page id. */
export type ScreenShots = ReadonlyMap<string, Buffer>;

const ERD_COLUMNS = 3;
const BOX_WIDTH = 200;
const BOX_GAP_X = 60;
const BOX_GAP_Y = 40;
const HEADER_HEIGHT = 26;
const ROW_HEIGHT = 17;
const MAX_ERD_FIELDS = 8;
const BOX_PADDING = 8;

const ESCAPES = new Map([
  ["&", "&amp;"],
  ["<", "&lt;"],
  [">", "&gt;"],
  ['"', "&quot;"],
  ["'", "&#39;"],
]);

function escape(text: string): string {
  return text.replace(/[&<>"']/g, (char) => ESCAPES.get(char) ?? char);
}

const STYLE = `
@page { size: A4; margin: 14mm 14mm 16mm; }
* { box-sizing: border-box; }
body { margin: 0; font-family: system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; color: #1a1a1a; font-size: 11pt; }
section { break-after: page; }
section:last-child { break-after: auto; }
.cover { display: flex; flex-direction: column; min-height: 250mm; }
.cover .kicker { color: #666; font-size: 10pt; letter-spacing: .04em; text-transform: uppercase; }
.cover h1 { font-size: 28pt; margin: 40mm 0 4mm; }
.cover .meta { color: #555; margin: 0; }
.toc { margin-top: 14mm; line-height: 1.7; }
.toc h2 { font-size: 12pt; margin: 0 0 3mm; }
.toc .group { margin-top: 3mm; }
.toc .group b { display: block; }
.toc .group span { color: #444; }
.tag { font-size: 8pt; font-weight: 600; padding: 1px 6px; border-radius: 4px; background: #eef2ff; color: #3730a3; margin-left: 6px; }
.cover .source { margin-top: auto; color: #888; font-size: 9pt; }
.screen h2 { font-size: 15pt; margin: 0 0 1mm; }
.screen .mode { color: #666; font-size: 9.5pt; margin: 0 0 4mm; }
.shot { border: 1px solid #ddd; border-radius: 4px; overflow: hidden; }
.shot img { display: block; width: 100%; max-height: 160mm; object-fit: contain; object-position: top left; }
.missing { padding: 20mm; text-align: center; color: #888; border: 1px dashed #ccc; border-radius: 4px; }
.blocks { margin: 4mm 0 0; font-size: 10pt; }
.notes { margin-top: 4mm; background: #fef3c7; border: 1px solid #f59e0b; border-radius: 4px; padding: 3mm 4mm; font-size: 10pt; }
.notes p { margin: 1mm 0; }
.schema h2 { font-size: 15pt; margin: 0 0 1mm; }
.erd { margin: 4mm 0 6mm; }
.erd svg { display: block; width: 100%; height: auto; max-height: 225mm; break-inside: avoid; }
table { width: 100%; border-collapse: collapse; font-size: 10pt; }
th, td { text-align: left; padding: 2mm; border-bottom: 1px solid #e5e5e5; vertical-align: top; }
th { color: #666; font-weight: 500; }
`;

function cover(plan: ExportPlan, name: string, schemaNumber: number): string {
  const groups = plan.groups.map(
    (group) =>
      `<div class="group"><b>${group.number}. ${escape(group.title)}${groupTag(group)}</b><span>${group.screens.map((screen) => escape(screen.title)).join(" · ")}</span></div>`,
  );
  const schema = plan.schema
    ? `<div class="group"><b>${schemaNumber}. Data model</b><span>${plan.schema.length} entities · ERD</span></div>`
    : "";
  const counts = [
    `${plan.counts.pages} ${plan.counts.pages === 1 ? "page" : "pages"}`,
    `${plan.counts.modules} ${plan.counts.modules === 1 ? "module" : "modules"}`,
    `${plan.counts.entities} ${plan.counts.entities === 1 ? "entity" : "entities"}`,
  ];
  const tenant = plan.tenant
    ? ` · SaaS mode as ${escape(plan.tenant.name)}`
    : "";
  return `<section class="cover" data-export-section="cover">
<div class="kicker">${escape(name)} · mockup</div>
<h1>${escape(plan.title)}</h1>
<p class="meta">Mockup · ${escape(plan.date)} · ${counts.join(" · ")}${tenant}</p>
<div class="toc"><h2>Contents</h2>${groups.join("")}${schema}</div>
<div class="source">Generated from mockups/${escape(name)}/spec.json</div>
</section>`;
}

function groupTag(group: ExportGroup): string {
  if (group.kind === "app") return "";
  return `<span class="tag">${group.kind}</span>`;
}

function screenSection(screen: ExportScreen, shot: Buffer | undefined): string {
  const image = shot
    ? `<div class="shot"><img alt="" src="data:image/png;base64,${shot.toString("base64")}"></div>`
    : `<div class="missing">The viewer drew no frame for this page.</div>`;
  const notes = screen.notes.length
    ? `<div class="notes">${screen.notes.map((note) => `<p>💬 <b>Annotation #${note.number}</b> ${escape(note.text)}</p>`).join("")}</div>`
    : "";
  return `<section class="screen" data-export-section="screen" data-page="${escape(screen.pageId)}">
<h2>${escape(screen.number)} ${screen.path.map(escape).join(" › ")}</h2>
<p class="mode">${screen.mode.map(escape).join(" · ")}</p>
${image}
<p class="blocks"><b>Blocks:</b> ${screen.blocks.map(escape).join(" · ") || "none"}</p>
${notes}
</section>`;
}

interface Box {
  entity: ExportEntity;
  x: number;
  y: number;
  height: number;
}

function boxHeight(entity: ExportEntity): number {
  const rows = Math.min(entity.fields.length, MAX_ERD_FIELDS + 1);
  return HEADER_HEIGHT + rows * ROW_HEIGHT + BOX_PADDING;
}

/** The entities laid out on a grid of {@link ERD_COLUMNS} columns, each row as tall as its tallest box. */
interface ErdLayout {
  boxes: Box[];
  width: number;
  height: number;
}

function layout(entities: readonly ExportEntity[]): ErdLayout {
  const boxes: Box[] = [];
  let y = 0;
  for (let start = 0; start < entities.length; start += ERD_COLUMNS) {
    const row = entities.slice(start, start + ERD_COLUMNS);
    const height = Math.max(...row.map(boxHeight));
    row.forEach((entity, column) =>
      boxes.push({
        entity,
        x: column * (BOX_WIDTH + BOX_GAP_X),
        y,
        height: boxHeight(entity),
      }),
    );
    y += height + BOX_GAP_Y;
  }
  const columns = Math.min(entities.length, ERD_COLUMNS);
  return {
    boxes,
    width: columns * BOX_WIDTH + (columns - 1) * BOX_GAP_X,
    height: y - BOX_GAP_Y,
  };
}

function fieldLabel(field: ExportEntity["fields"][number]): string {
  return field.to
    ? `${field.name} → ${field.to}`
    : `${field.name}: ${field.type}`;
}

function boxSvg(box: Box): string {
  const shown = box.entity.fields.slice(0, MAX_ERD_FIELDS);
  const more = box.entity.fields.length - shown.length;
  const rows = [
    ...shown.map(fieldLabel),
    ...(more > 0 ? [`+${more} more`] : []),
  ].map(
    (label, index) =>
      `<text x="${box.x + BOX_PADDING}" y="${box.y + HEADER_HEIGHT + (index + 1) * ROW_HEIGHT - 4}" font-size="11" fill="#333">${escape(label)}</text>`,
  );
  return `<g data-entity="${escape(box.entity.name)}">
<rect x="${box.x}" y="${box.y}" width="${BOX_WIDTH}" height="${box.height}" rx="6" fill="#fff" stroke="#9ca3af"/>
<rect x="${box.x}" y="${box.y}" width="${BOX_WIDTH}" height="${HEADER_HEIGHT}" rx="6" fill="#eef2ff" stroke="#9ca3af"/>
<text x="${box.x + BOX_PADDING}" y="${box.y + HEADER_HEIGHT - 9}" font-size="12" font-weight="700" fill="#1e1b4b">${escape(box.entity.name)}${box.entity.tenantScoped ? " · tenant" : ""}</text>
${rows.join("\n")}
</g>`;
}

interface Point {
  x: number;
  y: number;
}

function centre(box: Box): Point {
  return { x: box.x + BOX_WIDTH / 2, y: box.y + box.height / 2 };
}

/** Where the line from `box`'s centre towards `toward` leaves the box. */
function borderPoint(box: Box, toward: Point): Point {
  const from = centre(box);
  const dx = toward.x - from.x;
  const dy = toward.y - from.y;
  const scale = Math.min(
    dx === 0 ? Infinity : BOX_WIDTH / 2 / Math.abs(dx),
    dy === 0 ? Infinity : box.height / 2 / Math.abs(dy),
  );
  return { x: from.x + dx * scale, y: from.y + dy * scale };
}

/** An arrow from each `ref` field's entity to the entity it points at, border to border. */
function edgesSvg(boxes: readonly Box[]): string {
  const byName = new Map(boxes.map((box) => [box.entity.name, box]));
  return boxes
    .flatMap((box) =>
      box.entity.fields.flatMap((field) => {
        const target =
          field.to === undefined ? undefined : byName.get(field.to);
        if (!target || target === box) return [];
        const from = borderPoint(box, centre(target));
        const to = borderPoint(target, centre(box));
        return [
          `<line x1="${from.x}" y1="${from.y}" x2="${to.x}" y2="${to.y}" stroke="#6366f1" stroke-width="1.5" marker-end="url(#arrow)"/>`,
        ];
      }),
    )
    .join("\n");
}

function erd(entities: readonly ExportEntity[]): string {
  const { boxes, width, height } = layout(entities);
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-4 -4 ${width + 8} ${height + 8}" role="img" aria-label="Entity relationship diagram">
<defs><marker id="arrow" viewBox="0 0 10 10" refX="10" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" fill="#6366f1"/></marker></defs>
${edgesSvg(boxes)}
${boxes.map(boxSvg).join("\n")}
</svg>`;
}

function schemaSection(
  entities: readonly ExportEntity[],
  number: number,
): string {
  const rows = entities.map((entity) => {
    const refs = entity.fields.flatMap((field) =>
      field.to ? [`${field.name} → ${field.to}`] : [],
    );
    return `<tr><td>${escape(entity.name)}</td><td>${entity.fields.length}</td><td>${entity.tenantScoped ? "yes" : "no"}</td><td>${refs.map(escape).join(", ") || "—"}</td></tr>`;
  });
  return `<section class="schema" data-export-section="schema">
<h2>${number}. Data model</h2>
<p class="mode">Source: spec entities</p>
<div class="erd">${erd(entities)}</div>
<table><thead><tr><th>Entity</th><th>Fields</th><th>Tenant</th><th>References</th></tr></thead><tbody>${rows.join("")}</tbody></table>
</section>`;
}

/**
 * The HTML Chromium prints to the PDF of `plan`: the cover and its contents,
 * one section per screen with its PNG from `shots`, then the data model when
 * the plan holds one. Each section starts a new sheet.
 */
export function exportDocument(
  plan: ExportPlan,
  name: string,
  shots: ScreenShots,
): string {
  const schemaNumber = plan.groups.length + 1;
  const screens = plan.groups.flatMap((group) =>
    group.screens.map((screen) =>
      screenSection(screen, shots.get(screen.pageId)),
    ),
  );
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><title>${escape(plan.title)}</title><style>${STYLE}</style></head>
<body>
${cover(plan, name, schemaNumber)}
${screens.join("\n")}
${plan.schema ? schemaSection(plan.schema, schemaNumber) : ""}
</body></html>`;
}

/** The footer Chromium prints on each sheet: the title, then the sheet's number. */
export function exportFooter(plan: ExportPlan): string {
  return `<div style="width:100%;font-size:8px;color:#888;padding:0 14mm;display:flex;justify-content:space-between;font-family:system-ui,sans-serif"><span>${escape(plan.title)} · mockup</span><span class="pageNumber"></span></div>`;
}
