import {
  Controller,
  Get,
  HTTPResult,
  JSONBody,
  Parameter,
  Post,
  Put,
  type QueryValue,
} from "@antelopejs/interface-api";
import { z } from "zod";
import { AuthUser } from "@antelopejs/interface-dms/auth";
import type { User } from "@antelopejs/interface-dms/auth/db";
import type { ActivityFeedItem } from "@antelopejs/interface-dms/base/activity-feed";
import { formSchema } from "@antelopejs/interface-dms/base/form";
import type { JsonValue } from "@antelopejs/interface-dms/base/types";
import { PublishMessage } from "@antelopejs/interface-dms/realtime";
import { notFound, serviceUnavailable } from "./demo-errors";
import { ago, attentionEntries, workspaceActivity } from "./feed-data";
import { later } from "./later";
import { ownEntry } from "../own-entry";
import { queryText } from "../query-text";
import { workspaceForm } from "./settings";

const HTTP_BAD_REQUEST = 400;
const JSON_TYPE = "application/json";
const DEMO_LATENCY_MS = 700;

/** Published when an entry is added to the workspace activity. */
export const ACTIVITY_DEMO_TOPIC = "blocks:activity-demo";
/** Published when API calls are used up, which the quota meter follows. */
export const QUOTA_DEMO_TOPIC = "blocks:quota-demo";
const ACTIVITY_EVENT_TYPE = "activity.add";
const QUOTA_EVENT_TYPE = "quota.update";
const MAX_ADDED_ENTRIES = 5;
const QUOTA_STEP = 5_000;
export const QUOTA_MAX = 100_000;
const DEFAULT_PERIOD = "this-month";

const QUOTA_BY_PERIOD = {
  "this-month": 61_400,
  "last-month": 97_800,
} satisfies Record<string, number>;

const ATTENTION_COUNT_BY_PERIOD = {
  "last-24h": 9,
  "last-7-days": 31,
  "last-30-days": 112,
} satisfies Record<string, number>;

let quotaUsedThisMonth = QUOTA_BY_PERIOD[DEFAULT_PERIOD];
const addedEntries: ActivityFeedItem[] = [];
let addedSequence = 0;

function newEntry(): ActivityFeedItem {
  addedSequence += 1;
  return {
    id: `added-${addedSequence}`,
    icon: "i-ph-plus-circle",
    tone: "success",
    title: `Order #${10500 + addedSequence} placed`,
    meta: ["Added from the page header", "realtime"],
    date: ago(0),
    unread: true,
  };
}

interface WorkspaceSettings {
  name: string;
  slug: string;
  language: string;
  description: string;
}

const WORKSPACE_KEYS = ["name", "slug", "language", "description"] as const;

const workspace: WorkspaceSettings = {
  name: "Acme Logistics",
  slug: "acme",
  language: "en-GB",
  description: "Shipping, inventory and invoicing for the Benelux depots.",
};

export class BlocksFeedApiController extends Controller("/api/blocks-feed") {
  @AuthUser()
  declare user: User;

  @Get("activity")
  getActivity() {
    return later(
      { items: [...addedEntries, ...workspaceActivity()] },
      DEMO_LATENCY_MS,
    );
  }

  @Post("activity/add")
  async addActivity() {
    addedEntries.unshift(newEntry());
    addedEntries.splice(MAX_ADDED_ENTRIES);
    await PublishMessage(ACTIVITY_DEMO_TOPIC, ACTIVITY_EVENT_TYPE);
    return { ok: true };
  }

  @Get("attention")
  getAttention(@Parameter("preset", "query") preset: QueryValue) {
    return later(
      {
        items: attentionEntries(),
        count: ownEntry(ATTENTION_COUNT_BY_PERIOD, queryText(preset) ?? ""),
      },
      DEMO_LATENCY_MS,
    );
  }

  @Get("quota")
  getQuota(@Parameter("preset", "query") preset: QueryValue) {
    const isCurrentMonth =
      (queryText(preset) ?? DEFAULT_PERIOD) === DEFAULT_PERIOD;
    const value = isCurrentMonth
      ? quotaUsedThisMonth
      : (ownEntry(QUOTA_BY_PERIOD, queryText(preset) ?? "") ?? 0);
    return later({ value }, DEMO_LATENCY_MS);
  }

  @Post("quota/use")
  async useQuota() {
    quotaUsedThisMonth = Math.min(quotaUsedThisMonth + QUOTA_STEP, QUOTA_MAX);
    await PublishMessage(QUOTA_DEMO_TOPIC, QUOTA_EVENT_TYPE);
    return { value: quotaUsedThisMonth };
  }

  @Post("quota/reset")
  async resetQuota() {
    quotaUsedThisMonth = QUOTA_BY_PERIOD[DEFAULT_PERIOD];
    await PublishMessage(QUOTA_DEMO_TOPIC, QUOTA_EVENT_TYPE);
    return { value: quotaUsedThisMonth };
  }

  @Get("seats")
  getSeats() {
    return later(
      {
        max: 10,
        hint: {
          key: "demo.blocks.meter.seats_hint",
          params: { used: 8, free: 2 },
        },
        segments: [
          {
            value: 6,
            label: {
              key: "demo.blocks.meter.members",
              params: { count: { type: "count", value: 6 } },
            },
          },
          {
            value: 2,
            tone: "soft",
            label: {
              key: "demo.blocks.meter.pending_invites",
              params: { count: { type: "count", value: 2 } },
            },
          },
        ],
      },
      DEMO_LATENCY_MS,
    );
  }

  @Get("empty")
  getEmpty() {
    return later({ items: [] }, DEMO_LATENCY_MS);
  }

  @Get("broken")
  async getBroken(): Promise<never> {
    await later(null, DEMO_LATENCY_MS);
    throw serviceUnavailable();
  }

  @Get("gone")
  async getGone(): Promise<never> {
    await later(null, DEMO_LATENCY_MS);
    throw notFound("The Shopify connector was removed.", {
      title: "Feed removed",
      icon: "i-ph-plugs",
      actions: [{ label: "Reconnect Shopify", to: "#reconnect" }],
    });
  }

  @Get("workspace")
  getWorkspace() {
    return { ...workspace };
  }

  @Get("workspace/summary")
  getWorkspaceSummary() {
    return later(
      {
        items: [
          { label: "Name", value: workspace.name },
          {
            label: "URL",
            value: `app.antelopejs.com/${workspace.slug}`,
            type: "mono",
          },
          { label: "Language", value: workspace.language, type: "mono" },
        ],
      },
      DEMO_LATENCY_MS,
    );
  }

  @Put("workspace")
  async updateWorkspace(@JSONBody() body: Record<string, JsonValue>) {
    const parsed = await formSchema(workspaceForm)
      .partial()
      .safeParseAsync(body);
    if (!parsed.success) {
      throw new HTTPResult(
        HTTP_BAD_REQUEST,
        JSON.stringify(parsed.error.issues),
        JSON_TYPE,
      );
    }
    for (const key of WORKSPACE_KEYS) {
      const text = z.string().safeParse(parsed.data[key]);
      if (text.success) workspace[key] = text.data;
    }
    return { ...workspace };
  }
}
