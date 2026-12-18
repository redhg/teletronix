import { type CSSProperties, useLayoutEffect, useRef } from "react";
import type { OutgoingSnapshot, ScreenSnapshot } from "../engine/index.ts";
import { ElementList } from "./ElementList.tsx";
import { classNames } from "./element-view.ts";
import { useTerminal } from "./terminal-context.ts";

/** What a screen that's leaving keeps of its look. */
const KEPT = [
    "--fg",
    "--bg",
    "--alert",
    "--glow",
    "--alert-glow",
    "--inverse-glow",
    "--stroke",
    "--line-height",
    "color",
    "font-family",
    "font-size",
    "line-height",
    "text-shadow",
    "text-transform",
];

interface Props {
    screen: ScreenSnapshot;
    /**
     * For the previous screen, how it's leaving. It's shown on top of the current one,
     * inert, while it erases (glitch) or fades out (fade).
     */
    leaving?: OutgoingSnapshot["transition"];
}

export function ScreenView({ screen, leaving }: Props) {
    const outgoing = leaving !== undefined;
    const fading = leaving?.type === "fade";
    const { run, states } = screen;

    // Screens can have looks of their own, set on the whole page (see Player): one that's
    // leaving keeps the look it had. (This runs before the new look is applied, as children's
    // effects come before their parents'.)
    const section = useRef<HTMLElement>(null);
    const terminal = useTerminal();
    useLayoutEffect(() => {
        const element = section.current;
        if (!outgoing || !element) return;
        if (![...terminal.program.screens.values()].some(({ look }) => look)) return;
        const now = getComputedStyle(element);
        const kept = KEPT.map((name) => [name, now.getPropertyValue(name)] as const);
        const { width } = now;
        for (const [name, value] of kept) element.style.setProperty(name, value);
        element.style.width = width;
        element.style.justifySelf = now.justifySelf;
    }, [outgoing, terminal]);

    return (
        <section
            ref={section}
            className={classNames("screen", outgoing && "outgoing", fading && "fading")}
            style={
                fading
                    ? ({ "--fade-duration": `${leaving.duration}ms` } as CSSProperties)
                    : undefined
            }
            aria-live={outgoing ? undefined : "polite"}
            aria-hidden={outgoing || undefined}
            inert={outgoing}
        >
            <ElementList run={run} states={states} />
        </section>
    );
}
