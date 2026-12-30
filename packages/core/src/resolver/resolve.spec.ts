import { existsSync } from "node:fs";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { CommandConfig, CommandTree, Context } from "../types";
import { resolve } from "./resolve";

describe("resolve command options", () => {
  it("resolves an exported option config map", async () => {
    const cwd = await mkdtemp(join(tmpdir(), "shell-shock-options-"));
    const file = join(cwd, "command.ts");

    try {
      await writeFile(
        file,
        `export const metadata = { protected: true };
        export const options = {
          includeSelf: {
            type: "boolean",
            title: "Include MCP Command",
            description: "Expose the MCP command itself.",
            default: false,
            required: false,
            variadic: false
          }
        };
        export default function mcp() {}`
      );

      const command = {
        id: "mcp",
        name: "mcp",
        path: "mcp",
        segments: ["mcp"],
        virtual: false,
        entry: { input: { file } }
      } as CommandConfig;
      const context = {
        config: { cwd, autoAssignEnv: false },
        fs: { existsSync, read: readFile },
        debug: () => undefined,
        inputs: []
      } as unknown as Context;
      const parent = { title: "CLI", tags: [] } as unknown as CommandTree;

      const result = await resolve({ context, command, parent });

      expect(result.protected).toBe(true);
      expect(result.options.includeSelf).toMatchObject({
        name: "includeSelf",
        type: "boolean",
        default: false,
        required: false,
        variadic: false
      });
    } finally {
      await rm(cwd, { recursive: true, force: true });
    }
  });

  it("includes options inherited from local and imported interfaces", async () => {
    const cwd = await mkdtemp(join(tmpdir(), "shell-shock-options-"));
    const file = join(cwd, "command.ts");

    try {
      await writeFile(
        join(cwd, "shared.ts"),
        `export interface SharedOptions {
          /** The working directory. */
          cwd?: string;
          tokens: string;
        }`
      );
      await writeFile(
        file,
        `import type { SharedOptions as Shared } from "./shared.js";
        interface LocalOptions extends Shared {
          json?: boolean;
        }
        export interface BuildOptions extends LocalOptions {
          /** Output path. */
          output?: string;
          tokens?: string;
        }
        export default function build(options: BuildOptions) {}`
      );

      const command = {
        id: "build",
        name: "build",
        path: "build",
        segments: ["build"],
        virtual: false,
        entry: { input: { file } }
      } as CommandConfig;
      const context = {
        config: { cwd, autoAssignEnv: false },
        fs: { existsSync, read: readFile },
        debug: () => undefined,
        inputs: []
      } as unknown as Context;
      const parent = { title: "CLI", tags: [] } as unknown as CommandTree;

      const result = await resolve({ context, command, parent });

      expect(Object.keys(result.options).sort()).toEqual(
        expect.arrayContaining(["cwd", "json", "output", "tokens"])
      );
      expect(result.options.cwd).toMatchObject({
        type: "string",
        description: "The working directory."
      });
      expect(result.options.json).toMatchObject({ type: "boolean" });
      // The derived interface redeclares `tokens` as optional.
      expect(result.options.tokens).toMatchObject({ required: false });
    } finally {
      await rm(cwd, { recursive: true, force: true });
    }
  });
});

describe("resolve command view", () => {
  async function resolveView(
    files: string[],
    config: Partial<CommandConfig> = {}
  ) {
    const cwd = await mkdtemp(join(tmpdir(), "shell-shock-view-"));
    const file = join(cwd, "command.ts");
    try {
      await writeFile(file, "export default function command() {}");
      await Promise.all(
        files.map(name =>
          writeFile(join(cwd, name), "export default function view() {}")
        )
      );
      const result = await resolve({
        context: {
          config: { cwd, name: "cli", autoAssignEnv: false },
          fs: { existsSync, read: readFile },
          debug: () => undefined,
          inputs: []
        } as unknown as Context,
        command: {
          id: "build",
          name: "build",
          path: "build",
          segments: ["build"],
          virtual: false,
          entry: { file, input: { file } },
          ...config
        } as CommandConfig,
        parent: { title: "CLI", tags: [] } as unknown as CommandTree
      });
      return result.view?.replace(`${cwd}/`, "");
    } finally {
      await rm(cwd, { recursive: true, force: true });
    }
  }

  it.each(["view.ts", "view.tsx"])("records a sibling %s", async name => {
    expect(await resolveView([name])).toBe(name);
  });

  it("leaves the view unset when there is no view file", async () => {
    expect(await resolveView([])).toBeUndefined();
  });

  it("keeps a view supplied by a plugin", async () => {
    expect(await resolveView(["view.ts"], { view: "generated.ts" })).toBe(
      "generated.ts"
    );
  });

  it("ignores view files beside virtual commands", async () => {
    expect(await resolveView(["view.ts"], { virtual: true })).toBeUndefined();
  });
});

describe("resolve command protection metadata", () => {
  async function resolveSource(
    source: string,
    config: Partial<CommandConfig> = {}
  ) {
    const cwd = await mkdtemp(join(tmpdir(), "shell-shock-protection-"));
    const file = join(cwd, "command.ts");
    try {
      await writeFile(file, source);
      const command = {
        id: "private",
        name: "private",
        path: "private",
        segments: ["private"],
        virtual: false,
        entry: { input: { file } },
        ...config
      } as CommandConfig;
      const context = {
        config: { cwd, autoAssignEnv: false },
        fs: { existsSync, read: readFile },
        debug: () => undefined,
        inputs: []
      } as unknown as Context;
      return await resolve({
        context,
        command,
        parent: { title: "CLI", tags: [] } as unknown as CommandTree
      });
    } finally {
      await rm(cwd, { recursive: true, force: true });
    }
  }

  it("preserves explicit public metadata", async () => {
    const result = await resolveSource(
      "export const metadata = { protected: false }; export default function command() {}",
      { protected: true }
    );
    expect(result.protected).toBe(false);
  });

  it("retains input protection when metadata omits it", async () => {
    const result = await resolveSource("export default function command() {}", {
      protected: true
    });
    expect(result.protected).toBe(true);
  });

  it("rejects non-boolean protection metadata", async () => {
    await expect(
      resolveSource(
        'export const metadata = { protected: "false" }; export default function command() {}'
      )
    ).rejects.toThrow("must be a boolean");
  });

  it("never drops metadata after module evaluation fails", async () => {
    await expect(
      resolveSource(
        'export const metadata = { protected: true }; throw new Error("Cannot load"); export default function command() {}'
      )
    ).rejects.toThrow("metadata");
  });

  it("never drops destructured metadata after module evaluation fails", async () => {
    await expect(
      resolveSource(
        'export const { metadata } = { metadata: { protected: true } }; throw new Error("Cannot load"); export default function command() {}'
      )
    ).rejects.toThrow("metadata");
  });

  it("never drops re-exported metadata after module evaluation fails", async () => {
    await expect(
      resolveSource(
        'export * from "./missing-module"; export default function command() {}'
      )
    ).rejects.toThrow("metadata");
  });
});
