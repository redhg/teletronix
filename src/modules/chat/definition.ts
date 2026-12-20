import { z } from "zod";
import type { ElementIdentity, ModuleDefinition } from "../../engine/module.ts";
import { createTimedReveal, type RevealSpec, resolveReveal } from "../../engine/reveal/index.ts";
import {
    ActionSchema,
    DEFAULT_BAUD,
    ElementBaseShape,
    IdSchema,
    RevealSchema,
} from "../../engine/schema/common.ts";
import type { Defaults } from "../../engine/schema/program.ts";
import { CommandSchema } from "../prompt/definition.ts";

/** The longest line a player can say. */
export const MAX_SAID = 2000;

export const ChatSchema = z
    .strictObject({
        type: z.literal("chat"),
        name: IdSchema.meta({
            description:
                "The chat's name, for whoever answers to know it by (letters, digits, '_' and " +
                "'-'). No two chats in a program can share one.",
        }),
        speakers: z
            .array(z.string().min(1))
            .min(1)
            .optional()
            .meta({
                description:
                    "Who the GM can answer as, offered in the GM's panel, the first to begin " +
                    'with, e.g. ["SYSOP", "Charlie"]. The GM can type any other name too.',
            }),
        prompt: z.string().default("> ").meta({
            description:
                'Text shown before the input, and before the player\'s lines (default: "> ")',
        }),
        commands: z.array(CommandSchema).min(1).optional().meta({
            description:
                'Commands it understands itself, rather than sending them, e.g. "/q" to leave',
        }),
        wait: z
            .number()
            .min(0)
            .default(5000)
            .meta({
                description:
                    "Milliseconds to wait for somebody to be there, as the chat starts or when " +
                    "the player says something, before it shows noAnswer (default: 5000)",
            }),
        noAnswer: z.string().default("No answer.").meta({
            description:
                'Shown when nobody\'s there to answer, e.g. without a GM (default: "No answer.")',
        }),
        onEnd: ActionSchema.optional().meta({
            description: "What happens when the GM ends the chat, e.g. go to a NO CARRIER screen",
        }),
        ...ElementBaseShape,
        reveal: RevealSchema.optional().meta({
            description:
                'How the replies appear, whatever the screen\'s reveal is (default: "baud"). A ' +
                '"glitch" waits for all of a reply to arrive.',
        }),
    })
    .meta({
        description:
            "A live chat: what the player types goes to the GM, who answers from the GM's " +
            "panel, as anyone they like. It keeps a transcript while the player's on the screen.",
    });

export type ChatElement = z.output<typeof ChatSchema> & ElementIdentity;

/** How a chat's replies are revealed. */
export const chatReveal = (chat: ChatElement, defaults: Defaults): RevealSpec =>
    resolveReveal(chat.reveal ?? { type: "baud", rate: DEFAULT_BAUD }, undefined, defaults).spec;

export const chatModule: ModuleDefinition<ChatElement> = {
    // (the view draws the transcript: see engine/runtime/chats.ts)
    text: () => "",
    reveal: () => createTimedReveal(0),
    actions: (chat) => [
        ...(chat.commands ?? []).map((command) => command.action),
        ...(chat.onEnd ? [chat.onEnd] : []),
    ],
    conditions: (chat) => (chat.commands ?? []).flatMap((command) => command.if ?? []),
};
