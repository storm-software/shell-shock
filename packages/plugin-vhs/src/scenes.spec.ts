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

import type { CommandTree } from "@shell-shock/core";
import { getHelpScenes } from "./scenes";

const help = { name: "help", type: "boolean" };

const command = (path: string, rest: object = {}): CommandTree =>
  ({
    path,
    segments: path.split("/"),
    virtual: false,
    // As resolved by core: global options such as `help` are not included.
    options: {},
    children: {},
    ...rest
  }) as unknown as CommandTree;

const scenes = (commands: CommandTree[], rest: object = {}) =>
  getHelpScenes({
    commands: Object.fromEntries(commands.map(item => [item.path, item])),
    globalOptions: [help],
    config: { help: { builtins: true } },
    ...rest
  } as never);

describe("getHelpScenes", () => {
  it("shows root help for an empty command tree", () => {
    expect(scenes([])).toEqual([["--help"]]);
  });

  it("sorts by full path and descends through virtual groups", () => {
    expect(
      scenes([
        command("start"),
        command("new", {
          virtual: true,
          children: {
            project: command("new/project"),
            library: command("new/library")
          }
        })
      ])
    ).toEqual([
      ["--help"],
      ["new", "library", "--help"],
      ["new", "project", "--help"]
    ]);
  });

  it("skips protected branches, dynamic segments, duplicates and commands that redefine help", () => {
    expect(
      scenes([
        command("admin", {
          protected: true,
          children: { users: command("admin/users") }
        }),
        command("run", {
          virtual: true,
          children: {
            task: command("run/[task]", {
              children: { local: command("run/[task]/local") }
            })
          }
        }),
        command("custom", { options: { help: { ...help, type: "string" } } }),
        command("start", { children: { again: command("start") } })
      ])
    ).toEqual([["--help"], ["start", "--help"]]);
  });

  it.each([
    { config: {} },
    { config: { help: { builtins: false } } },
    { globalOptions: [] }
  ])("requires explicit scenes without help support: %j", rest => {
    expect(() => scenes([], rest)).toThrow(/Set `scenes`/);
  });
});
