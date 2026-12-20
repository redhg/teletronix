import type { AccessNode } from "./access.ts";
import { ariaShortcut, parseShortcut, type TuiKey } from "./keys.ts";
import type { Surface } from "./surface.ts";
import { labelHotkey, labelWidth, plainLabel } from "./text.ts";
import type { ThemeRole } from "./theme.ts";
import { View } from "./view.ts";

export interface ButtonOptions {
    /** Where it goes, in what it's in (it's two rows high: itself, and its shadow) */
    x: number;
    y: number;
    /** Its width, shadow and all (default: its text's, with room around it) */
    width?: number;
    /** Its text, its hotkey marked "~O~K" */
    text: string;
    /** What it gives when it's pressed: in a dialog, it ends it, unless the dialog takes it */
    command: string;
    /** Whether it's the dialog's default: Enter presses it, wherever the focus is */
    default?: boolean;
    disabled?: boolean;
}

/**
 * A button, as Turbo Vision drew them: its text on green, with a shadow, picked out when it has
 * the focus. Space or Enter presses it, or a click, or Alt and its hotkey in a dialog.
 */
export class Button extends View {
    readonly text: string;
    readonly command: string;
    readonly isDefault: boolean;
    private isDisabled: boolean;

    constructor(options: ButtonOptions) {
        const width = options.width ?? labelWidth(options.text) + 5;
        super({ x: options.x, y: options.y, width, height: 2 });
        this.text = options.text;
        this.command = options.command;
        this.isDefault = options.default ?? false;
        this.isDisabled = options.disabled ?? false;
        this.focusable = !this.isDisabled;
    }

    get disabled(): boolean {
        return this.isDisabled;
    }

    set disabled(disabled: boolean) {
        if (disabled === this.isDisabled) return;
        this.isDisabled = disabled;
        this.focusable = !disabled;
        this.invalidate();
    }

    /** Presses it: its command, if it's not disabled. */
    press(): void {
        if (!this.isDisabled) this.giveCommand(this.command);
    }

    override draw(surface: Surface): void {
        const { width } = this.bounds;
        const face = width - 1;
        const [role, hotkey]: [ThemeRole, ThemeRole] = this.isDisabled
            ? ["buttonDisabled", "buttonDisabled"]
            : this.hasFocus
              ? ["buttonSelected", "buttonSelectedHotkey"]
              : this.isDefault
                ? ["buttonDefault", "buttonDefaultHotkey"]
                : ["button", "buttonHotkey"];
        const style = surface.style(role);
        surface.fill({ x: 0, y: 0, width: face, height: 1 }, " ", style);
        const x = Math.max(0, Math.floor((face - labelWidth(this.text)) / 2));
        surface.label(x, 0, this.text, style, surface.style(hotkey));
        // its shadow: half a cell, to the right and below
        const shadow = surface.style("buttonShadow");
        surface.put(face, 0, "▄", shadow);
        for (let i = 1; i < width; i++) surface.put(i, 1, "▀", shadow);
    }

    override handleKey(key: TuiKey): boolean {
        if (key.alt || key.ctrl || key.meta) return false;
        if (key.key === " " || key.key === "Enter") {
            this.press();
            return true;
        }
        return false;
    }

    override activate(id: string): void {
        if (id === this.id) this.press();
    }

    override hotkey(): string | undefined {
        return this.isDisabled ? undefined : labelHotkey(this.text);
    }

    override pressHotkey(): void {
        this.press();
    }

    override access(): AccessNode {
        const { x, y, width } = this.screenBounds();
        const hotkey = labelHotkey(this.text);
        return {
            id: this.id,
            role: "button",
            name: plainLabel(this.text),
            rect: { x, y, width: width - 1, height: 1 },
            focusable: !this.isDisabled,
            focusDrawn: true,
            target: true,
            disabled: this.isDisabled || undefined,
            keyshortcuts: hotkey
                ? ariaShortcut(parseShortcut(`Alt+${hotkey.toUpperCase()}`))
                : undefined,
        };
    }
}
