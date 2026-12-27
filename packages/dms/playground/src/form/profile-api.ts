import {
  Context,
  Controller,
  Get,
  HTTPResult,
  JSONBody,
  Put,
  type RequestContext,
} from "@antelopejs/interface-api";
import { Model } from "@antelopejs/interface-database-decorators";
import { SaveComponentFiles } from "@antelopejs/interface-dms/attachments";
import type { User } from "@antelopejs/interface-dms/auth/db";
import { formSchema } from "@antelopejs/interface-dms/base/form";
import { AuthUserWithPermission } from "@antelopejs/interface-dms/guards";
import { GetComponentPermissionIds } from "@antelopejs/interface-dms/page";
import {
  pickAttachmentValues,
  PROFILE_ATTACHMENT_FIELDS,
} from "./profile-attachments";
import {
  Gender,
  MaritalStatus,
  type Profile,
  ProfileModel,
  Theme,
} from "./profile-database";
import { JSON_TYPE } from "./demo-record-api";
import { PageFormProfileEdit } from "./profile-edit/page";
import { contributedForm } from "./profile-edit/slot";

const HTTP_BAD_REQUEST = 400;

/** What the forms of the page may write, the field of the slot included. */
const ProfileSchema = formSchema(
  [
    PageFormProfileEdit.basicInfo,
    PageFormProfileEdit.locationInfo,
    PageFormProfileEdit.professionalInfo,
    PageFormProfileEdit.socialAndSettings,
    contributedForm,
  ].flatMap((form) => form.fields),
).partial();

/** The submitted fields as the forms parse them, or a 400 naming those they refuse. */
async function checkedUpdates(
  body: Partial<Profile>,
): Promise<Partial<Profile>> {
  const parsed = await ProfileSchema.safeParseAsync(body);
  if (!parsed.success) {
    throw new HTTPResult(
      HTTP_BAD_REQUEST,
      JSON.stringify(parsed.error.issues),
      JSON_TYPE,
    );
  }
  return parsed.data;
}

/**
 * The fixed id makes creating the default profile idempotent: concurrent first
 * fetches (the profile page mounts four forms at once) race on the primary key
 * instead of each inserting a profile of its own.
 */
const DEFAULT_PROFILE_ID = "playground-default-profile";

function createDefaultProfile(): Partial<Profile> {
  return {
    _id: DEFAULT_PROFILE_ID,
    userId: "test-user",
    avatar: "",
    firstName: "John",
    lastName: "Doe",
    email: "john.doe@example.com",
    phone: "+1-555-123-4567",
    birthDate: new Date("1990-05-15"),
    vacationDates: { start: "2025-07-01", end: "2025-07-15" },
    gender: Gender.male,
    maritalStatus: MaritalStatus.single,
    country: "us",
    theme: Theme.dark,
    language: "en",
    timezone: "America/New_York",
    currency: "usd",
    city: "New York",
    jobTitle: "Software Engineer",
    company: "Tech Corp",
    website: "https://johndoe.dev",
    linkedinUrl: "https://linkedin.com/in/johndoe",
    githubUrl: "https://github.com/johndoe",
    twitterUrl: "https://twitter.com/johndoe",
    address: "123 Main Street, Apt 4B",
    bio: "Passionate software engineer with 5 years of experience in web development.",
    experience: 5,
    salary: 8500000,
    profileCompleteness: 85,
    postalCode: "10001",
    skills: ["javascript", "typescript", "react"],
    notifications: ["email", "push"],
    department: "eng-frontend",
    newsletter: true,
    twoFactorAuth: false,
    profilePublic: true,
    createdAt: new Date(),
    updatedAt: new Date(),
  };
}

export class ProfileAPIController extends Controller("/api/profile") {
  @Model(ProfileModel)
  declare model: ProfileModel;

  @AuthUserWithPermission(PageFormProfileEdit)
  declare user: User;

  @Get("first")
  async getFirstProfile() {
    return this.formatProfileResponse(await this.getOrCreateDefaultProfile());
  }

  @Put("first/update")
  async updateFirstProfile(
    @Context() context: RequestContext,
    @JSONBody() profileUpdates: Partial<Profile>,
  ) {
    const updates = await checkedUpdates(profileUpdates);
    const stored = await this.getOrCreateDefaultProfile();
    const before = pickAttachmentValues(stored);
    await SaveComponentFiles(
      {
        context,
        componentIds: GetComponentPermissionIds(PageFormProfileEdit.basicInfo),
        fields: PROFILE_ATTACHMENT_FIELDS,
        submitted: { ...before, ...updates },
        before,
      },
      async (promoted) => {
        await this.model.update(DEFAULT_PROFILE_ID, {
          ...promoted,
          updatedAt: new Date(),
        });
        const saved = await this.model.get(DEFAULT_PROFILE_ID);
        if (!saved) throw new Error("Updated profile was not found");
        return { document: pickAttachmentValues(saved), result: saved };
      },
    );
    return { message: "Profile updated successfully" };
  }

  private async getOrCreateDefaultProfile(): Promise<Profile> {
    const existing = await this.model.get(DEFAULT_PROFILE_ID);
    if (existing) return existing;
    try {
      await this.model.insert(createDefaultProfile());
    } catch (error) {
      const concurrentlyCreated = await this.model.get(DEFAULT_PROFILE_ID);
      if (concurrentlyCreated) return concurrentlyCreated;
      throw error;
    }
    const created = await this.model.get(DEFAULT_PROFILE_ID);
    if (!created) throw new Error("Default profile was not created");
    return created;
  }

  private formatProfileResponse(profile: Pick<Profile, keyof Profile>) {
    return {
      ...profile,
    };
  }
}
