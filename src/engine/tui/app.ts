import { CellGrid } from "../cells/cells.ts";
import type { AccessNode } from "./access.ts";
import { Desktop } from "./desktop.ts";
import { Dialog } from "./dialog.ts";
import { type KeyPlatform, matchesShortcut, parseShortcut, type TuiKey } from "./keys.ts";
import { type Menu, MenuBar } from "./menu.ts";
import { type StatusItem, StatusLine } from "./status-line.ts";
import { Surface } from "./surface.ts";
import { type Theme, TURBO_VISION } from "./theme.ts";
import {
    focusView,
    Group,
    isInside,
    type Point,
    type PointerGrab,
    type View,
    type ViewHost,
    viewsUnder,
} from "./view.ts";
import { Window } from "./window.ts";

export interface TuiAppOptions {
    /** What the app is called, for assistive technology (its region's name) */
    label: string;
    /**
     * The screen's size in cells (default: 80 by 25). With `fill`, or after `resize`, the
     * least it's made.
     */
    columns?: number;
    rows?: number;
    /**
     * Whether it fills the browser window (TuiScreen makes it as many cells as fit), rather
     * than being a set size made as big as fits.
     */
    fill?: boolean;
    /** Called when its size changes (see resize), e.g. to lay out its windows again */
    onResize?: (columns: number, rows: number) => void;
    /** Its colors (default: TURBO_VISION) */
    theme?: Theme;
    /** The menu bar's menus, along the top row; none, no menu bar */
    menus?: readonly Menu[];
    /** The status line's items, along the bottom row; none, no status line */
    status?: readonly StatusItem[];
    /**
     * Which keyboard shortcuts are shown for: "mac" (Opt+X) or "pc" (Alt+X). Left out, the host
     * finds out from the browser (see TuiScreen).
     */
    platform?: KeyPlatform;
    /**
     * Gets every command nothing else took: a status line item's, a menu item's, a button's.
     * The app's own (BUILT_IN_COMMANDS) don't come here.
     */
    onCommand?: (command: string) => void;
}

/**
 * Commands the app carries out itself, for menus and the status line to give, with the keys
 * that give them anywhere.
 */
export const BUILT_IN_COMMANDS = {
    /** Goes to the menu bar */
    menu: "F10",
    /** Brings the window at the back to the front */
    next: "F6",
    /** Sends the front window to the back */
    previous: "Shift+F6",
    /** Closes the front window */
    close: "Alt+F3",
} as const;

/** The app as the host shows it: a new object whenever anything in it changes. */
export interface TuiSnapshot {
    /** Counts the changes */
    version: number;
    /** What's on the screen, for assistive technology (see AccessNode) */
    tree: AccessNode;
    /** The accessible element that has the focus, by its id, or null for the app itself */
    focus: string | null;
}

/**
 * A text-mode app, as Turbo Vision drew them: a menu bar along the top, a desktop with windows
 * on it, and a status line along the bottom. Framework-free: a host (src/ui/tui/) shows its
 * grid and its accessible elements, and passes it keys and clicks.
 */
export class TuiApp implements ViewHost {
    readonly label: string;
    /** Whether it fills the browser window (see TuiAppOptions.fill) */
    readonly fill: boolean;
    /** The least it's made (see resize) */
    readonly smallest: { readonly columns: number; readonly rows: number };
    /** What's on the screen, once paint() has brought it up to date */
    readonly grid: CellGrid;
    readonly desktop: Desktop;
    readonly menuBar: MenuBar | null;
    readonly statusLine: StatusLine | null;
    /** Whether the app's owner chose the platform, rather than the host */
    readonly platformChosen: boolean;

    private currentTheme: Theme;
    private currentPlatform: KeyPlatform;
    private readonly onCommand: ((command: string) => void) | undefined;
    private readonly onResize: TuiAppOptions["onResize"];
    private readonly root: Group;
    /** Where each frame is drawn from scratch, before it's copied to the grid */
    private readonly back: CellGrid;
    private readonly listeners = new Set<() => void>();
    private version = 0;
    private snapshot: TuiSnapshot | null = null;
    /** What the mouse is doing while a button's held (e.g. dragging a window) */
    private grab: PointerGrab | null = null;
    /** The dialogs showing, the one in front (which has the keys) last */
    private readonly dialogs: Dialog[] = [];

