// @vitest-environment jsdom
import { createApp, ref } from "vue";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import MockupHistoryPanel from "../layers/dms-ui/app/entries/components/block-preview/MockupHistoryPanel";
import {
  parseVersionList,
  type MockupVersionListEntry,
  type MockupVersionSummary,
} from "../layers/dms-ui/app/entries/utils/mockupVersions";
import { UButton, UIcon } from "./helpers/mockup-runtime";

const iso = (...parts: [number, number, number, number, number]) =>
  new Date(...parts).toISOString();

function entry(
  seq: number,
  at: string,
  extra: Partial<MockupVersionListEntry> = {},
): MockupVersionListEntry {
  return {
    seq,
    at,
    by: "ai",
    summary: `Version ${seq}`,
    comments: 0,
    ...extra,
  };
}

const VERSIONS = [
  entry(3, iso(2026, 11, 4, 9, 0), { by: "you" }),
  entry(2, iso(2026, 11, 3, 18, 0), {
    pages: { added: 27, changed: 21, removed: 1 },
  }),
  entry(1, iso(2026, 10, 29, 7, 0), { by: "disk" }),
];

let host: HTMLElement;
let unmount = (): void => undefined;
const previews: number[] = [];
const restores: number[] = [];
const deletions: number[] = [];

function mount(
  versions: readonly MockupVersionSummary[],
  previewing?: number,
  extra: {
    title?: string;
    canDelete?: boolean;
    sentImageUrl?: (digest: string) => string;
  } = {},
): void {
  const app = createApp(MockupHistoryPanel, {
    versions,
    previewing,
    isLoading: false,
    hasFailed: false,
    ...extra,
    onPreview: (seq: number) => previews.push(seq),
    onRestore: (seq: number) => restores.push(seq),
    onDelete: (seq: number) => deletions.push(seq),
  });
  app.component("UButton", UButton);
  app.component("UIcon", UIcon);
  app.mount(host);
  unmount = () => app.unmount();
}

const findAll = (selector: string) => [
  ...host.querySelectorAll<HTMLElement>(selector),
];

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(2026, 11, 4, 12, 0));
  vi.stubGlobal("useI18n", () => ({
    locale: ref("en-GB"),
    t: (key: string, params?: Record<string, number>) =>
      params ? `${key} ${Object.values(params).join(",")}` : key,
  }));
  host = document.createElement("div");
  document.body.append(host);
  previews.length = 0;
  restores.length = 0;
  deletions.length = 0;
});

