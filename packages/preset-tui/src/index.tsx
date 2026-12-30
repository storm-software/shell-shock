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

import { For } from "@alloy-js/core";
import { executeCommandGenerator } from "@shell-shock/core/helpers/power-plant";
import type { CLIEntrypointGeneratorOptions } from "@shell-shock/preset-cli";
import { plugin as cli, cliEntrypointGenerator } from "@shell-shock/preset-cli";
import { joinPaths } from "@stryke/path/join";
import type { Plugin } from "powerlines";
import { TuiLauncher } from "./components/tui-launcher";
import type { ViewFileProps } from "./components/view-file";
import { ViewFile } from "./components/view-file";
import { tuiBuiltinsGenerator } from "./generator";
import type { TUIPresetContext, TUIPresetOptions } from "./types/plugin";

export { tuiBuiltinsGenerator } from "./generator";
export type * from "./types";

/**
 * The Shell Shock TUI Preset plugin.
 *
 * @remarks
 * This preset includes everything in the CLI preset. When the application starts on an interactive terminal without arguments, it opens a full-screen terminal user interface instead of asking for a command.
 */
export const plugin = <TContext extends TUIPresetContext = TUIPresetContext>(
  options: TUIPresetOptions = {}
): Plugin<TContext>[] => {
  const { tui = {}, ...cliOptions } = options;
  const views: ViewFileProps[] = [];

  return [
    // This preset renders the entrypoint itself, with the TUI in front of the help.
    ...cli<TContext>(cliOptions).filter(
      item => item.name !== "shell-shock/cli-preset:generate-entrypoint"
    ),
    {
      name: "shell-shock/tui-preset:main",
      config() {
        this.debug(
          "Providing default configuration for the Shell Shock `tui` preset."
        );

        // The terminal service is an executable, so it cannot be bundled.
        this.dependencies["@opencode/pty"] = "0.6.1";

        return {
          tui,
          resolve: {
            // `tui` depends on a native compiler that applications must not have to install.
            noExternal: ["tui", "@shell-shock/preset-tui/runtime"]
          }
        };
      },
      configResolved: {
        order: "post",
        handler() {
          const generated = [
            {
              name: this.config.changelog?.command?.name,
              directory: "changelog",
              view: "markdownView",
              builtin: "changelog",
              data: "changelogMarkdown"
            },
            {
              name: this.config.update?.command?.name,
              directory: "update",
              view: "updateView",
              builtin: "update",
              data: "checkForUpdates"
            }
          ] as const;

          for (const { name, directory, ...view } of generated) {
            const input = this.inputs.find(
              ({ id, entry }) =>
                id === name &&
                entry.input?.file ===
                  joinPaths(this.entryPath, directory, "command.ts")
            );
            if (input && !input.view) {
              input.view = joinPaths(this.entryPath, directory, "view.ts");
              views.push({ path: input.view, ...view });
            }
          }
        }
      },
      prepare: {
        order: "post",
        async handler() {
          this.debug("Rendering the TUI modules via Power Plant.");

          await executeCommandGenerator(this, tuiBuiltinsGenerator);
          if (views.length > 0) {
            await executeCommandGenerator(this, tuiBuiltinsGenerator, {
              template: (
                <For each={views} doubleHardline>
                  {view => <ViewFile {...view} />}
                </For>
              )
            });
          }

          return executeCommandGenerator<CLIEntrypointGeneratorOptions>(
            this,
            cliEntrypointGenerator,
            { beforeRouter: <TuiLauncher /> }
          );
        }
      }
    }
  ];
};

export default plugin;
