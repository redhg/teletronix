// Labels with a hotkey letter, as Turbo Vision wrote them: "~F~ile" is File, with F picked out
// (and Alt+F, in a menu bar).

export interface LabelPiece {
    text: string;
    hotkey: boolean;
}

/** A label's pieces: the hotkey's, and the rest. */
export function labelPieces(label: string): LabelPiece[] {
    return label
        .split("~")
        .map((text, index) => ({ text, hotkey: index % 2 === 1 }))
        .filter((piece) => piece.text !== "");
}

/** A label as it reads, without its marks. */
export function plainLabel(label: string): string {
    return label.replaceAll("~", "");
}

/** A label's hotkey letter, lower case, if it has one. */
export function labelHotkey(label: string): string | undefined {
    return labelPieces(label)
        .find((piece) => piece.hotkey)
        ?.text.charAt(0)
        .toLowerCase();
}

/** How many cells a label takes. */
export function labelWidth(label: string): number {
    return Array.from(plainLabel(label)).length;
}

/**
 * Text broken into lines no wider than `width` cells: at its own line breaks, and between words
 * (a word that's too long is broken where it has to be).
 */
export function wrapText(text: string, width: number): string[] {
    const most = Math.max(1, width);
    const lines: string[] = [];
    for (const paragraph of text.split("\n")) {
        let line: string[] = [];
        for (const word of paragraph.split(" ")) {
            let chars = Array.from(word);
            const room = line.length === 0 ? most : most - line.length - 1;
            if (chars.length <= room) {
                line = line.length === 0 ? chars : [...line, " ", ...chars];
                continue;
            }
            if (line.length > 0) lines.push(line.join(""));
            while (chars.length > most) {
                lines.push(chars.slice(0, most).join(""));
                chars = chars.slice(most);
            }
            line = chars;
        }
        lines.push(line.join(""));
    }
    return lines;
}
