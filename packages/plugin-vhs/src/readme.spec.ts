/* -------------------------------------------------------------------

                  🗲 Storm Software - Shell Shock

 This code was released as part of the Shell Shock project. Shell Shock
 is maintained by Storm Software under the Apache-2.0 license, and is
 free for commercial and private use. For more information, please visit
 our licensing page at https://stormsoftware.com/licenses/projects/shell-shock.

 Website:                  https://stormsoftware.com
 Repository:               https://github.com/storm-software/shell-shock
 Documentation:            https://docs.stormsoftware.com/projects/shell-shock
 Contact:                  https://stormsoftware.com/contact

 SPDX-License-Identifier:  Apache-2.0

 ------------------------------------------------------------------- */

import { ensureMarker, restoreProse } from "./readme";

const prefixes = ["automd", "powerlines", "shell-shock"];
const pair = "<!-- automd:vhs -->\n<!-- /automd -->\n";
const ensure = (markdown: string) => ensureMarker(markdown, prefixes);

describe("ensureMarker", () => {
  it("inserts the marker before the first level-two heading", () => {
    expect(ensure("# App\n\nIntro.\n\n## Usage\n\n## More\n")).toBe(
      `# App\n\nIntro.\n\n${pair}\n## Usage\n\n## More\n`
    );
  });

  it.each([
    ["backtick fences", "```md\n## No\n```\n\n"],
    ["nested fences", "````md\n```\n## No\n```\n````\n\n"],
    ["tilde fences", "~~~\n```\n## No\n~~~\n\n"],
    ["front matter", "---\n## comment\ntitle: x\n---\n\n"],
    ["comments", "<!--\n## No\n-->\n\n"],
    [
      "AutoMD blocks",
      "<!-- automd:commands -->\n\n## No\n\n<!-- /automd -->\n\n"
    ],
    [
      "generated regions",
      "<!-- START header -->\n## No\n<!-- END header -->\n\n"
    ],
    ["rules", "Text.\n\n---\n\n- item\n---\n\n"]
  ])("ignores headings in %s", (_, prefix) => {
    expect(ensure(`${prefix}## Yes\n`)).toBe(`${prefix}${pair}\n## Yes\n`);
  });

  it("recognizes underlined headings", () => {
    expect(ensure("App\n===\n\nUsage\n---\n")).toBe(
      `App\n===\n\n${pair}\nUsage\n---\n`
    );
  });

  it.each([
    ["", pair],
    ["# App", `# App\n\n${pair}`],
    ["# App\n", `# App\n\n${pair}`],
    ["# App\n\n", `# App\n\n${pair}`]
  ])("appends to %j", (markdown, expected) => {
    expect(ensure(markdown)).toBe(expected);
  });

  it("preserves CRLF line endings", () => {
    const result = ensure("# App\r\n\r\n## Usage\r\n");
    expect(result).toBe(
      `# App\r\n\r\n${pair.replaceAll("\n", "\r\n")}\r\n## Usage\r\n`
    );
    expect(ensure(result)).toBe(result);
  });

  it.each([
    `## Usage\n\n${pair}`,
    "## Usage\n\n<!-- shell-shock:vhs -->\n\n![x](y)\n\n<!-- /shell-shock -->\n",
    `# App\n\n <!-- automd:vhs -->\n\n${pair}`
  ])("keeps an existing marker in place", markdown => {
    expect(ensure(markdown)).toBe(markdown);
  });

  it.each([
    ["duplicates", pair + pair, /2 `vhs` markers/],
    ["a missing end", "<!-- automd:vhs -->\n\n## Usage\n", /malformed/],
    [
      "an end borrowed from another block",
      "<!-- automd:vhs -->\n\n<!-- automd:commands -->\n<!-- /automd -->\n",
      /malformed/
    ],
    ["a missing space", "<!-- automd:vhs-->\n<!-- /automd -->\n", /malformed/],
    ["a fenced marker", `\`\`\`md\n${pair}\`\`\`\n`, /inside a code fence/],
    ["an unclosed fence", "```md\ntext\n", /inside a code fence/]
  ])("rejects %s", (_, markdown, message) => {
    expect(() => ensure(markdown)).toThrow(message);
  });
});

describe("restoreProse", () => {
  it("keeps generated blocks and discards other formatting", () => {
    const before = `*  item\r\n\r\n${pair.replaceAll("\n", "\r\n")}\r\ntext  \r\n`;
    const after =
      "- item\n\n<!-- automd:vhs -->\n\n![x](y)\n\n<!-- /automd -->\n\ntext\n";

    expect(restoreProse(before, after, prefixes)).toBe(
      "*  item\r\n\r\n<!-- automd:vhs -->\r\n\r\n![x](y)\r\n\r\n<!-- /automd -->\r\n\r\ntext  \r\n"
    );
  });

  it("keeps the written file when its blocks do not match", () => {
    expect(restoreProse(pair, "replaced\n", prefixes)).toBe("replaced\n");
  });
});
