import { stripStagingPrefix } from "@antelopejs/interface-file-storage";
import axios, { type AxiosInstance } from "axios";
import { expect } from "chai";
import {
  nativeUploadToken,
  parsePresign,
  parseSavedDocument,
  parseTableLayout,
  stageFormFile,
  storedFileUrl as storedUrl,
} from "../../helpers/attachments";
import { ownerClient } from "../../helpers/auth";
import { resetDatabase } from "../../helpers/db";

const CONTENT = Buffer.from("page-mode form file");
const PRESIGN_URL = "/api/files/presign";
const LOCATION = "/api/native-attachments";
const FILE_FIELD = `${LOCATION}#file`;

const TABLE_SLUG = "/nativefiles";

type FormPageKind = "new" | "edit";

async function formPageSlug(
  client: AxiosInstance,
  kind: FormPageKind,
): Promise<string> {
  const layout = await client.get("/dms/pagelayout", {
    params: { slug: TABLE_SLUG },
  });
  expect(layout.status, JSON.stringify(layout.data)).to.equal(200);
  const slug =
    parseTableLayout(layout).components.content.options?.formPages?.[kind];
  if (!slug) throw new Error(`No ${kind} form page on ${TABLE_SLUG}`);
  return slug;
}

const stageFrom = (client: AxiosInstance, slug: string) =>
  stageFormFile({
    client,
    slug,
    componentKey: "form",
    field: FILE_FIELD,
    content: CONTENT,
  });

describe("[integration] native files submitted from page-mode TableView forms", () => {
  beforeEach(resetDatabase);

  it("promotes a file staged from the table's new form sub-page", async () => {
    const client = await ownerClient();
    const key = await stageFrom(client, await formPageSlug(client, "new"));
    const saved = await client.post(`${LOCATION}/new`, { file: key });
    expect(saved.status, JSON.stringify(saved.data)).to.equal(200);
    await storedUrl(client, key);
  });

  it("replaces a file from the table's edit form sub-page and cleans the old one", async () => {
    const client = await ownerClient();
    const createdKey = await stageFrom(
      client,
      await formPageSlug(client, "new"),
    );
    const created = await client.post(`${LOCATION}/new`, {
      file: createdKey,
    });
    expect(created.status, JSON.stringify(created.data)).to.equal(200);
    const createdUrl = await storedUrl(client, createdKey);

    const editedKey = await stageFrom(
      client,
      await formPageSlug(client, "edit"),
    );
    const edited = await client.put(
      `${LOCATION}/edit`,
      { file: editedKey },
      { params: { id: parseSavedDocument(created)._id } },
    );
    expect(edited.status, JSON.stringify(edited.data)).to.equal(200);
    await storedUrl(client, editedKey);
    expect(
      (await axios.get(createdUrl, { validateStatus: () => true })).status,
      "the replaced file is cleaned up",
    ).to.equal(404);
  });
});

describe("[integration] saving a native file that was never stored", () => {
  beforeEach(resetDatabase);

  it("answers 400 without leaking the storage key", async () => {
    const client = await ownerClient();
    const presigned = await client.post(PRESIGN_URL, {
      filename: "never-uploaded.txt",
      size: CONTENT.byteLength,
      mimetype: "text/plain",
      uploadToken: await nativeUploadToken(client),
    });
    expect(presigned.status, JSON.stringify(presigned.data)).to.equal(200);
    const { resourceKey: key } = parsePresign(presigned);

    const saved = await client.post(`${LOCATION}/new`, { file: key });
    expect(saved.status, JSON.stringify(saved.data)).to.equal(400);
    expect(JSON.stringify(saved.data)).to.not.include(stripStagingPrefix(key));
  });
});
