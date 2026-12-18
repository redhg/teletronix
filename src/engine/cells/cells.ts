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

/** How a cell is drawn: colors are indexes into PC_COLORS. */
export interface CellStyle {
    fg: number;
    bg: number;
    blink: boolean;
}

export const PLAIN: Readonly<CellStyle> = { fg: 7, bg: 0, blink: false };

/** Neighboring cells that look the same, to draw as one piece of text. */
export interface CellRun extends CellStyle {
    text: string;
}

/** Cells a set number of columns wide, and as many rows as are drawn on. */
export class CellGrid {
    readonly columns: number;
    private readonly lines: { text: string[]; style: CellStyle[] }[] = [];

    constructor(columns: number) {
        this.columns = columns;
    }

    get rows(): number {
        return this.lines.length;
    }

    /** Draws a character (one cell wide), adding rows down to its own. Outside, it's ignored. */
    put(row: number, column: number, char: string, style: CellStyle): void {
        if (row < 0 || column < 0 || column >= this.columns) return;
        this.extend(row + 1);
        const line = this.lines[row];
        if (!line) return;
        line.text[column] = char;
        line.style[column] = style;
    }

    /** Makes it at least this many rows high. */
    extend(rows: number): void {
        while (this.lines.length < rows) {
            this.lines.push({
                text: Array.from({ length: this.columns }, () => " "),
                style: Array.from({ length: this.columns }, () => PLAIN),
            });
        }
    }

    clear(): void {
        this.lines.length = 0;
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
            const style = line.style[column] ?? PLAIN;
            const own = line.text[column] ?? " ";
            const char = change ? change(own, column) : own;
            const last = runs.at(-1);
            // (a space's own color doesn't show)
            const same =
                last &&
                last.bg === style.bg &&
                (char === " " || (last.fg === style.fg && last.blink === style.blink));
            if (same) last.text += char;
            else runs.push({ text: char, fg: style.fg, bg: style.bg, blink: style.blink });
        }
        return runs;
    }

    /** Its text, with no colors. */
    toString(): string {
        return this.lines.map((line) => line.text.join("").trimEnd()).join("\n");
    }
}
