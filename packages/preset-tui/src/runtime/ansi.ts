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

import type { Color, Key, Line, StyleInput, Styles } from "tui";

const ESCAPE =
  // eslint-disable-next-line no-control-regex, regexp/no-obscure-range
  /\x1B(?:\[([\d:;<=>?]*)[ -/]*([@-~])|\][^\x07\x1B]*(?:\x07|\x1B\\)|[()][A-Z0-9]|[=>@-Z\\^_c])/g;

function color(params: number[]): Color | undefined {
  if (params.shift() === 5) {
    return params.shift();
  }
  return `#${params
    .splice(0, 3)
    .map(channel => channel.toString(16).padStart(2, "0"))
    .join("")}`;
}

function applySgr(style: StyleInput, params: number[]): StyleInput {
  let next = style;
  while (params.length > 0) {
    const code = params.shift()!;
    if (code === 0) next = {};
    else if (code === 1) next = { ...next, bold: true };
    else if (code === 2) next = { ...next, dim: true };
    else if (code === 3) next = { ...next, italic: true };
    else if (code === 4) next = { ...next, underline: true };
    else if (code === 7) next = { ...next, inverse: true };
    else if (code === 9) next = { ...next, strikethrough: true };
    else if (code === 22) next = { ...next, bold: false, dim: false };
    else if (code === 23) next = { ...next, italic: false };
    else if (code === 24) next = { ...next, underline: false };
    else if (code === 27) next = { ...next, inverse: false };
    else if (code === 29) next = { ...next, strikethrough: false };
    else if (code === 38) next = { ...next, fg: color(params) };
    else if (code === 48) next = { ...next, bg: color(params) };
    else if (code === 39) next = { ...next, fg: undefined };
    else if (code === 49) next = { ...next, bg: undefined };
    else if (code >= 30 && code < 38) next = { ...next, fg: code - 30 };
    else if (code >= 40 && code < 48) next = { ...next, bg: code - 40 };
    else if (code >= 90 && code < 98) next = { ...next, fg: code - 82 };
    else if (code >= 100 && code < 108) next = { ...next, bg: code - 92 };
  }
  return next;
}

/**
 * Converts rows of text with SGR styles to styled lines. Every other escape sequence is dropped.
 */
export function ansiLines(
  styles: Pick<Styles, "style">,
  rows: readonly string[]
): Line[] {
  let style: StyleInput = {};

  return rows.map(row => {
    const line: Line = [];
    let at = 0;
    const push = (text: string) => {
      if (text) {
        line.push({ text, style: styles.style(style) });
      }
    };
    for (const match of row.matchAll(ESCAPE)) {
      push(row.slice(at, match.index));
      at = match.index + match[0].length;
      if (match[2] === "m") {
        style = applySgr(style, (match[1] ?? "").split(/[:;]/).map(Number));
      }
    }
    push(row.slice(at));
    return line;
  });
}

const CSI: Partial<Record<Key["name"], string>> = {
  up: "A",
  down: "B",
  right: "C",
  left: "D",
  home: "H",
  end: "F"
};
const TILDE: Partial<Record<Key["name"], number>> = {
  insert: 2,
  delete: 3,
  pageup: 5,
  pagedown: 6,
  f5: 15,
  f6: 17,
  f7: 18,
  f8: 19,
  f9: 20,
  f10: 21,
  f11: 23,
  f12: 24
};
const SS3: Partial<Record<Key["name"], string>> = {
  f1: "P",
  f2: "Q",
  f3: "R",
  f4: "S"
};

/**
 * Encodes a key as the bytes an xterm-compatible terminal would send for it, or "" when there are none.
 */
export function encodeKey(key: Key, applicationCursor = false): string {
  const modifier =
    1 + (key.shift ? 1 : 0) + (key.alt ? 2 : 0) + (key.ctrl ? 4 : 0);
  const alt = key.alt ? "\x1B" : "";
  const cursor = CSI[key.name];
  if (cursor) {
    return modifier > 1
      ? `\x1B[1;${modifier}${cursor}`
      : `\x1B${applicationCursor ? "O" : "["}${cursor}`;
  }
  const tilde = TILDE[key.name];
  if (tilde) {
    return `\x1B[${tilde}${modifier > 1 ? `;${modifier}` : ""}~`;
  }
  const ss3 = SS3[key.name];
  if (ss3) {
    return modifier > 1 ? `\x1B[1;${modifier}${ss3}` : `\x1BO${ss3}`;
  }
  // eslint-disable-next-line ts/switch-exhaustiveness-check
  switch (key.name) {
    case "enter":
      return `${alt}\r`;
    case "newline":
      return key.newline === "lf" ? "\n" : "\r";
    case "tab":
      return key.shift ? "\x1B[Z" : `${alt}\t`;
    case "backspace":
      return `${alt}\x7F`;
    case "escape":
      return "\x1B";
    case "paste":
      return key.text;
    case "char": {
      if (!key.ctrl) {
        return alt + key.text;
      }
      if (key.base === "space") {
        return `${alt}\0`;
      }
      // Without the kitty protocol, `tui` reads the bytes 0x1C to 0x1F as "|", "}", "~" and DEL.
      const code = key.base.charCodeAt(0);

      return code >= 64 && code < 128
        ? alt + String.fromCharCode(code & 0x1f)
        : "";
    }
    default:
      return "";
  }
}
