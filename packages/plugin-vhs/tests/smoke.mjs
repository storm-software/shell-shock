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

/**
 * Runs the plugin in a disposable copy of the CLI playground with the real VHS.
 *
 * Requires VHS on the PATH, along with FFmpeg and Bash. Pass `--keep` to inspect the copy afterwards.
 */

/* eslint-disable no-console */

import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import {
  cpSync,
  existsSync,
  readdirSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync
} from "node:fs";
import { join, resolve } from "node:path";

/** The VHS release that the plugin is tested with. */
const VHS_VERSION = "2.0.1";

const workspace = resolve(import.meta.dirname, "../../..");
const playground = join(workspace, "playground/cli");

const version = execFileSync("vhs", ["--version"], { encoding: "utf8" });
assert.ok(
  version.includes(`v${VHS_VERSION} `),
  `Expected VHS ${VHS_VERSION}, but found: ${version}`
);

// Copied next to the original, so that its links into the workspace still resolve and Nx finds it.
const name = "playground-vhs-smoke";
const project = join(workspace, "playground/vhs-smoke");
assert.ok(!existsSync(project), `Remove ${project} from an earlier run first.`);
const read = file => readFileSync(join(project, file), "utf8");
const step = (label, run) => {
  const start = performance.now();
  run();
  console.log(
    `✔ ${label} (${((performance.now() - start) / 1000).toFixed(1)}s)`
  );
};
const nx = target =>
  spawnSync(
    "pnpm",
    [
      "nx",
      "run",
      `${name}:${target}`,
      "--exclude-task-dependencies",
      "--output-style=static"
    ],
    { cwd: workspace, encoding: "utf8", maxBuffer: 256 * 1024 * 1024 }
  );
const succeed = target => {
  const { status, stdout, stderr } = nx(target);
  assert.equal(
    status,
    0,
    `${target} failed:\n${(stdout + stderr).slice(-8000)}`
  );
};

try {
  cpSync(playground, project, {
    recursive: true,
    verbatimSymlinks: true,
    // Three commands are enough, and build faster.
    filter: source =>
      !/[/\\](?:dist|\.shell-shock|src[/\\](?:copy|remove|run|start)|new[/\\](?:application|library))$/.test(
        source
      )
  });
  for (const file of ["project.json", "package.json"]) {
    writeFileSync(
      join(project, file),
      read(file)
        .replace('"name": "playground-cli"', `"name": "${name}"`)
        .replace(
          "@shell-shock-playground/cli",
          `@shell-shock-playground/${name}`
        )
        .replaceAll("playground/cli", "playground/vhs-smoke")
    );
  }
  symlinkSync(
    "../../../../packages/plugin-vhs",
    join(project, "node_modules/@shell-shock/plugin-vhs")
  );
  const config = read("shell-shock.config.ts")
    .replace(
      'from "@shell-shock/preset-cli";',
      '$&\nimport { plugin as vhs } from "@shell-shock/plugin-vhs";'
    )
    .replace("plugins: [", "plugins: [\n    vhs(),");
  assert.match(config, /import \{ plugin as vhs \}[\s\S]*vhs\(\),/);
  writeFileSync(join(project, "shell-shock.config.ts"), config);

  step("build", () => succeed("build"));
  step("run without FORCE_COLOR", () =>
    execFileSync(process.execPath, ["dist/bin.mjs", "--help"], {
      cwd: project,
      env: { PATH: process.env.PATH, HOME: process.env.HOME }
    })
  );
  step("docs", () => succeed("docs"));

  const tape = read("assets/demo.tape");
  const readme = read("README.md");
  assert.ok(!tape.includes(workspace), "The tape contains a local path.");
  assert.deepEqual(tape.match(/(?<=^Type "\.\/dist\/bin\.mjs ).+(?="$)/gm), [
    "--help",
    "build --help",
    "changelog --help"
  ]);
  assert.equal(readme.match(/<!-- automd:vhs -->/g)?.length, 1);
  const [, url] =
    /!\[Playground Command Line Interface demo\]\((.+)\)/.exec(readme) ?? [];
  assert.equal(url, "assets/demo.gif");
  assert.ok(existsSync(join(project, url)));

  step("docs again", () => succeed("docs"));
  assert.equal(read("assets/demo.tape"), tape);
  assert.equal(read("README.md"), readme);
  assert.deepEqual(readdirSync(join(project, "assets")).sort(), [
    "demo.gif",
    "demo.tape"
  ]);

  step("replay", () => {
    rmSync(join(project, "assets/demo.gif"));
    execFileSync("vhs", ["assets/demo.tape"], { cwd: project });
  });
  const gif = readFileSync(join(project, "assets/demo.gif"));
  assert.equal(gif.toString("latin1", 0, 4), "GIF8");
  assert.equal(gif.at(-1), 0x3b);
} finally {
  if (process.argv.includes("--keep")) {
    console.log(`Kept ${project}`);
  } else {
    rmSync(project, { recursive: true, force: true });
  }
}
