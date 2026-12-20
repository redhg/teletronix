import { StrictMode } from "react";
import type { Root } from "react-dom/client";
import {
    type Menu,
    THEMES,
    type Theme,
    TURBO_VISION,
    TURBO_VISION_AUTHENTIC,
    TuiApp,
    TuiScreen,
    Window,
} from "../index.ts";
import "../../../styles/base.css";

const menusFor = (theme: Theme): Menu[] => [
    {
        title: "~F~ile",
        items: [
            { text: "~N~ew window", command: "new" },
            "-",
            { text: "E~x~it", command: "quit", key: "Alt+X" },
        ],
    },
    {
        title: "~W~indow",
        items: [
            { text: "~N~ext", command: "next", key: "F6" },
            { text: "~P~revious", command: "previous", key: "Shift+F6" },
            { text: "~C~lose", command: "close", key: "Alt+F3" },
        ],
    },
    {
        title: "~O~ptions",
        items: [
            {
                text: "~D~efault colors",
                command: "colors:default",
                checked: theme === TURBO_VISION,
            },
            {
                text: `~A~uthentic colors (lower contrast)`,
                command: "colors:authentic",
                checked: theme === TURBO_VISION_AUTHENTIC,
            },
        ],
    },
    {
        title: "~H~elp",
        items: [{ text: "~A~bout…", command: "about", disabled: true }],
    },
];

/**
 * `?tui`: the toolkit's demo, every part of it on one screen. It's the toolkit's acceptance
 * test, by eye and in e2e/tui.spec.ts.
 */
export function startTuiDemo(root: Root): void {
    document.title = "Turbo Vision demo";
    let made = 0;
    const newWindow = (title: string, x: number, y: number) => {
        made++;
        return new Window({ title, bounds: { x, y, width: 44, height: 13 } });
    };
    const setTheme = (theme: Theme) => {
        app.setTheme(theme);
        app.menuBar?.setMenus(menusFor(theme));
    };
    const app: TuiApp = new TuiApp({
        label: "Turbo Vision demo",
        fill: true,
        menus: menusFor(THEMES[0] ?? TURBO_VISION),
        status: [
            { key: "Alt+X", text: "Exit", command: "quit" },
            { key: "F10", text: "Menu", command: "menu" },
            { key: "F6", text: "Next", command: "next" },
            { key: "Alt+F3", text: "Close", command: "close" },
        ],
        onCommand: (command) => {
            if (command === "quit") location.assign("./");
            if (command === "new") {
                const at = made % 8;
                app.open(newWindow(`Window ${made + 1}`, 4 + 3 * at, 2 + at));
            }
            if (command === "colors:default") setTheme(TURBO_VISION);
            if (command === "colors:authentic") setTheme(TURBO_VISION_AUTHENTIC);
        },
    });
    app.open(newWindow("Notes", 3, 2));
    app.open(newWindow("Ship's log", 30, 8));
    root.render(
        <StrictMode>
            <TuiScreen app={app} />
        </StrictMode>,
    );
}
