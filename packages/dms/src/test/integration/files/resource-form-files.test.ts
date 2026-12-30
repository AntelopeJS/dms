import axios, { type AxiosInstance } from "axios";
import { expect } from "chai";
import {
  layoutUploadToken,
  nativeUploadToken,
  parseSavedDocument,
  stageFormFile,
  storedFileUrl as storedUrl,
  uploadAttachment,
} from "../../helpers/attachments";
import { ownerClient } from "../../helpers/auth";
import { resetDatabase } from "../../helpers/db";

const CONTENT = Buffer.from("resource-form file");
const PRESIGN_URL = "/api/files/presign";
const LOCATION = "/api/native-attachments";
const FILE_FIELD = `${LOCATION}#file`;

const NEW_FORM_SLUG = "/nativefiles-new-form";
const EDIT_FORM_SLUG = "/nativefiles-edit-form";
const FIELD_MAX_SIZE = 64;

const formUploadToken = (client: AxiosInstance, slug: string) =>
  layoutUploadToken(client, slug, "content", FILE_FIELD);

const stageFrom = (client: AxiosInstance, slug: string) =>
  stageFormFile({
    client,
    slug,
    componentKey: "content",
    field: FILE_FIELD,
    content: CONTENT,
  });

describe("[integration] native files submitted from ResourceForm blocks", () => {
  beforeEach(resetDatabase);

  it("promotes a file staged from a new ResourceForm", async () => {
    const client = await ownerClient();
    const key = await stageFrom(client, NEW_FORM_SLUG);
    const saved = await client.post(`${LOCATION}/new`, { file: key });
    expect(saved.status, JSON.stringify(saved.data)).to.equal(200);
    await storedUrl(client, key);
  });

  it("promotes a file staged from an edit ResourceForm over a TableView's row", async () => {
    const client = await ownerClient();
    const tableKey = (
      await uploadAttachment({
        client,
        content: CONTENT,
        mimetype: "text/plain",
        claims: {},
        filename: "table.txt",
        token: await nativeUploadToken(client),
      })
    ).key;
    const created = await client.post(`${LOCATION}/new`, {
      file: tableKey,
    });
    expect(created.status, JSON.stringify(created.data)).to.equal(200);
    const tableUrl = await storedUrl(client, tableKey);

    const formKey = await stageFrom(client, EDIT_FORM_SLUG);
    const edited = await client.put(
      `${LOCATION}/edit`,
      { file: formKey },
      { params: { id: parseSavedDocument(created)._id } },
    );
    expect(edited.status, JSON.stringify(edited.data)).to.equal(200);
    await storedUrl(client, formKey);
    expect(
      (await axios.get(tableUrl, { validateStatus: () => true })).status,
      "the replaced file is cleaned up",
    ).to.equal(404);
  });

  it("deletes a row holding a ResourceForm file through the shared delete route", async () => {
    const client = await ownerClient();
    const key = await stageFrom(client, NEW_FORM_SLUG);
    const saved = await client.post(`${LOCATION}/new`, {
      file: key,
    });
    expect(saved.status, JSON.stringify(saved.data)).to.equal(200);
    const url = await storedUrl(client, key);
    const removed = await client.delete(`${LOCATION}/delete`, {
      params: { id: parseSavedDocument(saved)._id },
    });
    expect(removed.status, JSON.stringify(removed.data)).to.equal(200);
    expect(
      (await axios.get(url, { validateStatus: () => true })).status,
    ).to.equal(404);
  });

  it("applies the column's constraints at presign for a ResourceForm field", async () => {
    const client = await ownerClient();
    const response = await client.post(PRESIGN_URL, {
      filename: "large.txt",
      size: FIELD_MAX_SIZE + 1,
      mimetype: "text/plain",
      uploadToken: await formUploadToken(client, NEW_FORM_SLUG),
    });
    expect(response.status).to.equal(400);
  });
});
