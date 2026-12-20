import { StrictMode } from "react";
import type { Root } from "react-dom/client";
import {
    Button,
    CANCEL,
    Dialog,
    InputLine,
    Label,
    ListBox,
    type Menu,
    StaticText,
    TextView,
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
            { text: "~S~et course…", command: "course", key: "F2" },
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

const DESTINATIONS = [
    "Alpha Centauri",
    "Barnard's Star",
    "Wolf 359",
    "Lalande 21185",
    "Sirius",
    "Luyten 726-8",
    "Ross 154",
    "Epsilon Eridani",
    "Lacaille 9352",
    "Ross 128",
    "Procyon",
    "Tau Ceti",
];

const BRIEFING = [
    "Choose where the ship goes next, and sign the order with her name.",
    "The list holds the stars in range. Use the arrow keys, or type a star's first letter, " +
        "and the briefing below it scrolls with the arrow keys too.",
    "Tab goes from part to part, Enter gives the order, and Esc thinks better of it.",
    "Fuel is no object. Neither, for this crew, is caution.",
].join("\n\n");

const LOG = [
    "Day 1. Left dock on time. The coffee machine is already making a noise.",
    "Day 2. Passed the outer markers. All systems nominal.",
    "Day 3. Long-range scan found nothing. Played cards.",
    "Day 4. Someone has been at the biscuits.",
    "Day 5. Still nothing on the scanners. Still no biscuits.",
    "Day 6. Engine room reports a rattle. Engine room is told to stop rattling things.",
    "Day 7. Waiting for orders (File, Set course…, or F2).",
];

/** The demo's dialog: one of each control. Gives the course set, or null. */
async function setCourse(app: TuiApp): Promise<string | null> {
    const name = new InputLine({ x: 18, y: 1, width: 28, value: "Kestrel", maxLength: 40 });
    const stars = new ListBox({
        bounds: { x: 2, y: 4, width: 22, height: 9 },
        items: DESTINATIONS,
    });
    const briefing = new TextView({
        bounds: { x: 26, y: 4, width: 22, height: 9 },
        text: BRIEFING,
    });
    const dialog = new Dialog({
        title: "Set course",
        width: 52,
        height: 19,
        content: [
            new Label({ x: 2, y: 1, text: "~S~hip's name", for: name }),
            name,
            new Label({ x: 2, y: 3, text: "~D~estination", for: stars }),
            stars,
            new Label({ x: 26, y: 3, text: "~B~riefing", for: briefing }),
            briefing,
            new Button({ x: 11, y: 14, width: 12, text: "~O~K", command: "ok", default: true }),
            new Button({ x: 27, y: 14, width: 12, text: "Cancel", command: CANCEL }),
        ],
    });
    const ended = await app.showDialog(dialog);
    if (ended !== "ok") return null;
    const star = stars.items[stars.selected] ?? "nowhere";
    return `Course set for ${star}, by order of the ${name.value.trim() || "ship"}.`;
}

/**
 * `?tui`: the toolkit's demo, every part of it on one screen. It's the toolkit's acceptance
 * test, by eye and in e2e/tui.spec.ts.
 */
export function startTuiDemo(root: Root): void {
    document.title = "Turbo Vision demo";
    let made = 0;
    let day = LOG.length;
    const newWindow = (title: string, x: number, y: number, content = [] as Window["children"]) => {
        made++;
        return new Window({ title, bounds: { x, y, width: 44, height: 13 }, content });
    };
    const log = new TextView({
        bounds: { x: 0, y: 0, width: 42, height: 11 },
        text: LOG.join("\n"),
    });
    log.scrollTo(Number.MAX_SAFE_INTEGER);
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
            if (command === "course") {
                void setCourse(app).then((course) => {
                    if (course) log.append(`Day ${++day}. ${course}`);
                });
            }
            if (command === "colors:default") setTheme(TURBO_VISION);
            if (command === "colors:authentic") setTheme(TURBO_VISION_AUTHENTIC);
        },
    });
    app.open(
        newWindow("Notes", 3, 2, [
            new StaticText({
                bounds: { x: 1, y: 1, width: 40, height: 9 },
                text:
                    "Everything here works with the keyboard alone: F10 or Alt (Option, on a Mac) " +
                    "and a letter for the menus, F6 for the next window, F2 to set a course. The mouse " +
                    "works too: drag a window by its title bar.",
            }),
        ]),
    );
    app.open(newWindow("Ship's log", 30, 8, [log]));
    root.render(
        <StrictMode>
            <TuiScreen app={app} />
        </StrictMode>,
    );
}
