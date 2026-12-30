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

import type { FormField } from "tui";

/** A value the options form asks for. */
export interface TuiField {
  name: string;
  /** Where the value goes: a dynamic path segment, a positional argument, or an option flag. */
  kind: "segment" | "argument" | "option";
  type: "string" | "number" | "boolean";
  title?: string;
  description?: string;
  required?: boolean;
  variadic?: boolean;
  default?: string;
  choices?: string[];
}

/** A command as the TUI shows it. */
export interface TuiCommand {
  id: string;
  title: string;
  description?: string;
  icon?: string;
  tags?: string[];
  segments: string[];
  /** Whether the command only groups its children. */
  virtual?: boolean;
  fields: TuiField[];
  children: TuiCommand[];
}

const YES = ["yes", "y", "true"];
const NO = ["no", "n", "false"];

const split = (value: string) =>
  value
    .split(",")
    .map(item => item.trim())
    .filter(Boolean);

/** The form's name for a field. A path segment and an argument can have the same name. */
export const fieldKey = (field: TuiField) => `${field.kind}:${field.name}`;

function validate(
  field: TuiField,
  value: string,
  previous: TuiField | undefined,
  values: Readonly<Record<string, string>>
): string | null {
  const answer = value.trim();
  if (!answer) {
    // The command itself asks for missing options, but it cannot be found without its segments.
    return field.kind === "segment" ? "Enter a value" : null;
  }
  if (previous && !values[fieldKey(previous)]?.trim()) {
    return `Fill in ${previous.title || previous.name} first`;
  }
  const items = field.variadic ? split(answer) : [answer];
  if (
    field.type === "boolean" &&
    ![...YES, ...NO].includes(answer.toLowerCase())
  ) {
    return "Enter yes or no";
  }
  if (field.type === "number" && items.some(item => Number.isNaN(+item))) {
    return "Enter a number";
  }
  if (field.choices && !items.every(item => field.choices!.includes(item))) {
    return `Choose from: ${field.choices.join(", ")}`;
  }
  return null;
}

/** The form fields for a command. */
export function toFormFields(command: TuiCommand): FormField[] {
  let previous: TuiField | undefined;

  return command.fields.map(field => {
    const before = field.kind === "argument" ? previous : undefined;
    if (field.kind === "argument") {
      previous = field;
    }
    const hint =
      field.default ??
      field.choices?.join(", ") ??
      (field.type === "boolean" ? "yes / no" : field.variadic ? "a, b" : "");

    return {
      name: fieldKey(field),
      label: `${field.title || field.name}${field.required ? " *" : ""}`,
      description: field.description?.split("\n")[0],
      placeholder: hint,
      validate: (value, values) => validate(field, value, before, values)
    };
  });
}

/** The command-line arguments for a command and the values of its form. */
export function toArgv(
  command: TuiCommand,
  values: Readonly<Record<string, string>> = {}
): string[] {
  const of = (kind: TuiField["kind"]) =>
    command.fields
      .filter(field => field.kind === kind)
      .map(field => ({ field, value: values[fieldKey(field)]?.trim() ?? "" }))
      .filter(({ value }) => value);
  const segments = Object.fromEntries(
    of("segment").map(({ field, value }) => [`[${field.name}]`, value])
  );

  return [
    ...command.segments.map(segment => segments[segment] ?? segment),
    ...of("argument").flatMap(({ field, value }) =>
      field.variadic ? split(value) : [value]
    ),
    ...of("option").flatMap(({ field, value }) =>
      field.type === "boolean"
        ? [
            YES.includes(value.toLowerCase())
              ? `--${field.name}`
              : `--${field.name}=false`
          ]
        : [`--${field.name}`, value]
    )
  ];
}

/** A command line a person can paste into a shell. */
export function formatCommandLine(argv: readonly string[]): string {
  return argv
    .map(arg =>
      /^[\w%+,./:=@-]+$/.test(arg) ? arg : `'${arg.replaceAll("'", `'\\''`)}'`
    )
    .join(" ");
}
