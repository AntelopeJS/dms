import { expect } from "chai";
import { sketchRefusals } from "../../../mockup/sketch";

type Sketch = { html: string } | { html: string; css: string };

/** A CSS string a newline ends early, so a regex reading one string across it misses the url() after. */
const NEWLINE_IN_STRING =
  'p{b:url("#x\n);background:url(https://evil.example/css);c:"}';
/** A CSS custom function whose result an image function loads. */
const CUSTOM_FUNCTION = '@function --u(){result:"http://evil.test/x.png"} ';
/** An escaped quote, which a browser keeps inside the URL `"#a"`, a relative URL. */
const ESCAPED_QUOTE = "p{b:url(\\22 #a\\22 )}";

/**
 * Sketches that link or load outside the frame: the ones the mockup compiler
 * learnt to refuse in dms#858, then the ones five reviews of the check found.
 */
const BYPASSES: Sketch[] = [
  { html: '<a/href="https://example.com/x">x</a>' },
  { html: "<a/href=https://example.com/x>x</a>" },
  { html: '<img/src="https://example.com/x.png">' },
  { html: '<a title="t"href="https://example.com/x">x</a>' },
  {
    html: '<svg><a/xlink:href="https://example.com/x"><text>t</text></a></svg>',
  },
  { html: '<a title=">" href="http://example.com">x</a>' },
  { html: '<a title=">" onclick=alert(1)>x</a>' },
  {
    html: "<p style=\"background:image-set('https://example.com/x' 1x)\">x</p>",
  },
  {
    html: "<style>p{background:\\75rl(http://example.com/x)}</style><p>x</p>",
  },
  { html: '<p style="background:url&#40;https://example.com/x)">x</p>' },
  {
    html: '<p style="background:image-set(&quot;https://example.com/x&quot; 1x)">x</p>',
  },
  {
    html: "<p>x</p>",
    css: 'div{background:image-set("https://example.com/x" 1x)}',
  },
  { html: "<p>x</p>", css: "div{background:image('https://example.com/x')}" },
  { html: "<p>x</p>", css: "@\\69mport 'https://example.com/x';" },
  {
    html: "<p>x</p>",
    css: 'p{background:image-set("data:image/png;base64,AAAA" 1x, "http://example.com/x.png" 2x)}',
  },
  { html: "<p>x</p>", css: "p{background:\\75rl(http://example.com/x.png)}" },
  { html: "<p>x</p>", css: 'p{background:u\\72l("http://example.com/x.png")}' },
  { html: '<a title=x"y href="https://example.com/x">x</a>' },
  { html: "<a title=x'y href='https://example.com/x'>x</a>" },
  { html: '<a x"y href="https://example.com/x">x</a>' },
  { html: '<map><area x"y href="https://example.com/x"></map>' },
  { html: '<a title=">" x"y href=https://example.com/x>x</a>' },
  {
    html: '<meta name=x"y http-equiv=refresh content="0;url=https://example.com/">',
  },
  {
    html: '<svg><a><set attributeName="href" to="https://example.com/"/><rect width=300 height=300/></a></svg>',
  },
  {
    html: '<svg><a><animate attributeName="href" values="https://example.com/" fill="freeze"/><rect width=300 height=300/></a></svg>',
  },
  {
    html: "<p>x</p>",
    css: "p{background:\\75\r\nrl(https://example.com/x.png)}",
  },
  { html: "<p>x</p>", css: "@\\69\r\nmport 'https://example.com/x';" },
  {
    html: "<p>x</p>",
    css: 'p{background:image-set("ht\\\ntps://example.com/x" 1x)}',
  },
  {
    html: "<svg><style>p{background:u&#114;l(https://example.com/x.png)}</style></svg>",
  },
  {
    html: "<svg><style>p{background:u<!---->rl(https://example.com/x.png)}</style></svg>",
  },
  { html: '<svg><rect fill="u&#114;l(https://example.com/x)"/></svg>' },
  { html: "<p>x</p>", css: 'p{background:image-set("/api/x.png" 1x)}' },
  { html: "<a title=\v' href=https://example.com/x>x</a>" },
  { html: '<a title=\v "x href=https://example.com/x y">x</a>' },
  { html: "<p>x</p>", css: NEWLINE_IN_STRING },
  {
    html: '<p style="b:url(&quot;#x&#10;);background:url(https://evil.example/css);c:&quot;">x</p>',
  },
  { html: `<style>${NEWLINE_IN_STRING}</style><p>x</p>` },
  { html: `<svg><style>${NEWLINE_IN_STRING}</style></svg>` },
  { html: "<p>x</p>", css: ESCAPED_QUOTE },
  { html: '<p style="b:url(\\22 #a\\22 )">x</p>' },
  { html: `<style>${ESCAPED_QUOTE}</style><p>x</p>` },
  { html: `<svg><style>${ESCAPED_QUOTE}</style></svg>` },
  { html: '<base href="https://example.com/"><a href="#x">x</a>' },
  {
    html: "<p>x</p>",
    css: `${CUSTOM_FUNCTION}p{background-image:image-set(--u() 1x)}`,
  },
  {
    html: `<svg><style>${CUSTOM_FUNCTION}p{background-image:image-set(--u() 1x)}</style></svg>`,
  },
  ...[
    "cursor:image-set(--u() 1x),auto",
    "list-style-image:image-set(--u() 1x)",
    "mask-image:image-set(--u() 1x)",
    "content:image-set(--u() 1x)",
    "border-image:image-set(--u() 1x) 30",
  ].map((declaration) => ({
    html: "<p>x</p>",
    css: `${CUSTOM_FUNCTION}p{${declaration}}`,
  })),
  {
    html: "<p>x</p>",
    css: '@function --u(){result:var(--s)} p{--s:"http://evil.test/x.png";background-image:image-set(--u() 1x)}',
  },
];

