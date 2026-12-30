# TUI preset implementation plan

Add `@shell-shock/preset-tui`, a preset that wraps `@shell-shock/preset-cli` and gives the generated application a full-screen terminal UI. Running the app with no arguments on an interactive terminal opens the TUI. Any other invocation behaves exactly as it does under `preset-cli`. The TUI lists the command tree, runs commands as child processes in terminal panes, and lets a command or plugin add its own components inside the app container.

Two design changes come first, because the package depends on them: plugin logic must be reachable without the console view, and commands must run outside the TUI process.

## Status of the facts in this plan

- Read in this repository: everything under "Current state", and the file paths in the implementation sequence.
- Read in upstream docs and registries only, nothing installed or run: the `tui`, OpenTUI, Ink and `@opencode/pty` details. The spike in step 0 exists to confirm them.
- Code sketches that use the `tui` API are provisional. Only `runApp`, `split`, `text`, `Listbox` and `frame.theme` appear in its README example; other names are listed there without signatures.

## Decisions already made

- TUI apps run on Node. Bun-only is not acceptable.
- Apps that use `preset-tui` require Node 24 or later.
- Commands render inside the app container, and a command may add its own components there.
- A PTY layer (multiple terminals, saved session screenshots) is expected soon, so handlers run out of process from the first version.

## Proposed user experience

The consumer swaps the preset in `shell-shock.config.ts`. Options are the `preset-cli` options plus a `tui` key.

```ts
import { defineConfig } from "@shell-shock/core/config";
import { plugin as tui } from "@shell-shock/preset-tui";

export default defineConfig({
  plugins: [tui()]
});
```

- `myapp` on an interactive terminal opens the TUI.
- `myapp build --root .`, a piped or CI invocation, and `--no-interactive` take the existing CLI path, unchanged.
- In the TUI, selecting a command shows an options form built from the command's options and arguments. Submitting runs the command in a terminal pane.
- A command gets a custom screen by adding `view.ts` beside its `command.ts`. `preset-cli` ignores that file, so one source tree builds under both presets.

Provisional shape of a custom view:

```ts
// src/build/view.ts
import type { ViewContext } from "shell-shock:tui";
import { text } from "shell-shock:tui";

export default function view({ frame, rect }: ViewContext) {
  text(frame, rect.x, rect.y, "Build targets", frame.theme.muted);
}
```

## Current state

- Plugins emit TypeScript at build time through Alloy templates. The "view" is two generated builtin modules, `shell-shock:console` (`packages/plugin-console/src/components/console-builtin.tsx`) and `shell-shock:prompts` (`packages/plugin-prompts/src/components/prompts-builtin.tsx`), imported by name inside plugin templates.
- `plugin-update` is already split. `UpdateBuiltin` in `packages/plugin-update/src/components/update-builtin.tsx` exports data functions (`checkForUpdates`, `update`, `getPackageManager`, and others). The interactive `executeUpdate` (spinner, confirm) lives in `packages/preset-cli/src/components/update-builtin.tsx`.
- `plugin-changelog` is not split. `packages/plugin-changelog/src/index.tsx` renders the changelog to ANSI at build time and passes it to `ChangelogCommand`, which emits a handler that calls `console.log`. The content is reachable only by running that handler.
- `plugin-theme` resolves Style Dictionary tokens onto `context.theme` at build time. Templates read it through `useTheme()` in `packages/plugin-theme/src/contexts/theme.ts`. It has no view code.
- Fifteen component files across `plugin-help`, `plugin-completions`, `plugin-skills` and `plugin-auth` import the console builtin.
- Commands are files. Core discovers `src/**/command.ts` and `command.tsx` (`packages/core/src/plugin.tsx`, `packages/core/src/helpers/paths.ts`). A command module exports `metadata`, optional `options` and `args`, and a default handler (`CommandModule` in `packages/core/src/types/command.ts`).
- The generated `exit` function calls `process.exit` (`packages/preset-script/src/components/exit-function-declaration.tsx`). Prompts create a readline interface and put stdin in raw mode. `isInteractive` requires `process.stdin.isTTY`.
- Core's build config sets `skipNodeModulesBundle: true`, so runtime dependencies of the generated app are installed by the consumer, not bundled.

