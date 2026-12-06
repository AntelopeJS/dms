import type { WriteEvent } from "@antelopejs/interface-database";
import type {
  AuditEvent,
  AuditSource,
} from "@antelopejs/interface-dms/audit-trail";

export function isObservedTable(_schema: string, _table: string): boolean {
  return true;
}

export function observedEventsOf(
  _write: WriteEvent,
  _source: AuditSource,
  _at: Date,
): AuditEvent[] {
  return [];
}

export function recordObservedWrite(_write: WriteEvent): void {}
