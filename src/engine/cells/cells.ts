// A grid of character cells with a PC's 16 colors, as its text screen had: what .ans art is
// painted on, and anything else that wants to draw in cells (windows, banners).

/** The PC's colors, in its own order, by the names inline markup uses ([yellow], [on-blue]). */
export const PC_COLORS = [
    "black",
    "blue",
    "green",
    "cyan",
    "red",
    "magenta",
    "brown",
    "gray",
    "dark-gray",
    "light-blue",
    "light-green",
    "light-cyan",
    "light-red",
    "light-magenta",
    "yellow",
    "white",
] as const;

/** The PC's colors as they look, in the same order (as src/styles/pc-colors.css has them). */
export const PC_RGB: readonly (readonly [number, number, number])[] = [
    [0x00, 0x00, 0x00],
    [0x00, 0x00, 0xaa],
    [0x00, 0xaa, 0x00],
    [0x00, 0xaa, 0xaa],
    [0xaa, 0x00, 0x00],
    [0xaa, 0x00, 0xaa],
    [0xaa, 0x55, 0x00],
    [0xaa, 0xaa, 0xaa],
    [0x55, 0x55, 0x55],
    [0x55, 0x55, 0xff],
    [0x55, 0xff, 0x55],
    [0x55, 0xff, 0xff],
    [0xff, 0x55, 0x55],
    [0xff, 0x55, 0xff],
    [0xff, 0xff, 0x55],
    [0xff, 0xff, 0xff],
];

/**
 * How much two of the PC's colors differ in brightness, as WCAG measures it: from 1 (the same)
 * to 21 (black and white). Text needs 4.5, and other things that must be seen 3.
 */
export function contrast(a: number, b: number): number {
    const [high, low] = [luminance(a), luminance(b)].sort((x, y) => y - x);
    return ((high ?? 0) + 0.05) / ((low ?? 0) + 0.05);
}

