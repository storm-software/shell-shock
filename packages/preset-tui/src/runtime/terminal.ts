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
import { randomUUID } from "node:crypto";
import { mkdir, readFile } from "node:fs/promises";
import net from "node:net";
import { homedir } from "node:os";
import { join } from "node:path";

/** The environment variable set on every command the TUI runs, so that a child never opens the TUI again. */
export const TUI_CHILD_ENV = "SHELL_SHOCK_TUI_CHILD";

const PROTOCOL_VERSION = 9;
const MAX_FRAME_BYTES = 8 * 1024 * 1024;
const TIMEOUT_MS = 5000;

export interface TerminalSize {
  cols: number;
  rows: number;
}

export interface TerminalScreen {
  /** The visible rows, as text with SGR styles. */
  lines: string[];
  cursor: { x: number; y: number };
  /** Whether the program asked for application cursor keys. */
  applicationCursor: boolean;
}

export interface Terminal {
  write: (input: string) => Promise<void>;
  resize: (size: TerminalSize) => Promise<void>;
  /** Ends the program and forgets the terminal. */
  kill: () => Promise<void>;
  screen: () => Promise<TerminalScreen>;
  onChange: (listener: () => void) => void;
  /** The exit code, or null when the program was killed or its terminal was lost. */
  exited: Promise<number | null>;
}

export interface TerminalHost {
  /** Starts a program. Rejects when it could not be started; it is never started twice. */
  createTerminal: (argv: string[], size: TerminalSize) => Promise<Terminal>;
  /** Ends every terminal. */
  close: () => void;
}

interface Registration {
  instance_id: string;
  pid: number;
  protocol: number;
  socket: string;
  token: string;
}

type Response = { type: string; message?: string } & Record<string, any>;

/** An error that starting the daemon again cannot fix. */
class PermanentError extends Error {}

function encodeFrame(value: unknown): Buffer {
  const payload = Buffer.from(JSON.stringify(value));
  const header = Buffer.alloc(4);
  header.writeUInt32BE(payload.length);
  return Buffer.concat([header, payload]);
}

/** Opens a connection, sends one request, and reports each response until the connection ends. */
function connect(
  registration: Registration,
  request: object,
  onResponse: (response: Response, socket: net.Socket) => void,
  onEnd: (error: Error) => void
): net.Socket {
  const socket = net.connect(registration.socket);
  let pending = Buffer.alloc(0);
  let failure = new Error("The terminal service closed the connection.");
  socket.on("connect", () =>
    socket.write(encodeFrame({ token: registration.token, request }))
  );
  socket.on("data", chunk => {
    pending = Buffer.concat([pending, chunk as Buffer]);
    while (pending.length >= 4) {
      const length = pending.readUInt32BE(0);
      if (length > MAX_FRAME_BYTES) {
        socket.destroy(new Error("The terminal service sent a bad frame."));
        return;
      }
      if (pending.length < length + 4) {
        return;
      }
      const payload = pending.subarray(4, length + 4);
      pending = pending.subarray(length + 4);
      // A leading zero byte marks raw output. The screen is always read back parsed instead.
      onResponse(
        payload[0] === 0
          ? { type: "output" }
          : (JSON.parse(payload.toString("utf8")) as Response),
        socket
      );
    }
  });
  socket.on("error", error => {
    failure = error;
  });
  socket.on("close", () => onEnd(failure));
  return socket;
}

/** Sends one request and resolves with its first response, leaving the socket to the caller. */
async function exchange(
  registration: Registration,
  request: object,
  onLater?: (response: Response) => void,
  onEnd?: () => void
): Promise<{ response: Response; socket: net.Socket }> {
  return new Promise((resolve, reject) => {
    let settled = false;
    let timer: NodeJS.Timeout | undefined;
    const socket = connect(
      registration,
      request,
      response => {
        if (settled) {
          onLater?.(response);
          return;
        }
        settled = true;
        clearTimeout(timer);
        if (response.type === "error") {
          socket.destroy();
          reject(new Error(response.message));
        } else {
          resolve({ response, socket });
        }
      },
      error => {
        clearTimeout(timer);
        if (settled) {
          onEnd?.();
        } else {
          settled = true;
          reject(error);
        }
      }
    );
    timer = setTimeout(
      () => socket.destroy(new Error("The terminal service did not respond.")),
      TIMEOUT_MS
    );
  });
}

async function resolveBinary(): Promise<string> {
  let binaryPath: string | undefined;
  try {
    ({ binaryPath } = await import("@opencode/pty"));
  } catch (error) {
    throw new PermanentError(
      `The terminal service (@opencode/pty) is not installed for this platform: ${(error as Error).message}`
    );
  }
  if (!binaryPath) {
    throw new PermanentError(
      `The terminal service does not support ${process.platform}-${process.arch}.`
    );
  }
  return binaryPath;
}

