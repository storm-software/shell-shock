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

import type { Line } from "tui";
import { Button, createMarkdown, drawLines, ScrollArea, text } from "tui";
import type { View } from "./app";

/** A view that shows a Markdown document. */
export function markdownView(source: string): View {
  let markdown: { lines: (source: string, columns: number) => Line[] };

  return ({ frame, rect, focusId }) => {
    markdown ??= createMarkdown(frame.styles, frame.theme);
    const lines = markdown.lines(source, Math.max(1, rect.columns - 1));
    ScrollArea.Root(frame, { id: focusId, total: lines.length }, root =>
      ScrollArea.Viewport(root, rect, part =>
        drawLines(
          frame,
          { ...rect, columns: Math.max(1, rect.columns - 1) },
          lines,
          part.api.offset()
        )
      )
    );
  };
}

export interface UpdateCheck {
  latestVersion?: string;
  currentVersion?: string;
  isUpToDate?: boolean;
  isError?: boolean;
  error?: Error;
}

/** A view that compares the installed version with the latest one, and offers the update. */
export function updateView(
  check: (options: { force: boolean }) => Promise<UpdateCheck>
): View {
  let result: UpdateCheck | undefined;
  let started = false;

  return ({ frame, rect, focusId, run }) => {
    if (!started) {
      started = true;
      const { redraw } = frame;
      void check({ force: true })
        .catch((error: Error): UpdateCheck => ({ isError: true, error }))
        .then(value => {
          result = value;
          redraw();
        });
    }
    if (!result) {
      text(
        frame,
        rect.x,
        rect.y,
        "Checking for updates…",
        frame.theme.muted,
        rect
      );
      return;
    }
    if (result.isError) {
      text(
        frame,
        rect.x,
        rect.y,
        `The update check failed: ${result.error?.message ?? "unknown error"}`,
        frame.theme.destructive,
        rect
      );
      return;
    }
    text(frame, rect.x, rect.y, `Installed  ${result.currentVersion}`, 0, rect);
    text(
      frame,
      rect.x,
      rect.y + 1,
      `Latest     ${result.latestVersion}`,
      0,
      rect
    );
    if (result.isUpToDate) {
      text(
        frame,
        rect.x,
        rect.y + 3,
        "You have the latest version.",
        frame.theme.success,
        rect
      );
      return;
    }
    Button.Root(
      frame,
      { id: focusId, label: "Update", onPress: () => run() },
      root =>
        Button.Content(root, { ...rect, y: rect.y + 3, columns: 12, rows: 1 })
    );
  };
}
