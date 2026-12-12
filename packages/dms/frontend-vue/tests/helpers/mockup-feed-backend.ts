import type { JsonValue } from "../../layers/dms-core/app/types/json";
import type { RealtimeFeed } from "../../layers/dms-core/app/entries/utils/realtimeFeeds";
import { isJsonObject } from "../../layers/dms-ui/app/entries/utils/json";

/**
 * The feed a mockup viewer follows on the tab's realtime engine, driven by
 * the test as the backend would: `open` and `error` are the session it rides
 * opening and going, any other type an event of the mockup.
 */
export class FakeMockupFeed {
  static instances: FakeMockupFeed[] = [];
  /** How many times the viewer asked for the events again, which sends the state whole. */
  reattached = 0;
  isClosed = false;

  constructor(private readonly feed: RealtimeFeed) {
    FakeMockupFeed.instances.push(this);
  }

  get url(): string {
    return this.feed.url;
  }

  /** The viewer the feed names, as the backend reads it from the body. */
  get viewer(): JsonValue | undefined {
    return this.feed.body?.viewer;
  }

  emit(type: string, data: Parameters<typeof JSON.stringify>[0]): void {
    if (type === "open" || type === "error") {
      this.feed.onConnection?.(type === "open");
      return;
    }
    const payload: unknown = JSON.parse(JSON.stringify(data));
    if (isJsonObject(payload)) this.feed.onEvent(type, payload);
  }
}

/** The tab's realtime engine as far as a mockup viewer follows it. */
export const fakeMockupFeeds = {
  follow: (feed: RealtimeFeed) => {
    const fake = new FakeMockupFeed(feed);
    return {
      reattach: () => {
        fake.reattached += 1;
      },
      stop: () => {
        fake.isClosed = true;
      },
    };
  },
};
