import { stripStagingPrefix } from "@antelopejs/interface-file-storage";
import axios from "axios";
import { expect } from "chai";
import { z } from "zod";
import {
  nativeUploadToken,
  parseSavedDocument,
  uploadAttachment,
} from "../../helpers/attachments";
import { authorizedClient, registerUser } from "../../helpers/auth";
import { resetDatabase } from "../../helpers/db";
import { type BodyResponse, parseBody } from "../../helpers/parse-body";

const LOCATION = "/api/native-attachments";
const CONTENT = Buffer.from("route answer");
const HTTP_OK = 200;
const TEST_TIMEOUT_MS = 20 * 1000;

function answerOf({ status, data }: BodyResponse) {
  return { status, body: data };
}

async function ownerClient() {
  const user = await registerUser({ owner: true });
  return authorizedClient(user.accessToken);
}

async function stagedKey(
  client: Awaited<ReturnType<typeof ownerClient>>,
  field: "file" | "files",
) {
  const upload = await uploadAttachment({
    client,
    content: CONTENT,
    mimetype: "text/plain",
    claims: {},
    filename: "answer.txt",
    token: await nativeUploadToken(client, field),
  });
  return upload.key;
}

describe("[integration] file-bearing table routes answer what the route answers", function () {
  this.timeout(TEST_TIMEOUT_MS);
  beforeEach(resetDatabase);

  it("answers the saved row from new and from every edit", async () => {
    const client = await ownerClient();
    const first = await stagedKey(client, "file");
    const created = await client.post(`${LOCATION}/new`, {
      file: first,
      files: [],
      readerId: "r1",
    });
    const { _id } = parseSavedDocument(created);
    const row = {
      _id,
      id: _id,
      readerId: "r1",
      file: stripStagingPrefix(first),
      files: [],
      publicFile: null,
      image: null,
      gallery: null,
    };
    expect(answerOf(created)).to.deep.equal({ status: HTTP_OK, body: row });

    const second = await stagedKey(client, "file");
    const replaced = await client.put(
      `${LOCATION}/edit`,
      { file: second },
      { params: { id: _id } },
    );
    expect(answerOf(replaced)).to.deep.equal({
      status: HTTP_OK,
      body: { ...row, file: stripStagingPrefix(second) },
    });

    const cleared = await client.put(
      `${LOCATION}/edit`,
      { file: "" },
      { params: { id: _id } },
    );
    expect(answerOf(cleared)).to.deep.equal({
      status: HTTP_OK,
      body: { ...row, file: "" },
    });

    const renamed = await client.put(
      `${LOCATION}/edit`,
      { readerId: "r2" },
      { params: { id: _id } },
    );
    expect(answerOf(renamed)).to.deep.equal({
      status: HTTP_OK,
      body: { ...row, file: "", readerId: "r2" },
    });
  });

  it("answers the deleted-row count from delete, and 404 from an edit of a missing row", async () => {
    const client = await ownerClient();
    const keys = [
      await stagedKey(client, "files"),
      await stagedKey(client, "files"),
    ];
    const { _id } = parseSavedDocument(
      await client.post(`${LOCATION}/new`, { files: keys }),
    );
    const removed = await client.delete(`${LOCATION}/delete`, {
      params: { id: _id },
    });
    expect(answerOf(removed)).to.deep.equal({ status: HTTP_OK, body: 1 });
    const absent = await client.delete(`${LOCATION}/delete`, {
      params: { id: "absent" },
    });
    expect(answerOf(absent)).to.deep.equal({ status: HTTP_OK, body: 0 });
    const edited = await client.put(
      `${LOCATION}/edit`,
      { file: "" },
      { params: { id: "absent" } },
    );
    expect(answerOf(edited)).to.deep.equal({
      status: 404,
      body: "Not Found",
    });
  });

  it("answers the refusal of a forbidden key", async () => {
    const client = await ownerClient();
    const forbidden = await client.post(`${LOCATION}/new`, {
      file: "legacy/unclassified.txt",
    });
    expect(answerOf(forbidden)).to.deep.equal({
      status: 403,
      body: "$dms.refusals.file.access_denied",
    });
  });
});

describe("[integration] a stored file a browser opens as a page", function () {
  this.timeout(TEST_TIMEOUT_MS);
  beforeEach(resetDatabase);

  it("is served on an origin of its own, however its address is spelled, and any other file as before (fails when a stored page runs its scripts on the dashboard's origin)", async () => {
    const client = await ownerClient();
    const served = async (mimetype: string, content: string) => {
      const upload = await uploadAttachment({
        client,
        content: Buffer.from(content),
        mimetype,
        claims: {},
        token: await nativeUploadToken(client, "files"),
      });
      await client.post(`${LOCATION}/new`, {
        readerId: "r1",
        files: [upload.key],
      });
      const { url } = parseBody(
        z.object({ url: z.string() }),
        await client.get("/api/files/metadata", {
          params: { resourceKey: stripStagingPrefix(upload.key) },
        }),
      );
      const spellings = [url, url.replace("/files/", "/files//")];
      return Promise.all(
        spellings.map(async (address) => {
          const { status, headers } = await axios.get(address);
          expect(status).to.equal(HTTP_OK);
          return String(headers["content-security-policy"] ?? "").split(" ");
        }),
      );
    };

    const page = "<script>1</script>";
    for (const mimetype of [
      "text/html",
      "image/svg+xml",
      "text/plain;,text/html",
    ])
      for (const policy of await served(mimetype, page)) {
        expect(policy[0], mimetype).to.equal("sandbox");
        expect(policy).to.not.include("allow-same-origin");
      }
    for (const policy of await served("text/plain", "text"))
      expect(policy).to.deep.equal([""]);
  });
});
