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

import type { Children } from "@alloy-js/core";
import { code, computed, For, Show } from "@alloy-js/core";
import {
  ElseClause,
  FunctionDeclaration,
  IfStatement
} from "@alloy-js/typescript";
import { Spacing } from "@power-plant/alloy-js/core/components/spacing";
import {
  TSDoc,
  TSDocParam,
  TSDocRemarks,
  TSDocTitle
} from "@power-plant/alloy-js/typescript/components/tsdoc";
import type { CommandTree } from "@shell-shock/core";
import { CommandValidationLogic } from "@shell-shock/core/components/command-validation-logic";
import { IsDebug } from "@shell-shock/core/components/helpers";
import {
  CommandParserLogic,
  OptionsInterfaceDeclaration
} from "@shell-shock/core/components/options-parser-logic";
import type { EntryFileProps } from "@shell-shock/core/contexts/power-plant";
import {
  EntryFile,
  usePowerlines
} from "@shell-shock/core/contexts/power-plant";
import {
  getAppBin,
  getDynamicPathSegmentName,
  isDynamicPathSegment
} from "@shell-shock/core/plugin-utils";
import { findFilePath, relativePath } from "@stryke/path/find";
import { joinPaths } from "@stryke/path/join";
import { replaceExtension } from "@stryke/path/replace";
import { camelCase } from "@stryke/string-format/camel-case";
import { constantCase } from "@stryke/string-format/constant-case";
import { pascalCase } from "@stryke/string-format/pascal-case";
import { defu } from "defu";
import type { ScriptPresetContext } from "../types/plugin";
import { VirtualCommandEntry } from "./virtual-command-entry";

export function CommandInvocation(props: { command: CommandTree }) {
  const { command } = props;

  return (
    <>
      {code` return withCommand("${command.path}", [${command.segments
        .map(segment =>
          isDynamicPathSegment(segment)
            ? camelCase(getDynamicPathSegmentName(segment))
            : `"${segment}"`
        )
        .join(", ")}], [${
        Object.keys(command.options).length > 0 ? `options` : ""
      }${
        command.args.length > 0
          ? `${
              Object.keys(command.options).length > 0 ? ", " : ""
            }${command.args.map(arg => camelCase(arg.name)).join(", ")}`
          : ""
      }], handle${pascalCase(command.name)}); `}
      <hbr />
    </>
  );
}

/**
 * Routes to a sub-command when a non-virtual command has children and the next positional argument names one of them. Any other value falls through to the command's own arguments.
 */
export function SubcommandRoute(props: { command: CommandTree }) {
  const { command } = props;

  const context = usePowerlines<ScriptPresetContext>();
  const index = 2 + command.segments.length;
  const normalize = (value: string) =>
    context.config.isCaseSensitive
      ? value
      : value.toLowerCase().replaceAll("-", "").replaceAll("_", "");

  return (
    <IfStatement
      condition={code`args.length > ${index} && args[${index}] && !args[${index}].startsWith("-")`}>
      {code`const subcommand = ${
        context.config.isCaseSensitive
          ? `args[${index}]`
          : `args[${index}].toLowerCase().replaceAll("-", "").replaceAll("_", "")`
      }; `}
      <hbr />
      <For
        each={Object.values(command.children).filter(
          child => !isDynamicPathSegment(child.segments.at(-1) ?? "")
        )}
        hardline>
        {child =>
          code`if (${[child.name, ...(child.alias ?? [])]
            .map(name => `subcommand === "${normalize(name)}"`)
            .join(" || ")}) {
            const handle${pascalCase(child.name)} = await import("./${child.segments.at(
              -1
            )}").then(m => m.handler);
            return handle${pascalCase(child.name)}(args);
          }`
        }
      </For>
    </IfStatement>
  );
}

export interface CommandHandlerDeclarationProps {
  command: CommandTree;
  banner?: Children;
  children?: Children;
}

/**
 * A component that generates the `handler` function declaration for a command.
 */
