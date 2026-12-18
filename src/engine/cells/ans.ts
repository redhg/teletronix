// .ans files: text-mode art as bytes, in the PC's character set (CP437), with codes between
// them that set colors and move the cursor. Playing one back byte by byte is how it looked
// arriving over a modem.

import { CellGrid, type CellStyle, PLAIN } from "./cells.ts";

/** The PC's character set, by byte. */
const CP437 = Array.from(
    " ☺☻♥♦♣♠•◘○◙♂♀♪♫☼►◄↕‼¶§▬↨↑↓→←∟↔▲▼" +
        Array.from({ length: 95 }, (_, i) => String.fromCharCode(32 + i)).join("") +
        "⌂ÇüéâäàåçêëèïîìÄÅÉæÆôöòûùÿÖÜ¢£¥₧ƒáíóúñÑªº¿⌐¬½¼¡«»░▒▓│┤╡╢╖╕╣║╗╝╜╛┐└┴┬├─┼╞╟╚╔╩╦╠═╬╧╨╤╥╙╘╒╓╫╪┘┌█▄▌▐▀" +
        "αßΓπΣσµτΦΘΩδ∞φε∩≡±≥≤⌠⌡÷≈°∙·√ⁿ²■ ",
);

/** ANSI's colors (red is 1) in the PC's order (red is 4). */
const ANSI_TO_PC = [0, 4, 2, 6, 1, 5, 3, 7];

const ESC = 0x1b;
/** Ends the art: what follows is a description of it (see readAns). */
const EOF = 0x1a;
const TAB = 8;
/** Art longer than this is cut off: a damaged file could ask for any row. */
const MOST_ROWS = 2000;
const SAUCE_LENGTH = 128;

export interface AnsArt {
    /** The art itself, without the description after it */
    bytes: Uint8Array;
    /** How wide it says it is, if it does */
    columns?: number;
    /** Whether its blinking cells are bright backgrounds instead ("iCE colors") */
    brightBackgrounds: boolean;
}

/** Reads a file: its art, and what the description at its end (SAUCE), if any, says of it. */
export function readAns(file: Uint8Array): AnsArt {
    let end = file.length;
    let columns: number | undefined;
    let brightBackgrounds = false;
    const at = file.length - SAUCE_LENGTH;
    if (at >= 0 && String.fromCharCode(...file.subarray(at, at + 5)) === "SAUCE") {
        end = at;
        const sauce = new DataView(file.buffer, file.byteOffset + at, SAUCE_LENGTH);
        // (character art: plain text or ANSI)
        if (sauce.getUint8(94) === 1 && sauce.getUint8(95) <= 1) {
            const width = sauce.getUint16(96, true);
            if (width > 0 && width <= 320) columns = width;
            brightBackgrounds = (sauce.getUint8(105) & 1) === 1;
        }
    }
    const eof = file.subarray(0, end).indexOf(EOF);
    if (eof !== -1) end = eof;
    return {
        bytes: file.subarray(0, end),
        brightBackgrounds,
        ...(columns === undefined ? {} : { columns }),
    };
}

/** Plays art onto a grid, as far as it's told to. */
export class AnsPlayer {
    readonly art: AnsArt;
    readonly grid: CellGrid;
    private at = 0;
    private row = 0;
    private column = 0;
    private saved = { row: 0, column: 0 };
    private color = { fg: 7, bg: 0, bold: false, blink: false, reverse: false };
    private style: CellStyle = PLAIN;

    constructor(art: AnsArt, columns = art.columns ?? 80) {
        this.art = art;
        this.grid = new CellGrid(columns);
    }

