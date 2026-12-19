import type { BlockSample } from "../block-registry";

/**
 * What the Components tab draws a Calendar with: recurring events, so any day shows some,
 * in the `{ events }` that `source.fetchUrl` answers.
 *
 * @internal
 */
export const CALENDAR_SAMPLE: BlockSample = {
  options: {
    source: { fetchUrl: "fixture:events" },
    views: ["week", "list"],
    defaultView: "week",
    time: { weekStartsOn: 1 },
    categories: [
      { id: "work", label: "Work", color: "primary" },
      { id: "team", label: "Team", color: "success" },
    ],
  },
  fixtures: {
    events: {
      events: [
        {
          id: "standup",
          title: "Stand-up",
          start: "2026-01-05T09:00:00Z",
          end: "2026-01-05T09:30:00Z",
          categoryId: "team",
          recurrence: { frequency: "daily", timeZone: "UTC" },
        },
        {
          id: "review",
          title: "Design review",
          start: "2026-01-06T14:00:00Z",
          end: "2026-01-06T15:00:00Z",
          categoryId: "work",
          recurrence: {
            frequency: "weekly",
            weekdays: [2, 4],
            timeZone: "UTC",
          },
        },
        {
          id: "planning",
          title: "Planning",
          start: "2026-01-07T10:30:00Z",
          end: "2026-01-07T12:00:00Z",
          categoryId: "work",
          recurrence: { frequency: "weekly", timeZone: "UTC" },
        },
      ],
    },
  },
};
