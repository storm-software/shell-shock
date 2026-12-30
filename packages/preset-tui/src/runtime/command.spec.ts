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

import type { TuiCommand } from "./command";
import { formatCommandLine, toArgv, toFormFields } from "./command";

const command: TuiCommand = {
  id: "run",
  title: "Run",
  segments: ["run", "[task]", "local"],
  children: [],
  fields: [
    { name: "task", kind: "segment", type: "string", required: true },
    { name: "task", kind: "argument", type: "string" },
    { name: "files", kind: "argument", type: "string", variadic: true },
    { name: "root", kind: "option", type: "string", required: true },
    { name: "jobs", kind: "option", type: "number" },
    { name: "clean", kind: "option", type: "boolean" },
    { name: "mode", kind: "option", type: "string", choices: ["dev", "prod"] }
  ]
};

describe("toArgv", () => {
  it("places segments, arguments and options", () => {
    expect(
      toArgv(command, {
        "segment:task": "lint",
        "argument:task": "web",
        "argument:files": "a.ts, b.ts",
        "option:root": "my dir",
        "option:jobs": "",
        "option:clean": "yes"
      })
    ).toEqual([
      "run",
      "lint",
      "local",
      "web",
      "a.ts",
      "b.ts",
      "--root",
      "my dir",
      "--clean"
    ]);
  });

  it("passes an explicit no", () => {
    expect(
      toArgv(command, { "segment:task": "x", "option:clean": "No" }).at(-1)
    ).toBe("--clean=false");
  });
});

describe("toFormFields", () => {
  const check = (name: string, value: string, values = {}) =>
    toFormFields(command).find(field => field.name === name)!.validate!(
      value,
      values
    );

  it("validates each kind of field", () => {
    expect(check("segment:task", "")).toBe("Enter a value");
    // The command asks for missing options itself.
    expect(check("option:root", "")).toBeNull();
    expect(check("option:jobs", "two")).toBe("Enter a number");
    expect(check("option:jobs", "2")).toBeNull();
    expect(check("option:clean", "maybe")).toBe("Enter yes or no");
    expect(check("option:mode", "test")).toBe("Choose from: dev, prod");
  });

  it("does not let an argument take the place of an empty one before it", () => {
    expect(check("argument:files", "a.ts", { "argument:task": "" })).toBe(
      "Fill in task first"
    );
    expect(
      check("argument:files", "a.ts", { "argument:task": "web" })
    ).toBeNull();
  });
});

it("quotes a command line for a shell", () => {
  expect(formatCommandLine(["app", "--root", "it's here", ""])).toBe(
    "app --root 'it'\\''s here' ''"
  );
});
