import type { AccessNode } from "./access.ts";
import { Button } from "./button.ts";
import { matchesShortcut, parseShortcut, type TuiKey } from "./keys.ts";
import { type View, viewsUnder } from "./view.ts";
import { Window, type WindowPalette } from "./window.ts";

export interface DialogOptions {
    title: string;
    /** Its size, frame and all */
    width: number;
    height: number;
    /** Where it goes on the desktop (default: in the middle) */
    x?: number;
    y?: number;
    /** What's in it, placed inside its frame (0, 0 is the first cell inside it) */
    content?: View[];
    /**
     * Gets its buttons' commands first: return true to keep it open (e.g. to say what's wrong
     * with what was typed); otherwise the command ends it.
     */
    onCommand?: (command: string) => boolean | undefined;
}

/** The command a dialog ends with when it's cancelled: Esc, its close box, Alt+F3 */
export const CANCEL = "cancel";

const DIALOG_PALETTE: WindowPalette = {
    frame: "dialogFrame",
    frameActive: "dialogFrameActive",
    icon: "dialogIcon",
    interior: "dialogInterior",
    hotkey: "dialogHotkey",
};

/**
 * A modal dialog, as Turbo Vision's TDialog: a gray window, over everything else on the desktop,
 * which has the keys until it ends (TuiApp.showDialog). Tab and Shift+Tab go from control to
 * control inside it, round and round; Enter presses its default button; Esc, its close box or
 * Alt+F3 cancel it; Alt and a hotkey (or a hotkey alone, on a button) presses that button or
 * goes to that label's control. A button's command ends it, unless onCommand keeps it open.
 *
 * For assistive technology it's a dialog (aria-modal), named by its title, with everything
 * else made inert while it's open: WAI-ARIA's dialog pattern.
 */
export class Dialog extends Window {
    /** Where it goes, if it's been told (else, in the middle) */
    readonly placed: boolean;
    private readonly onCommand: DialogOptions["onCommand"];
    /** Called once, when it ends (see TuiApp.showDialog) */
    private ending: ((command: string) => void) | null = null;

    constructor(options: DialogOptions) {
        super({
            title: options.title,
            bounds: {
                x: options.x ?? 0,
                y: options.y ?? 0,
                width: options.width,
                height: options.height,
            },
            content: options.content,
        });
        this.placed = options.x !== undefined && options.y !== undefined;
        this.onCommand = options.onCommand;
    }

    override get palette(): WindowPalette {
        return DIALOG_PALETTE;
    }

    /** Ends it, with a command (its buttons' do this): it closes, and showDialog gives it. */
    end(command: string): void {
        const ending = this.ending;
        this.ending = null;
        ending?.(command);
    }

    /** For TuiApp.showDialog: what to do when it ends. */
    onEnd(ending: (command: string) => void): void {
        this.ending = ending;
    }

    override close(): void {
        this.end(CANCEL);
    }

    override takeCommand(command: string): boolean {
        if (!this.onCommand?.(command)) this.end(command);
        return true;
    }

    override handleKey(key: TuiKey): boolean {
        if (super.handleKey(key)) return true;
        const plain = !key.alt && !key.ctrl && !key.meta;
        if (plain && key.key === "Escape") {
            this.end(CANCEL);
            return true;
        }
        if (matchesShortcut(parseShortcut("Alt+F3"), key)) {
            this.end(CANCEL);
            return true;
        }
        if (plain && key.key === "Enter") {
            const button = this.defaultButton();
            if (button) button.press();
            return button !== null;
        }
        // a hotkey: with Alt (by the key's place, as a Mac's Option types a symbol), or alone
        // while a button has the focus (it takes no letters)
        const letter = /^Key([A-Z])$/.exec(key.code ?? "")?.[1]?.toLowerCase();
        const alone = plain && !key.shift && this.focusedView() instanceof Button;
        const typed = alone ? key.key.toLowerCase() : key.alt && !key.ctrl ? letter : undefined;
        if (typed) {
            const view = this.controls().find((control) => control.hotkey() === typed);
            if (view) {
                view.pressHotkey();
                return true;
            }
        }
        return false;
    }

    override access(): AccessNode {
        const node = super.access();
        return {
            ...node,
            role: "dialog",
            // (the focus is on a control inside it; on it, only if it has none)
            focusable: !this.controls().some((control) => control.focusable),
        };
    }

    private controls(): View[] {
        return [...viewsUnder(this.interior)].filter((view) => view !== this.interior);
    }

    /** The button Enter presses (a button with the focus presses itself, first). */
    private defaultButton(): Button | null {
        return (
            this.controls().find(
                (view): view is Button =>
                    view instanceof Button && view.isDefault && !view.disabled,
            ) ?? null
        );
    }

    private focusedView(): View | null {
        return this.interior.focused;
    }
}
