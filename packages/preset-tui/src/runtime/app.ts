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

import type { AppOptions, Frame, Key, Rect, Theme, TreeItem } from "tui";
import {
  Button,
  defaultTheme,
  definePrimitive,
  drawBox,
  drawLines,
  Form,
  inset,
  matchesShortcut,
  mergeThemes,
  runApp,
  split,
  Tabs,
  text,
  Tree,
  wrap
} from "tui";
import { ansiLines, encodeKey } from "./ansi";
import type { TuiCommand } from "./command";
import { fieldKey, formatCommandLine, toArgv, toFormFields } from "./command";
import type { Terminal, TerminalHost, TerminalScreen } from "./terminal";
import { createTerminalHost } from "./terminal";

/** What a command's `view.ts` draws with. */
export interface ViewContext {
  frame: Frame;
  /** The part of the screen that belongs to the view. */
  rect: Rect;
  /** The id for the component that takes the focus when the screen opens. */
  focusId: string;
  /** Runs the command in a terminal, with extra arguments. */
  run: (args?: string[]) => void;
}

/** Draws a command's custom screen. Called again for every frame. */
export type View = (context: ViewContext) => void;

export interface TuiOptions {
  title: string;
  /** The application's binary name, for the commands shown to people. */
  bin: string;
  commands: TuiCommand[];
  theme?: Partial<Theme>;
  /** Custom screens by command id. */
  views?: Record<string, () => Promise<{ default: View }>>;
  /** Resolves a message for the header, such as an available update. */
  notice?: () => Promise<string | undefined>;
}

interface Pane {
  id: string;
  title: string;
  commandLine: string;
  size: { cols: number; rows: number };
  terminal?: Terminal;
  screen?: TerminalScreen;
  error?: string;
  exit?: number | null;
}

const COMMAND_TAB = "command";
const TREE = "commands";

const message = (error: unknown) =>
  error instanceof Error ? error.message : String(error);

/** Takes every key while it has the focus, for the program in the terminal. */
const TerminalPane = definePrimitive({
  name: "terminal",
  state: () => ({}),
  api: () => ({}),
  slots: (
    slot,
    root: (
      frame: Frame,
      props: { id: string; onKey: (key: Key) => boolean },
      body: (root: any) => void
    ) => void
  ) => ({
    Root: root,
    Screen: slot("screen", {
      focusable: true,
      acceptsTab: true,
      keys: (key, part) =>
        (part.props as { onKey: (key: Key) => boolean }).onKey(key)
    })
  })
});

/**
 * Creates the application container: the command tree, the content area, and the open terminals.
 *
 * @param options - The application to show.
 * @param host - What runs the commands.
 * @param argv - The command line that starts the application's own command-line interface.
 */
