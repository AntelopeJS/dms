// @vitest-environment jsdom
/**
 * A rich text value is drawn from its sanitised markup: the elements and
 * attributes the sanitiser keeps reach the page, what it strips never does,
 * and the attributes the parent sets land on the same wrapper.
 *
 * @packageDocumentation
 */
import { computed, createApp, createSSRApp, h } from "vue";
import { renderToString } from "vue/server-renderer";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.stubGlobal("computed", computed);
vi.stubGlobal("useI18n", () => ({ t: (key: string) => key }));

const { default: DisplayRichText } =
  await import("../layers/dms-ui/app/components/form/components/DisplayRichText.vue");

const mounted: Array<() => void> = [];

function mountRichText(
  modelValue: string,
  attributes: Record<string, string> = {},
): HTMLElement {
  const host = document.createElement("div");
  const app = createApp({
    render: () => h(DisplayRichText, { modelValue, ...attributes }),
  });
  app.mount(host);
  mounted.push(() => app.unmount());
  return host;
}

/**
 * Renders the value on the server, then hydrates that markup in the browser,
 * and answers the markup, the hydrated host and every warning Vue gave.
 */
async function hydrateRichText(modelValue: string) {
  const render = () => h(DisplayRichText, { modelValue });
  const html = await renderToString(createSSRApp({ render }));
  const host = document.createElement("div");
  host.innerHTML = html;
  const warnings: string[] = [];
  const consoleWarn = vi
    .spyOn(console, "warn")
    .mockImplementation(() => undefined);
  const consoleError = vi
    .spyOn(console, "error")
    .mockImplementation(() => undefined);
  const app = createSSRApp({ render });
  app.config.warnHandler = (message) => warnings.push(message);
  app.mount(host);
  mounted.push(() => app.unmount());
  warnings.push(
    ...[...consoleWarn.mock.calls, ...consoleError.mock.calls].map(String),
  );
  consoleWarn.mockRestore();
  consoleError.mockRestore();
  return { html, host, warnings };
}

afterEach(() => {
  mounted.splice(0).forEach((unmount) => unmount());
});

