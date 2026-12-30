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

import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { TerminalHost } from "./terminal";
import { createTerminalHost } from "./terminal";

const size = { cols: 40, rows: 5 };

describe("createTerminalHost", () => {
  let root: string;
  let host: TerminalHost;

  beforeEach(async () => {
    root = await mkdtemp(join(tmpdir(), "shell-shock-pty-"));
    host = createTerminalHost({ root });
  });

  afterEach(async () => {
    host.close();
    await rm(root, { recursive: true, force: true, maxRetries: 5 });
  });

  it("runs a program, passes input in order, and reads the screen", async () => {
    const terminal = await host.createTerminal(
      [
        process.execPath,
        "-e",
        `for (let i = 0; i < 20; i++) console.log(i);
        console.log("\\x1b[31mchild=" + process.env.SHELL_SHOCK_TUI_CHILD + "\\x1b[0m");
        process.stdin.once("data", d => { console.log("got " + d); process.exit(3); });`
      ],
      size
    );
    const input = ["a", "b", "c", "\r"].map(async key => terminal.write(key));
    await Promise.all(input);

    expect(await terminal.exited).toBe(3);
    const { lines } = await terminal.screen();
    expect(lines.join("\n")).toContain("got abc");
    expect(lines.join("\n")).not.toContain("\n5\n");
    expect(lines.length).toBeLessThanOrEqual(size.rows);
  });

  it("explains a missing executable without retrying", async () => {
    let attempts = 0;
    host = createTerminalHost({
      root,
      binary: async () => {
        attempts++;
        return join(root, "missing");
      }
    });
    await expect(host.createTerminal(["true"], size)).rejects.toThrow(
      "could not be started"
    );
    expect(attempts).toBe(1);
  });
});
