import type { CellGrid, CellRun } from "../engine/cells/cells.ts";
import { PC_COLORS } from "../engine/cells/cells.ts";
import { fontStack } from "./appearance.ts";
import "./cells.css";

/** The PC's own font, whatever the program's, and a character's width in it. */
export const CELL_FONT = "ibm-vga";
const ADVANCE = 9 / 16;

/**
 * Shows a grid of cells as text in the page: a block for each row, and a span for each run of
 * cells that look the same. Only rows that change are drawn again.
 *
 * Cells are whole screen pixels wide and high, so blocks and box lines meet without gaps. They're
 * the size of the text around them, or smaller if they wouldn't fit.
 */
export class CellPainter {
    private readonly box: HTMLElement;
    private readonly grid: CellGrid;
    /** Holds the rows */
    private readonly cells = document.createElement("div");
    private readonly rows: HTMLElement[] = [];
    private readonly observer: ResizeObserver;
    private rowHeight = 0;
    private scrambled = new Set<number>();

    constructor(box: HTMLElement, grid: CellGrid) {
        this.box = box;
        this.grid = grid;
        this.cells.className = "cells";
        this.cells.setAttribute("aria-hidden", "true");
        this.cells.style.fontFamily = fontStack(CELL_FONT);
        const frame = document.createElement("div");
        frame.className = "cells-frame";
        frame.append(this.cells);
        box.replaceChildren(frame);
        this.observer = new ResizeObserver(this.resize);
        this.observer.observe(box);
        window.addEventListener("resize", this.resize);
        this.resize();
    }

    destroy(): void {
        this.observer.disconnect();
        window.removeEventListener("resize", this.resize);
        this.box.replaceChildren();
    }

    /** Draws these rows again, as the grid has them. */
    draw(changed: Iterable<number>): void {
        while (this.rows.length > this.grid.rows) this.rows.pop()?.remove();
        while (this.rows.length < this.grid.rows) {
            const row = document.createElement("div");
            this.rows.push(row);
            this.cells.append(row);
        }
        for (const row of changed) this.drawRow(row, this.grid.runs(row));
        this.fitHeight();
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
                const { fg, bg, blink } = run;
                span.className = `${PC_COLORS[fg]}${bg ? ` on-${PC_COLORS[bg]}` : ""}${blink ? " blink" : ""}`;
                span.textContent = run.text;
                return span;
            }),
        );
    }

    private readonly resize = (): void => {
        const ratio = window.devicePixelRatio || 1;
        const text = Number.parseFloat(getComputedStyle(this.box).fontSize);
        const room = this.box.clientWidth / this.grid.columns;
        if (!(room > 0)) return;
        // in screen pixels
        const width = Math.max(1, Math.floor(Math.min(text * ADVANCE, room) * ratio + 0.01));
        const size = width / ADVANCE;
        const height = Math.floor(size + 0.01);
        // Browsers round sizes in CSS pixels, which leaves hairlines between cells where a CSS
        // pixel isn't a whole number of screen pixels (many Android phones): there, it's laid
        // out in screen pixels and scaled down to them.
        const scaled = !Number.isInteger(ratio);
        const unit = scaled ? 1 : 1 / ratio;
        const { style } = this.cells;
        style.fontSize = `${size * unit}px`;
        style.lineHeight = `${height * unit}px`;
        style.width = `${width * this.grid.columns * unit}px`;
        style.transform = scaled ? `scale(${1 / ratio})` : "";
        this.rowHeight = height / ratio;
        const frame = this.cells.parentElement;
        if (frame) frame.style.width = `${(width * this.grid.columns) / ratio}px`;
        this.fitHeight();
    };

    private fitHeight(): void {
        const frame = this.cells.parentElement;
        if (frame) frame.style.height = `${this.rowHeight * this.grid.rows}px`;
    }
}
