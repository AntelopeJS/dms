import type { AxiosInstance } from "axios";
import { expect } from "chai";
import {
  findUploadToken,
  nativeUploadToken,
  parseSavedDocument,
  uploadAttachment,
} from "../../helpers/attachments";
import { authorizedClient, registerUser } from "../../helpers/auth";
import { resetDatabase } from "../../helpers/db";
import { applyConfig } from "../../../config";

const PRESIGN_URL = "/api/files/presign";
const LOCATION = "/api/native-attachments";
const PROFILE_SLUG = "/settings/user/profile";
const AVATAR_FIELD = "profile-avatar#avatar";
const FIELD_MAX_SIZE = 64;
const HTTP_OK = 200;
const HTTP_BAD_REQUEST = 400;
const HTTP_FORBIDDEN = 403;

interface PresignCase {
  field: string;
  mimetype: string;
  size: number;
}

async function ownerClient(): Promise<AxiosInstance> {
  const user = await registerUser({ owner: true });
  return authorizedClient(user.accessToken);
}

async function presign(
  client: AxiosInstance,
  uploadToken: string,
  { mimetype, size }: Omit<PresignCase, "field">,
) {
  return client.post(PRESIGN_URL, {
    filename: "upload.bin",
    size,
    mimetype,
    uploadToken,
  });
}

async function presignTableField(client: AxiosInstance, request: PresignCase) {
  return presign(
    client,
    await nativeUploadToken(client, request.field),
    request,
  );
}

async function avatarToken(client: AxiosInstance): Promise<string> {
  const layout = await client.get("/dms/pagelayout", {
    params: { slug: PROFILE_SLUG },
  });
  expect(layout.status, JSON.stringify(layout.data)).to.equal(HTTP_OK);
  const token = findUploadToken(layout.data, AVATAR_FIELD);
  if (!token) throw new Error("No upload token for the profile avatar");
  return token;
}

const ACCEPTED: PresignCase[] = [
  { field: "file", mimetype: "text/plain", size: FIELD_MAX_SIZE },
  { field: "files", mimetype: "application/pdf", size: 1024 },
  { field: "image", mimetype: "image/jpeg", size: 1024 },
  { field: "gallery", mimetype: "image/png", size: FIELD_MAX_SIZE },
];

const TOO_LARGE = "$dms.refusals.upload.file_too_large";
const TYPE_NOT_ALLOWED = "$dms.refusals.upload.type_not_allowed";

const REJECTED: Array<PresignCase & { refusal: string }> = [
  {
    field: "file",
    mimetype: "text/plain",
    size: FIELD_MAX_SIZE + 1,
    refusal: TOO_LARGE,
  },
  {
    field: "image",
    mimetype: "text/plain",
    size: 16,
    refusal: TYPE_NOT_ALLOWED,
  },
  {
    field: "gallery",
    mimetype: "image/jpeg",
    size: 16,
    refusal: TYPE_NOT_ALLOWED,
  },
  {
    field: "gallery",
    mimetype: "image/png",
    size: FIELD_MAX_SIZE + 1,
    refusal: TOO_LARGE,
  },
];

describe("[integration] native field constraints at presign", () => {
  beforeEach(resetDatabase);

  it("presigns uploads that satisfy the table-view column constraints", async () => {
    const client = await ownerClient();
    for (const request of ACCEPTED) {
      const response = await presignTableField(client, request);
      expect(response.status, JSON.stringify(request)).to.equal(HTTP_OK);
    }
  });

  it("rejects uploads that break the table-view column constraints with 400", async () => {
    const client = await ownerClient();
    for (const request of REJECTED) {
      const response = await presignTableField(client, request);
      expect(response.status, JSON.stringify(request)).to.equal(
        HTTP_BAD_REQUEST,
      );
      expect(response.data, JSON.stringify(request)).to.have.property(
        "message",
        request.refusal,
      );
    }
  });

  it("applies a standalone form field's own constraints", async () => {
    const client = await ownerClient();
    const token = await avatarToken(client);
    const accepted = await presign(client, token, {
      mimetype: "image/png",
      size: 16,
    });
    expect(accepted.status, JSON.stringify(accepted.data)).to.equal(HTTP_OK);
    const rejected = await presign(client, token, {
      mimetype: "text/plain",
      size: 16,
    });
    expect(rejected.status).to.equal(HTTP_BAD_REQUEST);
    expect(rejected.data).to.have.property("message", TYPE_NOT_ALLOWED);
    expect(rejected.data.params).to.deep.include({ mimetype: "text/plain" });
    expect(rejected.data.params.allowed).to.contain("image/png");
  });

  it("still rejects at promotion a key staged through a laxer field", async () => {
    const client = await ownerClient();
    const upload = await uploadAttachment({
      client,
      content: Buffer.from("not an image"),
      mimetype: "text/plain",
      claims: {},
      filename: "note.txt",
      token: await nativeUploadToken(client, "files"),
    });
    const saved = await client.post(`${LOCATION}/new`, {
      gallery: [{ key: upload.key }],
    });
    expect(saved.status, JSON.stringify(saved.data)).to.equal(HTTP_FORBIDDEN);
  });
});