describe("DisplayRichText", () => {
  it("draws the markup the sanitiser keeps, attributes and nesting included", () => {
    const host = mountRichText(
      '<h2>Title</h2><p>Read <a href="https://example.com/a?b=1&amp;c=2" title="Docs">the <strong>docs</strong></a>.<br>Next line</p><ul><li>One</li><li>Two</li></ul>',
    );

    expect(host.firstElementChild?.innerHTML).toBe(
      '<h2>Title</h2><p>Read <a href="https://example.com/a?b=1&amp;c=2" title="Docs">the <strong>docs</strong></a>.<br>Next line</p><ul><li>One</li><li>Two</li></ul>',
    );
  });

  it("drops a handler and a script but keeps the image that carried them (fails when the image is dropped with the handler)", () => {
    const host = mountRichText(
      '<p onclick="steal()">Safe<script>steal()</script><img src="x" onerror="steal()"></p>',
    );

    expect(host.firstElementChild?.innerHTML).toBe('<p>Safe<img src="x"></p>');
  });

  it("keeps content markup but drops form controls, ids and names (fails when a form control survives, or when an image or table is dropped)", () => {
    const host = mountRichText(
      '<form action="/api/tables/members/delete" method="post" id="dms-public-options">' +
        '<button formaction="/api/x">Go</button>' +
        '<input name="id" value="1"></form>' +
        '<p id="dms-payload">Kept</p>' +
        '<a name="dms-ssr-icons" href="https://example.com/a">Link</a>' +
        '<span class="x" data-dms-atom="card">text</span> <b>bold</b> <i>italic</i>' +
        '<img src="https://img.example/p.png" alt="photo" width="80">' +
        "<table><tbody><tr><th scope=\"col\">H</th><td colspan='2'>C</td></tr></tbody></table>",
    );

    expect(host.firstElementChild?.innerHTML).toBe(
      'Go<p>Kept</p><a href="https://example.com/a">Link</a><span>text</span> <b>bold</b> <i>italic</i>' +
        '<img src="https://img.example/p.png" alt="photo" width="80">' +
        '<table><tbody><tr><th scope="col">H</th><td colspan="2">C</td></tr></tbody></table>',
    );
    expect(host.querySelector("form, input, button")).toBeNull();
    expect(
      host.firstElementChild?.querySelector(
        "[id], [name], [class], [data-dms-atom]",
      ),
    ).toBeNull();
  });

  it("keeps the alignment as the only inline style (fails when every style is kept)", () => {
    const host = mountRichText(
      '<p style="text-align:center">Centered</p>' +
        '<p style="position:fixed;inset:0;z-index:9999">Overlay</p>',
    );

    expect(host.firstElementChild?.innerHTML).toBe(
      '<p style="text-align: center;">Centered</p><p>Overlay</p>',
    );
  });

  it("gives a link that opens a new tab the editor's rel (fails when the stored rel is displayed as it is)", () => {
    const host = mountRichText(
      '<p><a href="https://example.com" target="_blank">x</a></p>',
    );

    const link = host.querySelector("a");
    expect(link?.getAttribute("target")).toBe("_blank");
    expect(link?.getAttribute("rel")).toBe("noopener noreferrer nofollow");
  });

  it("displays a link without its address when the dashboard does not follow it (fails when every address is kept)", () => {
    const host = mountRichText(
      '<p><a href="javascript:alert(1)">x</a><a href="java&#9;script:alert(1)">y</a></p>',
    );

    expect(host.firstElementChild?.innerHTML).toBe("<p><a>x</a><a>y</a></p>");
  });

  it("keeps text that looks like markup as text", () => {
    const host = mountRichText("<p>1 &lt; 2 &amp;&amp; 3 &gt; 2</p>");

    expect(host.querySelector("p")?.textContent).toBe("1 < 2 && 3 > 2");
    expect(host.querySelector("p")?.children).toHaveLength(0);
  });

  it("wraps the markup in the prose container and forwards the parent's attributes to it", () => {
    const host = mountRichText("<p>Body</p>", { "data-testid": "rich" });

    const wrapper = host.firstElementChild;
    expect(wrapper?.getAttribute("data-testid")).toBe("rich");
    expect(wrapper?.classList.contains("prose")).toBe(true);
  });

  it("hydrates the markup the server drew without a mismatch", async () => {
    const { html, host, warnings } = await hydrateRichText(
      '<h2>Title</h2><p>Read <a href="https://example.com/a?b=1&amp;c=2" title="Docs">the <strong>docs</strong></a>.<br>Next line</p><ul><li>One</li><li>Two</li></ul><!-- note --><p>1 &lt; 2</p>',
    );

    expect(warnings).toEqual([]);
    expect(host.innerHTML).toBe(html);
  });

  it.each([
    "<p> </p>",
    "<p>&nbsp;</p>",
    '<iframe src="https://x.test"></iframe>',
  ])("shows the empty placeholder for %s, which draws nothing", (markup) => {
    const host = mountRichText(markup);

    expect(host.textContent?.trim()).toBe("dms.form.empty_value");
    expect(host.querySelector(".prose")).toBeNull();
  });

  it.each(['<p><img src="https://img.example/p.png" alt="Plan"></p>', "<hr>"])(
    "draws %s, which holds no text",
    (markup) => {
      const host = mountRichText(markup);

      expect(host.firstElementChild?.innerHTML).toBe(markup);
      expect(host.textContent).not.toContain("dms.form.empty_value");
    },
  );
});

it("draws the bar of a quote in the border's own width and colour (fails when the two classes are joined into one that Tailwind drops)", () => {
  const prose = mountRichText(
    "<blockquote>Quoted</blockquote>",
  ).firstElementChild;
  expect([...(prose?.classList ?? [])]).toEqual(
    expect.arrayContaining([
      "[&_blockquote]:border-l-[calc(var(--border-width-thin)*4)]",
      "[&_blockquote]:border-default",
    ]),
  );
});