## Design

### 1. Split logic from view at build time

- Rule: a plugin's builtin module exports data functions and imports neither `console` nor `prompts`.
- A handler stays a console program. It is the CLI view of the plugin, and it is what runs in a terminal pane.
- A TUI screen is a second view. It runs in the TUI process and gets its data by importing the plugin's logic builtin.
- No shared runtime UI interface. Line-by-line writes and a screen redrawn from state share too little, and an interface over both would be the lowest common denominator.
- No per-plugin "view template" option. An earlier draft had presets inject handler templates into plugins. Once handlers run out of process the handler never needs replacing, so the option is not needed.
- Apply the rule to a plugin when it gets a TUI screen. Changelog and update are in the first version. Help, completions, skills and auth follow only if they get screens.

### 2. Commands run out of process

- The TUI runs a command by spawning the application's own CLI path as a child: `process.execPath`, the entry script, the command segments and the flags built from the options form.
- The handler never runs inside the TUI process. `process.exit` in the generated `exit` would end the TUI, and prompts would contend with it for stdin.
- The child gets an environment variable, `SHELL_SHOCK_TUI_CHILD=1`. The entry never opens the TUI when it is set, so a root command with no arguments cannot recurse.
- All terminal handling sits in one runner module of the `tui` builtin. Nothing else spawns or reads child output.

```ts
interface Terminal {
  write(input: string): void;
  resize(cols: number, rows: number): void;
  kill(): void;
  /** The visible rows, as text with SGR styles. */
  rows(): Promise<string[]>;
  onChange(listener: () => void): void;
  exited: Promise<number>;
}

declare function createTerminal(
  argv: string[],
  size: { cols: number; rows: number }
): Terminal;
```

### 3. Custom components inside the app container

- The container owns the frame: header, command tree, footer key hints, focus and the tab strip for open terminals. A view draws only inside the content rectangle it is given.
- A command opts in with `view.ts` or `view.tsx` beside `command.ts`. Its default export is the view.
- Without a view file the command gets the default screen: options form, then terminal pane.
- The view and the handler share no memory. A view reads data from logic builtins and may start the handler in a pane through a helper on its context.
- Plugin screens use the same contract. `preset-tui` emits `view.ts` for the changelog and update commands.
- The `ViewContext` shape is fixed in the spike against the real `tui` API.

### 4. TUI library: vercel-labs `tui`

| | `tui` (vercel-labs) | OpenTUI 0.9.19 | Ink |
| --- | --- | --- | --- |
| Model | State plus a `view(frame)` function, redrawn each frame | Native Zig core, imperative or React/Solid bindings | React renderer |
| Node support | 24 or later | 26.4 or later with `--experimental-ffi`, ESM only | 22 or later |
| Native code | None | Per-platform packages loaded over FFI | None |
| Runtime additions | `tui` | `@opentui/core` plus a platform package | `ink`, `react` 19.3 or later |
| Maturity | Experimental; README says the API changes before 1.0 | Pre-1.0; runs OpenCode in production | Mature |
| License | Apache-2.0 | MIT | MIT |

- Chosen: `tui`. Views are plain function calls, so Alloy templates emit them as ordinary code. Ink would put React JSX inside Alloy JSX templates and add a second JSX runtime to generated apps.
- OpenTUI is ruled out by the Node requirement: 26.4 with an experimental flag in the hashbang, and its React binding has no Node CI lane.
- Ink is the fallback if `tui` proves unusable.
- Containment: only the generated `shell-shock:tui` builtin imports `tui`. Views import from the builtin. Changing library means rewriting that module and the views `preset-tui` emits.
- Bundle `tui` into the generated app. Do not make it a runtime dependency: it depends on `scriptc`, whose platform packages added 585 MB on Linux x64. Bundled with esbuild, the spike app was 219 KB, included nothing from `scriptc`, and a minimal app ran with no `node_modules`.

