import { expect } from "chai";
import { z } from "zod";
import {
  dataUrl,
  pagesSpec,
  WEBP,
  WEBP_NEXT,
} from "../../helpers/mockup-capture";
import { MOCKUP_API, serveMockupRoutes } from "../../helpers/mockup-routes";

const BASE = `${MOCKUP_API}/desk/captures`;

const viewSchema = z.object({ key: z.string(), src: z.string() });
const listedSchema = z.record(
  z.string(),
  z.object({ light: viewSchema.optional(), dark: viewSchema.optional() }),
);

describe("[unit] mockup routes: a capture per color scheme", () => {
  const served = serveMockupRoutes(pagesSpec("home", "constructor"));
  const put = (page: string, scheme: string, key: string, bytes = WEBP) =>
    served().owner.put(
      `${BASE}/${page}`,
      { scheme, key, image: dataUrl(bytes) },
      { validateStatus: () => true },
    );
  const listed = async () =>
    listedSchema.parse((await served().owner.get(BASE)).data);

  it("keeps the capture of each scheme of a page beside the other, and a new key of one replaces that one alone (fails when the dark capture overwrites the light one, or is dropped, or a recapture of one scheme drops the other)", async () => {
    await put("home", "light", "k-light");
    await put("home", "dark", "k-dark", WEBP_NEXT);
    await put("home", "light", "k-light-2");

    const answer = await listed();

    expect(answer.home?.light?.key).to.equal("k-light-2");
    expect(answer.home?.dark?.key).to.equal("k-dark");
    expect(answer.home?.dark?.src).to.equal(dataUrl(WEBP_NEXT));
  });

  it("answers a page whose id is also a property of every object under its own name (fails when the answer is a plain object keyed by page id, which hands `constructor` the Object function)", async () => {
    await put("constructor", "dark", "k-ctor");

    const answer = await listed();

    expect(answer.constructor).to.deep.equal({
      dark: { key: "k-ctor", src: dataUrl(WEBP) },
    });
    expect(Object.keys(answer).sort()).to.deep.equal(["constructor", "home"]);
  });
});
