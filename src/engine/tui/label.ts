import type { AccessNode } from "./access.ts";
import type { Rect } from "./geometry.ts";
import type { Surface } from "./surface.ts";
import { labelHotkey, labelWidth, plainLabel, wrapText } from "./text.ts";
import { focusView, View } from "./view.ts";
import { paletteOf } from "./window.ts";

export interface LabelOptions {
    x: number;
    y: number;
    /** Its text, its hotkey marked: "~N~ame" */
    text: string;
    /** The control it names: Alt and its hotkey gives that the focus */
    for: View;
}

/**
 * A control's name, beside it, as an HTML label is: it names the control for assistive
 * technology (aria-labelledby), and its hotkey goes to it.
 */
export class Label extends View {
    readonly text: string;
    readonly control: View;

    constructor(options: LabelOptions) {
        super({ x: options.x, y: options.y, width: labelWidth(options.text), height: 1 });
        this.text = options.text;
        this.control = options.for;
        this.control.labelledBy = this.id;
    }

    override draw(surface: Surface): void {
        const palette = paletteOf(this);
        // (a hotkey's underlined, whatever its color)
        const hotkey = { ...surface.style(palette.hotkey), underline: true };
        surface.label(0, 0, this.text, surface.style(palette.interior), hotkey);
    }

    override hotkey(): string | undefined {
        return labelHotkey(this.text);
    }

    override pressHotkey(): void {
        if (this.control.focusable) focusView(this.control);
    }

    override access(): AccessNode {
        return {
            id: this.id,
            role: "generic",
            text: plainLabel(this.text),
            rect: this.screenBounds(),
        };
    }
}

export interface StaticTextOptions {
    bounds: Rect;
    text: string;
}

/** Text that's there to be read, broken into lines to fit (as Turbo Vision's TStaticText). */
export class StaticText extends View {
    private value: string;

    constructor(options: StaticTextOptions) {
        super(options.bounds);
        this.value = options.text;
    }

    get text(): string {
        return this.value;
    }

    set text(text: string) {
        if (text === this.value) return;
        this.value = text;
        this.invalidate();
    }

    override draw(surface: Surface): void {
        const style = surface.style(paletteOf(this).interior);
        for (const [y, line] of wrapText(this.value, this.bounds.width).entries()) {
            surface.text(0, y, line, style);
        }
    }

    override access(): AccessNode {
        return { id: this.id, role: "generic", text: this.value, rect: this.screenBounds() };
    }
}
