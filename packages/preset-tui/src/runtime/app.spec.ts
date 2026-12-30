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

import { createTestApp } from "tui";
import type { TuiOptions } from "./app";
import { createTui } from "./app";
import type { Terminal } from "./terminal";
import { markdownView, updateView } from "./views";

const flush = async () =>
  new Promise(resolve => {
    setTimeout(resolve, 40);
  });

function setup(options: Partial<TuiOptions> = {}, failure?: string) {
  const started: string[][] = [];
  const written: string[] = [];
  const sizes: { cols: number; rows: number }[] = [];
  let killed = 0;
  let exit!: (code: number) => void;
  const terminal: Terminal = {
    write: async input => {
      written.push(input);
    },
    resize: async size => {
      sizes.push(size);
    },
    kill: async () => {
      killed++;
    },
    screen: async () => ({
      lines: ["\x1B[1;31mred\x1B[0m plain"],
      cursor: { x: 3, y: 0 },
      applicationCursor: false
    }),
    onChange: () => undefined,
    exited: new Promise(resolve => {
      exit = resolve;
    })
  };
  const app = createTestApp({
    ...createTui(
      {
        title: "Example",
        bin: "example",
        commands: [
          {
            id: "build",
            title: "Build",
            description: "Builds the project.",
            segments: ["build"],
            fields: [{ name: "root", kind: "option", type: "string" }],
            children: []
          },
          {
            id: "custom",
            title: "Custom",
            segments: ["custom"],
            fields: [],
            children: []
          },
          {
            id: "group",
            title: "Group",
            segments: ["group"],
            virtual: true,
            fields: [],
            children: [
              {
                id: "nested",
                title: "Nested",
                segments: ["group", "nested"],
                fields: [],
                children: []
              }
            ]
          }
        ],
        ...options
      },
      {
        createTerminal: async (argv, size) => {
          started.push(argv);
          sizes.push(size);
          if (failure) {
            throw new Error(failure);
          }
          return terminal;
        }
      },
      ["node", "bin.mjs"]
    ),
    columns: 90,
    rows: 20
  });
  return {
    app,
    started,
    written,
    sizes,
    exit: (code: number) => exit(code),
    killed: () => killed
  };
}

const screen = (app: { settle: () => void; screen: () => string[] }) => {
  app.settle();
  return app.screen().join("\n");
};

describe("createTui", () => {
  it("runs a command from its form in a terminal", async () => {
    const { app, started, written, exit, killed } = setup();
    app.press("enter");
    expect(screen(app)).toContain("Builds the project.");
    app.type("src");
    app.press("enter");
    await flush();

    expect(started).toEqual([["node", "bin.mjs", "build", "--root", "src"]]);
    expect(screen(app)).toContain("red plain");
    expect(
      app.cell(app.find("red plain")!.x, app.find("red plain")!.y)
    ).toMatchObject({ bold: true, fg: 1 });

    // The program gets every key, including the ones the TUI would otherwise use.
    app.press("ctrl+c");
    app.press("tab");
    app.press("up");
    expect(written).toEqual(["\x03", "\t", "\x1B[A"]);

    exit(2);
    await flush();
    expect(screen(app)).toContain("exited 2");
    app.press("enter");
    expect(screen(app)).not.toContain("red plain");
    expect(killed()).toBe(1);
  });

  it("returns to the commands and ends a running command", async () => {
    const { app, written, killed } = setup();
    app.press("enter");
    app.press("enter");
    await flush();
    app.press("ctrl+]");
    app.settle();
    expect(app.focused()).toContain("commands");
    app.press("ctrl+w");
    expect(written).toEqual([]);
    expect(killed()).toBe(1);
  });

  it("opens and closes a group, and opens the same command twice", () => {
    const { app } = setup();
    app.press("up");
    app.press("enter");
    expect(screen(app)).toContain("Nested");
    app.press("enter");
    expect(screen(app)).not.toContain("Nested");

    app.press("down");
    for (let count = 0; count < 2; count++) {
      app.press("enter");
      app.settle();
      expect(app.focused()).toContain("run-build");
      app.press("escape");
      app.settle();
      expect(app.focused()).toContain("commands");
    }
  });

  it("resizes the terminal with its pane", async () => {
    const { app, sizes } = setup();
    app.press("enter");
    app.press("enter");
    await flush();
    app.resize(120, 30);
    app.settle();
    expect(sizes).toHaveLength(2);
    expect(sizes[1]!.cols).toBeGreaterThan(sizes[0]!.cols);
    expect(sizes[1]!.rows).toBe(sizes[0]!.rows + 10);
  });

  it("shows how to run the command when there is no terminal", async () => {
    const { app, started } = setup({}, "no daemon");
    app.press("enter");
    app.type("a b");
    app.press("enter");
    await flush();
    expect(screen(app)).toContain("no daemon");
    expect(screen(app)).toContain("example build --root 'a b'");
    expect(started).toHaveLength(1);
  });

  it("draws a custom view, and contains one that fails", async () => {
    let broken = false;
    const { app } = setup({
      views: {
        custom: async () => ({
          default: context => {
            if (broken) {
              throw new Error("boom");
            }
            markdownView("# Hello")(context);
          }
        })
      }
    });
    app.press("down");
    app.press("enter");
    await flush();
    expect(screen(app)).toContain("Hello");
    expect(app.focused()).toContain("run-custom");
    broken = true;
    app.resize(91, 20);
    expect(screen(app)).toContain("The view failed: boom");
  });

  it("offers an update", async () => {
    const { app, started } = setup({
      notice: async () => "Update available",
      views: {
        custom: async () => ({
          default: updateView(async () => ({
            currentVersion: "1.0.0",
            latestVersion: "1.1.0",
            isUpToDate: false
          }))
        })
      }
    });
    app.press("down");
    app.press("enter");
    await flush();
    app.settle();
    await flush();
    expect(screen(app)).toContain("Update available");
    expect(screen(app)).toContain("1.1.0");
    app.press("tab");
    app.press("enter");
    expect(started).toEqual([["node", "bin.mjs", "custom"]]);
  });
});
