import { expect } from "chai";
import { getAuthConfig, type Config } from "../../config";
import { frontendModule } from "../../frontend-module";
import { findVersionDrift } from "../../store/frontend";

const PRODUCTION = { dev: false };
const CLIENT_ORIGIN = "https://dashboard.example.com";
const HALF_AN_HOUR_MS = 30 * 60 * 1000;

function productionOptions(config: Partial<Config>) {
  return frontendModule({ clientBaseUrl: CLIENT_ORIGIN, ...config }, PRODUCTION)
    ?.options;
}

describe("[unit] dms frontend module", () => {
  it("computes the public options from the configuration alone", () => {
    const options = productionOptions({
      apiBaseUrl: "https://api.example.com",
      homepage: "/home",
      auth: {
        ...getAuthConfig(),
        accessTokenLifetime: HALF_AN_HOUR_MS,
        oauth: {
          providers: {
            google: { clientId: "id", clientSecret: "secret" },
            github: { clientId: "id", clientSecret: "" },
          },
        },
      },
    });
    expect(options).to.deep.include({
      baseURL: "https://api.example.com",
      clientBaseUrl: CLIENT_ORIGIN,
      homepage: "/home",
      token: { maxAgeInSeconds: 1800 },
    });
    expect(options?.oauthProviders).to.deep.equal([
      { id: "google", label: "Google", icon: "i-ph-google-logo" },
    ]);
  });

  it("tells the dashboard whether a sign-in waits for the email's validation", () => {
    const validating = productionOptions({
      auth: { ...getAuthConfig(), mustValidateEmail: true },
    });
    expect(validating?.mustValidateEmail).to.equal(true);
    expect(productionOptions({})?.mustValidateEmail).to.equal(false);
  });

  it("defaults the dashboard origin to the development server's", () => {
    expect(frontendModule({}, PRODUCTION)?.options?.clientBaseUrl).to.equal(
      "http://localhost:3001",
    );
  });

  it("hands the project's currency to the frontend, which falls back on euros when it is absent", () => {
    expect(productionOptions({ currency: "USD" })?.currency).to.equal("USD");
    expect(productionOptions({})).not.to.have.property("currency");
  });

  it("forwards distinct public demo credentials and leaves an unconfigured login empty", () => {
    const loginPrefill = {
      email: "visitor@example.test",
      password: "public-demo-only",
    };
    expect(productionOptions({ loginPrefill })?.loginPrefill).to.deep.equal(
      loginPrefill,
    );
    expect(productionOptions({})?.loginPrefill).to.equal(undefined);
  });
});

describe("[unit] frontend version drift", () => {
  const running = new Map([
    ["@antelopejs/dms-frontend-vue", "0.9.8"],
    ["@antelopejs/dms-media-frontend-vue", "0.5.1"],
  ]);

  it("names each module served at another version than the backend runs", () => {
    const drift = findVersionDrift(
      [
        { name: "@antelopejs/dms-frontend-vue", version: "0.9.8" },
        { name: "@antelopejs/dms-media-frontend-vue", version: "0.5.0" },
        { name: "@antelopejs/dms-assistant-frontend-vue", version: "0.5.0" },
      ],
      running,
    );
    expect(drift).to.deep.equal([
      {
        name: "@antelopejs/dms-media-frontend-vue",
        served: "0.5.0",
        running: "0.5.1",
      },
    ]);
  });
});