    constructor(options: TuiAppOptions) {
        this.label = options.label;
        this.fill = options.fill ?? false;
        const columns = options.columns ?? 80;
        const rows = options.rows ?? 25;
        this.smallest = { columns, rows };
        this.onResize = options.onResize;
        this.currentTheme = options.theme ?? TURBO_VISION;
        this.currentPlatform = options.platform ?? "pc";
        this.platformChosen = options.platform !== undefined;
        this.onCommand = options.onCommand;
        this.grid = new CellGrid(columns, rows);
        this.back = new CellGrid(columns, rows);

        this.root = new Group({ x: 0, y: 0, width: columns, height: rows });
        this.root.viewHost = this;
        const menus = options.menus ?? [];
        const status = options.status ?? [];
        const top = menus.length > 0 ? 1 : 0;
        const bottom = status.length > 0 ? 1 : 0;
        this.desktop = new Desktop({
            x: 0,
            y: top,
            width: columns,
            height: rows - top - bottom,
        });
        this.root.insert(this.desktop);
        this.root.focus(this.desktop);
        this.menuBar = top ? new MenuBar({ x: 0, y: 0, width: columns, height: 1 }, menus) : null;
        if (this.menuBar) this.root.insert(this.menuBar);
        this.statusLine = bottom
            ? new StatusLine({ x: 0, y: rows - 1, width: columns, height: 1 }, status)
            : null;
        if (this.statusLine) this.root.insert(this.statusLine);
    }

    /** Its width, in cells */
    get columns(): number {
        return this.grid.columns;
    }

    /** Its height, in cells */
    get rows(): number {
        return this.grid.rows;
    }

    /**
     * Makes it another size, but no smaller than it was made (TuiScreen does this, for an app
     * that fills the window). The menu bar and status line stretch, the desktop with them, and
     * a window that no longer fits is moved back in as far as it'll go. An open menu shuts.
     */
    resize(columns: number, rows: number): void {
        const width = Math.max(this.smallest.columns, Math.floor(columns));
        const height = Math.max(this.smallest.rows, Math.floor(rows));
        if (width === this.columns && height === this.rows) return;
        this.grid.resize(width, height);
        this.back.resize(width, height);
        this.root.bounds = { x: 0, y: 0, width, height };
        const top = this.menuBar ? 1 : 0;
        const bottom = this.statusLine ? 1 : 0;
        this.desktop.bounds = { x: 0, y: top, width, height: height - top - bottom };
        if (this.menuBar) {
            this.menuBar.leave();
            this.menuBar.bounds = { x: 0, y: 0, width, height: 1 };
        }
        if (this.statusLine) this.statusLine.bounds = { x: 0, y: height - 1, width, height: 1 };
        for (const child of this.desktop.children) {
            if (child instanceof Window) child.fitIn(this.desktop.bounds);
        }
        this.invalidate();
        this.onResize?.(width, height);
    }

    // ─── Windows ────────────────────────────────────────────────────────────

    /** Puts a window on the desktop, in front and active. */
    open(window: Window): Window {
        this.desktop.insert(window);
        window.select();
        return window;
    }

    /** The windows on the desktop, from the back to the front (not its dialogs). */
    get windows(): Window[] {
        return this.desktop.children.filter(
            (child): child is Window => child instanceof Window && !(child instanceof Dialog),
        );
    }

    // ─── Dialogs ────────────────────────────────────────────────────────────

