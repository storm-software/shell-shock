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

import { executeCommandGenerator } from "@shell-shock/core/helpers/power-plant";
import { getAppTitle } from "@shell-shock/core/plugin-utils";
import { joinPaths } from "@stryke/path/join";
import { isSetString } from "@stryke/type-checks/is-set-string";
import { defu } from "defu";
import { existsSync } from "node:fs";
import {
  basename,
  dirname,
  isAbsolute,
  relative,
  resolve,
  sep
} from "node:path";
import type { Plugin } from "powerlines";
import { replacePathTokens } from "powerlines/plugin-utils";
import { SkillsCommand } from "./components";
import { skillsGenerator } from "./generator";
import type { SkillsPluginContext, SkillsPluginOptions } from "./types/plugin";

export { skillsGenerator } from "./generator";
export type * from "./types";

/**
 * The Skills - Shell Shock plugin to add version check functionality and skills commands to a Shell Shock application.
 */
export const plugin = <
  TContext extends SkillsPluginContext = SkillsPluginContext
>(
  options: SkillsPluginOptions = {}
): Plugin<TContext> => {
  return {
    name: "shell-shock/skills",
    config() {
      this.debug(
        "Providing default configuration for the Shell Shock `skills` plugin."
      );

      return {
        skills: defu(
          {
            command: {
              name: isSetString(options.command) ? options.command : "skills"
            }
          },
          options
        )
      };
    },
    async configResolved() {
      this.debug("Adding the CLI skills commands to the application context.");

      const isExplicitPath = isSetString(this.config.skills.path);
      const skillsPath = resolveSkillsPath(
        isExplicitPath
          ? replacePathTokens(this, this.config.skills.path)
          : "skills",
        [this.config.root, this.config.cwd]
      );
      if (!skillsPath) {
        const message = `The skills directory could not be found at ${
          isExplicitPath
            ? `the configured path: ${this.config.skills.path}`
            : "the default path: skills"
        } (checked relative to ${this.config.root} and ${
          this.config.cwd
        }). The \`${
          this.config.skills.command.name
        }\` command will not be added to the application.`;
        if (isExplicitPath) {
          this.warn(
            `${message} Please ensure that the skills directory exists at the specified path or adjust the \`skills.path\` option to point to the correct location.`
          );
        } else {
          this.debug(message);
        }

        return;
      }

      this.config.skills.path = skillsPath;

      this.inputs ??= [];
      if (
        this.inputs.some(input => input.id === this.config.skills.command.name)
      ) {
        this.info(
          "The `skills` command already exists in the commands list. If you would like the skills command to be managed by the `@shell-shock/plugin-skills` package, please remove or rename the command."
        );
      } else {
        const skills = await readSkills(this, skillsPath);
        if (Object.keys(skills).length > 0) {
          this.inputs.push({
            id: this.config.skills.command.name,
            path: this.config.skills.command.name,
            segments: [this.config.skills.command.name],
            title: "Skills",
            icon: "🕶",
            tags: ["AI"],
            description: `Display the ${getAppTitle(this)} skills.`,
            entry: {
              file: joinPaths(this.entryPath, "skills", "index.ts"),
              input: {
                file: joinPaths(this.entryPath, "skills", "command.ts")
              }
            },
            virtual: false,
            ...this.config.skills.command
          });

          this.debug(
            `Rendering skills command module via Power Plant for the Shell Shock \`skills\` plugin (${Object.keys(
              skills
            ).join(", ")}).`
          );

          await executeCommandGenerator(this, skillsGenerator, {
            template: <SkillsCommand skills={skills} />
          });
        } else {
          this.warn(
            `The skills directory at the resolved path: ${skillsPath} does not contain any skills (directories with a \`SKILL.md\` file). The \`${this.config.skills.command.name}\` command will not be added to the application.`
          );
        }
      }
    }
  };
};

/**
 * Resolves the skills directory: absolute paths are used as-is, relative paths are tried against each base directory in order.
 */
function resolveSkillsPath(path: string, bases: (string | undefined)[]) {
  return (
    isAbsolute(path)
      ? [path]
      : bases.filter(isSetString).map(base => resolve(base, path))
  ).find(candidate => existsSync(candidate));
}

/**
 * Reads every skill (a directory containing a `SKILL.md` file) under the skills directory.
 *
 * @returns A map of sanitized skill names to the skill's files, keyed by their path relative to the skill directory.
 */
async function readSkills(
  context: SkillsPluginContext,
  skillsPath: string
): Promise<Record<string, Record<string, string>>> {
  const files = (await context.fs.list(skillsPath)).map(file =>
    resolve(skillsPath, file)
  );

  const skillDirs = files
    .filter(file => basename(file) === "SKILL.md")
    .map(file => dirname(file));
  const skillNames = new Map<string, string>();
  for (const skillDir of skillDirs) {
    const skillName = basename(skillDir)
      .toLowerCase()
      .replace(/\s+/g, "-")
      .replace(/[^a-z0-9._-]/g, "")
      .replace(/^[-.]+|-+$/g, "");
    if (skillName) {
      skillNames.set(skillDir, skillName);
    } else {
      context.warn(
        `Skipping the skill at ${skillDir} because its directory name is not a valid skill name.`
      );
    }
  }

  const skills = {} as Record<string, Record<string, string>>;
  for (const file of files) {
    // A file belongs to the deepest skill directory containing it, so nested skills stay separate
    const skillDir = skillDirs
      .filter(dir => file.startsWith(`${dir}${sep}`))
      .sort((a, b) => b.length - a.length)[0];
    const skillName = skillDir && skillNames.get(skillDir);
    if (!skillDir || !skillName) {
      continue;
    }

    const content = await context.fs.read(file);
    if (isSetString(content)) {
      skills[skillName] ??= {};
      skills[skillName][relative(skillDir, file).split(sep).join("/")] =
        content;
    }
  }

  return skills;
}

export default plugin;