### 5. PTY layer

- Do not write a Rust daemon first. It is the largest and riskiest piece, and without the TUI it has no client to shape its protocol.
- Try opencode's daemon as published: `@opencode/pty` 0.6.1 on npm, MIT, prebuilt for eight platforms, exporting `binaryPath`. It uses `portable-pty` and `libghostty-vt`, one actor per terminal, and a token-authenticated framed JSON protocol over a Unix socket or Windows named pipe. Node reaches it with `node:net`.
- Known limits from its README: experimental; screen state in memory only; a daemon crash loses all terminals; child process-tree cleanup incomplete; Windows backend not hardened; on Linux a blocked PTY write can hang `terminate`.
- Unknown until the spike: the README documents `read_rows`, which returns plain text lines and the cursor. Whether styled cells are available over the protocol is not documented there. Without styles, panes show monochrome output.
- Its protocol is not a public API for third parties. Pin the exact version and keep every protocol detail inside the runner.
- No piped fallback (decided 2026-12-29, following opencode, which never swaps a terminal for pipes). The daemon is used on every platform. Startup and each request time out after 5 seconds. A daemon that does not become ready is retried once in a fresh runtime directory; a missing binary or protocol mismatch is not retried. If it still fails, the pane shows the error and the exact command to run in a normal shell, and the rest of the TUI keeps working. Once a create request has been sent, the command is never run again automatically.
- This choice, and a later daemon of our own, changes only the body of `createTerminal`.

### 6. Theme

- No change to `plugin-theme`.
- `preset-tui` reads `context.theme` with `useTheme()` and emits the color and border values `tui` expects into the `tui` builtin, the way the console builtin emits `textColors`.

## Implementation sequence

### 0. Spike (gates everything after it)

- [x] Confirm the workspace runs Node 24 or later; update `devenv.nix` if not.
- [x] In a scratch directory (outside the repository, so the lockfile is untouched), hand-write a `tui` app: a container with a command list, a content region, and one custom view function.
- [x] Render the changelog markdown with `createMarkdown`.
- [x] Launch `@opencode/pty` from `binaryPath`, claim ownership, create a terminal that runs `playground/cli`'s built binary, and draw its rows in a pane. Send input and resize.
- [x] Find out whether the protocol returns styled cells. Read `SPEC.md` in `packages/process-daemon` upstream.
- [x] Run the same command through the piped fallback and compare.
- [x] Record the outcome: runner choice, the `ViewContext` shape, how `tui` draws styled cells or ANSI text, and whether `createTestApp` supports a headless smoke test.
- [x] If `tui` cannot draw terminal output acceptably, stop and re-evaluate Ink before continuing.

#### Spike outcome (2026-12-29, Linux x64, Node 26.14, `tui` 0.5.3, `@opencode/pty` 0.6.1)

