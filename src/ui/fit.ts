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
