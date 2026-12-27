import { IncomingMessage } from "node:http";
import type { AxiosInstance } from "axios";
import { z } from "zod";
import { authorizedClient } from "./auth";
import { parseBody } from "./parse-body";
import { helloConnectionId } from "./sse-frames";

const REALTIME = "/api/realtime";
const HTTP_OK = 200;
const WAIT_MS = 5_000;
const POLL_MS = 20;

const Greeting = z.object({ ok: z.boolean(), sessionId: z.string() });

/** Waits until `holds` does, and answers whether it did in time. */
async function within(holds: () => boolean): Promise<boolean> {
  const deadline = Date.now() + WAIT_MS;
  while (!holds()) {
    if (Date.now() > deadline) return false;
    await new Promise((resolve) => setTimeout(resolve, POLL_MS));
  }
  return true;
}

/** One browser's realtime stream over HTTP, with the sessions of its tabs. */
export class RealtimeClient {
  private text = "";
  private hasEnded = false;

  private constructor(
    private readonly http: AxiosInstance,
    private readonly stream: IncomingMessage,
  ) {
    stream.setEncoding("utf8");
    stream.on("data", (chunk: string) => {
      this.text += chunk;
    });
    const end = () => {
      this.hasEnded = true;
    };
    stream.on("end", end);
    stream.on("close", end);
    stream.on("error", end);
  }

  static async open(accessToken: string): Promise<RealtimeClient> {
    const http = authorizedClient(accessToken);
    const { data, status } = await http.get<unknown>(`${REALTIME}/connection`, {
      responseType: "stream",
    });
    if (status !== HTTP_OK || !(data instanceof IncomingMessage)) {
      throw new Error(`The stream was refused with ${status}`);
    }
    const client = new RealtimeClient(http, data);
    await within(() => client.frames().length > 0);
    return client;
  }

  /** Every frame received so far. */
  frames(): string[] {
    return this.text.split("\n\n").filter((frame) => frame.length > 0);
  }

  requestSession() {
    return this.http.post<unknown>(`${REALTIME}/session`, undefined, {
      headers: { "x-realtime-connection": helloConnectionId(this.frames()) },
    });
  }

  async openSession(): Promise<string> {
    return parseBody(Greeting, await this.requestSession()).sessionId;
  }

  /** Whether the server ends the stream. */
  ends(): Promise<boolean> {
    return within(() => this.hasEnded);
  }

  isOpen(): boolean {
    return !this.hasEnded;
  }

  /** Whether a frame holding every one of `texts` arrives. */
  receives(...texts: string[]): Promise<boolean> {
    return within(() =>
      this.frames().some((frame) =>
        texts.every((text) => frame.includes(text)),
      ),
    );
  }

  close(): void {
    this.stream.destroy();
  }
}