/** A color's relative luminance, as WCAG defines it. */
function luminance(color: number): number {
    const [r = 0, g = 0, b = 0] = (PC_RGB[color] ?? [0, 0, 0]).map((channel) => {
        const c = channel / 255;
        return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/**
 * What shows through a cell instead of its own character and colors: whatever is behind the
 * grid ("clear"), or that, darkened ("shade", a shadow cast on it). Only for a grid drawn over
 * something else, such as a window over a running program.
 */
export type CellThrough = "clear" | "shade";

/** How a cell is drawn: colors are indexes into PC_COLORS. */
export interface CellStyle {
    fg: number;
    bg: number;
    blink: boolean;
    /** A line under the character, e.g. under a menu's hotkey letter */
    underline?: boolean;
    /** Left out for a cell that's drawn as itself */
    through?: CellThrough;
}

export const PLAIN: Readonly<CellStyle> = { fg: 7, bg: 0, blink: false };
/** A cell that shows what's behind the grid. */
export const CLEAR: Readonly<CellStyle> = { fg: 7, bg: 0, blink: false, through: "clear" };
/** A cell that shows what's behind the grid, darkened. */
export const SHADE: Readonly<CellStyle> = { fg: 7, bg: 0, blink: false, through: "shade" };

/** Neighboring cells that look the same, to draw as one piece of text. */
export interface CellRun extends CellStyle {
    text: string;
}

/** A cell's character and how it's drawn. */
export interface Cell {
    char: string;
    style: Readonly<CellStyle>;
}

const sameStyle = (a: Readonly<CellStyle>, b: Readonly<CellStyle>) =>
    a === b ||
    (a.fg === b.fg &&
        a.bg === b.bg &&
        a.blink === b.blink &&
        a.through === b.through &&
        Boolean(a.underline) === Boolean(b.underline));

/**
 * Cells a set number of columns wide, and either as many rows as are drawn on, or a set
 * number of rows (a screen's 25), with anything drawn below them left out.
 */
export class CellGrid {
    private width: number;
    /** The set number of rows, if it has one */
    private fixedRows: number | undefined;
    private readonly lines: { text: string[]; style: Readonly<CellStyle>[] }[] = [];
    /** What a new row is filled with */
    private readonly blank: Readonly<CellStyle>;

    constructor(columns: number, rows?: number, blank: Readonly<CellStyle> = PLAIN) {
        this.width = columns;
        this.fixedRows = rows;
        this.blank = blank;
        if (rows !== undefined) this.extend(rows);
    }

    get columns(): number {
        return this.width;
    }

    /**
     * Makes it another size: as many columns, and a set number of rows (or, left out, the set
     * number it has, if any). It's emptied.
     */
    resize(columns: number, rows: number | undefined = this.fixedRows): void {
        this.width = columns;
        this.fixedRows = rows;
        this.lines.length = 0;
        this.clear();
    }

    get rows(): number {
        return this.lines.length;
    }

    /** Draws a character (one cell wide), adding rows down to its own. Outside, it's ignored. */
    put(row: number, column: number, char: string, style: Readonly<CellStyle>): void {
        if (row < 0 || column < 0 || column >= this.columns) return;
        this.extend(row + 1);
        const line = this.lines[row];
        if (!line) return;
        line.text[column] = char;
        line.style[column] = style;
    }

    /** The cell at a place, or undefined outside the grid. */
    get(row: number, column: number): Cell | undefined {
        const line = this.lines[row];
        if (!line || column < 0 || column >= this.columns) return undefined;
        return { char: line.text[column] ?? " ", style: line.style[column] ?? this.blank };
    }

    /** Makes it at least this many rows high (but no higher than its set number of rows). */
    extend(rows: number): void {
        const most = Math.min(rows, this.fixedRows ?? rows);
        while (this.lines.length < most) {
            this.lines.push({
                text: Array.from({ length: this.columns }, () => " "),
                style: Array.from({ length: this.columns }, () => this.blank),
            });
        }
    }

    /** Empties it: no rows, or with a set number, every cell blank. */
    clear(): void {
        this.lines.length = 0;
        if (this.fixedRows !== undefined) this.extend(this.fixedRows);
    }

    /**
     * Makes it the same as another grid of the same width, cell for cell, e.g. one a frame was
     * drawn on from scratch. Returns the rows that changed, to draw again.
     */
    copy(from: CellGrid): number[] {
        if (from.columns !== this.columns) throw new Error("Grids of different widths");
        const changed: number[] = [];
        const rows = Math.max(this.rows, from.rows);
        if (this.fixedRows === undefined) this.lines.length = Math.min(this.rows, from.rows);
        for (let row = 0; row < rows; row++) {
            const source = from.lines[row];
            if (!source) {
                if (row < this.rows) {
                    if (this.blankRow(row)) changed.push(row);
                } else if (this.fixedRows === undefined) changed.push(row);
                continue;
            }
            // (a row it didn't have is new, so drawn, even if it's blank)
            const added = row >= this.rows;
            if (added) {
                if (this.fixedRows !== undefined) continue;
                this.extend(row + 1);
            }
            const line = this.lines[row];
            if (!line) continue;
            let differs = added;
            for (let column = 0; column < this.columns; column++) {
                const char = source.text[column] ?? " ";
                const style = source.style[column] ?? from.blank;
                if (
                    line.text[column] === char &&
                    sameStyle(line.style[column] ?? this.blank, style)
                )
                    continue;
                line.text[column] = char;
                line.style[column] = style;
                differs = true;
            }
            if (differs) changed.push(row);
        }
        return changed;
    }

    /** Blanks a row. Returns whether that changed it. */
    private blankRow(row: number): boolean {
        const line = this.lines[row];
        if (!line) return false;
        let differs = false;
        for (let column = 0; column < this.columns; column++) {
            if (
                line.text[column] === " " &&
                sameStyle(line.style[column] ?? this.blank, this.blank)
            )
                continue;
            line.text[column] = " ";
            line.style[column] = this.blank;
            differs = true;
        }
        return differs;
    }

    /**
     * A row as runs of cells that look the same, as few as possible. `change` can stand
     * another character in for a cell's, e.g. to scramble it.
     */
    runs(row: number, change?: (char: string, column: number) => string): CellRun[] {
        const line = this.lines[row];
        if (!line) return [];
        const runs: CellRun[] = [];
        for (let column = 0; column < this.columns; column++) {
            const style = line.style[column] ?? this.blank;
            const { through } = style;
            const own = line.text[column] ?? " ";
            // (what shows through a cell is behind it, not its character)
            const char = through ? " " : change ? change(own, column) : own;
            const last = runs.at(-1);
            // (a space's own color doesn't show, nor anything of a cell that's seen through)
            const same =
                last &&
                last.through === through &&
                (through !== undefined ||
                    (last.bg === style.bg &&
                        Boolean(last.underline) === Boolean(style.underline) &&
                        (char === " " || (last.fg === style.fg && last.blink === style.blink))));
            if (same) last.text += char;
            else {
                runs.push({
                    text: char,
                    fg: style.fg,
                    bg: style.bg,
                    blink: style.blink,
                    ...(style.underline && !through ? { underline: true } : {}),
                    ...(through ? { through } : {}),
                });
            }
        }
        return runs;
    }

    /** Its text, with no colors. */
    toString(): string {
        return this.lines.map((line) => line.text.join("").trimEnd()).join("\n");
    }
}
