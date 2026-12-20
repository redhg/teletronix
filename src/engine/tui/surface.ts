import { type CellGrid, type CellStyle, SHADE } from "../cells/cells.ts";
import { intersect, type Rect } from "./geometry.ts";
import { labelPieces } from "./text.ts";
import { cellStyle, type Theme, type ThemeRole } from "./theme.ts";

/**
 * Where a view draws: a part of the screen's grid, in the view's own coordinates (0, 0 is its
 * top left). Anything outside its part is left out, so a view can't draw over another.
 */
export class Surface {
    readonly theme: Theme;
    private readonly grid: CellGrid;
    /** Where the view's 0, 0 is on the screen */
    private readonly origin: { x: number; y: number };
    /** The part of the screen it may draw on, in screen coordinates */
    private readonly clip: Rect | null;

    constructor(grid: CellGrid, theme: Theme, origin = { x: 0, y: 0 }, clip?: Rect | null) {
        this.grid = grid;
        this.theme = theme;
        this.origin = origin;
        this.clip =
            clip === undefined ? { x: 0, y: 0, width: grid.columns, height: grid.rows } : clip;
    }

    /** A surface for a part of this one (e.g. a child view's bounds, in this one's coordinates). */
    within(bounds: Rect): Surface {
        const origin = { x: this.origin.x + bounds.x, y: this.origin.y + bounds.y };
        const area = { ...bounds, x: origin.x, y: origin.y };
        return new Surface(this.grid, this.theme, origin, this.clip && intersect(this.clip, area));
    }

    /** A theme's look for a role, as cells have it. */
    style(role: ThemeRole): Readonly<CellStyle> {
        return cellStyle(this.theme, role);
    }

    put(x: number, y: number, char: string, style: Readonly<CellStyle>): void {
        const column = this.origin.x + x;
        const row = this.origin.y + y;
        const clip = this.clip;
        if (!clip || column < clip.x || row < clip.y) return;
        if (column >= clip.x + clip.width || row >= clip.y + clip.height) return;
        this.grid.put(row, column, char, style);
    }

    /** Fills a rectangle with a character. */
    fill(rect: Rect, char: string, style: Readonly<CellStyle>): void {
        for (let y = rect.y; y < rect.y + rect.height; y++) {
            for (let x = rect.x; x < rect.x + rect.width; x++) this.put(x, y, char, style);
        }
    }

    /** Writes text along a row. Returns how many cells it took. */
    text(x: number, y: number, text: string, style: Readonly<CellStyle>): number {
        const chars = Array.from(text);
        for (const [i, char] of chars.entries()) this.put(x + i, y, char, style);
        return chars.length;
    }

    /** Writes a label ("~F~ile"), its hotkey in one look and the rest in another. */
    label(
        x: number,
        y: number,
        label: string,
        style: Readonly<CellStyle>,
        hotkey: Readonly<CellStyle>,
    ): number {
        let at = x;
        for (const piece of labelPieces(label)) {
            at += this.text(at, y, piece.text, piece.hotkey ? hotkey : style);
        }
        return at - x;
    }

    /**
     * Casts a shadow on a rectangle: the cells there keep their characters, in the theme's
     * shadow colors; where the grid is seen through, what's behind it is darkened instead.
     */
    shadow(rect: Rect): void {
        const shadow = this.style("shadow");
        for (let y = rect.y; y < rect.y + rect.height; y++) {
            for (let x = rect.x; x < rect.x + rect.width; x++) {
                const cell = this.grid.get(this.origin.y + y, this.origin.x + x);
                if (!cell) continue;
                if (cell.style.through) this.put(x, y, " ", SHADE);
                else this.put(x, y, cell.char, shadow);
            }
        }
    }
}
