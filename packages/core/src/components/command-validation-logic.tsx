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

import { code, For, Show } from "@alloy-js/core";
import {
  ElseIfClause,
  IfStatement,
  VarDeclaration
} from "@alloy-js/typescript";
import { Spacing } from "@power-plant/alloy-js/core/components/spacing";
import { camelCase } from "@stryke/string-format/camel-case";
import { list } from "@stryke/string-format/list";
import type {
  CommandParameter,
  CommandTree,
  NumberCommandParameter
} from "../types";

export interface CommandValidationLogicProps {
  command: CommandTree;
}

/**
 * The condition that is true when a required option or argument has no value.
 *
 * @remarks
 * `false` and `0` are values, so only an unset boolean or number is missing.
 *
 * @param parameter - The option or argument to check.
 * @param reference - The code that reads its value.
 */
export function getMissingCondition(
  parameter: Pick<CommandParameter, "type" | "variadic">,
  reference: string
): string {
  if (parameter.variadic || parameter.type === "string") {
    return `!${reference}`;
  }

  return parameter.type === "number"
    ? `${reference} === undefined || Number.isNaN(${reference})`
    : `${reference} === undefined`;
}

function getAccessor(option: CommandParameter): string {
  return option.name.includes("?")
    ? `["${option.name}"]`
    : `.${camelCase(option.name)}`;
}

interface ChoicesValidationProps {
  parameter: CommandParameter;
  reference: string;
  label: string;
}

/**
 * Rejects a provided value that is not one of the parameter's choices.
 */
function ChoicesValidation(props: ChoicesValidationProps) {
  const { parameter, reference, label } = props;
  if (parameter.type === "boolean" || !parameter.choices?.length) {
    return null;
  }

  // An empty string is only reported as missing when a value is required.
  const provided =
    parameter.type === "string" && !parameter.variadic && !parameter.required
      ? `${reference} !== undefined`
      : `!(${getMissingCondition(parameter, reference)})`;
  const choices = JSON.stringify(parameter.choices);

  return (
    <IfStatement
      condition={
        parameter.variadic
          ? `${provided} && !${reference}.every(value => ${choices}.includes(value))`
          : `${provided} && !${choices}.includes(${reference})`
      }>
      {code`failures.push(\`Invalid value provided for the "${
        parameter.name
      }" ${label} - valid values include: ${list(
        parameter.choices.map(String)
      )}; provided: \${${reference}}\`);`}
    </IfStatement>
  );
}

/**
 * A component that generates command validation logic for required options and arguments.
 *
 * @remarks
 * When a check fails, the generated code reports it, shows the command's help and sets the exit code to 1. It uses `error` and `italic` from the `console` builtin.
 */
export function CommandValidationLogic(props: CommandValidationLogicProps) {
  const { command } = props;

  return (
    <>
      <VarDeclaration name="failures" type="string[]" initializer={code`[];`} />
      <hbr />
      <For each={Object.values(command.options ?? {})} doubleHardline>
        {option => (
          <>
            <Show when={option.required}>
              <IfStatement
                condition={getMissingCondition(
                  option,
                  `options${getAccessor(option)}`
                )}>
                {code`failures.push("Missing required \\"${option.name}\\" option");`}
              </IfStatement>
              <Show when={option.variadic}>
                <ElseIfClause
                  condition={code`options${getAccessor(option)}.length === 0`}>
                  {code`failures.push("No values were provided to the required \\"${
                    option.name
                  }\\" array option");`}
                </ElseIfClause>
              </Show>
            </Show>
            <Show when={option.type === "number"}>
              <Show
                when={option.variadic}
                fallback={
                  <IfStatement
                    condition={code`Number.isNaN(options${getAccessor(option)})`}>
                    {code`failures.push("Invalid numeric value provided for the \\"${
                      option.name
                    }\\" option");`}
                  </IfStatement>
                }>
                <IfStatement
                  condition={code`options${getAccessor(option)}?.some(value => Number.isNaN(value))`}>
                  {code`failures.push("Invalid numeric value provided in the \\"${
                    option.name
                  }\\" array option");`}
                </IfStatement>
              </Show>
            </Show>
            <ChoicesValidation
              parameter={option}
              reference={`options${getAccessor(option)}`}
              label="option"
            />
          </>
        )}
      </For>
      <Spacing />
      <For each={command.args} doubleHardline>
        {argument => (
          <>
            <Show when={argument.required}>
              <IfStatement
                condition={getMissingCondition(
                  argument,
                  camelCase(argument.name)
                )}>
                {code`failures.push("Missing required \\"${
                  argument.name
                }\\" positional argument");`}
              </IfStatement>
              <Show when={argument.variadic}>
                <ElseIfClause
                  condition={code`${camelCase(argument.name)}.length === 0`}>
                  {code`failures.push("No values were provided to the required \\"${
                    argument.name
                  }\\" array positional argument");`}
                </ElseIfClause>
              </Show>
            </Show>
            <Show when={argument.type === "number"}>
              <Show
                when={(argument as NumberCommandParameter).variadic}
                fallback={
                  <IfStatement
                    condition={code`Number.isNaN(${camelCase(argument.name)})`}>
                    {code`failures.push("Invalid numeric value provided for the \\"${
                      argument.name
                    }\\" positional argument");`}
                  </IfStatement>
                }>
                <IfStatement
                  condition={code`${camelCase(argument.name)}?.some(value => Number.isNaN(value))`}>
                  {code`failures.push("Invalid numeric value provided in the \\"${
                    argument.name
                  }\\" array positional argument");`}
                </IfStatement>
              </Show>
            </Show>
            <ChoicesValidation
              parameter={argument}
              reference={camelCase(argument.name)}
              label="positional argument"
            />
          </>
        )}
      </For>
      <Spacing />
      <IfStatement condition={code`failures.length > 0 && !options.help`}>
        {code`error(\`The following validation failures were found while processing the user provided input, and must be corrected before the \${italic("${
          command.title
        }")} command can be executed: \\n\\n\${failures.map(failure => " - " + failure).join("\\n")}\`);
        options.help = true;
        process.exitCode = 1; `}
      </IfStatement>
    </>
  );
}