interface SavedFile {
  field: string;
  mimetype: string;
  content: string | Buffer;
}

/** Uploads a file through the form's own field, then saves a new row that holds it. */
async function saveFile(
  client: AxiosInstance,
  { field, mimetype, content }: SavedFile,
) {
  const upload = await uploadAttachment({
    client,
    content: Buffer.from(content),
    mimetype,
    claims: {},
    token: await nativeUploadToken(client, field),
  });
  const value = field === "image" ? { en: { key: upload.key } } : [upload.key];
  return client.post(
    `${LOCATION}/new`,
    { [field]: value },
    { headers: { "x-content-language": "*" } },
  );
}

const SVG = '<svg xmlns="http://www.w3.org/2000/svg"/>';

describe("[integration] what a saved file holds", () => {
  beforeEach(resetDatabase);

  it("refuses a picture or a PDF that holds a document of markup, however it opens, and saves any other content (fails when only the type the browser declares is read)", async () => {
    const client = await ownerClient();
    const refused: SavedFile[] = [
      { field: "image", mimetype: "image/png", content: SVG },
      {
        field: "image",
        mimetype: "image/png",
        content: `\uFEFF\n <!DOCTYPE html><p>`,
      },
      {
        field: "files",
        mimetype: "application/pdf",
        content: Buffer.from(`\uFEFF<html>`, "utf16le"),
      },
    ];
    for (const file of refused) {
      const saved = await saveFile(client, file);
      expect(saved.status, file.mimetype).to.equal(HTTP_BAD_REQUEST);
      expect(saved.data).to.have.property(
        "message",
        "$dms.refusals.upload.content_mismatch",
      );
    }
    const accepted: SavedFile[] = [
      { field: "image", mimetype: "image/png", content: "\u0089PNG <svg>" },
      { field: "image", mimetype: "image/svg+xml", content: SVG },
      { field: "files", mimetype: "text/markdown", content: "<h1>Notes</h1>" },
      { field: "files", mimetype: "application/pdf", content: "%PDF-1.7 <<" },
    ];
    for (const file of accepted) {
      const saved = await saveFile(client, file);
      expect(
        saved.status,
        `${file.mimetype} ${JSON.stringify(saved.data)}`,
      ).to.equal(HTTP_OK);
    }
  });
});

const SCRIPTABLE = "$dms.refusals.upload.scriptable_type";

describe("[integration] a type that can run a script, once a field must list it", () => {
  beforeEach(resetDatabase);
  beforeEach(() => applyConfig({ uploads: { scriptableTypes: "listed" } }));
  afterEach(() => applyConfig({ uploads: { scriptableTypes: "allowed" } }));

  it("is refused by a field that takes it through image/* or lists no type, and other types are not (fails when a wildcard or an empty list lets it in)", async () => {
    const client = await ownerClient();
    const cases = [
      { field: "image", mimetype: "image/svg+xml", refused: true },
      {
        field: "image",
        mimetype: "image/SVG+xml; charset=utf-8",
        refused: true,
      },
      { field: "files", mimetype: "text/html", refused: true },
      { field: "files", mimetype: "text/plain, text/html", refused: true },
      { field: "files", mimetype: "text/plain;,text/html", refused: true },
      { field: "image", mimetype: "image/png", refused: false },
      { field: "files", mimetype: "text/plain", refused: false },
    ];
    for (const { refused, ...request } of cases) {
      const response = await presignTableField(client, {
        ...request,
        size: 16,
      });
      expect(response.status, request.mimetype).to.equal(
        refused ? HTTP_BAD_REQUEST : HTTP_OK,
      );
      if (refused) expect(response.data.message).to.equal(SCRIPTABLE);
    }
  });

  it("stays in a row that holds it already (fails when an edit of the row is refused for a file saved before)", async () => {
    const client = await ownerClient();
    applyConfig({ uploads: { scriptableTypes: "allowed" } });
    const saved = await saveFile(client, {
      field: "image",
      mimetype: "image/svg+xml",
      content: SVG,
    });
    const { _id: id } = parseSavedDocument(saved);
    applyConfig({ uploads: { scriptableTypes: "listed" } });
    const edited = await client.put(
      `${LOCATION}/edit`,
      { readerId: "someone" },
      { params: { id }, headers: { "x-content-language": "*" } },
    );
    expect(edited.status, JSON.stringify(edited.data)).to.equal(HTTP_OK);
  });
});