export function CommandHandlerDeclaration(
  props: CommandHandlerDeclarationProps
) {
  const { command, banner, children } = props;

  const context = usePowerlines<ScriptPresetContext>();

  return (
    <>
      <OptionsInterfaceDeclaration command={command} />
      <Spacing />
      <TSDoc
        heading={`The ${command.title} (${getAppBin(context)} ${command.segments
          .map(segment =>
            isDynamicPathSegment(segment)
              ? `[${constantCase(getDynamicPathSegmentName(segment))}]`
              : segment
          )
          .join(" ")}) command.`}>
        <TSDocRemarks>{`${command.description.replace(/\.+$/, "")}.`}</TSDocRemarks>
        <hbr />
        <TSDocTitle>{command.title}</TSDocTitle>
        <TSDocParam name="args">{`The command-line arguments passed to the command.`}</TSDocParam>
      </TSDoc>
      <FunctionDeclaration
        export
        async
        name="handler"
        parameters={[{ name: "args", type: "string[]", default: "useArgs()" }]}>
        <Show when={Object.keys(command.children ?? {}).length > 0}>
          <SubcommandRoute command={command} />
          <Spacing />
        </Show>
        <CommandParserLogic
          command={command}
          appSpecificEnvPrefix={context.config.appSpecificEnvPrefix}
          isCaseSensitive={context.config.isCaseSensitive}
        />
        <Spacing />
        <Show when={Boolean(banner) && !command.stdioOnly}>
          <IfStatement condition={code`!hasFlag("quiet")`}>
            {banner}
          </IfStatement>
        </Show>
        <Spacing />
        <Show when={!command.stdioOnly}>
          <IfStatement condition={code`!isHelp() && !hasFlag("quiet")`}>
            {code`writeLine("");`}
            <IfStatement condition={<IsDebug />}>
              {code`writeLine(textColors.body.tertiary("Debug mode is enabled. Additional debug information may be logged to the console.")); `}
            </IfStatement>
          </IfStatement>
        </Show>
        <Spacing />
        {children}
        <Spacing />
        <IfStatement condition={code`options.help`}>
          {code`return showHelp(); `}
        </IfStatement>
        <ElseClause>
          <hbr />
          <CommandInvocation command={command} />
        </ElseClause>
      </FunctionDeclaration>
    </>
  );
}

export interface CommandEntryProps extends Omit<
  EntryFileProps,
  "path" | "typeDefinition"
> {
  command: CommandTree;
}

/**
 * The command entry point for the Shell Shock project.
 */
export function CommandEntry(props: CommandEntryProps) {
  const { command, imports, builtinImports, ...rest } = props;

  const context = usePowerlines<ScriptPresetContext>();
  const filePath = computed(() =>
    joinPaths(
      command.segments
        .filter(segment => !isDynamicPathSegment(segment))
        .join("/"),
      "index.ts"
    )
  );
  const commandSourcePath = computed(() =>
    replaceExtension(
      relativePath(
        joinPaths(context.entryPath, findFilePath(filePath.value)),
        command.entry.input?.file || command.entry.file
      )
    )
  );
  const typeDefinition = computed(() => ({
    ...command.entry,
    output: command.id
  }));

  return (
    <>
      <EntryFile
        {...rest}
        path={filePath.value}
        typeDefinition={typeDefinition.value}
        imports={defu(imports ?? {}, {
          [commandSourcePath.value.startsWith(".")
            ? commandSourcePath.value
            : `./${commandSourcePath.value}`]:
            `handle${pascalCase(command.name)}`
        })}
        builtinImports={defu(builtinImports ?? {}, {
          env: ["env", "isDevelopment", "isDebug"],
          console: ["debug", "warn", "error", "writeLine", "textColors"],
          utils: ["isMinimal", "isUnicodeSupported"],
          state: [
            { name: "GlobalOptions", type: true },
            "useGlobal",
            "useGlobalOptions",
            "useArgs",
            "hasFlag",
            "isHelp",
            "withCommand"
          ],
          [joinPaths(
            "help",
            ...command.segments.filter(
              segment => !isDynamicPathSegment(segment)
            )
          )]: ["showHelp"],
          [joinPaths(
            "banner",
            ...command.segments.filter(
              segment => !isDynamicPathSegment(segment)
            )
          )]: ["showBanner"]
        })}>
        <Spacing />
        <OptionsInterfaceDeclaration command={command} />
        <Spacing />
        <CommandHandlerDeclaration
          command={command}
          banner={code`await showBanner(); `}>
          <CommandValidationLogic command={command} />
          <IfStatement condition={code`failures.length > 0`}>
            {code`error(\`The following validation failures were found while processing the user provided input, and must be corrected before the \${italic("${
              command.title
            }")} command can be executed: \\n\\n\${failures.map(failure => " - " + failure).join("\\n")}\`);
                options.help = true; `}
          </IfStatement>
        </CommandHandlerDeclaration>
      </EntryFile>
      <For each={Object.values(command.children)}>
        {child => (
          <Show
            when={child.virtual}
            fallback={<CommandEntry command={child} />}>
            <VirtualCommandEntry command={child} />
          </Show>
        )}
      </For>
    </>
  );
}
