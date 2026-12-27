import {
  Context,
  Controller,
  Get,
  type RequestContext,
} from "@antelopejs/interface-api";
import { GetPageLayoutBySlug } from "@antelopejs/interface-dms/page";
import { ownEntry } from "../own-entry";
import { PLAYGROUND_FEATURES } from "./catalog";
import { FEATURE_AREAS, type PlaygroundFeature } from "./types";

export const FEATURE_INDEX_URL = "/api/playground-features";

const AREA_FILTER_KEY = "filter_area";

/** The compare modes the Area column's filter offers, by the name the table sends. */
const AREA_MODES = {
  is: (area, expected) => area === expected,
  is_not: (area, expected) => area !== expected,
  contains: (area, expected) =>
    area.toLowerCase().includes(expected.toLowerCase()),
  not_contains: (area, expected) =>
    !area.toLowerCase().includes(expected.toLowerCase()),
  is_empty: (area) => area === "",
  is_not_empty: (area) => area !== "",
} satisfies Record<string, (area: string, expected: string) => boolean>;

/** Whether an area passes a filter written `<mode>:<value>`. */
function passesFilter(area: string, filter: string): boolean {
  const separator = filter.indexOf(":");
  const compare = ownEntry(AREA_MODES, filter.slice(0, separator));
  return !compare || compare(area, filter.slice(separator + 1));
}

type DemoStatus = "shown" | "missing";

interface FeatureRow extends PlaygroundFeature {
  _id: string;
  page: string;
  status: DemoStatus;
}

/** The page part of a demo path: its query and hash lead to a spot on it. */
function pagePath(demo: string): string {
  return demo.split(/[?#]/)[0];
}

function featureRow(feature: PlaygroundFeature, index: number): FeatureRow {
  const page = pagePath(feature.demo);
  return {
    _id: String(index),
    ...feature,
    page,
    status: GetPageLayoutBySlug(feature.slug ?? page) ? "shown" : "missing",
  };
}

interface FeatureStat {
  icon: string;
  eyebrow: string;
  value: number;
  detail: string;
}

function featureStats(rows: FeatureRow[]): FeatureStat[] {
  const pages = new Set(rows.map((row) => row.page));
  return [
    {
      icon: "i-ph-list-checks",
      eyebrow: "Features",
      value: rows.length,
      detail: `In ${Object.keys(FEATURE_AREAS).length} areas`,
    },
    {
      icon: "i-ph-files",
      eyebrow: "Pages linked",
      value: pages.size,
      detail: "Demo pages a feature points to",
    },
    {
      icon: "i-ph-warning-circle",
      eyebrow: "Missing demos",
      value: rows.filter((row) => row.status === "missing").length,
      detail: "Should stay at 0",
    },
  ];
}

/**
 * Rows of the feature index. Each is checked against the pages registered
 * right now, so a demo page renamed or removed shows up as `missing`.
 */
export class PlaygroundFeatureIndexApiController extends Controller(
  FEATURE_INDEX_URL,
) {
  @Get("")
  async list(@Context() { url }: Pick<RequestContext, "url">) {
    const filters = url.searchParams.getAll(AREA_FILTER_KEY);
    const results = PLAYGROUND_FEATURES.map(featureRow).filter(({ area }) =>
      filters.every((filter) => passesFilter(area, filter)),
    );
    return { results, total: results.length };
  }

  @Get("stats")
  async stats() {
    return { items: featureStats(PLAYGROUND_FEATURES.map(featureRow)) };
  }
}
