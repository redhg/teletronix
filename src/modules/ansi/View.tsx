import { useContext, useEffect, useLayoutEffect, useRef, useState } from "react";
import { type AnsArt, readAns } from "../../engine/cells/ans.ts";
import { AutoscrollContext } from "../../ui/autoscroll.ts";
import { CellPainter } from "../../ui/cells.ts";
import { classNames, type ElementViewProps } from "../../ui/element-view.ts";
import { loadBytes } from "../../ui/load-bytes.ts";
import { type AnsiElement, playerFor } from "./definition.ts";

/** Characters a glitch scrambles art with. */
const NOISE = "█▓▒░▄▀▌▐■#%&$@";
/** How much of the width is scrambled at once as a glitch sweeps across. */
const GLITCH_EDGE = 0.35;

/** Text-mode art. Screen readers get its description, not the characters. */
export function AnsiView({ element, state, run, index }: ElementViewProps<AnsiElement>) {
    const autoscroll = useContext(AutoscrollContext);
    const box = useRef<HTMLDivElement>(null);
    const [art, setArt] = useState<AnsArt | null>(null);
    const [failed, setFailed] = useState(false);
    const { src } = element;

    useEffect(() => {
        let current = true;
        loadBytes(src).then(
            (bytes) => current && setArt(readAns(bytes)),
            () => current && setFailed(true),
        );
        return () => {
            current = false;
        };
    }, [src]);

    const glitch = (element.reveal ?? run.screen.reveal ?? run.defaultReveal).type === "glitch";
    const ready = art !== null && state !== "unloaded";
    useLayoutEffect(() => {
        const target = box.current;
        if (!target || !art || !ready) return;
        const player = playerFor(element, art);
        const painter = new CellPainter(target, player.grid);
        const size = art.bytes.length;
        const stop = run.subscribeProgress(index, (progress) => {
            // (leaving with a glitch, it scrambles as much of it as had been painted)
            const leaving = target.closest(".outgoing") !== null;
            if (!leaving && !(glitch && progress < 1)) {
                painter.draw(player.playTo(Math.floor(progress * size)));
                painter.settle();
                autoscroll?.follow();
                return;
            }
            if (!leaving) painter.draw(player.playTo(size));
            const edge = progress * (1 + GLITCH_EDGE);
            painter.scramble((char, column) => {
                const at = column / player.grid.columns;
                if (at < edge - GLITCH_EDGE) return char;
                if (at > edge || char === " ") return " ";
                return NOISE[Math.floor(Math.random() * NOISE.length)] ?? char;
            });
        });
        return () => {
            stop();
            painter.destroy();
        };
    }, [element, art, ready, run, index, glitch, autoscroll]);

    if (failed) {
        return (
            <div className={classNames("ansi alert", element.className)}>
                [ART UNAVAILABLE: {element.alt}]
            </div>
        );
    }
    return (
        <div
            ref={box}
            className={classNames("ansi", element.className)}
            style={{ textAlign: element.align ?? run.align }}
            role="img"
            aria-label={element.alt}
        />
    );
}
