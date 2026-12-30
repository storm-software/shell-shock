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
import { TypescriptFile } from "@power-plant/alloy-js/typescript";
import { getPrefix } from "@powerlines/plugin-alloy/helpers/prefix";
import { usePowerlines } from "@shell-shock/core/contexts/power-plant";
import type { TUIPresetContext } from "../types/plugin";

export interface ViewFileProps {
  /** The path of the view module. */
  path: string;
  /** The function from the `tui` built-in that creates the view. */
  view: "markdownView" | "updateView";
  /** The built-in module that has the data for the view. */
  builtin: string;
  /** The name of the export with the data for the view. */
  data: string;
}

/**
 * A generated view for a command that a plugin provides.
 */
export function ViewFile({ path, view, builtin, data }: ViewFileProps) {
  const context = usePowerlines<TUIPresetContext>();

  return (
    <TypescriptFile
      prefix={getPrefix(context)}
      path={path}
      builtinImports={{ tui: [view], [builtin]: [data] }}>
      {code`export default ${view}(${data});`}
    </TypescriptFile>
  );
}
