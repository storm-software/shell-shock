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

import type { ResolvedConfig, UserConfig } from "@shell-shock/core";
import type { Context } from "@shell-shock/core/types/context";

export interface VhsPluginOptions {
  /**
   * The key of the executable to record from the project's `bin` map.
   *
   * @remarks
   * Only required when the project has several executables with different paths.
   */
  bin?: string;

  /**
   * The argument lists to run, in order, against the selected executable.
   *
   * @remarks
   * These commands **are executed** while recording. By default, help is shown for the application and up to two public commands.
   *
   * @example
   * ```ts
   * vhs({ scenes: [["--help"], ["greet", "Ada"]] });
   * ```
   */
  scenes?: string[][];

  /**
   * The project-relative path, without an extension, shared by the tape and the GIF.
   *
   * @defaultValue "assets/demo"
   */
  output?: string;

  /**
   * Whether to render the GIF. Set to `false` to only write the tape, which requires neither a build nor VHS.
   *
   * @defaultValue true
   */
  render?: boolean;

  /**
   * The project-relative Markdown file to embed the GIF in, or `false` to skip embedding.
   *
   * @defaultValue "README.md"
   */
  readme?: string | false;
}

export type VhsPluginResolvedOptions = Required<
  Omit<VhsPluginOptions, "bin" | "scenes">
> &
  Pick<VhsPluginOptions, "bin" | "scenes">;

export type VhsPluginUserConfig = UserConfig & {
  /**
   * Configuration for the VHS plugin.
   */
  vhs?: VhsPluginOptions;
};

export type VhsPluginResolvedConfig = ResolvedConfig & {
  /**
   * Resolved configuration for the VHS plugin.
   */
  vhs: VhsPluginResolvedOptions;
};

export type VhsPluginContext<
  TResolvedConfig extends VhsPluginResolvedConfig = VhsPluginResolvedConfig
> = Context<TResolvedConfig>;
