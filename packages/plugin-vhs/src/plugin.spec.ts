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

import { plugin as automd } from "@powerlines/plugin-automd";
import {
  chmod,
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  rm,
  symlink,
  writeFile
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { plugin as vhs } from "./index";
import { renderGif } from "./render";
import type { VhsPluginOptions } from "./types/plugin";

const GIF = `Buffer.from("474946383961010001000000002c000000000100010000003b", "hex")`;

/** Stands in for VHS. It does what the tape asks for, without running the commands. */
const stub = (
  body: string,
  version = "vhs version v2.0.1"
) => `#!${process.execPath}
const fs = require("node:fs");
if (process.argv[2] === "--version") { console.log(${JSON.stringify(version)}); process.exit(); }
const output = /^Output "(.*)"$/m.exec(fs.readFileSync(process.argv[2], "utf8"))[1];
const status = process.env.SHELL_SHOCK_VHS_STATUS;
fs.appendFileSync("calls.log", JSON.stringify({ output, env: process.env }) + "\\n");
const succeed = () => { fs.writeFileSync(output, ${GIF}); fs.writeFileSync(status, "ok\\n"); };
${body}
`;

const path = process.env.PATH;
let root: string;
let bins: string;

const read = (file: string) => readFile(join(root, file), "utf8");
const install = async (body: string, version?: string) => {
  await writeFile(join(bins, "vhs"), stub(body, version));
  await chmod(join(bins, "vhs"), 0o755);
};
const calls = async () =>
  (await read("calls.log").catch(() => ""))
    .split("\n")
    .filter(Boolean)
    .map(line => JSON.parse(line));

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), "vhs-project-"));
  bins = await mkdtemp(join(tmpdir(), "vhs-bin-"));
  process.env.PATH = bins;
  process.env.EXAMPLE_TOKEN = "secret";
  await mkdir(join(root, "dist"));
  await writeFile(join(root, "dist/bin.mjs"), "#!/usr/bin/env node\n", {
    mode: 0o755
  });
  await writeFile(join(root, "README.md"), "# App\n\n## Usage\n");
  await install("succeed();");
});

afterEach(async () => {
  process.env.PATH = path;
  delete process.env.EXAMPLE_TOKEN;
  await rm(root, { recursive: true, force: true });
  await rm(bins, { recursive: true, force: true });
});

/** Runs the docs lifecycle in the order that Powerlines does, with the real AutoMD plugin. */
function createProject(
  options: VhsPluginOptions = {},
  config: any = {},
  environments = 1
) {
  const plugins = [automd() as any, ...(vhs(options) as any[])];
  const help = { name: "help", type: "boolean" };
  const contexts = Array.from({ length: environments }, () => ({
    config: {
      cwd: root,
      root: ".",
      name: "my-app",
      title: "My App",
      bin: { app: "./dist/bin.mjs" },
      help: { builtins: true },
      ...config,
      automd: {
        input: "README.md",
        prefix: ["automd", "powerlines"],
        toc: false,
        ...config.automd
      }
    } as any,
    globalOptions: [help],
    commands: {} as any,
    warnings: [] as string[],
    info() {},
    warn(message: string) {
      this.warnings.push(message);
    },
    fs: {
      read: (file: string) =>
        readFile(resolve(root, file), "utf8").catch(() => undefined),
      // Powerlines formats every file it writes.
      write: (file: string, data: string) =>
        writeFile(
          resolve(root, file),
          data.replaceAll("\r\n", "\n").replace(/^\* /gm, "- ")
        )
    }
  }));

  const call = async (context: any, name: string) => {
    for (const order of ["pre", undefined, "post"]) {
      for (const plugin of plugins) {
        const hook = plugin[name];
        if (hook && hook.order === order) {
          await (hook.handler ?? hook).call(context);
        }
      }
    }
  };

  return {
    contexts,
    async docs() {
      await Promise.all(
        contexts.map(async context => {
          for (const plugin of plugins.slice(1)) {
            Object.assign(context.config, plugin.config?.call(context));
          }
          await call(context, "configResolved");
          // Core's generator is covered by its own tests.
          context.config.automd.generators = {
            ...context.config.automd.generators,
            other: { name: "other", generate: () => ({ contents: "other" }) },
            vhs: {
              name: "vhs",
              generate: ({ block }: any) => ({
                contents: context.config.recording.image
                  ? `![demo](${context.config.recording.image.slice(root.length + 1)})`
                  : block.contents
              })
            }
          };
          await call(context, "prepare");
          context.commands = {
            greet: {
              segments: ["greet"],
              options: {},
              children: {}
            }
          };
        })
      );
      await Promise.all(contexts.map(context => call(context, "docs")));
    }
  };
}

const image =
  "<!-- automd:vhs -->\n\n![demo](assets/demo.gif)\n\n<!-- /automd -->\n";

