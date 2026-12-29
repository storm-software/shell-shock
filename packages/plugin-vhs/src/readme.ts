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

const NAME = "vhs";
const CLOSE = "<!-- /automd -->";

interface Block {
  generator: string;
  contents: string;
  /** The offsets of the contents. */
  start: number;
  end: number;
  /** The offsets of the whole block, including its markers. */
  open: number;
  close: number;
}

/** Finds the same blocks as AutoMD, which does not take code fences into account. */
function findBlocks(markdown: string, prefixes: string[]): Block[] {
  const prefix = prefixes.join("|");

  return [
    ...markdown.matchAll(
      new RegExp(
        `^(<!--\\s*(?:${prefix}):(.+?)\\s+(?:.*?)\\s*-->)(.+?)^<!--\\s*/(?:${prefix})\\s*-->`,
        "gimsu"
      )
    )
  ].map(match => {
    const start = match.index + match[1]!.length;

    return {
      generator: match[2]!,
      contents: match[3]!,
      start,
      end: start + match[3]!.length,
      open: match.index,
      close: match.index + match[0].length
    };
  });
}

function findMarkers(markdown: string, prefixes: string[]): number[] {
  return [
    ...markdown.matchAll(
      new RegExp(`^<!--\\s*(?:${prefixes.join("|")}):${NAME}(?=\\s|-->)`, "gim")
    )
  ].map(match => match.index);
}

/** Whether AutoMD would run the `vhs` generator on the given Markdown. */
export function hasMarker(markdown: string, prefixes: string[]): boolean {
  return findMarkers(markdown, prefixes).length > 0;
}

function getLineEnding(markdown: string): string {
  return /\r\n/.test(markdown) && !/(?:^|[^\r])\n/.test(markdown)
    ? "\r\n"
    : "\n";
}

interface Line {
  text: string;
  start: number;
  kind: "text" | "code" | "other";
}

/** Splits Markdown into lines, telling prose apart from code fences, front matter, comments and `START`/`END` regions. */
function getLines(markdown: string): Line[] {
  const lines: Line[] = [];
  const frontMatter =
    /^\uFEFF?---[ \t]*\r?\n[\s\S]*?^(?:---|\.\.\.)[ \t]*$/m.exec(markdown);
  const bodyStart = frontMatter?.index === 0 ? frontMatter[0].length : 0;

  let fence: string | undefined;
  let region: string | undefined;
  let comment = false;
  let start = 0;
  for (const raw of markdown.split("\n")) {
    const text = raw.replace(/\r$/, "");
    const line: Line = { text, start, kind: "text" };
    start += raw.length + 1;
    lines.push(line);

    if (line.start < bodyStart) {
      line.kind = "other";
    } else if (fence) {
      line.kind = "code";
      const closing = /^ {0,3}(`{3,}|~{3,})[ \t]*$/.exec(text)?.[1];
      if (closing?.startsWith(fence)) fence = undefined;
    } else if (comment) {
      line.kind = "other";
      comment = !text.includes("-->");
    } else {
      fence = /^ {0,3}(`{3,}(?=[^`]*$)|~{3,})/.exec(text)?.[1];
      const marker =
        /^\s*<!--\s*(?:(START|END) ([\w-]+)|([\w-]+):(START|END))(?![\w-])/.exec(
          text
        );
      if (fence) {
        line.kind = "code";
      } else if (marker) {
        const name = marker[2] ?? marker[3];
        line.kind = "other";
        if ((marker[1] ?? marker[4]) === "START") region ??= name;
        else if (region === name) region = undefined;
      } else if (region) {
        line.kind = "other";
      }
      comment = !fence && text.lastIndexOf("<!--") > text.lastIndexOf("-->");
    }
  }

  return lines;
}

/** Finds the offset of the first level-two heading in the README's own prose. */
function findHeading(lines: Line[], blocks: Block[]): number | undefined {
  const isProse = (line?: Line) =>
    line?.kind === "text" &&
    !blocks.some(block => line.start >= block.open && line.start < block.close);

  for (const [index, line] of lines.entries()) {
    if (!isProse(line)) continue;
    if (/^ {0,3}##(?:[ \t]|$)/.test(line.text)) return line.start;

    // A line of dashes underlines the paragraph above it, and is a rule otherwise.
    if (/^ {0,3}-{2,}[ \t]*$/.test(line.text)) {
      let first = index;
      while (
        isProse(lines[first - 1]) &&
        /^ {0,3}[^\s#>|<*+-]/.test(lines[first - 1]!.text)
      ) {
        first--;
      }
      if (first < index) return lines[first]!.start;
    }
  }

  return undefined;
}

/**
 * Ensures the README contains exactly one usable `vhs` marker, adding one before the first level-two heading if needed.
 *
 * @param markdown - The contents of the README.
 * @param prefixes - The marker prefixes that AutoMD is configured with.
 * @returns The README, unchanged when it already has a marker.
 * @throws When the marker is duplicated, malformed, or inside a code fence.
 */
export function ensureMarker(markdown: string, prefixes: string[]): string {
  const lines = getLines(markdown);
  const blocks = findBlocks(markdown, prefixes);
  const markers = findMarkers(markdown, prefixes);

  if (markers.length > 1) {
    throw new Error(
      `it contains ${markers.length} \`${NAME}\` markers, but only one is supported. AutoMD also reads markers in code fences, so indent any example by one space.`
    );
  }
  if (markers.length === 1) {
    const block = blocks.find(({ open }) => open === markers[0]);
    if (
      block?.generator !== NAME ||
      new RegExp(`^<!--\\s*(?:${prefixes.join("|")}):`, "im").test(
        block.contents
      )
    ) {
      throw new Error(
        `its \`${NAME}\` marker is malformed. Use \`<!-- automd:${NAME} -->\` and \`${CLOSE}\` on separate lines.`
      );
    }
    if (lines.find(({ start }) => start === markers[0])?.kind === "code") {
      throw new Error(
        `its \`${NAME}\` marker is inside a code fence, where AutoMD would still replace it. Indent the example by one space, or move the marker out of the fence.`
      );
    }

    return markdown;
  }

  const eol = getLineEnding(markdown);
  const marker = `<!-- automd:${NAME} -->${eol}${CLOSE}${eol}`;
  const heading = findHeading(lines, blocks);
  const before = markdown.slice(0, heading);
  const gap = /(?:^|\n)\r?\n$|^\uFEFF?$/.test(before)
    ? ""
    : before.endsWith("\n")
      ? eol
      : eol + eol;

  return heading === undefined
    ? ensureMarker(before + gap + marker, prefixes)
    : `${before}${gap}${marker}${eol}${markdown.slice(heading)}`;
}

/**
 * Restores everything outside of the AutoMD blocks, which Powerlines reformats when it writes the README.
 *
 * @param before - The README that AutoMD was given.
 * @param after - The README that was written.
 * @param prefixes - The marker prefixes that AutoMD is configured with.
 * @returns The original README with the newly generated blocks, or `after` when the blocks cannot be matched.
 */
export function restoreProse(
  before: string,
  after: string,
  prefixes: string[]
): string {
  const original = findBlocks(before, prefixes);
  const generated = findBlocks(after, prefixes);
  if (
    original.length !== generated.length ||
    original.some((block, i) => block.generator !== generated[i]!.generator)
  ) {
    return after;
  }

  const eol = getLineEnding(before);
  let result = "";
  let offset = 0;
  original.forEach((block, index) => {
    result +=
      before.slice(offset, block.start) +
      generated[index]!.contents.replace(/\r?\n/g, eol);
    offset = block.end;
  });

  return result + before.slice(offset);
}
