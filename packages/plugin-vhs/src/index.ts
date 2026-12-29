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

import { getAppTitle } from "@shell-shock/core/plugin-utils";
import { appendPath } from "@stryke/path/append";
import { joinPaths } from "@stryke/path/join-paths";
import { existsSync } from "node:fs";
import {
  access,
  constants,
  mkdir,
  readFile,
  writeFile
} from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import type { Plugin } from "powerlines";
import { getProjectPath } from "./paths";
import { ensureMarker, hasMarker, restoreProse } from "./readme";
import { renderGif } from "./render";
import { getHelpScenes } from "./scenes";
import { renderTape, TAPE_HEADER } from "./tape";
import type {
  VhsPluginContext,
  VhsPluginOptions,
  VhsPluginResolvedOptions
} from "./types/plugin";

export type * from "./types";

interface Recording {
  /** The README that AutoMD should add the GIF to, once it has a marker. */
  readme?: { path: string; contents: string };
  /** The absolute path of the GIF. */
  image?: string;
}

/** Recordings of the current docs run by project root, so that environments share one. */
const recordings = new Map<string, Promise<Recording>>();

function resolveOptions(options: VhsPluginOptions): VhsPluginResolvedOptions {
  const { scenes } = options;
  if (
    scenes !== undefined &&
    (!Array.isArray(scenes) ||
      scenes.length === 0 ||
      !scenes.every(
        args =>
          Array.isArray(args) && args.every(arg => typeof arg === "string")
      ))
  ) {
    throw new Error(
      'The VHS plugin requires `scenes` to be a non-empty list of argument lists, for example `[["--help"]]`.'
    );
  }

  return {
    ...options,
    output: options.output ?? "assets/demo",
    render: options.render ?? true,
    readme: options.readme ?? "README.md"
  };
}

function getRoot(context: VhsPluginContext): string {
  return resolve(joinPaths(context.config.cwd, context.config.root));
}

function getPrefixes(context: VhsPluginContext): string[] {
  return [
    ...new Set(["automd", "powerlines", context.config.automd.prefix].flat())
  ].filter(prefix => typeof prefix === "string");
}

function getInputs(context: VhsPluginContext): string[] {
  return [context.config.automd.input]
    .flat()
    .filter(input => typeof input === "string");
}

function getBin(context: VhsPluginContext, root: string) {
  const bins = Object.entries(
    (context.config.bin ?? {}) as Record<string, string>
  );
  const { bin: name } = context.config.vhs;
  const names = bins.map(([key]) => key).join(", ");

  const selected = name ? bins.find(([key]) => key === name) : bins[0];
  if (!selected) {
    throw new Error(
      name
        ? `The VHS plugin could not find the executable "${name}". Set \`bin\` to one of: ${names}.`
        : "The VHS plugin could not find an executable in the project's `bin` map."
    );
  }
  if (!name && new Set(bins.map(([, path]) => path)).size > 1) {
    throw new Error(
      `The project has several executables. Set the VHS plugin's \`bin\` option to one of: ${names}.`
    );
  }

  return {
    name: selected[0],
    path: getProjectPath(root, selected[1], "the executable")
  };
}

/** Checks everything that can be checked without running anything, and returns the README with its marker. */
async function prepareReadme(context: VhsPluginContext, root: string) {
  const { readme, render } = context.config.vhs;
  if (!readme || !render) {
    return undefined;
  }

  const path = join(root, getProjectPath(root, readme, "the README"));
  if (context.config.automd.output) {
    throw new Error(
      "The VHS plugin cannot embed the GIF because `automd.output` redirects the README elsewhere. Remove `automd.output`, or set the plugin's `readme` option to false."
    );
  }

  const prefixes = getPrefixes(context);
  for (const input of getInputs(context)) {
    const other = resolve(context.config.cwd, input);
    if (
      other !== path &&
      existsSync(other) &&
      hasMarker(await readFile(other, "utf8"), prefixes)
    ) {
      throw new Error(
        `The VHS plugin only embeds the GIF in ${readme}, but ${input} also contains a \`vhs\` marker. Remove it, or set the plugin's \`readme\` option to that file.`
      );
    }
  }

  if (!existsSync(path)) {
    context.warn(
      `The VHS plugin could not find ${readme}. To embed the GIF, create the file with these lines:\n\n<!-- automd:vhs -->\n<!-- /automd -->`
    );

    return undefined;
  }

  try {
    const original = await readFile(path, "utf8");

    return { path, original, contents: ensureMarker(original, prefixes) };
  } catch (error) {
    throw new Error(
      `The VHS plugin cannot embed the GIF in ${readme}: ${(error as Error).message}`,
      { cause: error }
    );
  }
}

