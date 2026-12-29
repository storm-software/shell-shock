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
  title: "List Tasks",
  description: "List the steps to record a demo.",
  icon: "📋"
});

// Fixed output keeps the recording the same each time.
const TASKS = [
  "Build the application",
  "Generate the documentation",
  "Commit the tape, the GIF and the README"
];

/**
 * List the steps to record a demo.
 */
function listTasks() {
  info(TASKS.map((task, index) => `${index + 1}. ${task}`).join("\n"));
}

export default listTasks;
