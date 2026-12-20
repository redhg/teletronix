import { StrictMode } from "react";
import type { Root } from "react-dom/client";
import { THEMES, TuiApp, TuiScreen } from "../index.ts";
import "../../../styles/base.css";

const statusFor = (themeLabel: string) => [
    { key: "Alt+X", text: "Exit", command: "quit" },
    { key: "F9", text: `Colors: ${themeLabel}`, command: "colors" },
];

/**
 * `?tui`: the toolkit's demo, every part of it on one screen. It's the toolkit's acceptance
 * test, by eye and in e2e/tui.spec.ts.
 */
export function startTuiDemo(root: Root): void {
    document.title = "Turbo Vision demo";
    const app: TuiApp = new TuiApp({
        label: "Turbo Vision demo",
        status: statusFor(THEMES[0]?.label ?? ""),
        onCommand: (command) => {
            if (command === "quit") location.assign("./");
            if (command === "colors") {
                const next = THEMES[(THEMES.indexOf(app.theme) + 1) % THEMES.length];
                if (!next) return;
                app.setTheme(next);
                app.statusLine?.setItems(statusFor(next.label));
            }
        },
    });
    root.render(
        <StrictMode>
            <TuiScreen app={app} />
        </StrictMode>,
    );
}