async function writeTape(
  root: string,
  tape: string,
  gif: string,
  contents: string
) {
  const path = join(root, tape);
  const existing = existsSync(path) ? await readFile(path, "utf8") : undefined;
  const unrelated =
    existing === undefined
      ? existsSync(join(root, gif)) && gif
      : !existing.startsWith(TAPE_HEADER) && tape;
  if (unrelated) {
    throw new Error(
      `The VHS plugin did not generate the existing file ${unrelated}, so it will not overwrite it. Move the file, or set the plugin's \`output\` option to another path, such as "assets/cli-demo".`
    );
  }

  if (existing !== contents) {
    await mkdir(dirname(path), { recursive: true });
    await writeFile(path, contents);
  }
}

async function record(context: VhsPluginContext): Promise<Recording> {
  const {
    output,
    render,
    scenes = getHelpScenes(context)
  } = context.config.vhs;
  const root = getRoot(context);
  if (/\.(?:gif|tape)$|[/\\]$/i.test(output)) {
    throw new Error(
      `The VHS plugin adds the .tape and .gif extensions to \`output\`, so it must be a path such as "assets/demo", but received "${output}".`
    );
  }

  const bin = getBin(context, root);
  const tape = getProjectPath(root, `${output}.tape`, "the output path");
  const gif = getProjectPath(root, `${output}.gif`, "the output path");
  const contents = renderTape({ bin: bin.path, scenes, tape, gif });
  const readme = await prepareReadme(context, root);

  await writeTape(root, tape, gif, contents);
  if (!render) {
    return {};
  }

  try {
    await access(join(root, bin.path), constants.X_OK).catch(error => {
      throw new Error(
        `The "${bin.name}" executable is missing or not executable at ${bin.path}. Build the application before generating its documentation.`,
        { cause: error }
      );
    });

    context.info(`Recording ${tape} with VHS.`);
    await renderGif({ root, tape: contents, gif, scenes: scenes.length });
  } catch (error) {
    throw new Error(
      `The VHS plugin could not record ${gif}. ${(error as Error).message}\nThe tape was kept at ${tape}. To write the tape without recording it, set the plugin's \`render\` option to false.`,
      { cause: error }
    );
  }

  if (readme && readme.contents !== readme.original) {
    await writeFile(readme.path, readme.contents);
  }

  return { readme, image: join(root, gif) };
}

/**
 * The VHS - Shell Shock plugin to record a terminal demo and embed it in the project README.
 */
export const plugin = <TContext extends VhsPluginContext = VhsPluginContext>(
  options: VhsPluginOptions = {}
): Plugin<TContext>[] => {
  return [
    {
      name: "shell-shock/vhs:record",
      config() {
        return { vhs: resolveOptions(options) };
      },
      configResolved: {
        order: "pre",
        handler() {
          // Registers the `vhs` generator, which keeps the current contents of a marker until there is an image.
          this.config.recording = { title: getAppTitle(this) };
        }
      },
      prepare: {
        order: "pre",
        handler() {
          // Every environment is prepared before the first one generates its documentation.
          recordings.delete(getRoot(this));
        }
      },
      docs: {
        order: "pre",
        async handler() {
          const root = getRoot(this);
          const recording = recordings.get(root) ?? record(this);
          recordings.set(root, recording);

          const { readme, image } = await recording;
          if (readme && image) {
            this.config.recording = {
              ...this.config.recording!,
              readme: readme.path,
              image
            };
            // The README is written in the format that AutoMD resolves its own inputs to.
            this.config.automd.input = [
              ...getInputs(this).filter(
                input => resolve(this.config.cwd, input) !== readme.path
              ),
              appendPath(
                getProjectPath(root, readme.path, "the README"),
                this.config.root
              )
            ];
          }
        }
      }
    },
    {
      name: "shell-shock/vhs:restore",
      docs: {
        order: "post",
        async handler() {
          const { readme } = (await recordings.get(getRoot(this))) ?? {};
          if (readme) {
            const written = await readFile(readme.path, "utf8");
            const restored = restoreProse(
              readme.contents,
              written,
              getPrefixes(this)
            );
            if (restored !== written) {
              await writeFile(readme.path, restored);
            }
          }
        }
      }
    }
  ];
};

export default plugin;
