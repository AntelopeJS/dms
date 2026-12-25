import { createSocket } from "node:dgram";
import { once } from "node:events";

const HEADER_BYTES = 12;
const QUESTION_TAIL_BYTES = 4;
const TYPE_A = 1;
const ANSWER_FLAGS = 0x8180;
const NAME_POINTER = 0xc00c;
const CLASS_IN = 1;

/** A DNS server on loopback for the names of one spec. */
export interface DnsServer {
  /** Its address, as `dns.setServers` takes it. */
  address: string;
  /** The names it was asked for and never answered. */
  unanswered: string[];
  close(): Promise<void>;
}

interface Question {
  name: string;
  /** Where its section ends in the query. */
  end: number;
}

function questionOf(query: Buffer): Question {
  const labels: string[] = [];
  let at = HEADER_BYTES;
  while (query[at]) {
    const length = query[at];
    labels.push(query.toString("ascii", at + 1, at + 1 + length));
    at += 1 + length;
  }
  return { name: labels.join("."), end: at + 1 + QUESTION_TAIL_BYTES };
}

function answerOf(query: Buffer, end: number, address: string | undefined) {
  const header = Buffer.from(query.subarray(0, HEADER_BYTES));
  header.writeUInt16BE(ANSWER_FLAGS, 2);
  header.writeUInt16BE(address === undefined ? 0 : 1, 6);
  header.writeUInt32BE(0, 8);
  const question = query.subarray(HEADER_BYTES, end);
  if (address === undefined) return Buffer.concat([header, question]);
  const record = Buffer.alloc(16);
  record.writeUInt16BE(NAME_POINTER, 0);
  record.writeUInt16BE(TYPE_A, 2);
  record.writeUInt16BE(CLASS_IN, 4);
  record.writeUInt16BE(4, 10);
  Buffer.from(address.split(".").map(Number)).copy(record, 12);
  return Buffer.concat([header, question, record]);
}

/**
 * Serves the IPv4 addresses of `names`, with no IPv6 address, and leaves every
 * query for another name without an answer.
 */
export async function serveNames(
  names: Record<string, string>,
): Promise<DnsServer> {
  const socket = createSocket("udp4");
  const unanswered: string[] = [];
  socket.on("message", (query, peer) => {
    const { name, end } = questionOf(query);
    if (!Object.hasOwn(names, name)) {
      unanswered.push(name);
      return;
    }
    const isIpv4 = query.readUInt16BE(end - QUESTION_TAIL_BYTES) === TYPE_A;
    socket.send(
      answerOf(query, end, isIpv4 ? names[name] : undefined),
      peer.port,
      peer.address,
    );
  });
  socket.bind(0, "127.0.0.1");
  await once(socket, "listening");
  return {
    address: `127.0.0.1:${socket.address().port}`,
    unanswered,
    close: async () => {
      socket.close();
      await once(socket, "close");
    },
  };
}
