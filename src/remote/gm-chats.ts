import type { ChatLine } from "../engine/index.ts";
import type { ActionRejected, ChatMessage } from "./protocol.ts";

// The players' chats, as the GM's panel keeps them: one for each player's window and chat.

export interface GmChat {
    key: string;
    player: string;
    /** The chat's name in the program */
    chat: string;
    lines: ChatLine[];
    /** "left": the player's gone from it; "ended": the GM ended it */
    status: "open" | "left" | "ended";
    /** Whether there's something in it the GM hasn't seen: it's started, or the player spoke */
    unread: boolean;
    /** Replies with actions the player's window wouldn't carry out, and why */
    rejected: { id: string; message: string; reasons: string[] }[];
}

export type GmChats = ReadonlyMap<string, GmChat>;

const keyOf = (player: string, chat: string) => `${player}/${chat}`;

const has = (lines: readonly ChatLine[], id: string) => lines.some((line) => line.id === id);

/** The chats, after a message from a player's. */
export function receiveChat(chats: GmChats, message: ChatMessage): GmChats {
    const { player, chat } = message;
    const key = keyOf(player, chat);
    const was = chats.get(key);
    const set = (change: Partial<GmChat>) =>
        new Map(chats).set(key, {
            key,
            player,
            chat,
            lines: [],
            status: "open",
            unread: true,
            rejected: [],
            ...was,
            ...change,
        });
    switch (message.type) {
        case "chat-open": {
            // (a catch-up: only what's new in it is unread)
            const news =
                was?.status !== "open" ||
                message.lines.some((line) => line.speaker === null && !has(was.lines, line.id));
            return set({
                lines: message.lines,
                status: "open",
                // (a chat started afresh has none yet)
                rejected: was?.status === "open" ? was.rejected : [],
                unread: news || was.unread,
            });
        }
        case "chat-say":
            // (it can come twice: over the network and in this browser, or after a drop)
            if (was && has(was.lines, message.id)) return chats;
            return set({
                lines: [
                    ...(was?.lines ?? []),
                    { id: message.id, speaker: null, text: message.text },
                ],
                unread: true,
            });
        case "chat-close":
            return was?.status === "open" ? set({ status: "left", unread: false }) : chats;
    }
}

/** The chats, after a player's window wouldn't carry out some of a reply's actions. */
export function rejectInChat(chats: GmChats, rejection: ActionRejected): GmChats {
    const { id, player, reply, rejected } = rejection;
    if (!reply) return chats;
    return changeChat(chats, keyOf(player, reply.chat), (chat) =>
        // (it can come twice: over the network, and in this browser)
        chat.rejected.some((other) => other.id === id)
            ? {}
            : {
                  rejected: [
                      ...chat.rejected,
                      {
                          id,
                          message: reply.message,
                          reasons: rejected.flatMap((action) => action.reasons),
                      },
                  ],
                  unread: true,
              },
    );
}

/** The chats, with one changed. */
export function changeChat(
    chats: GmChats,
    key: string,
    change: (chat: GmChat) => Partial<GmChat>,
): GmChats {
    const chat = chats.get(key);
    return chat ? new Map(chats).set(key, { ...chat, ...change(chat) }) : chats;
}

/** A player's window's message about a chat, if that's what something received is. */
export const isChatMessage = (message: { type: string }): message is ChatMessage =>
    message.type === "chat-open" || message.type === "chat-say" || message.type === "chat-close";
