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