- Runner: `@opencode/pty`, protocol 9. Input, resize, exit codes and history work. Dropping the owner connection ended the daemon and both running children.
- Styled output is available. `read_rows` is plain text, but `snapshot` returns `checkpoint_base64`: one `\r\n`-separated line per physical row, including history, with SGR styles. The formatter trims trailing blank rows, so count the trailing blanks in `read_rows` to find the first visible row: `start = max(0, lines + blanks - height)`. The two are separate requests, so refresh again on the next change event.
- `snapshot` carries the whole history, so its cost grows with scrollback. Coalesce refreshes. A 72-row help screen took about 6 ms.
- `rows()` returns lines of SGR text, not plain text. `tui` has no ANSI parser: the builtin needs a small SGR-to-`Line` function, then `drawLines` draws the result. A real `help` run matched the daemon's text on 20 of 20 rows, in color.
- `ViewContext` is `{ frame: Frame; rect: Rect }` plus the run helper. `createMarkdown`, `Listbox`, `drawBox` and a custom view all worked.
- `createTestApp` runs headless and reads text, styles and focus, so it covers the smoke test. `runApp` was also confirmed in a real PTY.
- Piped fallback: color survives, but prompts do not. `build` without options asked for `root` in the PTY; piped, it ran with `root` undefined and exited 0. The fallback must refuse to run until the form has every required input.
- Install size: see design section 4. `tui` must be bundled. `@opencode/pty` is 3.6 MB and stays external because it ships a binary.
- Startup is about one second before the first frame under Node.
- Not tested: macOS, Windows, long-running output, and full-screen child programs.

### 1. Changelog logic builtin

`renderMarkdown` does not return an ANSI string. It returns source expressions that call `bold` and `textColors` from the console builtin, so a `changelogText` export would break the rule in design section 1. The builtin exports only the Markdown and the handler is unchanged.

- [x] Add `packages/plugin-changelog/src/components/changelog-builtin.tsx`: a `BuiltinFile` with id `changelog` exporting `changelogMarkdown` (raw file content).
- [x] Render it from `configResolved` in `packages/plugin-changelog/src/index.tsx`, next to `ChangelogCommand`.
- [x] Export the new component from `src/components/index.ts` and add the `./components/changelog-builtin` export to `package.json`.
- [x] Check: build `playground/cli`, run `changelog`, and compare the output with the output before the change.

### 2. Core: record view files

- [x] Add `view?: string` to `CommandConfig` in `packages/core/src/types/command.ts`.
- [x] Set `view` in `packages/core/src/resolver/resolve.ts`, which every discovered and plugin-supplied command passes through, when `view.ts` or `view.tsx` exists beside the input file. Discovery globs are unchanged.
- [x] A `view` already on the input wins, for generated views.
- [x] Specs in `packages/core/src/resolver/resolve.spec.ts`: view file present, absent, plugin-supplied, and virtual command.

### 3. Package scaffold

- [x] Copy the layout of `packages/preset-cli`: `package.json`, `project.json`, `powerlines.config.ts`, `tsconfig.json`, `tsconfig.lib.json`, `tsconfig.spec.json`, `jest.config.ts`, `README.md`.
- [x] Depend on `@shell-shock/preset-cli`, `@shell-shock/core`, `@shell-shock/plugin-theme` and the Alloy packages preset-cli uses.
- [x] Add `tui`, and `@opencode/pty` if the spike chose it, to the catalog in `pnpm-workspace.yaml` with exact versions.
- [x] Add the package to the root `tsconfig.json` references.
- [x] `src/types/plugin.ts`: `TUIPresetOptions extends CLIPresetOptions` with a `tui` key; `TUIPresetContext extends CLIPresetContext`.
- [x] `src/index.tsx`: `plugin(options)` returns `preset-cli`'s plugins plus the TUI plugins. Export named `plugin` and default.

### 4. The `tui` builtin

- [x] `src/components/tui-builtin.tsx`: `BuiltinFile` with id `tui`, from `@shell-shock/core/contexts/power-plant`.
- [x] Runner: `createTerminal` as sketched above, with the body chosen in the spike. Set `SHELL_SHOCK_TUI_CHILD=1` on the child.
- [x] Container: header from the app title and theme labels, command tree, content rectangle, footer key hints, tab strip for open terminals, focus handling.
- [x] Terminal pane: draws a terminal's rows, forwards keys when focused, resizes with the pane.
- [x] Theme values from `useTheme()`.
- [x] Exports for views: `ViewContext`, the drawing helpers views need, and a helper to run the current command in a pane.
- [x] Add `shell-shock:tui` to the stub list in `packages/core/src/resolver/resolve.ts` if command resolution needs it for view files.
- [x] Bundle `tui` despite core's `skipNodeModulesBundle: true`. Not yet known: whether the Powerlines `resolve` config can exempt one package. If it cannot, that is an upstream fix outline.
- [x] Decide how the consumer gets `@opencode/pty`: check whether `packages/core/src/helpers/update-package-json.ts` can add them, otherwise document the install step.