    /**
     * Shows a modal dialog, in front of everything on the desktop (in the middle of it, unless
     * it was placed), with the keys: nothing else can be used until it ends. The focus goes to
     * its first control, and back where it was once it ends. Gives the command it ended with:
     * its button's, or CANCEL.
     */
    showDialog(dialog: Dialog): Promise<string> {
        this.menuBar?.leave();
        const before = this.desktop.focused;
        if (!dialog.placed) {
            const { width, height } = this.desktop.bounds;
            dialog.bounds = {
                ...dialog.bounds,
                x: Math.max(0, Math.floor((width - dialog.bounds.width) / 2)),
                y: Math.max(0, Math.floor((height - dialog.bounds.height) / 2)),
            };
        }
        // (it's in front, with the keys, before anything's told the app changed)
        this.dialogs.push(dialog);
        this.desktop.insert(dialog);
        this.desktop.focus(dialog);
        return new Promise((resolve) => {
            dialog.onEnd((command) => {
                const at = this.dialogs.indexOf(dialog);
                if (at !== -1) this.dialogs.splice(at, 1);
                this.desktop.remove(dialog);
                // the focus goes back where it was (or to what's in front now)
                const back =
                    before && this.desktop.children.includes(before)
                        ? before
                        : (this.dialogs.at(-1) ??
                          this.desktop.children.findLast((c) => c.focusable));
                this.desktop.focus(back ?? null);
                resolve(command);
            });
        });
    }

    /** The dialog in front, which has the keys, if one's showing. */
    get activeDialog(): Dialog | null {
        return this.dialogs.at(-1) ?? null;
    }

    /** The front window, which is active, if there is one. */
    get activeWindow(): Window | null {
        return this.windows.at(-1) ?? null;
    }

    // ─── For the host ───────────────────────────────────────────────────────

    /** Calls the listener whenever the app changes (e.g. for useSyncExternalStore). */
    subscribe = (listener: () => void): (() => void) => {
        this.listeners.add(listener);
        return () => this.listeners.delete(listener);
    };

    getSnapshot = (): TuiSnapshot => {
        if (!this.snapshot) {
            const dialog = this.activeDialog;
            // (behind a dialog, everything's inert: there to be seen, but not used or read)
            const behind = (node: AccessNode): AccessNode =>
                node.id === dialog?.id
                    ? node
                    : node.role === "none"
                      ? { ...node, children: node.children?.map(behind) }
                      : { ...node, inert: true };
            const children = this.root.children
                .map((child) => child.access())
                .filter((node): node is AccessNode => node !== null);
            this.snapshot = {
                version: this.version,
                tree: {
                    id: "tui-app",
                    role: "none",
                    children: dialog ? children.map(behind) : children,
                },
                focus: this.focusId(),
            };
        }
        return this.snapshot;
    };

    /** Draws the screen as it is now. Returns the rows of `grid` that changed. */
    paint(): number[] {
        this.back.clear();
        const surface = new Surface(this.back, this.currentTheme);
        this.root.draw(surface);
        // (an open menu is over everything)
        this.menuBar?.drawMenu(surface);
        return this.grid.copy(this.back);
    }

    /**
     * Takes a key press: the menus', while they have the keyboard; then the focused view's;
     * then the menus' and status line's keys, and the app's own (BUILT_IN_COMMANDS).
     */
    key(key: TuiKey): boolean {
        const dialog = this.activeDialog;
        if (dialog) return dialog.handleKey(key);
        if (this.menuBar?.isActive) return this.menuBar.handleKey(key);
        if (this.root.focused?.handleKey(key)) return true;
        if (this.menuBar?.handleShortcut(key)) return true;
        if (this.statusLine?.handleKey(key)) return true;
        for (const [command, shortcut] of Object.entries(BUILT_IN_COMMANDS)) {
            if (matchesShortcut(parseShortcut(shortcut), key)) {
                this.command(command);
                return true;
            }
        }
        return false;
    }

    /**
     * A click, a tap or a screen reader's press on an accessible element, by its id: it does
     * what the cells under it are for. With a menu open, a click anywhere else shuts it.
     */
    activate(id: string): void {
        if (this.menuBar?.isActive && !this.menuBar.owns(id)) {
            this.menuBar.leave();
            return;
        }
        this.usable(id)?.activate(id);
    }

