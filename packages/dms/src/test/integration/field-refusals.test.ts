import type { AxiosInstance } from "axios";
import { expect } from "chai";
import { pageRoutePath } from "@antelopejs/interface-dms/page";
import { authorizedClient, registerUser } from "../helpers/auth";
import { resetDatabase } from "../helpers/db";

const SECURITY = pageRoutePath("/settings/user/security");
const NOTIFICATIONS = pageRoutePath("/settings/user/notifications");
const ROLES = pageRoutePath("/settings/workspace/roles");
const PRESIGN = "/api/files/presign";
const HTTP_BAD_REQUEST = 400;

describe("[integration] a refused body answers a translation key", () => {
  let client: AxiosInstance;

  beforeEach(async () => {
    await resetDatabase();
    client = authorizedClient(
      (await registerUser({ owner: true })).accessToken,
    );
  });

  it("keeps the rule's own key over the generic one (fails on a route that maps every issue to a generic key)", async () => {
    const response = await client.post(`${SECURITY}/email/confirm`, {
      code: "12",
    });

    expect(response.status).to.equal(HTTP_BAD_REQUEST);
    expect(response.data).to.deep.equal({
      field: "code",
      message: "$dms.field_errors.code_incomplete",
    });
  });

  it("keeps a schema's own key over the generic one of its checks (fails on a route whose parse-level map outranks the schema's error, which answers too_short)", async () => {
    const response = await client.post(`${SECURITY}/password`, {
      password: "short",
    });

    expect(response.status).to.equal(HTTP_BAD_REQUEST);
    expect(response.data).to.deep.equal({
      field: "password",
      message: "$dms.field_errors.password_rules",
    });
  });

  it("answers the bare not-an-object key for a record body that is no object (fails on a root check that knows only object schemas)", async () => {
    const response = await client.patch(`${NOTIFICATIONS}/preferences`, [true]);

    expect(response.status).to.equal(HTTP_BAD_REQUEST);
    expect(response.data).to.equal("$dms.refusals.body.not_an_object");
  });

  it("answers the required key for a missing field (fails on a route that answers zod's English 'expected string' or an invalid key)", async () => {
    const response = await client.post(`${ROLES}/create`, {});

    expect(response.status).to.equal(HTTP_BAD_REQUEST);
    expect(response.data).to.deep.equal({
      field: "name",
      message: "$dms.field_errors.required",
    });
  });

  it("answers the key of a rule's own message for an empty field (fails on a route that replaces it with the generic required key)", async () => {
    const response = await client.post(`${ROLES}/create`, { name: " " });

    expect(response.status).to.equal(HTTP_BAD_REQUEST);
    expect(response.data).to.deep.equal({
      field: "name",
      message: "$page.settings.roles.error.name_required",
    });
  });

  it("answers the bare key when the issue names no field (fails on a route that answers an object whose field is empty or the issue list)", async () => {
    const response = await client.patch(`${NOTIFICATIONS}/preferences`, {});

    expect(response.status).to.equal(HTTP_BAD_REQUEST);
    expect(response.data).to.equal(
      "$dms.refusals.notifications.preference_required",
    );
  });

  it("answers the bare not-an-object key for a body that is no object (fails on a route that leaves zod's English 'expected object')", async () => {
    const response = await client.post(`${ROLES}/create`, [1]);

    expect(response.status).to.equal(HTTP_BAD_REQUEST);
    expect(response.data).to.equal("$dms.refusals.body.not_an_object");
  });

  it("answers the file-name key for a file name with a slash (fails on a schema that keeps its English sentence)", async () => {
    const response = await client.post(PRESIGN, {
      filename: "a/b.txt",
      size: 1,
      mimetype: "text/plain",
      uploadToken: "token",
    });

    expect(response.status).to.equal(HTTP_BAD_REQUEST);
    expect(response.data).to.deep.equal({
      field: "filename",
      message: "$dms.field_errors.invalid_file_name",
    });
  });
});
