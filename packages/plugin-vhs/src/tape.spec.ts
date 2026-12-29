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

import { spawnSync } from "node:child_process";
import { quoteShell, renderTape } from "./tape";

const options = {
  bin: "dist/bin.mjs",
  scenes: [["--help"], ["greet", "Ada Lovelace"]],
  tape: "assets/demo.tape",
  gif: "assets/demo.gif"
};

/** Reads the tape as VHS does: strings have no escapes and end at their delimiter. */
const typed = (tape: string) =>
  [...tape.matchAll(/^Type (["'`])(.*)\1$/gm)].map(match => {
    expect(match[2]).not.toContain(match[1]);
    return match[2];
  });

describe("renderTape", () => {
  it("renders a replayable tape", () => {
    expect(renderTape(options)).toMatchSnapshot();
  });

  it.each([
    "two words",
    "it's",
    'say "hi"',
    "$HOME",
    "`whoami`",
    `all "three" 'quote' \`kinds\``,
    "back\\slash",
    "semi;colon && more",
    "*",
    "~",
    "#comment",
    "",
    "日本語 🚀"
  ])("types %j so that Bash receives it unchanged", value => {
    const tape = renderTape({ ...options, scenes: [[value]] });
    const command = typed(tape)
      .join("")
      .split("clear")[1]!
      .split("[ -z")[0]!
      .replace("./dist/bin.mjs", "printf %s");

    expect(spawnSync("bash", ["-c", command]).stdout.toString()).toBe(value);
  });

  it.each(["a\nb", "a\rb", "\u001B[31m", "\0", "\uD800", "\u2028"])(
    "rejects %j",
    value => {
      expect(() => renderTape({ ...options, scenes: [[value]] })).toThrow(
        /cannot record/
      );
    }
  );

  it("rejects an output path that VHS cannot represent", () => {
    expect(() => renderTape({ ...options, gif: "a\"'`.gif" })).toThrow(
      /three quote/
    );
  });

  it("leaves ordinary arguments unquoted", () => {
    expect(quoteShell("--name=value")).toBe("--name=value");
  });
});