describe("documentation lifecycle", () => {
  it("records before AutoMD reads the README, and is stable when repeated", async () => {
    const project = createProject();
    await project.docs();
    const tape = await read("assets/demo.tape");
    expect(tape).toContain('Type "./dist/bin.mjs greet --help"');
    expect(await read("README.md")).toBe(`# App\n\n${image}\n## Usage\n`);

    await project.docs();
    expect(await read("assets/demo.tape")).toBe(tape);
    expect(await read("README.md")).toBe(`# App\n\n${image}\n## Usage\n`);
    expect(await calls()).toHaveLength(2);
    expect((await readdir(join(root, "assets"))).sort()).toEqual([
      "demo.gif",
      "demo.tape"
    ]);
  });

  it("records once for every environment, and again on the next run", async () => {
    const project = createProject({}, {}, 3);
    await project.docs();
    expect(await calls()).toHaveLength(1);
    expect(
      project.contexts.map(({ config }) => config.recording.image)
    ).toEqual(Array.from({ length: 3 }, () => join(root, "assets/demo.gif")));
    await project.docs();
    expect(await calls()).toHaveLength(2);
  });

  it("preserves the surrounding text and the output of other generators", async () => {
    const before =
      "---\r\ntitle: App\r\n---\r\n\r\n* one\r\n\r\n<!-- automd:other -->\r\n<!-- /automd -->\r\n\r\n";
    await writeFile(join(root, "README.md"), `${before}## Usage  \r\n`);
    await createProject().docs();
    const expected = `${before.replace(
      "other -->\r\n",
      "other -->\r\n\r\nother\r\n\r\n"
    )}${image.replaceAll("\n", "\r\n")}\r\n## Usage  \r\n`;
    expect(await read("README.md")).toBe(expected);
    await createProject().docs();
    expect(await read("README.md")).toBe(expected);
  });

  it("adds a README that AutoMD does not already read, exactly once", async () => {
    await mkdir(join(root, "docs"));
    await writeFile(join(root, "docs/cli.md"), "# CLI\n");
    const project = createProject({ readme: "docs/cli.md" });
    await project.docs();
    expect(await read("docs/cli.md")).toBe(`# CLI\n\n${image}`);
    expect(await read("README.md")).toBe("# App\n\n## Usage\n");
    expect(
      project.contexts[0]!.config.automd.input.map((input: string) =>
        resolve(root, input)
      )
    ).toEqual([join(root, "README.md"), join(root, "docs/cli.md")]);
  });

  it("withholds the environment and home directory from the recording", async () => {
    await createProject().docs();
    const [{ env }] = await calls();
    expect(env.EXAMPLE_TOKEN).toBeUndefined();
    expect(env.HOME).not.toBe(process.env.HOME);
    expect(env.HOME.startsWith(env.TMPDIR)).toBe(true);
  });

  it("warns when there is no README, and keeps the recording", async () => {
    await rm(join(root, "README.md"));
    const project = createProject();
    await project.docs();
    expect(project.contexts[0]!.warnings[0]).toContain("<!-- automd:vhs -->");
    expect(await readdir(join(root, "assets"))).toContain("demo.gif");
  });
});

describe("opting out", () => {
  const existing = `# App\n\n${image.replace("demo.gif", "old.gif")}`;

  it("writes only the tape, without a build or VHS", async () => {
    await writeFile(join(root, "README.md"), existing);
    await rm(join(root, "dist"), { recursive: true });
    await rm(join(bins, "vhs"));
    await createProject({ render: false }).docs();
    expect(await readdir(join(root, "assets"))).toEqual(["demo.tape"]);
    expect(await read("README.md")).toBe(existing);
  });

  it("does not change the README when embedding is disabled", async () => {
    await writeFile(join(root, "README.md"), existing);
    await createProject({ readme: false }).docs();
    expect(await readdir(join(root, "assets"))).toContain("demo.gif");
    expect(await read("README.md")).toBe(existing);
  });
});

