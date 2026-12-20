import type { CellGrid, CellRun } from "../engine/cells/cells.ts";
import { PC_COLORS } from "../engine/cells/cells.ts";
import { fontStack } from "./appearance.ts";
import { fitCells } from "./fit.ts";
import "./cells.css";

/** The PC's own font, whatever the program's, and a character's width in it. */
export const CELL_FONT = "ibm-vga";
const PIXEL_WIDTH = 9;
const PIXEL_HEIGHT = 16;
const ADVANCE = PIXEL_WIDTH / PIXEL_HEIGHT;

export interface CellPainterOptions {
    /**
     * How big cells are: the size of the text around them, or smaller to fit the box's width
     * ("width", the default, for art in a screen's text); or as big as fits in the box both
     * ways, in the middle of it ("box", for a whole screen of cells, such as a window's); or
     * their smallest, for as many as fit to fill the box ("fill": see onFill).
     */
    fit?: "width" | "box" | "fill";
    /**
     * For "box" and "fill": the shortest a cell can be, in CSS pixels; a grid that doesn't fit
     * scrolls
     */
    smallestRow?: number;
    /**
     * For "box" and "fill": a multiple of the size (e.g. a player's text size), which can
     * overflow too
     */
    scale?: number;
    /**
     * For "fill": called with how many cells fit in the box, when that changes (the first time
     * as the painter's made), for the grid to be made that size.
     */
    onFill?: (columns: number, rows: number) => void;
    /**
     * Called with cells' size, in CSS pixels, when it changes (it's --cell-width and
     * --cell-height on `frame` too). The first time is as the painter's made.
     */
    onResize?: (cell: { width: number; height: number }) => void;
}

/**
 * Shows a grid of cells as text in the page: a block for each row, and a span for each run of
 * cells that look the same. Only rows that change are drawn again.
 *
 * Cells are whole screen pixels wide and high, so blocks and box lines meet without gaps (see
 * CellPainterOptions for how big). Cells seen through (CellStyle.through) show what's behind the
 * box, or that darkened: the grid has no background of its own.
 */
export class CellPainter {
    private readonly box: HTMLElement;
    private readonly grid: CellGrid;
    /** Holds the rows */
    private readonly cells = document.createElement("div");
    private readonly rows: HTMLElement[] = [];
    private readonly observer: ResizeObserver;
    private readonly fit: "width" | "box" | "fill";
    private readonly smallestRow: number;
    private scale: number;
    private readonly onResize: CellPainterOptions["onResize"];
    private readonly onFill: CellPainterOptions["onFill"];
    /** How many cells fit, as onFill was last told */
    private filled = { columns: 0, rows: 0 };
    /** A cell's size, in screen pixels, and the scale they're drawn at */
    private screenCell = { width: 0, height: 0, unit: 1 };
    /** The grid's size when it was last laid out */
    private laidOut = { columns: -1, rows: -1 };
    /**
     * What the rows are in, sized to them: anything laid over the cells goes in it, placed by
     * its --cell-width and --cell-height (CSS pixels).
     */
    readonly frame = document.createElement("div");
    private rowHeight = 0;
    /** A cell's width, in CSS pixels */
    private cellWidth = 0;
    private scrambled = new Set<number>();

    constructor(box: HTMLElement, grid: CellGrid, options: CellPainterOptions = {}) {
        this.box = box;
        this.grid = grid;
        this.fit = options.fit ?? "width";
        this.smallestRow = options.smallestRow ?? 0;
        this.scale = options.scale ?? 1;
        this.onResize = options.onResize;
        this.onFill = options.onFill;
        if (this.fit !== "width") box.classList.add("cells-box");
        this.cells.className = "cells";
        this.cells.setAttribute("aria-hidden", "true");
        this.cells.style.fontFamily = fontStack(CELL_FONT);
        this.frame.className = "cells-frame";
        this.frame.append(this.cells);
        box.replaceChildren(this.frame);
        this.observer = new ResizeObserver(this.resize);
        this.observer.observe(box);
        window.addEventListener("resize", this.resize);
        this.resize();
    }

    destroy(): void {
        this.observer.disconnect();
        window.removeEventListener("resize", this.resize);
        this.box.classList.remove("cells-box");
        this.box.replaceChildren();
    }

    /** Makes cells a multiple of their size (see CellPainterOptions.scale). */
    setScale(scale: number): void {
        if (scale === this.scale) return;
        this.scale = scale;
        this.resize();
    }

    /** A cell's size, in CSS pixels (zero until it's been laid out). */
    get cellSize(): { width: number; height: number } {
        return { width: this.cellWidth, height: this.rowHeight };
    }

    /** The cell at a place in the window (e.g. a click's clientX and clientY), if it's on one. */
    cellAt(x: number, y: number): { row: number; column: number } | null {
        const box = this.cells.getBoundingClientRect();
        if (!(this.cellWidth > 0) || !(this.rowHeight > 0)) return null;
        const column = Math.floor((x - box.left) / this.cellWidth);
        const row = Math.floor((y - box.top) / this.rowHeight);
        if (column < 0 || column >= this.grid.columns || row < 0 || row >= this.grid.rows) {
            return null;
        }
        return { row, column };
    }