    /**
     * A mouse button pressed at a cell, on an accessible element (by its id) or on no element
     * (null). With a menu open, anywhere else shuts it. Returns whether the press goes on
     * (e.g. dragging a window), so the mouse's moves until it's let go are the app's.
     */
    pointerDown(id: string | null, at: Point): boolean {
        this.grab = null;
        if (this.menuBar?.isActive) {
            if (id === null || !this.menuBar.owns(id)) this.menuBar.leave();
            return false;
        }
        const view = id === null ? undefined : this.usable(id);
        if (!view || id === null) return false;
        // (a control takes the focus as it's pressed: its window comes to the front)
        if (view.focusable && !(view instanceof Window)) focusView(view);
        this.grab = view.pointerDown(id, at);
        return this.grab !== null;
    }

    /** The mouse's wheel turned over an element (by its id): lines to scroll, down or up. */
    wheel(id: string | null, lines: number): boolean {
        if (id === null || this.menuBar?.isActive) return false;
        return this.usable(id)?.wheel(lines) ?? false;
    }

    /**
     * A text box's real element was edited in the page (by its id): its text now, and what's
     * selected, in characters (see View.edit).
     */
    edit(id: string, value: string, start: number, end: number): void {
        this.usable(id)?.edit(value, start, end);
    }

    /** The mouse moving, with its button held, to a cell. */
    pointerMove(at: Point): void {
        this.grab?.move(at);
    }

    /** The mouse's button let go, at a cell (or off the screen: null). */
    pointerUp(at: Point | null): void {
        if (at) this.grab?.up?.(at);
        this.grab = null;
    }

    /**
     * The page's focus moved to an accessible element (e.g. by a screen reader): the window
     * it's in comes to the front.
     */
    focusIn(id: string): void {
        if (this.menuBar?.isActive) return;
        const view = this.usable(id);
        if (!view) return;
        if (view.focusable && !view.hasFocus) focusView(view);
        else {
            for (let at: View | null = view; at; at = at.owner) {
                if (at instanceof Window) {
                    if (!at.active) at.select();
                    break;
                }
            }
        }
        view.focusIn(id);
    }

    // ─── For views ──────────────────────────────────────────────────────────

    invalidate(): void {
        this.version++;
        this.snapshot = null;
        for (const listener of [...this.listeners]) listener();
    }

    /** Gives a command: the app's own (BUILT_IN_COMMANDS), or onCommand. */
    command(command: string): void {
        const windows = this.windows;
        switch (command) {
            case "menu":
                this.menuBar?.enter();
                return;
            case "next":
                windows[0]?.select();
                return;
            case "previous": {
                const front = windows.at(-1);
                if (!front || windows.length < 2) return;
                this.desktop.sendToBack(front);
                windows.at(-2)?.select();
                return;
            }
            case "close":
                this.activeWindow?.close();
                return;
        }
        this.onCommand?.(command);
    }

    // ─── For the app's owner ────────────────────────────────────────────────

    get theme(): Theme {
        return this.currentTheme;
    }

    /** Changes its colors. */
    setTheme(theme: Theme): void {
        if (theme === this.currentTheme) return;
        this.currentTheme = theme;
        this.invalidate();
    }

    get platform(): KeyPlatform {
        return this.currentPlatform;
    }

    /** Shows keyboard shortcuts for another platform's keyboard. */
    setPlatform(platform: KeyPlatform): void {
        if (platform === this.currentPlatform) return;
        this.currentPlatform = platform;
        this.invalidate();
    }

    /** The accessible element that has the focus: in the menus, or the front window. */
    private focusId(): string | null {
        const dialog = this.activeDialog;
        if (dialog) return dialog.focusId();
        if (this.menuBar?.isActive) return this.menuBar.focusId();
        const front = this.activeWindow;
        return front?.hasFocus ? front.focusId() : null;
    }

    /** The view an element's for, unless it's behind a dialog, out of use. */
    private usable(id: string): View | undefined {
        const view = this.viewFor(id);
        const dialog = this.activeDialog;
        return view && (!dialog || isInside(view, dialog)) ? view : undefined;
    }

    private viewFor(id: string): View | undefined {
        const own = id.split("-").slice(0, 2).join("-");
        for (const view of viewsUnder(this.root)) if (view.id === own) return view;
        return undefined;
    }
}