async function startDaemon(
  binary: string,
  root: string
): Promise<{ registration: Registration; owner: net.Socket }> {
  const name = randomUUID();
  const child = spawn(
    binary,
    ["daemon", "--name", name, "--runtime-dir", root],
    { detached: true, windowsHide: true, stdio: "ignore" }
  );
  let spawnError: Error | undefined;
  child.once("error", error => {
    spawnError = error;
  });
  child.unref();

  try {
    const deadline = Date.now() + TIMEOUT_MS;
    while (Date.now() < deadline && child.exitCode === null) {
      const content = await readFile(
        join(root, name, "service.json"),
        "utf8"
      ).catch(() => undefined);
      if (content) {
        const registration = JSON.parse(content) as Registration;
        if (registration.protocol !== PROTOCOL_VERSION) {
          throw new PermanentError(
            `The terminal service speaks protocol ${registration.protocol}, but protocol ${PROTOCOL_VERSION} is required.`
          );
        }
        const { socket: owner } = await exchange(registration, {
          op: "own",
          instance_id: registration.instance_id,
          ticket: null
        });

        return { registration, owner };
      }
      await new Promise(resolve => {
        setTimeout(resolve, 25);
      });
    }
    if (spawnError) {
      throw new PermanentError(
        `The terminal service could not be started: ${spawnError.message}`
      );
    }
    throw new Error("The terminal service did not become ready.");
  } catch (error) {
    child.kill("SIGTERM");
    throw error;
  }
}

export interface TerminalHostOptions {
  /** The parent of the terminal service's runtime directories. */
  root?: string;
  /** Resolves the path of the terminal service's executable. */
  binary?: () => Promise<string>;
}

/**
 * Runs programs in pseudo-terminals owned by an `opencode-pty` daemon.
 *
 * @remarks
 * This is the only module that knows the daemon's protocol. The daemon starts with the first terminal, and it ends with its terminals when this process goes away.
 */
export function createTerminalHost(
  options: TerminalHostOptions = {}
): TerminalHost {
  const root =
    options.root ??
    join(
      process.env.XDG_STATE_HOME || join(homedir(), ".local", "state"),
      "shell-shock",
      "pty"
    );
  let daemon: ReturnType<typeof startDaemon> | undefined;
  let closed = false;

  const start = async () => {
    const binary = await (options.binary ?? resolveBinary)();
    await mkdir(root, { recursive: true, mode: 0o700 });
    const started = await startDaemon(binary, root).catch(async error => {
      if (error instanceof PermanentError) {
        throw error;
      }
      // Each attempt uses a fresh runtime directory.
      return startDaemon(binary, root);
    });
    if (closed) {
      started.owner.destroy();
      throw new Error("The application is closing.");
    }
    started.owner.once("close", () => {
      daemon = undefined;
    });
    return started;
  };

  const connected = async () => {
    daemon ??= start().catch(error => {
      daemon = undefined;
      throw error;
    });
    return (await daemon).registration;
  };

  return {
    async createTerminal(argv, { cols, rows }) {
      const registration = await connected();
      const request = async (value: object) => {
        const { response, socket } = await exchange(registration, value);
        socket.destroy();
        return response;
      };
      const [program, ...args] = argv;
      const { process: info } = await request({
        op: "create_pty",
        program,
        args,
        cwd: process.cwd(),
        env: { [TUI_CHILD_ENV]: "1" },
        group_id: "shell-shock",
        title: "",
        cols,
        rows
      });
      const id = info.id as number;
      const attachment = randomUUID();
      const listeners = new Set<() => void>();
      let finish!: (code: number | null) => void;
      const exited = new Promise<number | null>(resolve => {
        finish = resolve;
      });
      const { socket: subscription } = await exchange(
        registration,
        {
          op: "subscribe",
          id,
          offset: 0,
          attachment_id: attachment,
          role: "controller",
          takeover: true
        },
        event => {
          if (event.type === "exited") {
            finish((event.exit_code as number | null) ?? null);
          }
          listeners.forEach(listener => listener());
        },
        () => {
          finish(null);
          listeners.forEach(listener => listener());
        }
      );

      // Each request has its own connection, so input and resizes wait for the one before.
      let queue: Promise<unknown> = Promise.resolve();
      const ordered = async (value: object) => {
        const next = queue.then(async () => request(value));
        queue = next.catch(() => undefined);
        await next;
      };

      return {
        exited,
        write: async input =>
          ordered({
            op: "write",
            id,
            attachment_id: attachment,
            data_base64: Buffer.from(input).toString("base64")
          }),
        resize: async size =>
          ordered({ op: "resize", id, attachment_id: attachment, ...size }),
        async kill() {
          await request({ op: "terminate", id }).finally(() =>
            subscription.destroy()
          );
        },
        onChange: listener => {
          listeners.add(listener);
        },
        // ponytail: a snapshot carries the whole scrollback; follow the raw output if long logs get slow
        async screen() {
          const [snapshot, plain] = await Promise.all([
            request({ op: "snapshot", id }),
            request({ op: "read_rows", id, rows: null })
          ]);
          const checkpoint = Buffer.from(
            snapshot.checkpoint_base64 as string,
            "base64"
          ).toString("utf8");
          const visible = plain.lines as string[];
          // The checkpoint leaves out trailing blank rows, which the plain rows still count.
          const blank =
            visible.length - 1 - visible.findLastIndex(line => line.length > 0);
          const lines = checkpoint.split("\r\n");

          return {
            lines: lines.slice(
              Math.max(0, lines.length + blank - visible.length)
            ),
            cursor: {
              x: snapshot.cursor_x as number,
              y: snapshot.cursor_y as number
            },
            applicationCursor: checkpoint.includes("\x1B[?1h")
          };
        }
      };
    },
    close() {
      closed = true;
      void daemon?.then(
        ({ owner }) => owner.destroy(),
        () => undefined
      );
    }
  };
}