    /** Draws these rows again, as the grid has them (all of them, once it's another size). */
    draw(changed: Iterable<number>): void {
        while (this.rows.length > this.grid.rows) this.rows.pop()?.remove();
        while (this.rows.length < this.grid.rows) {
            const row = document.createElement("div");
            this.rows.push(row);
            this.cells.append(row);
        }
        for (const row of changed) this.drawRow(row, this.grid.runs(row));
        this.layOut();
    }

    /** Draws the rows in the window with other characters in place of their own. */
    scramble(change: (char: string, column: number) => string): void {
        const top = this.cells.getBoundingClientRect().top;
        const height = this.rows[0]?.getBoundingClientRect().height || 1;
        const first = Math.max(0, Math.floor(-top / height));
        const last = Math.min(this.rows.length, Math.ceil((window.innerHeight - top) / height));
        for (let row = first; row < last; row++) {
            this.scrambled.add(row);
            this.drawRow(row, this.grid.runs(row, change));
        }
    }

    /** Puts scrambled rows back as they are. */
    settle(): void {
        if (this.scrambled.size === 0) return;
        const rows = this.scrambled;
        this.scrambled = new Set();
        this.draw(rows);
    }

    private drawRow(row: number, runs: CellRun[]): void {
        this.rows[row]?.replaceChildren(
            ...runs.map((run) => {
                const span = document.createElement("span");
                const { fg, bg, blink, through } = run;
                span.className = through
                    ? through
                    : `${PC_COLORS[fg]} on-${PC_COLORS[bg]}${blink ? " blink" : ""}${run.underline ? " underline" : ""}`;
                span.textContent = run.text;
                return span;
            }),
        );
    }

    private readonly resize = (): void => {
        const ratio = window.devicePixelRatio || 1;
        // in screen pixels
        let width: number;
        let height: number;
        if (this.fit === "fill") {
            // (the smallest a cell can be: fitted to no room)
            const fit = fitCells({
                columns: 1,
                rows: 1,
                width: 0,
                height: 0,
                ratio,
                pixelWidth: PIXEL_WIDTH,
                pixelHeight: PIXEL_HEIGHT,
                smallest: this.smallestRow,
                scale: this.scale,
            });
            if (!fit) return;
            ({ width, height } = fit);
        } else if (this.fit === "box") {
            const fit = fitCells({
                columns: this.grid.columns,
                rows: Math.max(1, this.grid.rows),
                width: this.box.clientWidth,
                height: this.box.clientHeight,
                ratio,
                pixelWidth: PIXEL_WIDTH,
                pixelHeight: PIXEL_HEIGHT,
                smallest: this.smallestRow,
                scale: this.scale,
            });
            if (!fit) return;
            ({ width, height } = fit);
        } else {
            const text = Number.parseFloat(getComputedStyle(this.box).fontSize);
            const room = this.box.clientWidth / this.grid.columns;
            if (!(room > 0)) return;
            width = Math.max(1, Math.floor(Math.min(text * ADVANCE, room) * ratio + 0.01));
            height = Math.floor(width / ADVANCE + 0.01);
        }
        const size = width / ADVANCE;
        // Browsers round sizes in CSS pixels, which leaves hairlines between cells where a CSS
        // pixel isn't a whole number of screen pixels (many Android phones): there, it's laid
        // out in screen pixels and scaled down to them.
        const scaled = !Number.isInteger(ratio);
        const unit = scaled ? 1 : 1 / ratio;
        const { style } = this.cells;
        style.fontSize = `${size * unit}px`;
        style.lineHeight = `${height * unit}px`;
        style.transform = scaled ? `scale(${1 / ratio})` : "";
        this.screenCell = { width, height, unit };
        this.rowHeight = height / ratio;
        this.cellWidth = width / ratio;
        this.frame.style.setProperty("--cell-width", `${this.cellWidth}px`);
        this.frame.style.setProperty("--cell-height", `${this.rowHeight}px`);
        this.layOut(true);
        this.onResize?.(this.cellSize);
        if (this.fit === "fill") {
            const filled = {
                columns: Math.floor((this.box.clientWidth * ratio) / width),
                rows: Math.floor((this.box.clientHeight * ratio) / height),
            };
            if (filled.columns === this.filled.columns && filled.rows === this.filled.rows) return;
            this.filled = filled;
            this.onFill?.(filled.columns, filled.rows);
        }
    };

    /** Sizes the rows and the frame to the grid (if they aren't, or `again`). */
    private layOut(again = false): void {
        const { columns, rows } = this.grid;
        if (!again && columns === this.laidOut.columns && rows === this.laidOut.rows) return;
        this.laidOut = { columns, rows };
        const { width, unit } = this.screenCell;
        this.cells.style.width = `${width * columns * unit}px`;
        this.frame.style.width = `${this.cellWidth * columns}px`;
        this.frame.style.height = `${this.rowHeight * rows}px`;
    }
}
