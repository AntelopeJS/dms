import { readdir, stat } from "node:fs/promises";
import { join } from "node:path";
import { Logging } from "@antelopejs/interface-core/logging";
import { detach } from "./detach";
import {
  isNothingThere,
  MISSING_FILE,
  mockupDirectory,
  parseFsError,
  SPEC_FILE,
} from "./files";
import type { MockupName } from "./model";
import { parseMockupName } from "./model";
import { readSummaryFields } from "./summary-fields";

/** How often the mockups directory is read for a mockup that appeared. */
const CREATED_POLL_MS = 500;

/** A mockup whose spec did not exist before: sent once, with the title it had then. */
export interface MockupCreated {
  name: MockupName;
  title?: string;
}

export type MockupCreatedListener = (created: MockupCreated) => void;

/** The mockups known to exist, and who is told of a new one. */
interface CreatedWatch {
  listeners: Set<MockupCreatedListener>;
  known: Set<MockupName>;
  timer: NodeJS.Timeout;
  scanning: boolean;
}

/**
 * Tells its listeners of each mockup whose spec did not exist before. The
 * mockups there already are not sent, nor is a change to one: only a name
 * that was absent from the mockups directory, or had no spec, and has one
 * now. The directory is read every {@link CREATED_POLL_MS} ms while anyone
 * listens, so a mockup directory that is made later is seen too.
 */
export class CreatedWatcher {
  private watch: CreatedWatch | undefined;

  constructor(
    private readonly mockupsDir: string,
    private readonly readSpec: (
      name: MockupName,
    ) => Promise<string | undefined>,
  ) {}

  /** Sends `listener` each mockup created from now on, until the returned function is called. */
  async subscribe(listener: MockupCreatedListener): Promise<() => void> {
    const watched = this.watch ?? (await this.start());
    watched.listeners.add(listener);
    return () => {
      watched.listeners.delete(listener);
      if (!watched.listeners.size) this.stop(watched);
    };
  }

  /** Stops the directory reads; subscribing again restarts them. */
  close(): void {
    if (this.watch) this.stop(this.watch);
  }

  private async start(): Promise<CreatedWatch> {
    const known = new Set(await this.specNames());
    if (this.watch) return this.watch;
    const watched: CreatedWatch = {
      listeners: new Set(),
      known,
      scanning: false,
      timer: setInterval(() => detach(this.scan(watched)), CREATED_POLL_MS),
    };
    watched.timer.unref();
    this.watch = watched;
    return watched;
  }

  private stop(watched: CreatedWatch): void {
    clearInterval(watched.timer);
    if (this.watch === watched) this.watch = undefined;
  }

  /** The mockups whose directory holds a spec, in the order the directory lists them. */
  private async specNames(): Promise<MockupName[]> {
    let entries: string[];
    try {
      entries = await readdir(this.mockupsDir);
    } catch (error) {
      if (parseFsError(error).code === MISSING_FILE) return [];
      throw error;
    }
    const names = await Promise.all(
      entries.map(async (entry) => {
        const name = parseMockupName(entry);
        if (!name) return undefined;
        try {
          await stat(join(mockupDirectory(this.mockupsDir, name), SPEC_FILE));
          return name;
        } catch (error) {
          if (isNothingThere(parseFsError(error))) return undefined;
          throw error;
        }
      }),
    );
    return names.flatMap((name) => name ?? []);
  }

  private async scan(watched: CreatedWatch): Promise<void> {
    if (watched.scanning) return;
    watched.scanning = true;
    try {
      const names = await this.specNames();
      const present = new Set(names);
      for (const name of watched.known) {
        if (!present.has(name)) watched.known.delete(name);
      }
      for (const name of names) {
        if (watched.known.has(name)) continue;
        const text = await this.readSpec(name);
        watched.known.add(name);
        const created: MockupCreated = { name };
        const title = text === undefined ? "" : readSummaryFields(text).title;
        if (title) created.title = title;
        for (const listener of watched.listeners) listener(created);
      }
    } catch (error) {
      Logging.Warn("[DMS] the mockups directory could not be read", error);
    } finally {
      watched.scanning = false;
    }
  }
}
