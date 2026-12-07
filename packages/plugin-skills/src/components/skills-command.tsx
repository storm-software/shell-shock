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

import { code } from "@alloy-js/core";
import { FunctionDeclaration } from "@alloy-js/typescript";
import { Spacing } from "@power-plant/alloy-js/core/components/spacing";
import { TypescriptFile } from "@power-plant/alloy-js/typescript";
import {
  TSDoc,
  TSDocParam
} from "@power-plant/alloy-js/typescript/components/tsdoc";
import { getPrefix } from "@powerlines/plugin-alloy/helpers/prefix";
import { usePowerlines } from "@shell-shock/core/contexts/power-plant";
import { getAppTitle } from "@shell-shock/core/plugin-utils";
import { joinPaths } from "@stryke/path/join";
import { AGENT_SKILL_DIRS, AGENT_SKILL_NAMES } from "../helpers/constants";
import type { SkillsPluginContext } from "../types/plugin";

export interface SkillsCommandProps {
  /**
   * A map of skill names to the skill's files, keyed by their path relative to the skill directory.
   */
  skills: Record<string, Record<string, string>>;
}

/**
 * The Skills command's handler wrapper for the Shell Shock project.
 */
export function SkillsCommand({ skills }: SkillsCommandProps) {
  const context = usePowerlines<SkillsPluginContext>();

  return (
    <TypescriptFile
      prefix={getPrefix(context)}
      path={joinPaths(context.entryPath, "skills", "command.ts")}
      imports={{
        "node:fs/promises": ["mkdir", "writeFile"],
        "node:path": ["dirname", "join", "resolve"]
      }}
      builtinImports={{
        console: ["bold", "writeLine", "textColors", "warn"],
        prompts: ["multiselect", "isCancel"]
      }}>
      {code`const AGENT_SKILL_DIRS: Record<string, string> = ${JSON.stringify(
        AGENT_SKILL_DIRS,
        null,
        2
      )};

      const SKILLS: Record<string, Record<string, string>> = ${JSON.stringify(
        skills,
        null,
        2
      )};`}
      <Spacing />
      <TSDoc
        heading={`This command adds agent skills for the ${getAppTitle(
          context
        )} commands to the current repository.`}>
        <TSDocParam name="agents">
          An array of agent names to add skills for. If not provided, the user
          will be prompted to select one or more agents.
        </TSDocParam>
      </TSDoc>
      <FunctionDeclaration
        export
        default
        async
        name="handler"
        parameters={[
          {
            name: "agents",
            type: `(${["*", ...Object.keys(AGENT_SKILL_NAMES)]
              .map(name => JSON.stringify(name))
              .join(" | ")})[]`,
            default: "[]"
          }
        ]}>
        {code`writeLine(bold(textColors.body.primary("Adding ${
          Object.keys(skills).length
        } ${getAppTitle(context)} skills to the repository...")));

        const validAgents: string[] = ${JSON.stringify(
          Object.keys(AGENT_SKILL_NAMES)
        )};
        let targetAgents: string[];

        if (agents.includes("*")) {
          targetAgents = validAgents;
        } else if (agents.length > 0) {
          const invalidAgents = agents.filter(agent => !validAgents.includes(agent));
          if (invalidAgents.length > 0) {
            throw new Error(
              \`\${invalidAgents.length} invalid agent\${invalidAgents.length > 1 ? "s" : ""} \${invalidAgents.length > 1 ? "were" : "was"} provided: \${invalidAgents.join(", ")}. Please only provide agent types from the following list: \${validAgents.join(", ")}.\`
            );
          }

          targetAgents = agents;
        } else {
          const selectedAgents = await multiselect({
            message: "Select agents to install skills for",
            required: true,
            options: ${JSON.stringify(
              Object.entries(AGENT_SKILL_NAMES).map(([value, label]) => ({
                value,
                label,
                description: AGENT_SKILL_DIRS[value] || ".agents/skills"
              }))
            )}
          });
          if (isCancel(selectedAgents)) {
            writeLine(textColors.body.primary("Skills installation was cancelled."));
            return;
          }

          if (selectedAgents.length === 0) {
            warn("No agents were selected, so there is nothing to install.");
            return;
          }

          const invalidAgents = selectedAgents.filter(agent => !validAgents.includes(agent));
          if (invalidAgents.length > 0) {
            throw new Error(
              \`\${invalidAgents.length} invalid agent\${invalidAgents.length > 1 ? "s" : ""} \${invalidAgents.length > 1 ? "were" : "was"} provided: \${invalidAgents.join(", ")}. Please only provide agent types from the following list: \${validAgents.join(", ")}.\`
            );
          }

          targetAgents = selectedAgents;
        }

        const isPathSafe = (basePath: string, targetPath: string): boolean => {
          const resolvedBase = resolve(basePath);
          const resolvedTarget = resolve(targetPath);
          return (
            resolvedTarget === resolvedBase ||
            resolvedTarget.startsWith(resolvedBase + "/")
          );
        };`}
        <Spacing />
        {code`for (const targetBase of new Set(targetAgents.map(agent => join(process.cwd(), AGENT_SKILL_DIRS[agent] || ".agents/skills")))) {
          for (const [skillName, files] of Object.entries(SKILLS)) {
            const skillDir = join(targetBase, skillName);
            if (resolve(skillDir) === resolve(targetBase) || !isPathSafe(targetBase, skillDir)) {
              warn(\`Skipped adding the "\${skillName}" skill because its name resolves outside of \${targetBase}.\`);
              continue;
            }

            for (const [file, content] of Object.entries(files)) {
              const filePath = join(skillDir, file);
              if (!isPathSafe(skillDir, filePath)) {
                warn(\`Skipped writing "\${file}" for the "\${skillName}" skill because it resolves outside of \${skillDir}.\`);
                continue;
              }

              await mkdir(dirname(filePath), { recursive: true });
              await writeFile(filePath, content, "utf8");
            }

            writeLine(textColors.body.primary(\`Added the \${skillName} skill to \${skillDir}\`));
          }
        }`}
        <Spacing />
        {code`writeLine(bold(textColors.body.primary("Done!")));`}
      </FunctionDeclaration>
    </TypescriptFile>
  );
}
