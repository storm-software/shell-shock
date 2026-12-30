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

import type { ViewContext } from "shell-shock:tui";
import { Button, text } from "shell-shock:tui";

/** A custom screen for the `start` command. */
export default function view({ frame, rect, focusId, run }: ViewContext) {
  text(frame, rect.x, rect.y, "Start the project", frame.theme.heading, rect);
  text(
    frame,
    rect.x,
    rect.y + 1,
    "This screen comes from src/start/view.ts.",
    frame.theme.muted,
    rect
  );
  Button.Root(
    frame,
    { id: focusId, label: "Start", onPress: () => run() },
    root =>
      Button.Content(root, { ...rect, y: rect.y + 3, columns: 11, rows: 1 })
  );
}
