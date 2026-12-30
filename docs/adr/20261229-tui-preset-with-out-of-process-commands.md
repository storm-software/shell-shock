# Build the TUI preset on vercel-labs tui and run commands in opencode's PTY daemon

- Status: accepted
- Date: 2026-12-29

## Context and Problem Statement

`@shell-shock/preset-tui` gives generated applications a full-screen terminal user
interface. Applications must run on Node.js. Command handlers end the process with
`process.exit`, and prompts take over stdin, so they cannot share a process with a
full-screen interface.

## Considered Options

- Interface: `tui` (vercel-labs), OpenTUI, or Ink.
- Terminals: the published `@opencode/pty` daemon, pipes, or a Rust daemon of our own.

## Decision Outcome

Use `tui`. Views are plain function calls that templates can emit, and it runs on
Node.js 24. OpenTUI needs Node.js 26.4 with an experimental flag. Ink would add React
and a second JSX runtime, and stays the fallback.

Run every command as a child process in a terminal owned by the `@opencode/pty` daemon,
on every platform. There is no fallback to pipes: a command that prompts would run with
missing input and still exit with 0. When the daemon cannot start, the application shows
the error and the command to run in a normal shell. A command is never run twice.

Both packages are experimental, so their versions are exact. `runtime/terminal.ts` is the
only code that knows the daemon's protocol, so a daemon of our own can replace it there.

Bundle `tui` into applications, because its compiler dependency adds 585 MB to an
install. `@opencode/pty` stays a runtime dependency because it ships an executable.
Applications that use this preset need Node.js 24. Windows and macOS are not tested yet.
