// Sizes text so a set number of characters fits across the window (a screen's "columns").

/** Text is never smaller than this, so it stays readable on a phone (as --font-min). */
const SMALLEST = 16;
/** At least this many lines show at once, so a wide window doesn't make them enormous. */
const LINES = 25;
/** A crisp size (whole multiples of a pixel font's pixels) is worth this much of the width. */
const CRISP_ENOUGH = 0.75;

export interface Fit {
    columns: number;
    /** The window, in CSS pixels */
    width: number;
    height: number;
    /** A character's width, and a pixel font's height (1 for an outline font), from the font */
    advance: number;
    pixelHeight: number;
    /** Screen pixels per CSS pixel */
    ratio: number;
    lineSpacing: number;
    /** A player's own text size, as a multiple */
    textSize?: number;
}

/**
 * The text size that fits, in CSS pixels, with characters (and touching lines) whole screen
 * pixels wide, so blocks and box lines join up without gaps. Null when it would be too small
 * to read: then text keeps its usual size, and wraps.
 */
export function fitColumns(fit: Fit): { fontSize: number; lineHeight: number } | null {
    const { columns, width, height, advance, pixelHeight, ratio, lineSpacing } = fit;
    // (a line's height of padding on each side, as the terminal has)
    const across = width / (columns * advance + 2 * lineSpacing);
    // (fewer lines, rather than fewer columns, in a window as short as a phone's on its side)
    const down = Math.max(SMALLEST, height / ((LINES + 2) * lineSpacing));
    const most = Math.min(across, down) * (fit.textSize ?? 1);

    const step = pixelHeight / ratio;
    const crisp = pixelHeight > 1 ? Math.floor(most / step) * step : 0;
    const snapped = Math.floor(most * advance * ratio) / (advance * ratio);
    const fontSize = crisp >= most * CRISP_ENOUGH ? crisp : snapped;
    if (fontSize < SMALLEST) return null;
    return {
        fontSize,
        // (rounded down, so lines that touch overlap by a hair rather than gap)
        lineHeight: Math.floor(fontSize * lineSpacing * ratio + 0.001) / ratio,
    };
}

export interface CellFit {
    columns: number;
    rows: number;
    /** The room for them, in CSS pixels */
    width: number;
    height: number;
    /** Screen pixels per CSS pixel */
    ratio: number;
    /** The font's character width at its own size, and its pixel height (9 and 16, VGA's) */
    pixelWidth: number;
    pixelHeight: number;
    /**
     * The shortest a cell can be, in CSS pixels, however small the room: then the grid is
     * bigger than the room, and scrolls. Default: no shortest.
     */
    smallest?: number;
    /** A multiple of the size, e.g. a player's own text size (default 1): it can overflow too */
    scale?: number;
}

/**
 * The biggest cell, in whole screen pixels, that fits a grid of them in the room both ways: a
 * whole multiple of the font's own pixels, so it stays crisp, when that fills most of the
 * room. No smaller than `smallest`, and then scaled. Null if there's no room and no smallest.
 */
export function fitCells(fit: CellFit): { width: number; height: number } | null {
    const { columns, rows, ratio, pixelWidth, pixelHeight } = fit;
    const shape = pixelWidth / pixelHeight;
    const across = Math.floor((fit.width * ratio) / columns);
    // (a cell's height follows from its width: the font's own shape)
    const down = Math.floor(((fit.height * ratio) / rows) * shape);
    const most = Math.min(across, down);
    const crisp = Math.floor(most / pixelWidth) * pixelWidth;
    const fitted = crisp >= most * CRISP_ENOUGH ? crisp : most;
    // (as narrow as makes a cell that tall)
    const least = Math.ceil((fit.smallest ?? 0) * ratio * shape - 0.001);
    const base = Math.max(fitted, least);
    const width = Math.floor(base * (fit.scale ?? 1) + 0.001);
    if (width < 1) return null;
    return { width, height: Math.floor(width / shape + 0.01) };
}
