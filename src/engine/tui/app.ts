import { CellGrid } from "../cells/cells.ts";
import type { AccessNode } from "./access.ts";
import { Desktop } from "./desktop.ts";
import type { KeyPlatform, TuiKey } from "./keys.ts";
import { type StatusItem, StatusLine } from "./status-line.ts";
import { Surface } from "./surface.ts";
import { type Theme, TURBO_VISION } from "./theme.ts";
import { Group, type View, type ViewHost, viewsUnder } from "./view.ts";

export interface TuiAppOptions {
    /** What the app is called, for assistive technology (its region's name) */
    label: string;
    /** The screen's size in cells (default: 80 by 25) */
    columns?: number;
    rows?: number;
    /** Its colors (default: TURBO_VISION) */
    theme?: Theme;
    /** The status line's items, along the bottom row; none, no status line */
    status?: readonly StatusItem[];
    /**
     * Which keyboard shortcuts are shown for: "mac" (Opt+X) or "pc" (Alt+X). Left out, the host
     * finds out from the browser (see TuiScreen).
     */
    platform?: KeyPlatform;
    /** Gets every command nothing else took: a status line item's, a menu's, a button's */
    onCommand?: (command: string) => void;
}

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
 * A text-mode app, as Turbo Vision drew them: a desktop with windows on it, and a status line
 * along the bottom. Framework-free: a host (src/ui/tui/) shows its grid and its accessible
 * elements, and passes it keys and clicks.
 */
export class TuiApp implements ViewHost {
    readonly label: string;
    readonly columns: number;
    readonly rows: number;
    /** What's on the screen, once paint() has brought it up to date */
    readonly grid: CellGrid;
    readonly desktop: Desktop;
    readonly statusLine: StatusLine | null;

    private currentTheme: Theme;
    private currentPlatform: KeyPlatform;
    /** Whether the app's owner chose the platform, rather than the host */
    readonly platformChosen: boolean;
    private readonly onCommand: ((command: string) => void) | undefined;
    private readonly root: Group;
    /** Where each frame is drawn from scratch, before it's copied to the grid */
    private readonly back: CellGrid;
    private readonly listeners = new Set<() => void>();
    private version = 0;
    private snapshot: TuiSnapshot | null = null;

    constructor(options: TuiAppOptions) {
        this.label = options.label;
        this.columns = options.columns ?? 80;
        this.rows = options.rows ?? 25;
        this.currentTheme = options.theme ?? TURBO_VISION;
        this.currentPlatform = options.platform ?? "pc";
        this.platformChosen = options.platform !== undefined;
        this.onCommand = options.onCommand;
        this.grid = new CellGrid(this.columns, this.rows);
        this.back = new CellGrid(this.columns, this.rows);

        this.root = new Group({ x: 0, y: 0, width: this.columns, height: this.rows });
        this.root.viewHost = this;
        const status = options.status ?? [];
        const statusRows = status.length > 0 ? 1 : 0;
        this.desktop = new Desktop({
            x: 0,
            y: 0,
            width: this.columns,
            height: this.rows - statusRows,
        });
        this.root.insert(this.desktop);
        this.statusLine =
            status.length > 0
                ? new StatusLine({ x: 0, y: this.rows - 1, width: this.columns, height: 1 }, status)
                : null;
        if (this.statusLine) this.root.insert(this.statusLine);
    }

    // ─── For the host ───────────────────────────────────────────────────────

    /** Calls the listener whenever the app changes (e.g. for useSyncExternalStore). */
    subscribe = (listener: () => void): (() => void) => {
        this.listeners.add(listener);
        return () => this.listeners.delete(listener);
    };

    getSnapshot = (): TuiSnapshot => {
        if (!this.snapshot) {
            this.snapshot = {
                version: this.version,
                tree: {
                    id: "tui-app",
                    role: "none",
                    children: this.root.children
                        .map((child) => child.access())
                        .filter((node): node is AccessNode => node !== null),
                },
                focus: null,
            };
        }
        return this.snapshot;
    };

    /** Draws the screen as it is now. Returns the rows of `grid` that changed. */
    paint(): number[] {
        this.back.clear();
        this.root.draw(new Surface(this.back, this.currentTheme));
        return this.grid.copy(this.back);
    }

    /** Takes a key press: the focused view's first, then the status line's. */
    key(key: TuiKey): boolean {
        if (this.root.focused?.handleKey(key)) return true;
        return this.statusLine?.handleKey(key) ?? false;
    }

    /**
     * A click, a tap or a screen reader's press on an accessible element, by its id: it does
     * what the cells under it are for. (A part's id is its view's, a dash, and more.)
     */
    activate(id: string): void {
        this.viewFor(id)?.activate(id);
    }

    // ─── For views ──────────────────────────────────────────────────────────

    invalidate(): void {
        this.version++;
        this.snapshot = null;
        for (const listener of [...this.listeners]) listener();
    }

    /** Gives a command, as a status line item or a button does: to onCommand. */
    command(command: string): void {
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

    private viewFor(id: string): View | undefined {
        const own = id.split("-").slice(0, 2).join("-");
        for (const view of viewsUnder(this.root)) if (view.id === own) return view;
        return undefined;
    }
}
