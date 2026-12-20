import { describe, expect, it } from "vitest";
import { contrast } from "../cells/cells.ts";
import {
    HOTKEY_ROLES,
    ROLE_KINDS,
    STATE_ROLES,
    THEME_ROLES,
    type Theme,
    TURBO_VISION,
    TURBO_VISION_AUTHENTIC,
} from "./theme.ts";

/** Everything in a theme short of WCAG 2.2 AA's contrast, as sentences. */
function problems(theme: Theme): string[] {
    const found: string[] = [];
    const { styles } = theme;
    for (const role of THEME_ROLES) {
        const { fg, bg } = styles[role];
        const ratio = contrast(fg, bg);
        if (ROLE_KINDS[role] === "text" && ratio < 4.5) {
            found.push(`${role}: text at ${ratio.toFixed(2)}:1`);
        }
        if (ROLE_KINDS[role] === "control" && ratio < 3) {
            found.push(`${role}: a control at ${ratio.toFixed(2)}:1`);
        }
    }
    for (const [hotkey, text] of HOTKEY_ROLES) {
        const ratio = contrast(styles[hotkey].fg, styles[text].fg);
        if (!styles[hotkey].underline && ratio < 3) {
            found.push(`${hotkey}: by color alone, at ${ratio.toFixed(2)}:1 from ${text}`);
        }
    }
    for (const [state, from] of STATE_ROLES) {
        const ratio = contrast(styles[state].bg, styles[from].bg);
        if (ratio < 3) found.push(`${state}: ${ratio.toFixed(2)}:1 from ${from}`);
    }
    return found;
}

describe("themes", () => {
    it("the default is readable: WCAG 2.2 AA, text and states", () => {
        expect(problems(TURBO_VISION)).toEqual([]);
    });

    it("the authentic one isn't, and says so", () => {
        expect(problems(TURBO_VISION_AUTHENTIC).length).toBeGreaterThan(0);
        expect(TURBO_VISION_AUTHENTIC.label).toBe("Authentic (lower contrast)");
    });

    it("the default's desktop is gray on blue", () => {
        expect(TURBO_VISION.styles.desktop).toEqual({ fg: 7, bg: 1 });
        expect(TURBO_VISION.desktopPattern).toBe("░");
    });
});