export function createTui(
  options: TuiOptions,
  host: Pick<TerminalHost, "createTerminal">,
  argv: string[]
): AppOptions {
  const commands = new Map<string, TuiCommand>();
  const toItem = (command: TuiCommand): TreeItem => {
    commands.set(command.id, command);
    return {
      value: command.id,
      label: [command.icon, command.title].filter(Boolean).join(" "),
      ...(command.children.length > 0 && {
        children: command.children.map(toItem)
      })
    };
  };
  const items = options.commands.map(toItem);
  const views = new Map<string, View | string>();
  const panes: Pane[] = [];
  let opened = 0;
  let expanded: readonly string[] = [];
  let selected: TuiCommand | undefined;
  let tab = COMMAND_TAB;
  let notice: string | undefined;
  let focus = "";
  let redraw = () => {};
  let content: Rect = { x: 0, y: 0, columns: 80, rows: 24 };

  void options.notice?.().then(
    value => {
      notice = value;
      redraw();
    },
    () => undefined
  );

  const watch = (pane: Pane, terminal: Terminal) => {
    let reading = false;
    let stale = false;
    // One read at a time: whatever changes during a read is picked up by the next one.
    const refresh = async () => {
      if (reading) {
        stale = true;
        return;
      }
      reading = true;
      do {
        stale = false;
        try {
          pane.screen = await terminal.screen();
        } catch {
          // The last screen stays when the terminal is gone.
        }
        redraw();
        await new Promise(resolve => {
          setTimeout(resolve, 16);
        });
      } while (stale);
      reading = false;
    };
    terminal.onChange(() => void refresh());
    void refresh();
    void terminal.exited.then(code => {
      pane.exit = code;
      void refresh();
    });
  };

  const run = (command: TuiCommand, args: string[]) => {
    const pane: Pane = {
      id: `terminal-${++opened}`,
      title: command.title,
      commandLine: formatCommandLine([options.bin, ...args]),
      size: {
        cols: Math.max(1, content.columns),
        rows: Math.max(1, content.rows)
      }
    };
    panes.push(pane);
    tab = pane.id;
    focus = pane.id;
    host.createTerminal([...argv, ...args], pane.size).then(
      terminal => {
        if (panes.includes(pane)) {
          pane.terminal = terminal;
          watch(pane, terminal);
        } else {
          terminal.kill().catch(() => undefined);
        }
      },
      error => {
        pane.error = message(error);
        redraw();
      }
    );
    redraw();
  };

  const closePane = (pane: Pane) => {
    panes.splice(panes.indexOf(pane), 1);
    pane.terminal?.kill().catch(() => undefined);
    tab = panes.at(-1)?.id ?? COMMAND_TAB;
    focus = tab !== COMMAND_TAB ? tab : selected ? "content" : TREE;
    redraw();
  };

  const select = (id: string) => {
    const command = commands.get(id);
    if (!command) {
      return;
    }
    if (command.virtual) {
      expanded = expanded.includes(id)
        ? expanded.filter(value => value !== id)
        : [...expanded, id];
      return;
    }
    selected = command;
    tab = COMMAND_TAB;
    focus = "content";
    const load = options.views?.[id];
    if (load && !views.has(id)) {
      load().then(
        module => {
          views.set(id, module.default);
          redraw();
        },
        error => {
          views.set(id, `The view could not be loaded: ${message(error)}`);
          redraw();
        }
      );
    }
  };

  const paragraph = (
    frame: Frame,
    rect: Rect,
    value: string,
    style = frame.theme.muted
  ) => {
    const lines = value
      .split("\n")
      .flatMap(line => wrap(line, Math.max(1, rect.columns)));
    lines
      .slice(0, Math.max(0, rect.rows))
      .forEach((line, index) =>
        text(frame, rect.x, rect.y + index, line, style, rect)
      );
    return Math.min(lines.length, Math.max(0, rect.rows));
  };

  const drawCommand = (frame: Frame, rect: Rect) => {
    if (!selected) {
      paragraph(frame, rect, "Choose a command and press Enter to open it.");
      return;
    }
    const command = selected;
    if (options.views?.[command.id]) {
      const view = views.get(command.id);
      if (typeof view !== "function") {
        paragraph(
          frame,
          rect,
          view ?? "Loading…",
          view ? frame.theme.destructive : frame.theme.muted
        );
        return;
      }
      try {
        view({
          frame,
          rect,
          focusId: `run-${command.id}`,
          run: (args = []) => run(command, [...toArgv(command), ...args])
        });
      } catch (error) {
        paragraph(
          frame,
          rect,
          `The view failed: ${message(error)}`,
          frame.theme.destructive
        );
      }
      return;
    }

    const after = text(
      frame,
      rect.x,
      rect.y,
      command.title,
      frame.theme.heading,
      rect
    );
    if (command.tags?.length) {
      text(
        frame,
        after + 2,
        rect.y,
        command.tags.join(", "),
        frame.theme.muted,
        rect
      );
    }
    const top =
      2 +
      paragraph(
        frame,
        { ...rect, y: rect.y + 1, rows: Math.min(3, rect.rows - 1) },
        command.description ?? ""
      );
    const body = { ...rect, y: rect.y + top, rows: rect.rows - top };
    if (body.rows <= 0) {
      return;
    }
    const id = `run-${command.id}`;
    if (command.fields.length === 0) {
      Button.Root(
        frame,
        {
          id,
          label: "Run",
          onPress: () => run(command, toArgv(command))
        },
        root => Button.Content(root, { ...body, columns: 9, rows: 1 })
      );
      return;
    }
    Form.Root(
      frame,
      {
        id,
        fields: toFormFields(command),
        onSubmit: values => run(command, toArgv(command, values)),
        onCancel: () => {
          focus = TREE;
          redraw();
        }
      },
      root => Form.Content(root, body)
    );
  };

  const drawPane = (frame: Frame, rect: Rect, pane: Pane) => {
    const { terminal, screen, error } = pane;
    if (
      terminal &&
      pane.exit === undefined &&
      rect.columns > 0 &&
      rect.rows > 0 &&
      (pane.size.cols !== rect.columns || pane.size.rows !== rect.rows)
    ) {
      pane.size = { cols: rect.columns, rows: rect.rows };
      terminal.resize(pane.size).catch(() => undefined);
    }
    TerminalPane.Root(
      frame,
      {
        id: pane.id,
        onKey: key => {
          // Compared as a byte, because terminals report this key in different ways.
          if (encodeKey(key) === "\x1D") {
            focus = TREE;
            redraw();
            return true;
          }
          if (error || pane.exit !== undefined) {
            if (key.name === "enter" || key.name === "escape") {
              closePane(pane);
              return true;
            }
            return false;
          }
          const input = encodeKey(key, screen?.applicationCursor);
          if (input) {
            terminal?.write(input).catch(() => undefined);
          }
          return true;
        }
      },
      root =>
        TerminalPane.Screen(root, rect, part => {
          if (error) {
            const used = paragraph(
              frame,
              rect,
              `The command was not run in a terminal: ${error}`,
              frame.theme.destructive
            );
            const rest = {
              ...rect,
              y: rect.y + used + 1,
              rows: rect.rows - used - 1
            };
            paragraph(
              frame,
              rest,
              `Run it in your own shell instead:\n\n${pane.commandLine}`,
              frame.theme.info
            );
            return;
          }
          drawLines(frame, rect, ansiLines(frame.styles, screen?.lines ?? []));
          if (screen && part.focused && pane.exit === undefined) {
            frame.cursor = {
              x: rect.x + screen.cursor.x,
              y: rect.y + screen.cursor.y
            };
          }
        })
    );
  };

  const hint = (pane: Pane | undefined, inPane: boolean) => {
    if (!pane) {
      return "Tab move  Enter open/run  Ctrl+C quit";
    }
    if (pane.error || pane.exit !== undefined) {
      const status = pane.error
        ? "not started"
        : pane.exit === null
          ? "ended"
          : `exited ${pane.exit}`;

      return `${status}  ${inPane ? "Enter" : "Ctrl+W"} close  Ctrl+] commands`;
    }
    return inPane
      ? "Ctrl+] back to commands"
      : "Tab move  Ctrl+W end command  Ctrl+C quit";
  };

  let paneFocused = false;

  return {
    theme: mergeThemes(defaultTheme, options.theme),
    view(frame) {
      redraw = frame.redraw;
      const [header, body, footer] = split(frame.rect, "rows", [1, -1, 1]) as [
        Rect,
        Rect,
        Rect
      ];
      const after = text(
        frame,
        1,
        header.y,
        options.title,
        frame.theme.primary
      );
      if (notice) {
        text(frame, after + 2, header.y, notice, frame.theme.warning);
      }

      const [side, main] = split(body, "columns", [
        { percent: 30, min: 16, max: 36 },
        { grow: 1 }
      ]) as [Rect, Rect];
      Tree.Root(
        frame,
        {
          id: TREE,
          label: "Commands",
          autoFocus: true,
          items,
          expanded,
          onExpandedChange: value => {
            expanded = value;
          },
          // Never holds a value, so that Enter opens the same command again.
          value: "",
          onValueChange: select
        },
        root => Tree.Content(root, side)
      );

      drawBox(frame.cells, main, {
        style: frame.styles.style(
          paneFocused ? frame.theme.focusBorder : frame.theme.border
        )
      });
      const [tabs, rect] = split(inset(main, 1), "rows", [1, -1]) as [
        Rect,
        Rect
      ];
      content = rect;
      const pane = panes.find(({ id }) => id === tab);
      if (panes.length > 0) {
        Tabs.Root(
          frame,
          {
            id: "tabs",
            items: [
              { value: COMMAND_TAB, label: selected?.title ?? "Commands" },
              ...panes.map(({ id, title, exit, error }) => ({
                value: id,
                label: `${error || exit ? "✗" : exit === undefined ? "●" : exit === 0 ? "✓" : "■"} ${title}`
              }))
            ],
            value: tab,
            onValueChange: value => {
              tab = value;
            }
          },
          root => Tabs.List(root, tabs)
        );
      }
      if (pane) {
        drawPane(frame, rect, pane);
      } else {
        drawCommand(frame, rect);
      }

      if (focus) {
        const inContent = focus === "content" && selected !== undefined;
        const loading =
          inContent &&
          options.views?.[selected!.id] !== undefined &&
          !views.has(selected!.id);
        if (!loading) {
          // A form's fields take the focus, not the form itself.
          const field =
            inContent && !options.views?.[selected!.id]
              ? selected!.fields[0]
              : undefined;
          // A custom screen may have nothing to focus. The focus then stays where it is.
          frame.focus(
            inContent
              ? `run-${selected!.id}${field ? `:${fieldKey(field)}` : ""}`
              : focus
          );
          focus = "";
        }
      }
      const inPane = pane !== undefined && frame.focused.startsWith(pane.id);
      if (inPane !== paneFocused) {
        paneFocused = inPane;
        frame.animate();
      }
      text(frame, 1, footer.y, hint(pane, inPane), frame.theme.muted);
    },
    keys(key) {
      const pane = panes.find(({ id }) => id === tab);
      if (pane && matchesShortcut(key, "ctrl+w")) {
        closePane(pane);
        return true;
      }
      return false;
    }
  };
}

/** Opens the TUI, and resolves when the user leaves it. Commands still running are ended. */
export async function openTui(options: TuiOptions): Promise<void> {
  const host = createTerminalHost();
  try {
    await runApp(
      createTui(options, host, [
        process.execPath,
        ...process.execArgv,
        process.argv[1]!
      ])
    ).done();
  } finally {
    host.close();
  }
}
