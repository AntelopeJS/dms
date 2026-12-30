import {
  Controller,
  Get,
  Parameter,
  Post,
  type QueryValue,
} from "@antelopejs/interface-api";
import { AuthUser } from "@antelopejs/interface-dms/auth";
import type { User } from "@antelopejs/interface-dms/auth/db";
import { PublishMessage } from "@antelopejs/interface-dms/realtime";
import { notFound } from "./demo-errors";
import { later } from "./later";
import { ownEntry } from "../own-entry";
import { queryText } from "../query-text";

/** Published on each test call, which the Guard demo follows. */
export const GUARD_DEMO_TOPIC = "blocks:guard-demo";
const GUARD_EVENT_TYPE = "calls.update";
const DEMO_LATENCY_MS = 600;
const QUIET_PRESET = "last-hour";
const SERIES_LENGTH = 12;
const SERIES_STEP = 7;
const SERIES_CYCLE = 5;
const SERIES_BASE_WEIGHT = 2;

const CALLS_BY_PRESET = {
  "last-24h": 48,
  "last-7-days": 312,
} satisfies Record<string, number>;

const EXISTING_RECORD = "r1";

let callsThisHour = 0;

function callsIn(preset: string | undefined): number {
  if (!preset || preset === QUIET_PRESET) return callsThisHour;
  return ownEntry(CALLS_BY_PRESET, preset) ?? 0;
}

/** The calls of a period, point by point: the points add up to `total`. */
function callSeries(total: number): number[] {
  const weights = Array.from(
    { length: SERIES_LENGTH },
    (_, index) => SERIES_BASE_WEIGHT + ((index * SERIES_STEP) % SERIES_CYCLE),
  );
  const weightUpTo = (end: number) =>
    weights.slice(0, end).reduce((sum, weight) => sum + weight, 0);
  const callsUpTo = (end: number) =>
    Math.round((total * weightUpTo(end)) / weightUpTo(SERIES_LENGTH));
  return weights.map((_, index) => callsUpTo(index + 1) - callsUpTo(index));
}

/**
 * Routes of the Guard demo: a call counter that is empty over the last hour
 * until a test call is sent, and a record that exists (`r1`) or is gone.
 */
export class BlocksGuardApiController extends Controller("/api/blocks/guard") {
  @AuthUser()
  declare user: User;

  @Get("calls")
  getCalls(@Parameter("preset", "query") preset: QueryValue) {
    const calls = callsIn(queryText(preset));
    const emptyState = calls
      ? undefined
      : { description: "No call reached this route in the selected period." };
    return later({ summary: { calls }, emptyState }, DEMO_LATENCY_MS);
  }

  @Get("calls/kpi")
  getCallsKpi(@Parameter("preset", "query") preset: QueryValue) {
    const calls = callsIn(queryText(preset));
    return later(
      { value: calls, sparkline: callSeries(calls) },
      DEMO_LATENCY_MS,
    );
  }

  @Get("calls/series")
  getCallsSeries(@Parameter("preset", "query") preset: QueryValue) {
    const data = callSeries(callsIn(queryText(preset))).map((y, index) => ({
      x: `t${index + 1}`,
      y,
    }));
    return later({ series: [{ name: "Calls", data }] }, DEMO_LATENCY_MS);
  }

  @Post("calls/send")
  async sendCall() {
    callsThisHour += 1;
    await PublishMessage(GUARD_DEMO_TOPIC, GUARD_EVENT_TYPE);
    return { calls: callsThisHour };
  }

  @Post("calls/reset")
  async resetCalls() {
    callsThisHour = 0;
    await PublishMessage(GUARD_DEMO_TOPIC, GUARD_EVENT_TYPE);
    return { calls: callsThisHour };
  }

  @Get("alerts")
  getAlerts() {
    return later([], DEMO_LATENCY_MS);
  }

  @Get("records/:id")
  async getRecord(@Parameter("id", "param") id: string) {
    if (id !== EXISTING_RECORD) {
      await later(null, DEMO_LATENCY_MS);
      throw notFound("This record was deleted on Oct 2.", {
        title: "Record deleted",
        icon: "i-ph-trash",
        actions: [
          { label: "Open record r1", to: "/blocks/blocks-guard?record=r1" },
        ],
      });
    }
    return later({ id, name: "Acme Logistics SA" }, DEMO_LATENCY_MS);
  }

  @Get("records/:id/facts")
  getRecordFacts(@Parameter("id", "param") id: string) {
    return later(
      {
        items: [
          { label: "Record", value: id, type: "mono" },
          { label: "Name", value: "Acme Logistics SA" },
          {
            label: "Status",
            value: "Active",
            type: "status",
            tone: "success",
          },
        ],
      },
      DEMO_LATENCY_MS,
    );
  }
}
