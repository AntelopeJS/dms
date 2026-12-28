import { ReadFile } from "@antelopejs/interface-file-storage";

const HEAD_BYTES = 512;

const VALID_TYPE = /^[\w.+-]+\/[\w.+-]+$/;

/** The types a browser opens as a document that can run a script, and the names it reads as no type at all. */
const SCRIPTABLE_TYPE =
  /^(?:text\/(?:html|xml|xsl)|application\/xml|.+\+xml|(?:unknown|application)\/unknown)$/;

const BINARY_TYPE = /^(?:image\/|application\/pdf$)/;

/** Where an HTML, SVG or XML document starts, past the byte order mark and spaces a browser skips. */
const MARKUP_START =
  /^(?:\u00EF\u00BB\u00BF|\u00FE\u00FF|\u00FF\u00FE|\s)*<[!?a-z]/i;

function typeName(mimetype: string): string {
  return mimetype.split(";", 1)[0].trim().toLowerCase();
}

/**
 * Whether a browser that opens a file served with this type can run a script it holds: HTML, SVG
 * and other XML, or a type it cannot read, which it guesses from the content. A comma makes a list
 * of types, of which a browser may take any.
 */
export function isScriptableType(mimetype: string): boolean {
  const name = typeName(mimetype);
  return (
    mimetype.includes(",") ||
    (name !== "" && (!VALID_TYPE.test(name) || SCRIPTABLE_TYPE.test(name)))
  );
}

/** The first characters of a stored file, one per byte, without the null bytes UTF-16 puts between them. */
async function fileHead(key: string, storage?: string): Promise<string> {
  const { body } = await ReadFile(key, storage);
  const chunks: Buffer[] = [];
  let length = 0;
  const stream: AsyncIterable<unknown> = body;
  for await (const chunk of stream) {
    if (!Buffer.isBuffer(chunk)) continue;
    chunks.push(chunk);
    length += chunk.length;
    if (length >= HEAD_BYTES) break;
  }
  return Buffer.concat(chunks)
    .subarray(0, HEAD_BYTES)
    .toString("latin1")
    .replaceAll("\0", "");
}

/** Whether a stored file declared as a picture or a PDF holds an HTML, SVG or XML document instead. */
export async function holdsOtherContent(
  mimetype: string,
  key: string,
  storage?: string,
): Promise<boolean> {
  if (!BINARY_TYPE.test(typeName(mimetype)) || isScriptableType(mimetype))
    return false;
  return MARKUP_START.test(await fileHead(key, storage));
}
