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
 * Opens the built TUI playground in a real terminal, and uses it as a person would.
 *
 * Build `playground-tui` first.
 */

/* eslint-disable no-console */

import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import {
  existsSync,
  globSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync
} from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { createTerminalHost } from "../dist/runtime/index.mjs";

const playground = resolve(import.meta.dirname, "../../../playground/tui");
const bin = join(playground, "dist/bin.mjs");
assert.ok(existsSync(bin), "Build playground-tui first.");

// The TUI has to be offered before the CLI asks for a command, and never to a child of the TUI.
const entry = readFileSync(
  join(playground, ".shell-shock/entry/bin.ts"),
  "utf8"
);
const guard = entry.search(
  /if \(isInteractive && args\.length <= 2 && !process\.env\.SHELL_SHOCK_TUI_CHILD\)/
);
assert.ok(guard > 0 && guard < entry.indexOf("await select("));
assert.match(entry, /start: async \(\) => import\("[./]+\/src\/start\/view"\)/);

const root = mkdtempSync(join(tmpdir(), "shell-shock-tui-"));
const host = createTerminalHost({ root });
process.chdir(playground);

// eslint-disable-next-line no-control-regex
const strip = line => line.replace(/\x1B(?:\[[\d:;?]*[A-Za-z]|[A-Z])/g, "");
async function until(terminal, text) {
  const deadline = Date.now() + 15_000;
  let screen = "";
  while (Date.now() < deadline) {
    screen = (await terminal.screen()).lines.map(strip).join("\n");
    if (screen.includes(text)) {
      console.log(`✔ ${text}`);
      return;
    }
    await new Promise(done => {
      setTimeout(done, 50);
    });
  }
  assert.fail(`"${text}" never appeared:\n${screen}`);
}

try {
  const app = await host.createTerminal(
    [
      "env",
      ...["SHELL_SHOCK_TUI_CHILD", "CI", "MINIMAL"].flatMap(name => [
        "-u",
        name
      ]),
      "TERM=xterm-256color",
      "SKIP_UPDATE_CHECK=1",
      `XDG_STATE_HOME=${root}`,
      process.execPath,
      bin
    ],
    { cols: 110, rows: 40 }
  );
  await until(app, "Choose a command");

  // The commands are listed by title: "Start" is second to last.
  await app.write("\x1B[A");
  await app.write("\x1B[A");
  // Enter is ignored when it arrives together with other keys, as in a paste.
  await new Promise(done => {
    setTimeout(done, 200);
  });
  await app.write("\r");
  await until(app, "This screen comes from src/start/view.ts.");
  await app.write("\r");
  await until(app, "Please provide a value for the root option");
  await app.write("smoke-root");
  await until(app, "smoke-root");
  await app.write("\r");
  await until(app, "exited 0");

  await app.write("\r");
  await until(app, "[ Start ]");
  await app.write("\r");
  await until(app, "Please provide a value for the root option");
  const running = () =>
    execFileSync("ps", ["-eo", "args"], { encoding: "utf8" })
      .split("\n")
      .filter(line => line.includes(`${bin} start`)).length;
  assert.equal(running(), 1);
  await app.write("\x1D");
  await until(app, "Ctrl+W end command");
  await app.write("\x03");
  assert.equal(await app.exited, 130);
  await new Promise(done => {
    setTimeout(done, 1000);
  });
  assert.equal(running(), 0, "The command outlived the TUI.");
  console.log("✔ Quitting ended the running command");

  // The rest uses the plain command line, with a registry and package managers that are not real.
  const registry = join(root, "registry.mjs");
  writeFileSync(
    registry,
    `globalThis.fetch = async () => Response.json({ objects: [{ package: {
      name: "@shell-shock-playground/tui", version: "9.9.9"
    } }] });`
  );
  const calls = join(root, "calls.txt");
  mkdirSync(join(root, "bin"));
  for (const name of ["npm", "pnpm", "yarn", "bun", "deno"]) {
    writeFileSync(
      join(root, "bin", name),
      `#!/bin/sh\nfor arg in "$@"; do echo "$arg" >> "${calls}"; done\n`,
      { mode: 0o755 }
    );
  }
  const text = async terminal =>
    (await terminal.screen()).lines.map(strip).join("\n");
  const run = async (args, skipUpdate = false) =>
    host.createTerminal(
      [
        "env",
        ...["SHELL_SHOCK_TUI_CHILD", "CI", "MINIMAL"].flatMap(name => [
          "-u",
          name
        ]),
        "TERM=xterm-256color",
        `XDG_DATA_HOME=${join(root, "data")}`,
        `PATH=${join(root, "bin")}${delimiter}${process.env.PATH}`,
        `NODE_OPTIONS=--import=${pathToFileURL(registry)}`,
        ...(skipUpdate ? ["SKIP_UPDATE_CHECK=1"] : []),
        process.execPath,
        bin,
        ...args
      ],
      { cols: 110, rows: 60 }
    );
  const build = ["build", "debug", "--root", ".", "--formats", "esm"];

  // "No" and 0 are answers.
  const answered = await run([...build, "--concurrency", "0"], true);
  await until(answered, "Please select a value for the clean option");
  await answered.write("\r");
  await until(answered, "concurrency=0 and clean=false");

  // Without prompts, a missing option is an error, except when asking for help.
  const missing = await run([...build, "--no-interactive"], true);
  assert.equal(await missing.exited, 1);
  await until(missing, 'Missing required "clean" option');
  assert.ok(!(await text(missing)).includes("Building at"));
  const piped = spawnSync(process.execPath, [bin, "build"], {
    encoding: "utf8",
    timeout: 15_000
  });
  assert.equal(piped.status, 1, "Without a terminal, build failed to exit 1.");
  assert.match(piped.stdout + piped.stderr, /Missing required "root" option/);
  const help = await run(["build", "--no-interactive", "--help"], true);
  assert.equal(await help.exited, 0);
  assert.ok(!(await text(help)).includes("Missing required"));
  const enough = await run(
    [...build, "--concurrency", "0", "--clean", "--no-interactive"],
    true
  );
  assert.equal(await enough.exited, 0);
  await until(enough, "concurrency=0 and clean=true");
  const invalid = await run(
    [
      ...build,
      "--concurrency",
      "0",
      "--clean",
      "--mode",
      "some",
      "--no-interactive"
    ],
    true
  );
  assert.equal(await invalid.exited, 1);
  await until(invalid, 'Invalid value provided for the "mode" option');
  // Values are checked with a terminal too, where nothing is left to ask for.
  const target = await run(
    ["build", "other", ...build.slice(2), "--concurrency", "0", "--clean"],
    true
  );
  assert.equal(await target.exited, 1);
  await until(
    target,
    'Invalid value provided for the "target" positional argument'
  );
  assert.ok(!(await text(target)).includes("Building at"));

  const complete = [...build, "--concurrency", "1", "--clean"];
  const question = "Would you like to update to v9.9.9 now?";
  const decline = async (terminal, key = "n") => {
    await until(terminal, question);
    await terminal.write(key);
    await terminal.exited;
    assert.ok(!existsSync(calls), "Declining an update still installed it.");
  };

  // The first run checks, the next one does not, and one with an old check does.
  await decline(await run(complete));
  const fresh = await run(complete);
  await fresh.exited;
  await until(fresh, "clean=true");
  assert.ok(!(await text(fresh)).includes(question));
  const [file] = globSync(join(root, "data/**/update-check.json"));
  const old = Date.now() - 37 * 60 * 60 * 1000;
  writeFileSync(file, JSON.stringify({ timestamp: old }));
  await decline(await run(complete), "0");
  assert.ok(JSON.parse(readFileSync(file, "utf8")).timestamp > old);

  // The update command always checks, and installs only after "yes".
  const update = await run(["update"]);
  await until(update, question);
  await update.write("1");
  await until(update, "Update successful!");
  assert.match(
    readFileSync(calls, "utf8"),
    /^@shell-shock-playground\/tui@9\.9\.9$/m
  );
  await update.write("q");
  await update.exited;

  // A package manager that fails is reported as a failure.
  for (const name of ["npm", "pnpm", "yarn", "bun", "deno"]) {
    writeFileSync(join(root, "bin", name), "#!/bin/sh\nexit 1\n");
  }
  const failing = await run(["update"]);
  await until(failing, question);
  await failing.write("y");
  await until(failing, "An error occurred while updating");
} finally {
  host.close();
  rmSync(root, { recursive: true, force: true, maxRetries: 5 });
}
