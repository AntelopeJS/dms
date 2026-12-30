import { expect } from "chai";
import { streamedAnswer } from "../../../mcp/event-stream";

const HEARTBEAT_MS = 20;
const WAIT_MS = 120;
const ANSWER = { jsonrpc: "2.0", id: 1, result: { done: true } };

function streamed(stream: NodeJS.ReadableStream): Promise<string> {
  return new Promise((resolve, reject) => {
    let text = "";
    stream.on("data", (chunk: Buffer) => {
      text += chunk.toString();
    });
    stream.on("end", () => resolve(text));
    stream.on("error", reject);
  });
}

describe("[unit] mcp event stream — heartbeat", () => {
  it("sends comments while a tool waits on the client, then the result, and stops when the stream ends (fails if a waiting stream stays silent)", async () => {
    const result = await streamedAnswer(
      async (channel) => {
        channel.send({ jsonrpc: "2.0", id: "ask", method: "ping" });
        await new Promise((resolve) => setTimeout(resolve, WAIT_MS));
        return ANSWER;
      },
      {
        canElicit: true,
        canStream: true,
        showsUserContent: false,
        signal: new AbortController().signal,
        heartbeatMs: HEARTBEAT_MS,
      },
    );
    const text = await streamed(result.getWriteStream());

    const events = text.split("\n\n").filter((block) => block !== "");
    expect(events[0]).to.include('"method":"ping"');
    expect(events.at(-1)).to.include(JSON.stringify(ANSWER));
    expect(
      events.filter((block) => block === ": keep-alive"),
    ).to.have.length.greaterThan(1);
  });

  it("answers plain JSON, with no heartbeat, when the tool sends the client nothing (fails if every answer becomes a stream)", async () => {
    const result = await streamedAnswer(() => Promise.resolve(ANSWER), {
      canElicit: true,
      canStream: true,
      showsUserContent: false,
      signal: new AbortController().signal,
      heartbeatMs: HEARTBEAT_MS,
    });

    expect(result.isStream()).to.equal(false);
    expect(JSON.parse(result.getBody())).to.deep.equal(ANSWER);
  });

  it("opens the stream with no message when a tool opens it to wait, keeps it alive with comments and ends it with the result (fails if open() leaves the answer plain JSON, sends the client a message or drops the heartbeat)", async () => {
    const result = await streamedAnswer(
      async (channel) => {
        channel.open();
        channel.open();
        await new Promise((resolve) => setTimeout(resolve, WAIT_MS));
        return ANSWER;
      },
      {
        canElicit: false,
        canStream: true,
        showsUserContent: false,
        signal: new AbortController().signal,
        heartbeatMs: HEARTBEAT_MS,
      },
    );
    const text = await streamed(result.getWriteStream());

    expect(result.isStream()).to.equal(true);
    const events = text.split("\n\n").filter((block) => block !== "");
    const messages = events.filter((block) => block.startsWith("event: "));
    expect(messages).to.have.length(1);
    expect(messages[0]).to.include(JSON.stringify(ANSWER));
    expect(
      events.filter((block) => block === ": keep-alive"),
    ).to.have.length.greaterThan(1);
  });
});

describe("[unit] mcp event stream — lifecycle", () => {
  it("answers 202 Accepted without opening a stream when the tool returns undefined", async () => {
    const result = await streamedAnswer(() => Promise.resolve(undefined), {
      canElicit: false,
      canStream: true,
      showsUserContent: false,
      signal: new AbortController().signal,
      heartbeatMs: HEARTBEAT_MS,
    });

    expect(result.isStream()).to.equal(false);
    expect(result.getStatus()).to.equal(202);
  });

  it("writes the answer and ends the stream when the tool opens the stream and settles immediately", async () => {
    const result = await streamedAnswer(
      (channel) => {
        channel.send({ jsonrpc: "2.0", id: "ask", method: "ping" });
        return Promise.resolve(ANSWER);
      },
      {
        canElicit: true,
        canStream: true,
        showsUserContent: false,
        signal: new AbortController().signal,
        heartbeatMs: HEARTBEAT_MS,
      },
    );
    const text = await streamed(result.getWriteStream());

    expect(result.isStream()).to.equal(true);
    const events = text.split("\n\n").filter((block) => block !== "");
    expect(events[0]).to.include('"method":"ping"');
    expect(events.at(-1)).to.include(JSON.stringify(ANSWER));
  });

  it("ends an opened stream with no message event when the tool returns undefined", async () => {
    const result = await streamedAnswer(
      async (channel) => {
        channel.open();
        await new Promise((resolve) => setImmediate(resolve));
        return undefined;
      },
      {
        canElicit: false,
        canStream: true,
        showsUserContent: false,
        signal: new AbortController().signal,
        heartbeatMs: HEARTBEAT_MS,
      },
    );
    const text = await streamed(result.getWriteStream());

    expect(result.isStream()).to.equal(true);
    expect(text).to.include(": open\n\n");
    expect(text).to.not.include("event: message");
  });

  it("ends an opened stream cleanly when the tool rejects after opening it", async () => {
    const result = await streamedAnswer(
      async (channel) => {
        channel.open();
        await new Promise((resolve) => setImmediate(resolve));
        throw new Error("boom after open");
      },
      {
        canElicit: false,
        canStream: true,
        showsUserContent: false,
        signal: new AbortController().signal,
        heartbeatMs: HEARTBEAT_MS,
      },
    );
    const text = await streamed(result.getWriteStream());

    expect(result.isStream()).to.equal(true);
    expect(text).to.include(": open\n\n");
    expect(text).to.not.include("event: message");
  });

  it("rejects with the tool's error when it fails before opening a stream", async () => {
    let caught: unknown;
    try {
      await streamedAnswer(
        async () => {
          throw new Error("boom before open");
        },
        {
          canElicit: false,
          canStream: true,
          showsUserContent: false,
          signal: new AbortController().signal,
          heartbeatMs: HEARTBEAT_MS,
        },
      );
    } catch (error) {
      caught = error;
    }

    expect(caught).to.be.instanceOf(Error);
    expect(caught instanceof Error ? caught.message : "").to.equal(
      "boom before open",
    );
  });
});
