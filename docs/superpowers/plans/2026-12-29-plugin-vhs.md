# VHS plugin implementation plan

Add `@shell-shock/plugin-vhs` as an opt-in documentation plugin. Once a project registers it, a normal docs run writes `assets/demo.tape`, renders `assets/demo.gif` with [Charm VHS](https://github.com/charmbracelet/vhs), and embeds the GIF in the project's existing `README.md`. Keep the files under the consumer's project root so they can be committed alongside the README. Leave projects without the plugin unchanged.

## Proposed user experience

In the consumer's `shell-shock.config.ts`, import the plugin alongside the CLI preset.

```ts
import { defineConfig } from "@shell-shock/core/config";
import { plugin as cli } from "@shell-shock/preset-cli";
import { plugin as vhs } from "@shell-shock/plugin-vhs";

export default defineConfig({
  plugins: [cli(), vhs()]
});
```

Build the CLI first, then run docs. By default, show root help and help for up to two public commands. For a more meaningful demo, supply explicit argument lists, for example `vhs({ scenes: [["--help"], ["greet", "Ada"]] })` for a CLI with a local greet command. These replace the defaults and **execute during recording**. Only configure commands suitable for unattended execution.

| Proposed option | Default | Behavior |
| --- | --- | --- |
| `bin` | Sole resolved bin | Select a key from the project's bin map when multiple executables exist. |
| `scenes` | Help tour | Ordered nonempty list of argument arrays for that executable. |
| `output` | `assets/demo` | Project-relative stem shared by the tape and GIF. |
| `render` | `true` | Set to false to write just the tape, without requiring a build or VHS. |
| `readme` | `"README.md"` | Project-relative AutoMD input or false to skip embedding. Tape-only mode skips README changes. |

## Implementation sequence

### 1. Establish the package and docs lifecycle

- [ ] Follow `packages/plugin-skills` for the publishable package layout, exports, build config, Nx targets, Jest and TS references. Add `packages/plugin-vhs/src/index.ts`, option and resolved types in `src/types/plugin.ts`, the root `tsconfig.json` reference and workspace lockfile updates. Export named `plugin` and default. Keep VHS external and leave preset defaults alone.
- [ ] Add a lifecycle test first. Core normalizes `config.bin` and populates `context.commands` in the post-prepare hook in `packages/core/src/plugin.tsx`. The installed Powerlines docs API awaits prepare, then calls docs per environment. Its AutoMD plugin reads inputs and transforms them in the ordinary docs hook. Use a pre-ordered docs handler and verify recording and marker insertion finish before AutoMD reads. Share one in-flight result per project and docs invocation across environments, resetting on the next run. Test fresh and cached command trees.
- [ ] Resolve the selected bin against the same cwd and root as core's executable permission hook. Docs does not build the CLI. When rendering, require the selected local executable and report its expected path and build step if absent. Never fall back to a globally installed command. Ensure the consumer's docs task depends on its build in the playground and document the equivalent for consumers.

### 2. Produce a predictable tape

- [ ] In `src/scenes.ts`, traverse `CommandTree.children` using resolved invocation paths. Descend through virtual groups, skip virtual nodes as targets, protected branches, unresolved dynamic segments and duplicates. Sort by full command path before taking two. Fall back to root help for an empty tree. Verify help support against the configured help plugin before automatic selection. Require explicit scenes if safe help cannot be established. Never execute examples extracted from comments or infer values for required arguments.
- [ ] In `src/tape.ts`, generate stable UTF-8 text with a generated-file comment, project-root replay instructions, GIF `Output`, fixed shell, viewport and typing speed, then `Type`, `Enter`, bounded prompt waits and brief reading pauses. Set a known prompt during hidden setup and test that waits observe completion. Follow the [VHS tape reference](https://github.com/charmbracelet/vhs#vhs-command-reference) for directive order. Use the project-relative executable path so replay works from the project root after building.
- [ ] Treat shell argument quoting and VHS string encoding separately. Reject control characters, unrepresentable strings, paths escaping the project and collisions with unrelated files. Test spaces, quotes, dollar signs, backticks, newlines and path traversal. Compare before writing, preserve hand-authored tapes and explain how to choose another stem.

### 3. Render locally and handle failures

- [ ] In `src/render.ts`, spawn `vhs` with an argument array, shell disabled and cwd set to the consumer root. Use a temporary tape with only the output redirected to a sibling temporary GIF. Keep the committed tape independently replayable via `vhs assets/demo.tape`. Use a clean shell environment without personal startup files or inherited credentials. Document that running a CLI can still have side effects.
- [ ] Bound recording time, clean up child processes and temporary files on failure, and verify a nonempty valid GIF before atomic replacement. Check scene exit status explicitly via a hidden shell status check and temporary success file. VHS process success alone does not prove CLI success. Preserve the previous GIF and README on failure, retain the generated tape for diagnosis and fail docs with an actionable error including the tape-only option.
- [ ] Pin a tested VHS release in the smoke-test environment and document its shell, FFmpeg and version-specific dependencies from the [installation guide](https://github.com/charmbracelet/vhs#installation). No automatic downloads, publishing or network-based rendering.

### 4. Embed through core AutoMD

- [ ] Add a `vhs` generator factory alongside `commands` and `usage` in `packages/core/src/helpers/automd.tsx`. Pass a small core-owned descriptor containing the target README, validated GIF path and app title. Keep recording and plugin-specific types outside core. Register conditionally in `shell-shock/core:docs` in `packages/core/src/plugin.tsx` when the plugin has supplied the descriptor during configuration. Preserve other generators and diagnose conflicting `vhs` registrations.
- [ ] Start with the installed AutoMD default input `README.md`. Ensure the selected README is included exactly once in resolved inputs. AutoMD passes contents and shared config to its transform, so compute the image URL relative to the selected README explicitly. Normalize separators, encode URL segments and escape alt text. Reject ambiguous redirected output before editing. Reserve the marker for one selected file.
- [ ] After successful recording, reuse an existing marker pair in place. When absent, insert an empty pair before the first level-two heading outside fenced code and managed blocks, or append at EOF. Preserve line endings, front matter, badges and surrounding prose. Let AutoMD alone write the image body. Fail clearly on duplicate or malformed markers. For a missing README, keep the artifacts and warn with the marker to add. When rendering or embedding is disabled, preserve existing managed content, including on subsequent AutoMD runs.

Expected default block for the playground, with alt text derived from the app title:

```md
<!-- automd:vhs -->
![Playground CLI demo](assets/demo.gif)
<!-- /automd -->
```

### 5. Verify the consumer workflow and document it

- [ ] Add Jest coverage in `packages/plugin-vhs/src` and `packages/core/src/helpers/automd.spec.tsx`. Snapshot the tape, exercise multi-bin selection, custom scenes, nested commands and tape-only mode. Stub the renderer for missing tools, timeout, failed command, corrupt output and recovery. Verify clean temporary directories and unchanged previous assets after failures.
- [ ] Run the actual AutoMD transform against temporary README fixtures. Cover first insertion, manual placement, nested README paths, fenced examples, CRLF, other generators, opt-outs and two consecutive runs. Require one image, unchanged surrounding text and byte-identical tape and Markdown on rerun. Avoid byte-level GIF snapshots.
- [ ] Add a fixture based on `playground/cli/shell-shock.config.ts` with its local `./dist/bin.mjs`. Run in a disposable project copy with real VHS. Build, run docs twice, replay the saved tape and inspect the GIF for legible, completed help output and no machine-specific paths. Check that the Markdown URL resolves to the produced file. Keep external tools optional for ordinary unit tests.
- [ ] Use `devenv shell -- pnpm nx show project plugin-vhs --json` to verify targets after scaffolding. Run `devenv shell -- pnpm nx run-many -t test -p core plugin-vhs` and `devenv shell -- pnpm nx run plugin-vhs:build`, then the fixture's build and docs targets. Ensure docs caching accounts for the binary, options and VHS version or disable caching for the recording fixture.
- [ ] Document installation, build order, defaults, scene safety, manual marker placement, local replay, CI prerequisites and opt-outs in `packages/plugin-vhs/README.md`. Recommend committing both artifacts with the README. Keep generated recordings out of the plugin's own runtime bundle.