const STATIC_SKETCH: Sketch = {
  html: '<a href="#steps" title="see: notes">Steps</a><p style="font-family:&quot;Inter&quot;, sans-serif">a &gt; b</p><img alt="write src=x here" src="data:image/png;base64,AAAA"><p title="caf&eacute; &#8212; menu">x</p><svg viewBox="0 0 10 10"><rect fill="currentColor" width="10" height="10"/></svg>',
  css: 'p::before{content:"\\2014 Step: 1"}p{background:image-set("data:image/png;base64,AAAA" 1x)}',
};

describe("Sketch refusals of the mockup compiler", () => {
  it("refuses each sketch-sanitizer bypass", () => {
    const passed = BYPASSES.filter(
      (sketch) => sketchRefusals(sketch).length === 0,
    );

    expect(passed).to.deep.equal([]);
  });

  it("accepts a static sketch with data images, anchors and plain character references", () => {
    expect(sketchRefusals(STATIC_SKETCH)).to.deep.equal([]);
  });

  it("accepts a quoted attribute value in a selector function, a description on an SVG, a quoted data image in image-set() and CRLF line ends (fails when text no browser reads as a URL or a call is refused)", () => {
    const sketches: Sketch[] = [
      { html: "<p>x</p>", css: 'input:not([type="checkbox"]){margin:0}' },
      {
        html: "<p>x</p>",
        css: "p:is([lang='en'],:has([data-a=\"b\"])){margin:0}",
      },
      {
        html: '<svg aria-label="Revenue(EUR) of sales@acme.example" data-note="a(b)"><rect width="1" height="1"/></svg>',
      },
      {
        html: "<p>x</p>",
        css: 'p{background:image-set(url("data:image/png;base64,AAAA") 1x)}',
      },
      { html: "<p>x</p>", css: "p{\r\n  margin:0;\r\n}\r\n" },
    ];

    expect(sketches.map((sketch) => sketchRefusals(sketch))).to.deep.equal(
      sketches.map(() => []),
    );
  });

  it("still refuses what loads or calls out beside those (fails when an accepted form lets its neighbour through)", () => {
    const sketches: Sketch[] = [
      {
        html: "<p>x</p>",
        css: 'p{background:image-set(url("https://example.com/x") 1x)}',
      },
      {
        html: "<p>x</p>",
        css: 'p{background:image-set(url("data:image/png;base64,AAAA" --u()) 1x)}',
      },
      { html: "<p>x</p>", css: 'p:not("x"){margin:0}' },
      {
        html: "<p>x</p>",
        css: 'p:not([a="b"]){background:image-set("https://example.com/x" 1x)}',
      },
      { html: '<svg fill="Revenue(EUR)"><rect width="1" height="1"/></svg>' },
      { html: "<p>x</p>", css: "p{margin:0}\r\n</style>" },
    ];

    expect(
      sketches.filter((sketch) => sketchRefusals(sketch).length === 0),
    ).to.deep.equal([]);
  });
});
