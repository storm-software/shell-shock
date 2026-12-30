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
import { Spacing } from "@power-plant/alloy-js/core/components/spacing";
import type { CommandOption, CommandTree, Context } from "@shell-shock/core";
import type { BuiltinFileProps } from "@shell-shock/core/contexts/power-plant";
import {
  BuiltinFile,
  usePowerlines
} from "@shell-shock/core/contexts/power-plant";
import {
  getAppBin,
  getAppTitle,
  getDynamicPathSegmentName,
  isDynamicPathSegment
} from "@shell-shock/core/plugin-utils";
import { useTheme } from "@shell-shock/plugin-theme/contexts/theme";
import type { ThemeResolvedConfig } from "@shell-shock/plugin-theme/types/theme";
import { kebabCase } from "@stryke/string-format/kebab-case";
import type { TuiCommand, TuiField } from "../runtime/command";
import type { TUIPresetContext } from "../types/plugin";

type Parameter = Pick<
  CommandOption,
  "type" | "title" | "description" | "required" | "variadic" | "default"
> & { name: string; choices?: unknown[] };

function toField(kind: TuiField["kind"], parameter: Parameter): TuiField {
  return {
    name: kind === "option" ? kebabCase(parameter.name) : parameter.name,
    kind,
    type: parameter.type,
    title: parameter.title,
    description: parameter.description,
    required: parameter.required && parameter.default === undefined,
    variadic: parameter.variadic,
    default:
      parameter.default === undefined ? undefined : String(parameter.default),
    choices: parameter.choices?.map(String)
  };
}

/**
 * Converts commands to the data the TUI shows for them, by title: commands are not always discovered in the same order.
 */
export function toTuiCommands(
  context: Pick<Context, "globalOptions">,
  commands: Record<string, CommandTree>
): TuiCommand[] {
  return Object.values(commands)
    .map(command => toTuiCommand(context, command))
    .sort((a, b) => a.title.localeCompare(b.title));
}

function toTuiCommand(
  context: Pick<Context, "globalOptions">,
  command: CommandTree
): TuiCommand {
  const globalOptions = new Set(
    (context.globalOptions ?? []).map(option => kebabCase(option.name))
  );

  return {
    id: command.id,
    title: command.title,
    description: command.description,
    icon: command.icon,
    tags: command.tags,
    segments: command.segments,
    virtual: command.virtual,
    fields: command.virtual
      ? []
      : [
          ...command.segments.filter(isDynamicPathSegment).map(segment =>
            toField("segment", {
              name: getDynamicPathSegmentName(segment),
              type: "string",
              required: true,
              variadic: false
            } as Parameter)
          ),
          ...command.args.map(arg => toField("argument", arg)),
          ...Object.values(command.options)
            .filter(
              option =>
                !globalOptions.has(kebabCase(option.name)) &&
                !("isNegativeOf" in option && option.isNegativeOf)
            )
            .map(option => toField("option", option))
        ],
    children: toTuiCommands(context, command.children)
  };
}

/**
 * Maps the application's theme to the roles the TUI draws with. Colors that are not hex values are left to the terminal's palette.
 */
export function toTuiTheme(theme: ThemeResolvedConfig) {
  const { text, border } = theme.colors;
  const roles: Record<string, { fg: string; bold?: boolean }> = {
    primary: { fg: text.heading.primary, bold: true },
    heading: { fg: text.heading.secondary, bold: true },
    muted: { fg: text.body.tertiary },
    link: { fg: text.body.link },
    success: { fg: border.message.outline.success },
    destructive: { fg: border.message.outline.error },
    warning: { fg: border.message.outline.warning },
    info: { fg: border.message.outline.info },
    border: { fg: border.app.table.tertiary },
    focusBorder: { fg: border.app.table.primary }
  };

  return Object.fromEntries(
    Object.entries(roles).filter(([, { fg }]) => /^#[\da-f]{6}$/i.test(fg))
  );
}

/**
 * The built-in module custom views import from, and the entry point opens the TUI with.
 */
export function TuiBuiltin(
  props: Omit<BuiltinFileProps, "id" | "description">
) {
  const context = usePowerlines<TUIPresetContext>();
  const theme = useTheme();

  return (
    <BuiltinFile
      id="tui"
      description="The terminal user interface for Shell Shock, and the components custom views draw with."
      {...props}>
      {code`export * from "@shell-shock/preset-tui/runtime";
import type { TuiOptions } from "@shell-shock/preset-tui/runtime";`}
      <Spacing />
      <VarDeclaration
        export
        const
        name="tuiOptions"
        type="TuiOptions"
        doc="The application, as the terminal user interface shows it."
        initializer={code`${JSON.stringify(
          {
            title: context.config.tui?.title ?? getAppTitle(context),
            bin: getAppBin(context),
            theme: toTuiTheme(theme),
            commands: toTuiCommands(context, context.commands)
          },
          null,
          2
        )}`}
      />
    </BuiltinFile>
  );
}
