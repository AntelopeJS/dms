import { generateKeyPairSync, randomBytes, sign } from "node:crypto";

const SEQUENCE = 0x30;
const SET = 0x31;
const INTEGER = 0x02;
const BIT_STRING = 0x03;
const OCTET_STRING = 0x04;
const OBJECT_IDENTIFIER = 0x06;
const UTF8_STRING = 0x0c;
const UTC_TIME = 0x17;
const EXPLICIT_VERSION = 0xa0;
const EXPLICIT_EXTENSIONS = 0xa3;
const DNS_NAME = 0x82;
const IP_ADDRESS = 0x87;
const SHORT_FORM_MAX = 0x7f;
const BYTE = 0x100;
const VERSION_3 = 2;
const SERIAL_BYTES = 16;
const MS_PER_DAY = 24 * 60 * 60 * 1000;
const VALID_DAYS = 30;
const PEM_LINE = 64;
const IPV6_LOOPBACK = "00000000000000000000000000000001";

const ECDSA_WITH_SHA256 = [1, 2, 840, 10045, 4, 3, 2];
const COMMON_NAME = [2, 5, 4, 3];
const SUBJECT_ALTERNATIVE_NAME = [2, 5, 29, 17];

/** A PEM certificate and its PEM private key. */
export interface SelfSignedCertificate {
  certificate: string;
  key: string;
}

function lengthOf(size: number): Buffer {
  if (size <= SHORT_FORM_MAX) return Buffer.from([size]);
  const bytes: number[] = [];
  for (let rest = size; rest > 0; rest = Math.floor(rest / BYTE)) {
    bytes.unshift(rest % BYTE);
  }
  return Buffer.from([0x80 | bytes.length, ...bytes]);
}

function der(tag: number, ...contents: Buffer[]): Buffer {
  const body = Buffer.concat(contents);
  return Buffer.concat([Buffer.from([tag]), lengthOf(body.length), body]);
}

function oid(arcs: readonly number[]): Buffer {
  const [first = 0, second = 0, ...rest] = arcs;
  const bytes = [first * 40 + second];
  for (const arc of rest) {
    const groups = [arc % 0x80];
    for (
      let high = Math.floor(arc / 0x80);
      high > 0;
      high = Math.floor(high / 0x80)
    ) {
      groups.unshift((high % 0x80) | 0x80);
    }
    bytes.push(...groups);
  }
  return der(OBJECT_IDENTIFIER, Buffer.from(bytes));
}

function utcTime(date: Date): Buffer {
  const iso = date.toISOString();
  const text = `${iso.slice(2, 4)}${iso.slice(5, 7)}${iso.slice(8, 10)}${iso.slice(11, 13)}${iso.slice(14, 16)}${iso.slice(17, 19)}Z`;
  return der(UTC_TIME, Buffer.from(text, "ascii"));
}

function positiveSerial(): Buffer {
  const bytes = randomBytes(SERIAL_BYTES);
  bytes[0] = ((bytes[0] ?? 0) % SHORT_FORM_MAX) + 1;
  return der(INTEGER, bytes);
}

function nameOf(commonName: string): Buffer {
  return der(
    SEQUENCE,
    der(
      SET,
      der(
        SEQUENCE,
        oid(COMMON_NAME),
        der(UTF8_STRING, Buffer.from(commonName)),
      ),
    ),
  );
}

function alternativeNames(): Buffer {
  const names = der(
    SEQUENCE,
    der(DNS_NAME, Buffer.from("localhost", "ascii")),
    der(IP_ADDRESS, Buffer.from([127, 0, 0, 1])),
    der(IP_ADDRESS, Buffer.from(IPV6_LOOPBACK, "hex")),
  );
  return der(
    EXPLICIT_EXTENSIONS,
    der(
      SEQUENCE,
      der(SEQUENCE, oid(SUBJECT_ALTERNATIVE_NAME), der(OCTET_STRING, names)),
    ),
  );
}

function pem(label: string, body: Buffer): string {
  const lines = body
    .toString("base64")
    .match(new RegExp(`.{1,${PEM_LINE}}`, "g"));
  return `-----BEGIN ${label}-----\n${(lines ?? []).join("\n")}\n-----END ${label}-----\n`;
}

/**
 * A self-signed X.509 v3 certificate for `localhost`, `127.0.0.1` and `::1`, built
 * with `node:crypto` alone: an EC P-256 key signing with ecdsa-with-SHA256. A
 * client that trusts it as a root reaches a local HTTPS server holding its key.
 */
export function selfSignedCertificate(now = new Date()): SelfSignedCertificate {
  const { publicKey, privateKey } = generateKeyPairSync("ec", {
    namedCurve: "prime256v1",
  });
  const algorithm = der(SEQUENCE, oid(ECDSA_WITH_SHA256));
  const subject = nameOf("localhost");
  const validity = der(
    SEQUENCE,
    utcTime(new Date(now.getTime() - MS_PER_DAY)),
    utcTime(new Date(now.getTime() + VALID_DAYS * MS_PER_DAY)),
  );
  const tbs = der(
    SEQUENCE,
    der(EXPLICIT_VERSION, der(INTEGER, Buffer.from([VERSION_3]))),
    positiveSerial(),
    algorithm,
    subject,
    validity,
    subject,
    publicKey.export({ type: "spki", format: "der" }),
    alternativeNames(),
  );
  const signature = sign("sha256", tbs, privateKey);
  const certificate = der(
    SEQUENCE,
    tbs,
    algorithm,
    der(BIT_STRING, Buffer.from([0]), signature),
  );
  return {
    certificate: pem("CERTIFICATE", certificate),
    key: privateKey.export({ type: "pkcs8", format: "pem" }).toString(),
  };
}
