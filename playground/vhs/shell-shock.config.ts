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

import type { UserConfig } from "@shell-shock/core";
import { defineConfig } from "@shell-shock/core/config";
import { plugin as vhs } from "@shell-shock/plugin-vhs";
import { plugin as cli } from "@shell-shock/preset-cli";

const config: UserConfig = defineConfig({
  skipCache: true,
  name: "playground-vhs",
  plugins: [
    cli(),
    vhs({
      // Each entry is one command line, without the name of the executable.
      // These commands really run while recording, so they must be safe to repeat.
      // Without `scenes`, the demo shows `--help` for the application and two commands.
      scenes: [
        ["greet", "--help"],
        ["greet", "Ada"],
        ["greet", "Grace Hopper", "--excited"],
        ["tasks", "list"]
      ]
    })
  ]
});

export default config;
