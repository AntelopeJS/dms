// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import {
  computed,
  createApp,
  defineComponent,
  h,
  nextTick,
  reactive,
  ref,
  watchEffect,
  type App,
} from "vue";
import { z } from "zod";
import SignupPage from "../layers/dms-auth/app/custom-pages/auth/signup.vue";
import { isFunction } from "../layers/dms-core/app/utils/type-check";
import {
  browserRuntime,
  engine,
  stubApiData,
} from "./helpers/api-data-runtime";

const Passthrough = defineComponent({
  inheritAttrs: false,
  setup:
    (_, { slots }) =>
    () =>
      h("div", slots.default?.()),
});

const SubmittingForm = defineComponent({
  inheritAttrs: false,
  setup:
    (_, { attrs, slots }) =>
    () =>
      h(
        "form",
        {
          onSubmit: (event: Event) => {
            event.preventDefault();
            const submit: unknown = attrs.onSubmit;
            if (isFunction(submit)) submit();
          },
        },
        slots.default?.(),
      ),
});

const post = vi.fn();
const navigate = vi.fn();
const redirect = vi.fn();
const checkInvitation = vi.fn();
let app: App;
let host: HTMLDivElement;

beforeEach(() => {
  for (const mock of [post, navigate, redirect, checkInvitation])
    mock.mockReset();
  checkInvitation.mockResolvedValue({ joinBy: "login", hasAccount: true });
  Object.entries({
    computed,
    reactive,
    ref,
    watchEffect,
    $fetch: post,
    navigateDms: navigate,
    usePostLoginRedirect: redirect,
    useHomepage: () => "/",
    useI18n: () => ({
      t: (key: string) => key,
      locale: ref("en"),
      locales: ref([]),
      setLocale: vi.fn(),
    }),
    useDmsRuntimeConfig: () => ({
      public: { dms: { mustValidateEmail: false } },
    }),
    useDmsRoute: () => ({
      query: { token: "invite-token", email: "known@local.test" },
    }),
    useDmsApp: () => ({ runWithContext: <T>(fn: () => T) => fn() }),
    passwordSchema: z.string(),
  }).forEach(([name, value]) => vi.stubGlobal(name, value));
  stubApiData(checkInvitation);
  host = document.createElement("div");
});
afterEach(() => {
  app.unmount();
  vi.unstubAllGlobals();
});

async function settle() {
  for (let tick = 0; tick < 6; tick++) await nextTick();
  await new Promise((done) => setTimeout(done, 0));
}

/**
 * Submits the sign-in form of the invitation's page. As in the dashboard, the
 * redirect moves the page's data to the account that signed in, which reads
 * every open request again.
 */
async function submitForm() {
  app = createApp(SignupPage);
  browserRuntime(app);
  redirect.mockImplementation(async () =>
    app.runWithContext(() => engine.setDmsAsyncDataScope("account-2")),
  );
  app.config.globalProperties.$t = (key: string) => key;
  for (const name of [
    "UFormField",
    "UInput",
    "UButton",
    "UCheckbox",
    "DmsLink",
    "DmsCardPanel",
    "DmsOAuthButtons",
    "UIcon",
  ])
    app.component(name, Passthrough);
  app.component("UForm", SubmittingForm);
  app.mount(host);
  await settle();
  host
    .querySelector("form")
    ?.dispatchEvent(new Event("submit", { cancelable: true }));
  await settle();
}

it("signs in with the invitation, and checks it no more once the account joined", async () => {
  post.mockResolvedValue({ user: {} });

  await submitForm();

  expect(post.mock.calls).toMatchObject([
    [
      "/auth/login",
      {
        method: "POST",
        body: { email: "known@local.test", invite: "invite-token" },
      },
    ],
  ]);
  expect(redirect).toHaveBeenCalledWith("/");
  expect(checkInvitation).toHaveBeenCalledOnce();
});

it("carries the invitation to the second factor, and opens no session yet", async () => {
  post.mockResolvedValue({
    requires_2fa: true,
    two_factor_token: "challenge",
    methods: ["totp", "email"],
  });

  await submitForm();

  expect(navigate).toHaveBeenCalledWith({
    path: "/auth/2fa",
    query: {
      token: "challenge",
      methods: "totp,email",
      invite: "invite-token",
    },
  });
  expect(redirect).not.toHaveBeenCalled();
});
