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

import type {
  CLIPresetContext,
  CLIPresetOptions,
  CLIPresetResolvedConfig,
  CLIPresetUserConfig
} from "@shell-shock/preset-cli/types/plugin";

export interface TUIOptions {
  /**
   * The title to display in the header of the TUI. If not specified, the application title will be used.
   */
  title?: string;
}

export type TUIPresetOptions = CLIPresetOptions & {
  /**
   * Configuration options for the terminal user interface.
   */
  tui?: TUIOptions;
};

export type TUIPresetUserConfig = CLIPresetUserConfig & TUIPresetOptions;

export type TUIPresetResolvedConfig = CLIPresetResolvedConfig &
  Required<Pick<TUIPresetOptions, "tui">>;

export type TUIPresetContext<
  TResolvedConfig extends TUIPresetResolvedConfig = TUIPresetResolvedConfig
> = CLIPresetContext<TResolvedConfig>;