afterEach(() => {
  unmount();
  host.remove();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("mockup history panel: the timeline", () => {
  it("groups the versions under the day they were written on, and draws only the newest as current (fails when the days run together or an older version is drawn as current)", () => {
    mount(VERSIONS);

    expect(
      findAll("[data-dms-mockup-history-day]").map((day) => [
        day.querySelector("h3")?.textContent?.trim(),
        [...day.querySelectorAll("[data-dms-mockup-version]")].map((row) =>
          row.getAttribute("data-dms-mockup-version"),
        ),
      ]),
    ).toEqual([
      ["dms.mockup.history_today", ["3"]],
      ["dms.mockup.history_yesterday", ["2"]],
      [expect.stringContaining("29"), ["1"]],
    ]);
    expect(
      findAll("[data-dms-mockup-version-dot]").map((dot) =>
        dot
          .closest("[data-dms-mockup-version]")
          ?.getAttribute("data-dms-mockup-version"),
      ),
    ).toEqual(["3"]);
  });

  it("says who wrote each version, and which one is current (fails when the author or the Current mark is missing)", () => {
    mount(VERSIONS);

    const [newest, middle, oldest] = findAll("[data-dms-mockup-version]");

    expect(newest?.textContent).toContain("dms.mockup.history_by_you");
    expect(newest?.textContent).toContain("dms.mockup.history_current");
    expect(middle?.textContent).toContain("dms.mockup.history_by_ai");
    expect(middle?.textContent).not.toContain("dms.mockup.history_current");
    expect(oldest?.textContent).toContain("dms.mockup.history_by_disk");
  });
});

describe("mockup history panel: the page counts", () => {
  const countsOf = (seq: number) =>
    findAll(
      `[data-dms-mockup-version="${seq}"] [data-dms-mockup-version-count]`,
    ).map((count) => [
      count.dataset.dmsMockupVersionCount,
      count.textContent?.trim(),
      /text-(success|warning|error)/.exec(count.className)?.[1],
    ]);

  it("shows each non-zero count in its colour, in the order added, changed, removed (fails when a colour or a count is swapped)", () => {
    mount([
      entry(3, iso(2026, 11, 4, 9, 0), {
        pages: { added: 0, changed: 0, removed: 2 },
      }),
      ...VERSIONS.slice(1),
    ]);

    expect(countsOf(3)).toEqual([
      ["removed", "dms.mockup.history_pages_removed 2", "error"],
    ]);
  });

  it("shows added, changed and removed together, each in its colour", () => {
    mount(VERSIONS);

    expect(countsOf(2)).toEqual([
      ["added", "dms.mockup.history_pages_added 27", "success"],
      ["changed", "dms.mockup.history_pages_changed 21", "warning"],
      ["removed", "dms.mockup.history_pages_removed 1", "error"],
    ]);
  });

  it("shows no count line for a version recorded before counts were kept, or one that changed no page (fails when such a version shows zeros)", () => {
    mount([
      entry(2, iso(2026, 11, 4, 9, 0), {
        pages: { added: 0, changed: 0, removed: 0 },
      }),
      entry(1, iso(2026, 11, 3, 9, 0)),
    ]);

    expect(findAll("[data-dms-mockup-version-counts]")).toEqual([]);
  });
});

describe("mockup history panel: the versions sent to a customer", () => {
  const HOME = "a".repeat(40);
  const ORDERS_FIRST = "b".repeat(40);
  const ORDERS_AGAIN = "c".repeat(40);
  const SENT = [
    entry(3, iso(2026, 11, 4, 9, 0)),
    entry(2, iso(2026, 11, 3, 18, 0), {
      sent: [
        {
          at: iso(2026, 11, 3, 19, 0),
          via: "pdf",
          pages: { home: HOME, orders: ORDERS_FIRST },
        },
        {
          at: iso(2026, 11, 4, 8, 0),
          via: "customer-file",
          pages: { home: HOME, orders: ORDERS_AGAIN },
        },
      ],
    }),
    entry(1, iso(2026, 10, 29, 7, 0), {
      sent: [{ at: iso(2026, 10, 29, 8, 0), via: "pdf", pages: {} }],
    }),
  ];
  const sentImageUrl = (digest: string) => `/images/${digest}`;

  it("marks only the versions sent, with how they were last sent and the image of each page sent then (fails when a version never sent is marked, or the first sending shows instead of the newest)", () => {
    mount(SENT, undefined, { sentImageUrl });

    expect(
      findAll("[data-dms-mockup-version]").map((row) => [
        row.dataset.dmsMockupVersion,
        row.querySelector<HTMLElement>("[data-dms-mockup-version-sent]")
          ?.dataset.dmsMockupVersionSent,
        row
          .querySelector("[data-dms-mockup-version-sent-times]")
          ?.textContent?.trim(),
        [...row.querySelectorAll("img")].map((image) => [
          image.alt,
          image.getAttribute("src"),
        ]),
      ]),
    ).toEqual([
      ["3", undefined, undefined, []],
      [
        "2",
        "customer-file",
        "· dms.mockup.history_sent_times 2",
        [
          ["home", `/images/${HOME}`],
          ["orders", `/images/${ORDERS_AGAIN}`],
        ],
      ],
      ["1", "pdf", undefined, []],
    ]);
    expect(
      findAll('[data-dms-mockup-version="2"] [data-dms-mockup-version-sent]')[0]
        ?.textContent,
    ).toContain("dms.mockup.history_sent_customer_file");
  });

  it("reads each sending from the list answer and refuses a malformed one (fails when the parser drops the sendings, or takes a page image that is not a digest string or an unknown way of sending)", () => {
    const sent = SENT[1]?.sent;

    expect(
      parseVersionList({
        versions: [entry(2, iso(2026, 11, 3, 18, 0), { sent })],
      })?.[0]?.sent,
    ).toEqual(sent);
    expect(
      parseVersionList({
        versions: [
          {
            ...entry(2, iso(2026, 11, 3, 18, 0)),
            sent: [
              { at: iso(2026, 11, 3, 19, 0), via: "pdf", pages: { home: 1 } },
            ],
          },
        ],
      }),
    ).toBeUndefined();
    expect(
      parseVersionList({
        versions: [
          {
            ...entry(2, iso(2026, 11, 3, 18, 0)),
            sent: [{ at: iso(2026, 11, 3, 19, 0), via: "email", pages: {} }],
          },
        ],
      }),
    ).toBeUndefined();
  });
});

describe("mockup history panel: the actions", () => {
  const actionsOf = (seq: number) =>
    findAll(`[data-dms-mockup-version="${seq}"] button`).map((button) =>
      "dmsMockupVersionPreview" in button.dataset
        ? "preview"
        : "dmsMockupVersionDelete" in button.dataset
          ? "delete"
          : "restore",
    );

  it("offers Preview, Restore and Delete on every version but the newest (fails when the current version can be restored over itself or deleted)", () => {
    mount(VERSIONS);

    expect(actionsOf(3)).toEqual([]);
    expect(actionsOf(2)).toEqual(["preview", "restore", "delete"]);
    expect(actionsOf(1)).toEqual(["preview", "restore", "delete"]);
  });

  it("emits the number of the version whose button was pressed (fails when a button acts on another row)", () => {
    mount(VERSIONS);

    findAll('[data-dms-mockup-version-preview="1"]')[0]?.click();
    findAll('[data-dms-mockup-version-restore="2"]')[0]?.click();
    findAll('[data-dms-mockup-version-delete="1"]')[0]?.click();

    expect([previews, restores, deletions]).toEqual([[1], [2], [1]]);
  });

  it("marks the previewed version in the list (fails when nothing shows which version the canvas draws)", () => {
    mount(VERSIONS, 2);

    expect(
      findAll("[data-dms-mockup-version-previewing]").map(
        (row) => row.dataset.dmsMockupVersion,
      ),
    ).toEqual(["2"]);
  });
});

describe("mockup history panel: the branches", () => {
  const BRANCHED = [
    entry(6, iso(2026, 11, 4, 9, 0), { parent: 1 }),
    entry(5, iso(2026, 11, 4, 8, 0), { parent: 4 }),
    entry(4, iso(2026, 11, 4, 7, 0), { parent: 3 }),
    entry(3, iso(2026, 11, 4, 6, 0), { parent: 2 }),
    entry(2, iso(2026, 11, 4, 5, 0), { parent: 1 }),
    entry(1, iso(2026, 11, 4, 4, 0)),
  ];

  it("puts a version made from an older one in a lane of its own, and says where it comes from (fails when a restore stays on the trunk or only the restore says so)", () => {
    mount(BRANCHED);

    expect(
      findAll("[data-dms-mockup-version-lane]").map((dot) => [
        dot.closest<HTMLElement>("[data-dms-mockup-version]")?.dataset
          .dmsMockupVersion,
        dot.dataset.dmsMockupVersionLane,
      ]),
    ).toEqual([
      ["6", "1"],
      ["5", "0"],
      ["4", "0"],
      ["3", "0"],
      ["2", "0"],
      ["1", "0"],
    ]);
    expect(
      findAll("[data-dms-mockup-version-from]").map((from) => [
        from.closest<HTMLElement>("[data-dms-mockup-version]")?.dataset
          .dmsMockupVersion,
        from.dataset.dmsMockupVersionFrom,
      ]),
    ).toEqual([["6", "1"]]);
  });

  it("draws no branch and no from for a history without one", () => {
    mount(VERSIONS);

    expect(findAll("[data-dms-mockup-version-from]")).toEqual([]);
    expect(findAll("[data-dms-mockup-version-line=fork]")).toEqual([]);
    expect(
      new Set(
        findAll("[data-dms-mockup-version-lane]").map(
          (dot) => dot.dataset.dmsMockupVersionLane,
        ),
      ),
    ).toEqual(new Set(["0"]));
  });
});

describe("mockup history panel: a design system's versions", () => {
  const DESIGN_VERSIONS: MockupVersionSummary[] = [
    { seq: 3, at: iso(2026, 11, 4, 9, 0), by: "you", summary: "Radius" },
    { seq: 2, at: iso(2026, 11, 3, 18, 0), by: "ai", summary: "Primary" },
    { seq: 1, at: iso(2026, 10, 29, 7, 0), by: "disk", summary: "First" },
  ];

  it("takes the title it is given, offers Preview and Restore, and no Delete, for versions with no comments or page counts (fails when a design version can be deleted, the title stays the mockup's, or a version without comments breaks the row)", () => {
    mount(DESIGN_VERSIONS, undefined, {
      title: "Historique · Omnitec",
      canDelete: false,
    });

    expect(host.querySelector("h2")?.textContent?.trim()).toBe(
      "Historique · Omnitec",
    );
    expect(findAll("[data-dms-mockup-version-delete]")).toEqual([]);
    expect(
      findAll("[data-dms-mockup-version-preview]").map(
        (button) => button.dataset.dmsMockupVersionPreview,
      ),
    ).toEqual(["2", "1"]);
    expect(
      findAll("[data-dms-mockup-version-restore]").map(
        (button) => button.dataset.dmsMockupVersionRestore,
      ),
    ).toEqual(["2", "1"]);
    expect(findAll("[data-dms-mockup-version-comments]")).toEqual([]);
  });

  it("keeps the mockup's title and its Delete when it is given neither prop (fails when Delete is off by default)", () => {
    mount(VERSIONS);

    expect(host.querySelector("h2")?.textContent?.trim()).toBe(
      "dms.mockup.history",
    );
    expect(findAll("[data-dms-mockup-version-delete]")).toHaveLength(2);
  });
});
