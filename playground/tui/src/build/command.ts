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

import { defineMetadata } from "@shell-shock/core";
import { info } from "shell-shock:console";

export const metadata = defineMetadata({
  title: "Project Build",
  description: "A build command for the project.",
  alias: "rebuild",
  icon: "🏗"
});

interface BuildOptions {
  /**
   * The root directory of the project to build.
   */
  root: string;

  /**
   * Specific build formats to build.
   */
  formats: string[];

  /**
   * The number of concurrent build processes to run.
   */
  concurrency: number;

  /**
   * Whether to clean the build directory before building.
   */
  clean: boolean;

  /**
   * How much of the project to build.
   */
  mode?: "changed" | "all";
}

/**
 * Build the project.
 *
 * @param options - The build options.
 * @param target - The build target, either "debug" or "release".
 */
function build(options: BuildOptions, target: "debug" | "release" = "release") {
  info(
    `Building at ${options.root} with formats=${options.formats.join(
      ", "
    )} and concurrency=${options.concurrency} and clean=${options.clean} in ${target} mode`
  );
}

export default build;
