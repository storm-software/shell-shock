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

import { code } from "@alloy-js/core";
import { IfStatement } from "@alloy-js/typescript";
import type { CommandTree } from "@shell-shock/core";
import { usePowerlines } from "@shell-shock/core/contexts/power-plant";
import { relative } from "node:path";
import { TUI_CHILD_ENV } from "../runtime/terminal";
import type { TUIPresetContext } from "../types/plugin";

function getViews(commands: Record<string, CommandTree>): [string, string][] {
  return Object.values(commands).flatMap(command => [
    ...(command.view ? [[command.id, command.view] as [string, string]] : []),
    ...getViews(command.children)
  ]);
}

/**
 * The code that opens the TUI when the application starts on an interactive terminal without arguments.
 *
 * @remarks
 * The TUI is imported on demand, so that running a command never loads it.
 */
export function TuiLauncher() {
  const context = usePowerlines<TUIPresetContext>();
  const views = getViews(context.commands).map(([id, file]) => {
    const path = relative(context.entryPath, file)
      .replaceAll("\\", "/")
      .replace(/\.tsx?$/, "");

    return `${JSON.stringify(id)}: async () => import(${JSON.stringify(
      path.startsWith(".") ? path : `./${path}`
    )})`;
  });

  return (
    <IfStatement
      condition={code`isInteractive && args.length <= 2 && !process.env.${TUI_CHILD_ENV}`}>
      {code`const { openTui, tuiOptions } = await import("shell-shock:tui");
      return openTui({
        ...tuiOptions,
        views: { ${views.join(", ")} },
        notice: async () => {
          const { checkForUpdates } = await import("shell-shock:update");
          const result = await checkForUpdates();
          return "latestVersion" in result && !result.isUpToDate
            ? \`Update available: v\${result.latestVersion}\`
            : undefined;
        }
      });`}
    </IfStatement>
  );
}