    /** Plays on to this many bytes in. Returns the rows that changed. */
    playTo(bytes: number): Set<number> {
        const changed = new Set<number>();
        const data = this.art.bytes;
        const end = Math.min(bytes, data.length);
        while (this.at < end) {
            const byte = data[this.at] ?? 0;
            if (byte === ESC && data[this.at + 1] === 0x5b) {
                const letter = this.codeEnd(this.at + 2);
                // (a code still arriving waits for the rest of it)
                if (letter >= end && end < data.length) break;
                this.code(this.at + 2, letter, changed);
                this.at = letter + 1;
                continue;
            }
            this.at++;
            if (byte === 0x0d) this.column = 0;
            else if (byte === 0x0a) this.row++;
            else if (byte === 0x09) this.column = (Math.floor(this.column / TAB) + 1) * TAB;
            else if (byte !== ESC) {
                if (this.column >= this.grid.columns) {
                    this.column = 0;
                    this.row++;
                }
                if (this.row >= MOST_ROWS) continue;
                this.grid.put(this.row, this.column, CP437[byte] ?? " ", this.style);
                changed.add(this.row);
                this.column++;
            }
        }
        return changed;
    }

    /** Where the code whose parameters start at `from` ends: at the letter that says what it does. */
    private codeEnd(from: number): number {
        const data = this.art.bytes;
        let end = from;
        while (end < data.length && ((data[end] ?? 0) < 0x40 || (data[end] ?? 0) > 0x7e)) end++;
        return end;
    }

    /** Runs a code: its parameters, from `from`, up to its letter, at `end`. */
    private code(from: number, end: number, changed: Set<number>): void {
        const data = this.art.bytes;
        const letter = String.fromCharCode(data[end] ?? 0);
        const numbers = String.fromCharCode(...data.subarray(from, Math.min(end, from + 64)))
            .split(";")
            .map((text) => Number.parseInt(text, 10));
        const number = (index: number, fallback: number) => {
            const value = numbers[index];
            return value === undefined || Number.isNaN(value) ? fallback : value;
        };
        const columns = this.grid.columns;
        const by = Math.max(1, number(0, 1));
        switch (letter) {
            case "m":
                for (let i = 0; i < numbers.length; i++) this.setColor(number(i, 0));
                break;
            case "H":
            case "f":
                this.row = Math.max(0, number(0, 1) - 1);
                this.column = Math.min(columns - 1, Math.max(0, number(1, 1) - 1));
                break;
            case "A":
                this.row = Math.max(0, this.row - by);
                break;
            case "B":
                this.row += by;
                break;
            case "C":
                this.column = Math.min(columns - 1, this.column + by);
                break;
            case "D":
                this.column = Math.max(0, Math.min(columns, this.column) - by);
                break;
            case "s":
                this.saved = { row: this.row, column: this.column };
                break;
            case "u":
                ({ row: this.row, column: this.column } = this.saved);
                break;
            case "J":
                if (number(0, 0) !== 2) break;
                for (let row = 0; row < this.grid.rows; row++) changed.add(row);
                this.grid.clear();
                this.row = 0;
                this.column = 0;
                break;
            case "K":
                if (this.row >= this.grid.rows) break;
                for (let column = this.column; column < columns; column++) {
                    this.grid.put(this.row, column, " ", this.style);
                }
                changed.add(this.row);
                break;
        }
    }

    private setColor(code: number): void {
        const { color } = this;
        if (code === 0) {
            this.color = { fg: 7, bg: 0, bold: false, blink: false, reverse: false };
        } else if (code === 1) color.bold = true;
        else if (code === 5 || code === 6) color.blink = true;
        else if (code === 7) color.reverse = true;
        else if (code === 22) color.bold = false;
        else if (code === 25) color.blink = false;
        else if (code === 27) color.reverse = false;
        else if (code >= 30 && code <= 37) color.fg = ANSI_TO_PC[code - 30] ?? 7;
        else if (code === 39) color.fg = 7;
        else if (code >= 40 && code <= 47) color.bg = ANSI_TO_PC[code - 40] ?? 0;
        else if (code === 49) color.bg = 0;
        else if (code >= 90 && code <= 97) color.fg = (ANSI_TO_PC[code - 90] ?? 7) + 8;
        else if (code >= 100 && code <= 107) color.bg = (ANSI_TO_PC[code - 100] ?? 0) + 8;

        const { bold, blink, reverse } = this.color;
        const fg = reverse ? this.color.bg : this.color.fg;
        const bg = reverse ? this.color.fg : this.color.bg;
        const bright = this.art.brightBackgrounds;
        this.style = {
            fg: bold ? fg | 8 : fg,
            bg: blink && bright ? bg | 8 : bg,
            blink: blink && !bright,
        };
    }
}
