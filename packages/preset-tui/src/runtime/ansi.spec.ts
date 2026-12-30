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

import { createKeyReader } from "tui";
import { ansiLines, encodeKey } from "./ansi";

describe("encodeKey", () => {
  const encode = (input: string) =>
    createKeyReader()
      .read(input)
      .map(key => encodeKey(key))
      .join("");

  it.each([
    "a",
    "é",
    "A",
    " ",
    "\r",
    "\t",
    "\x7F",
    "\x00",
    "\x03",
    "\x1C",
    "\x1D",
    "\x1F",
    "\x1Bb",
    "\x1B[A",
    "\x1B[1;5C",
    "\x1B[Z",
    "\x1B[3~",
    "\x1BOP",
    "\x1B[15~"
  ])("returns the bytes the terminal sent: %j", input => {
    expect(encode(input)).toBe(input);
  });

  it("translates the kitty protocol", () => {
    expect(encode("\x1B[93;5u")).toBe("\x1D");
    expect(encode("\x1B[99;5u")).toBe("\x03");
  });

  it("follows the application cursor mode", () => {
    const [up] = createKeyReader().read("\x1B[A");
    expect(encodeKey(up!, true)).toBe("\x1BOA");
  });
});

it("parses styles across rows and drops other sequences", () => {
  const lines = ansiLines({ style: style => style as never }, [
    "\x1B[1;38;2;255;0;16mred\x1B[?25l",
    "still\x1B[0m plain\x1B[10;1H",
    "\x1B[38;5;200;44mx"
  ]);
  expect(lines).toEqual([
    [{ text: "red", style: { bold: true, fg: "#ff0010" } }],
    [
      { text: "still", style: { bold: true, fg: "#ff0010" } },
      { text: " plain", style: {} }
    ],
    [{ text: "x", style: { fg: 200, bg: 4 } }]
  ]);
});