### 5. Entry routing

- [x] (Changed: the CLI router already prompts for a command when there are no arguments, so the hook is `beforeRouter`, in front of the router.) Make the no-command fallthrough in `preset-cli`'s `cliEntrypointGenerator` (`packages/preset-cli/src/generator.tsx`, currently `showBanner` then `showHelp`) replaceable by a template, the way `changelogGenerator` takes `template`. Default stays banner and help.
- [x] `preset-tui` passes a template that calls the TUI when `isInteractive` is true, no arguments were given, and `SHELL_SHOCK_TUI_CHILD` is unset. Otherwise it falls back to banner and help.
- [x] The generated entry imports each command's view module by the path core recorded.
- [x] Check: `playground/cli` output is byte-identical before and after the `preset-cli` change.

### 6. Screens

- [x] Command tree: built at generation time from `context.commands` with title, icon, description and tags. Virtual commands are groups. Core has no hidden commands.
- [x] Default command screen: form fields from `CommandTree.options` and `args` (string, number, boolean, variadic, required, defaults). Submitting builds argv and opens a terminal pane.
- [x] Custom view screen: call the command's view with the content rectangle.
- [x] Changelog view, emitted by `preset-tui` as the changelog command's `view.ts`: render `changelogMarkdown` from `shell-shock:changelog`.
- [x] Update view, emitted the same way: call `checkForUpdates` from `shell-shock:update`, show current and latest versions, and run the `update` command in a pane on confirm.
- [x] On startup, run the stale-check from `shell-shock:update` and show the result in the header instead of calling `executeUpdate`.

### 7. Playground, tests and docs

- [x] Add `playground/tui` from `playground/cli`, using `preset-tui`, with one command that has a `view.ts`.
- [x] Check the generated entry. Jest cannot render Alloy templates here, so `tests/smoke.mjs` checks the built playground instead of a snapshot.
- [x] One headless container smoke test with `createTestApp`, if the spike confirmed it works.
- [ ] Manual check on macOS (done on Linux by `packages/preset-tui/tests/smoke.mjs`): open the TUI, run a command, answer a prompt in a pane, resize the terminal, quit with a child still running and confirm it is terminated.
- [x] `packages/preset-tui/README.md`: install, Node 24 requirement, `view.ts` contract, runtime dependencies.
- [x] Record an ADR in `docs/adr` for the library choice and out-of-process execution.

## Deferred

- Our own Rust PTY daemon. Start it only when `@opencode/pty` cannot do something we need.
- Saved session screenshots. The runner is the only code that sees terminal state, so saving a terminal's rows to disk is added there. Capturing the whole app frame would need the daemon to host the TUI itself.
- TUI screens for help, completions, skills and auth.
- Native executable builds through `tui build` and `scriptc`.

## Risks

- `tui` is weeks old and its API will change. Pin an exact version; the builtin is the only import site.
- `@opencode/pty` is experimental and its protocol is internal to opencode. Pin an exact version; the runner is the only client.
- A project with `view.ts` files that builds under `preset-cli` will fail typecheck on `shell-shock:tui` imports. Document that view files require `preset-tui`.
- The Node 24 floor applies to consumer apps, not only to this workspace.
- Per `AGENTS.md`, a defect found in `powerlines`, `@powerlines/*` or `@power-plant/*` gets an upstream fix outline in `docs/`, not a local patch. The same applies to `tui` and `@opencode/pty`.

## Open questions

- Should the TUI keep terminals alive across restarts through the daemon's ownership handoff, or end them on quit? This plan ends them on quit.
