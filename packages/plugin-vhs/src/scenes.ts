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

import type { CommandTree } from "@shell-shock/core";
import { isDynamicPathSegment } from "@shell-shock/core/plugin-utils";
import type { VhsPluginContext } from "./types/plugin";

const MAX_COMMANDS = 2;

const isHelpFlag = (option: { name: string; type: string }) =>
  option.name === "help" && option.type === "boolean";

/**
 * Builds the default help tour: root help followed by help for up to two public commands.
 *
 * @param context - The plugin context, after the command tree has been resolved.
 * @returns The argument lists to record.
 */
export function getHelpScenes(
  context: Pick<VhsPluginContext, "commands" | "globalOptions" | "config">
): string[][] {
  const help = (context.config as { help?: { builtins?: boolean } }).help;
  if (
    !help ||
    help.builtins === false ||
    !context.globalOptions.some(isHelpFlag)
  ) {
    throw new Error(
      "The VHS plugin records `--help` by default, but this application does not use the Shell Shock help plugin with its `--help` option. Set `scenes` to the argument lists to record."
    );
  }

  const paths = new Map<string, string[]>();
  const visit = (command: CommandTree) => {
    // Descendants inherit protection, and cannot be reached without the dynamic value.
    if (command.protected || command.segments.some(isDynamicPathSegment)) {
      return;
    }
    // Global options are not part of a command's own options, but can be redefined there.
    const own = command.options?.help;
    if (!command.virtual && (!own || isHelpFlag(own))) {
      paths.set(command.segments.join(" "), command.segments);
    }
    Object.values(command.children ?? {}).forEach(visit);
  };
  Object.values(context.commands ?? {}).forEach(visit);

  return [
    ["--help"],
    ...[...paths.keys()]
      .sort()
      .slice(0, MAX_COMMANDS)
      .map(path => [...paths.get(path)!, "--help"])
  ];
}
