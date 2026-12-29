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

import { Buffer } from "node:buffer";
import { spawn } from "node:child_process";
import {
  mkdir,
  mkdtemp,
  open,
  readFile,
  rename,
  rm,
  writeFile
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, dirname, join } from "node:path";
import { renderOutput, SCENE_TIMEOUT_SECONDS, STATUS_VARIABLE } from "./tape";

/** VHS 1 and earlier may download a browser to render, so they are not supported. */
const MINIMUM_VHS_MAJOR = 2;

/** Everything else, including credentials, is withheld from the recorded shell. */
const ENVIRONMENT = [
  "PATH",
  "LANG",
  "LC_ALL",
  "LC_CTYPE",
  "SYSTEMROOT",
  "PATHEXT",
  "FONTCONFIG_FILE",
  "FONTCONFIG_PATH"
];

export interface RenderOptions {
  /** The absolute path of the project root. */
  root: string;
  /** The contents of the tape. */
  tape: string;
  /** The project-relative path of the GIF. */
  gif: string;
  /** The number of scenes in the tape. */
  scenes: number;
  /** Overrides the time allowed for the whole recording. */
  timeout?: number;
}

export function isGif(data: Buffer): boolean {
  return (
    data.length > 14 &&
    /^GIF8[79]a$/.test(data.toString("latin1", 0, 6)) &&
    data.readUInt16LE(6) > 0 &&
    data.readUInt16LE(8) > 0 &&
    data.at(-1) === 0x3b
  );
}

async function run(
  args: string[],
  options: {
    cwd: string;
    env: NodeJS.ProcessEnv;
    log: string;
    timeout: number;
  }
): Promise<string> {
  // A file, unlike a pipe, cannot be held open by a process that outlives VHS.
  const log = await open(options.log, "w");
  try {
    await new Promise<void>((resolve, reject) => {
      const child = spawn("vhs", args, {
        cwd: options.cwd,
        env: options.env,
        shell: false,
        stdio: ["ignore", log.fd, log.fd]
      });

      let timedOut = false;
      let kill: NodeJS.Timeout | undefined;
      // VHS stops its shell on SIGTERM, but may first finish waiting for the prompt.
      const timer = setTimeout(() => {
        timedOut = true;
        child.kill("SIGTERM");
        kill = setTimeout(() => child.kill("SIGKILL"), 5000);
      }, options.timeout);
      const settle = (error?: Error) => {
        clearTimeout(timer);
        clearTimeout(kill);
        if (error) reject(error);
        else resolve();
      };

      child.once("error", (error: NodeJS.ErrnoException) =>
        settle(
          error.code === "ENOENT"
            ? new Error(
                "VHS was not found on the PATH. Install VHS 2 or later, along with FFmpeg and Bash: https://github.com/charmbracelet/vhs#installation."
              )
            : error
        )
      );
      child.once("exit", (code, signal) =>
        settle(
          timedOut
            ? new Error(
                `VHS did not finish within ${options.timeout / 1000} seconds.`
              )
            : code === 0
              ? undefined
              : new Error(`VHS exited with ${signal ?? `status ${code}`}.`)
        )
      );
    });
  } catch (error) {
    const output = (await readFile(options.log, "utf8")).trim();
    throw output
      ? new Error(
          `${(error as Error).message}\n\n${output.split("\n").slice(-15).join("\n")}\n`,
          { cause: error }
        )
      : error;
  } finally {
    await log.close();
  }

  return readFile(options.log, "utf8");
}

/**
 * Records a tape, replacing the GIF only once every scene has succeeded.
 */
export async function renderGif(options: RenderOptions): Promise<void> {
  const { root, tape, gif } = options;
  const target = join(root, gif);
  const work = await mkdtemp(join(tmpdir(), "shell-shock-vhs-"));
  // A sibling of the target, so that replacing it is atomic.
  const name = `.${basename(work)}.gif`;
  const recording = join(dirname(target), name);

  try {
    const status = join(work, "status");
    const input = join(work, "demo.tape");
    const home = join(work, "home");
    await mkdir(home);
    await writeFile(
      input,
      tape.replace(/^Output .*$/m, () =>
        renderOutput([...gif.split("/").slice(0, -1), name].join("/"))
      )
    );

    const env: NodeJS.ProcessEnv = {
      ...Object.fromEntries(
        ENVIRONMENT.filter(key => process.env[key]).map(key => [
          key,
          process.env[key]
        ])
      ),
      HOME: home,
      USERPROFILE: home,
      // VHS leaves its frames behind when it has to be killed.
      TMPDIR: work,
      TEMP: work,
      TMP: work,
      [STATUS_VARIABLE]: status
    };
    const log = join(work, "vhs.log");

    const version = await run(["--version"], {
      cwd: root,
      env,
      log,
      timeout: 15_000
    });
    const major = /\bv?(\d+)\.\d+/.exec(version)?.[1];
    if (major && Number(major) < MINIMUM_VHS_MAJOR) {
      throw new Error(
        `VHS ${MINIMUM_VHS_MAJOR} or later is required, but found "${version.trim()}".`
      );
    }

    await run([input], {
      cwd: root,
      env,
      log,
      timeout:
        options.timeout ??
        (60 + options.scenes * (SCENE_TIMEOUT_SECONDS + 15)) * 1000
    });

    // VHS succeeds even when the commands it types do not.
    const outcome = await readFile(status, "utf8").catch(() => "");
    if (outcome.trim() !== "ok") {
      throw new Error(
        outcome
          ? `A recorded command failed: ${outcome.trim()}.`
          : "The recording ended before every scene completed."
      );
    }

    if (!isGif(await readFile(recording).catch(() => Buffer.alloc(0)))) {
      throw new Error("VHS did not produce a valid GIF.");
    }
    await rename(recording, target);
  } finally {
    await rm(recording, { force: true });
    await rm(work, { recursive: true, force: true });
  }
}
