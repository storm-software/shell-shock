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
import { VarDeclaration } from "@alloy-js/typescript";
import type { BuiltinFileProps } from "@shell-shock/core/contexts/power-plant";
import { BuiltinFile } from "@shell-shock/core/contexts/power-plant";

export interface ChangelogBuiltinProps extends Omit<
  BuiltinFileProps,
  "id" | "description"
> {
  /**
   * The raw Markdown content of the changelog file.
   */
  markdown: string;
}

/**
 * A built-in module that exposes the application's changelog as data.
 *
 * @remarks
 * This module must not import the `console` or `prompts` built-ins, so that any view can use it.
 */
export function ChangelogBuiltin({ markdown, ...rest }: ChangelogBuiltinProps) {
  return (
    <BuiltinFile
      id="changelog"
      description="The application's changelog content for Shell Shock."
      {...rest}>
      <VarDeclaration
        export
        const
        name="changelogMarkdown"
        type="string"
        doc="The raw Markdown content of the application's changelog."
        initializer={code`${JSON.stringify(markdown)}`}
      />
    </BuiltinFile>
  );
}
