import { crc32, inflateRawSync } from "node:zlib";

const END_OF_CENTRAL_DIRECTORY = 0x06054b50;
const CENTRAL_HEADER_BYTES = 46;
const LOCAL_HEADER_BYTES = 30;
const DEFLATED = 8;

export interface ZipEntry {
  name: string;
  mode: number;
  content: Buffer;
}

/** The entries of a ZIP in central directory order, each checked by its CRC. */
export function readZip(zip: Buffer): ZipEntry[] {
  const end = zip.lastIndexOf(
    Buffer.from(Uint32Array.of(END_OF_CENTRAL_DIRECTORY).buffer),
  );
  let header = zip.readUInt32LE(end + 16);
  return Array.from({ length: zip.readUInt16LE(end + 10) }, () => {
    const nameBytes = zip.readUInt16LE(header + 28);
    const name = zip.toString(
      "utf8",
      header + CENTRAL_HEADER_BYTES,
      header + CENTRAL_HEADER_BYTES + nameBytes,
    );
    const local = zip.readUInt32LE(header + 42);
    const start =
      local +
      LOCAL_HEADER_BYTES +
      zip.readUInt16LE(local + 26) +
      zip.readUInt16LE(local + 28);
    const stored = zip.subarray(start, start + zip.readUInt32LE(header + 20));
    const content =
      zip.readUInt16LE(header + 10) === DEFLATED
        ? inflateRawSync(stored)
        : stored;
    if (crc32(content) !== zip.readUInt32LE(header + 16)) {
      throw new Error(`Wrong CRC for '${name}'`);
    }
    const mode = zip.readUInt16LE(header + 40);
    header +=
      CENTRAL_HEADER_BYTES +
      nameBytes +
      zip.readUInt16LE(header + 30) +
      zip.readUInt16LE(header + 32);
    return { name, mode, content };
  });
}