describe("configuration", () => {
  const several = { bin: { one: "./dist/bin.mjs", two: "./dist/two.mjs" } };

  it("selects an executable by name", async () => {
    await createProject({ bin: "two", render: false }, several).docs();
    expect(await read("assets/demo.tape")).toContain("./dist/two.mjs --help");
  });

  it("requires a name when executables differ", async () => {
    await expect(createProject({}, several).docs()).rejects.toThrow(/one, two/);
    await expect(createProject({ bin: "x" }, several).docs()).rejects.toThrow(
      /one, two/
    );
  });

  it("replaces the default scenes", async () => {
    await createProject({ scenes: [["greet", "Ada"]], render: false }).docs();
    const tape = await read("assets/demo.tape");
    expect(tape).toContain('Type "./dist/bin.mjs greet Ada"');
    expect(tape).not.toContain("--help");
  });

  it.each([[[]], [["--help"]], [[[1]]]])("rejects scenes %j", async scenes => {
    await expect(
      createProject({ scenes: scenes as never }).docs()
    ).rejects.toThrow(/non-empty list/);
  });

  it.each([
    [{ output: "../demo" }, /inside the project/],
    [{ output: "/tmp/demo" }, /inside the project/],
    [{ output: "linked/demo" }, /inside the project/],
    [{ readme: "../README.md" }, /inside the project/],
    [{ output: "assets/demo.gif" }, /extensions/]
  ])("rejects %j", async (options, message) => {
    await symlink(tmpdir(), join(root, "linked"));
    await expect(createProject(options).docs()).rejects.toThrow(message);
    expect(await calls()).toHaveLength(0);
  });

  it.each(["demo.tape", "demo.gif"])(
    "does not overwrite a hand-written %s",
    async file => {
      await mkdir(join(root, "assets"));
      await writeFile(join(root, "assets", file), "mine");
      await expect(createProject().docs()).rejects.toThrow(/`output` option/);
      expect(await read(`assets/${file}`)).toBe("mine");
    }
  );

  it("rejects redirected output and markers in other files", async () => {
    await expect(
      createProject({}, { automd: { output: "out.md" } }).docs()
    ).rejects.toThrow(/automd\.output/);
    await writeFile(join(root, "OTHER.md"), image);
    await expect(
      createProject({}, { automd: { input: ["README.md", "OTHER.md"] } }).docs()
    ).rejects.toThrow(/OTHER\.md also contains/);
    expect(await calls()).toHaveLength(0);
  });
});

describe("failures", () => {
  it.each([
    [
      "a missing executable",
      () => rm(join(root, "dist/bin.mjs")),
      /dist\/bin\.mjs\. Build/
    ],
    ["a missing VHS", () => rm(join(bins, "vhs")), /Install VHS 2/],
    [
      "an old VHS",
      () => install("succeed();", "vhs version 0.10.0"),
      /VHS 2 or later/
    ],
    [
      "a VHS error",
      () => install('console.error("bad font"); process.exit(1);'),
      /status 1[^]*bad font/
    ],
    [
      "a failed command",
      () =>
        install(
          'succeed(); fs.writeFileSync(status, "./app exited with status 3");'
        ),
      /exited with status 3/
    ],
    [
      "an unfinished recording",
      () => install("succeed(); fs.rmSync(status);"),
      /before every scene/
    ],
    [
      "a corrupt GIF",
      () => install('succeed(); fs.writeFileSync(output, "GIF89a");'),
      /valid GIF/
    ]
  ])("recovers from %s", async (_, breakIt, message) => {
    await mkdir(join(root, "assets"));
    await writeFile(
      join(root, "assets/demo.tape"),
      "# Generated by @shell-shock/plugin-vhs.\n"
    );
    await writeFile(join(root, "assets/demo.gif"), "previous");
    await breakIt();

    const error: Error = await createProject()
      .docs()
      .then(
        () => {
          throw new Error("Expected a failure.");
        },
        reason => reason
      );
    expect(error.message).toMatch(message);
    expect(error.message).toContain("`render` option to false");
    expect(await read("assets/demo.gif")).toBe("previous");
    expect(await read("README.md")).toBe("# App\n\n## Usage\n");
    expect(await read("assets/demo.tape")).toContain("Set Shell");
    expect((await readdir(join(root, "assets"))).sort()).toEqual([
      "demo.gif",
      "demo.tape"
    ]);

    await install("succeed();");
    await writeFile(join(root, "dist/bin.mjs"), "", { mode: 0o755 });
    await createProject().docs();
    expect(await read("README.md")).toContain("assets/demo.gif");
  });

  it("stops VHS and removes its files when it takes too long", async () => {
    await install(
      'fs.writeFileSync(output, "partial"); fs.writeFileSync("pid", String(process.pid)); setInterval(() => {}, 1000);'
    );
    await mkdir(join(root, "assets"));
    const before = (await readdir(tmpdir())).filter(name =>
      name.startsWith("shell-shock-vhs-")
    );
    await expect(
      renderGif({
        root,
        tape: 'Output "assets/demo.gif"\n',
        gif: "assets/demo.gif",
        scenes: 1,
        timeout: 1500
      })
    ).rejects.toThrow(/within 1\.5 seconds/);
    const pid = Number(await read("pid"));
    expect(() => process.kill(pid, 0)).toThrow();
    expect(await readdir(join(root, "assets"))).toEqual([]);
    expect(
      (await readdir(tmpdir())).filter(name =>
        name.startsWith("shell-shock-vhs-")
      )
    ).toEqual(before);
  });
});
