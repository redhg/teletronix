import { z } from "zod";
import { type AnsArt, AnsPlayer } from "../../engine/cells/ans.ts";
import type { ElementIdentity, ModuleDefinition } from "../../engine/module.ts";
import { baudTime, createTimedReveal } from "../../engine/reveal/index.ts";
import { ElementAlignSchema, ElementBaseShape } from "../../engine/schema/common.ts";

/** The rate art paints in at when its screen just types: typing it cell by cell would drag. */
export const USUAL_RATE = 9600;

export const AnsiSchema = z
    .strictObject({
        type: z.literal("ansi"),
        src: z.string().min(1).meta({
            description: 'An .ans file, relative to the page, e.g. "data/art/welcome.ans"',
        }),
        alt: z.string().min(1).meta({
            description:
                "A description of the art, for screen readers, with any words that are drawn in it",
        }),
        cols: z.int().min(1).max(320).optional().meta({
            description:
                "Its width in characters, where its lines wrap (default: what the file says, or 80)",
        }),
        align: ElementAlignSchema,
        ...ElementBaseShape,
    })
    .meta({
        description:
            "Text-mode art from an .ans file, as bulletin boards had: the PC's characters in its 16 " +
            'colors, whatever the theme. With the "baud" reveal it paints in as it would over a ' +
            "modem. On a narrow screen it shrinks to fit.",
    });

export type AnsiElement = z.output<typeof AnsiSchema> & ElementIdentity;

export const isArt = (loaded: unknown): loaded is AnsArt =>
    typeof loaded === "object" && loaded !== null && "bytes" in loaded;

/** A fresh player for an element's art, with nothing painted yet. */
export const playerFor = (element: AnsiElement, art: AnsArt) =>
    new AnsPlayer(art, element.cols ?? art.columns);

export const ansiModule: ModuleDefinition<AnsiElement> = {
    // (the view paints it: see View.tsx)
    text: () => "",
    reveal: (_element, spec, context) => {
        const duration = () => {
            if (context.instant || spec.type === "instant") return 0;
            if (spec.type === "glitch") return spec.duration;
            const art = context.loaded?.();
            const rate = spec.type === "baud" ? spec.rate : USUAL_RATE;
            return isArt(art) ? baudTime(art.bytes.length, rate) : 0;
        };
        // (how long it takes isn't known until the file's loaded)
        return {
            ...createTimedReveal(0),
            get duration() {
                return duration();
            },
        };
    },
};
