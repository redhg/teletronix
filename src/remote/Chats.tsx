import {
    Autocomplete,
    Badge,
    Box,
    Button,
    Group,
    SimpleGrid,
    Stack,
    Text,
    Textarea,
} from "@mantine/core";
import { type FormEvent, useEffect, useLayoutEffect, useRef, useState } from "react";
import { forEachElement, type Program } from "../engine/index.ts";
import { Panel } from "../mantine/Panel.tsx";
import type { GmChat } from "./gm-chats.ts";

/** Who the GM answers as, when a chat doesn't say. */
const DEFAULT_SPEAKER = "SYSOP";
/** The longest reply (a message between devices has a limit). */
const MAX_REPLY = 8000;

/** A program's chats, by name, with who each suggests the GM answers as. */
export function chatsOf(program: Program): Map<string, readonly string[]> {
    const chats = new Map<string, readonly string[]>();
    for (const screen of program.screens.values()) {
        forEachElement(screen.content, (element) => {
            if (element.type === "chat") chats.set(element.name, element.speakers ?? []);
        });
    }
    return chats;
}

/** The players' live chats: which to answer, what's been said, and answering it. */
export function Chats({
    chats,
    speakers,
    nameOf,
    showing,
    see,
    reply,
    end,
}: {
    /** Each player's chats (those of windows that have gone, as left) */
    chats: GmChat[];
    /** The program's chats, and who each suggests (see chatsOf) */
    speakers: ReadonlyMap<string, readonly string[]>;
    /** A player's window's name */
    nameOf: (player: string) => string;
    /** Whether the GM's looking at them: the one chosen is then read */
    showing: boolean;
    see: (key: string) => void;
    reply: (chat: GmChat, speaker: string, text: string) => void;
    end: (chat: GmChat) => void;
}) {
    const [chosen, setChosen] = useState<string | null>(null);
    // (the one chosen, or the first to have something to answer)
    const selected =
        chats.find((chat) => chat.key === chosen) ??
        chats.find((chat) => chat.status === "open") ??
        chats[0];
    // who the GM last answered as, in each chat
    const [as, setAs] = useState<Record<string, string>>({});

    const unread = showing && selected?.unread ? selected.key : null;
    useEffect(() => {
        if (unread !== null) see(unread);
    }, [unread, see]);

    if (!selected) {
        return (
            <Text size="sm" c="dimmed">
                {speakers.size === 0
                    ? "This program has no chats."
                    : "Nobody's in a chat. When a player opens one, it shows here to answer."}
            </Text>
        );
    }
    const suggested = speakers.get(selected.chat) ?? [];
    return (
        <SimpleGrid cols={{ base: 1, md: 2 }}>
            <Panel title="Chats">
                <Stack gap="xs">
                    {chats.map((chat) => (
                        <Button
                            key={chat.key}
                            variant={chat.key === selected.key ? "filled" : "light"}
                            justify="space-between"
                            aria-pressed={chat.key === selected.key}
                            onClick={() => setChosen(chat.key)}
                            rightSection={
                                chat.status !== "open" ? (
                                    <Badge size="xs" color="gray">
                                        {chat.status === "ended" ? "Ended" : "Left"}
                                    </Badge>
                                ) : chat.unread ? (
                                    <Badge size="xs" color="orange">
                                        New
                                    </Badge>
                                ) : null
                            }
                        >
                            {nameOf(chat.player)} · {chat.chat}
                        </Button>
                    ))}
                </Stack>
            </Panel>
            <Answer
                key={selected.key}
                chat={selected}
                player={nameOf(selected.player)}
                suggested={suggested}
                speaker={as[selected.key] ?? suggested[0] ?? DEFAULT_SPEAKER}
                setSpeaker={(speaker) => setAs((was) => ({ ...was, [selected.key]: speaker }))}
                reply={(speaker, text) => reply(selected, speaker, text)}
                end={() => end(selected)}
            />
        </SimpleGrid>
    );
}

/** What a player's window wouldn't do, of a reply's actions, and why. */
const NotDone = ({ rejected }: { rejected: GmChat["rejected"] }) =>
    rejected.flatMap(({ id, reasons }) =>
        [...new Set(reasons)].map((reason) => (
            <Text key={`${id} ${reason}`} size="xs" c="red" role="alert">
                Not done: {reason}
            </Text>
        )),
    );

/** One chat: what's been said, and answering as anyone. */
function Answer({
    chat,
    player,
    suggested,
    speaker,
    setSpeaker,
    reply,
    end,
}: {
    chat: GmChat;
    player: string;
    suggested: readonly string[];
    speaker: string;
    setSpeaker: (speaker: string) => void;
    reply: (speaker: string, text: string) => void;
    end: () => void;
}) {
    const [text, setText] = useState("");
    const log = useRef<HTMLDivElement>(null);
    const lines = chat.lines.length;
    const notes = chat.rejected.length;
    useLayoutEffect(() => {
        if (lines + notes > 0) log.current?.scrollTo({ top: log.current.scrollHeight });
    }, [lines, notes]);

    const submit = (event: FormEvent) => {
        event.preventDefault();
        if (!text.trim() || chat.status !== "open") return;
        reply(speaker.trim(), text.trim());
        setText("");
    };
    return (
        <Panel title={`${player} · ${chat.chat}`}>
            <Box
                ref={log}
                role="log"
                aria-label="What's been said"
                mah={320}
                style={{
                    overflowY: "auto",
                    overflowWrap: "anywhere",
                    whiteSpace: "pre-wrap",
                    fontFamily: "var(--mantine-font-family-monospace)",
                    fontSize: "var(--mantine-font-size-sm)",
                }}
            >
                {lines === 0 && <Text c="dimmed">Nothing said yet.</Text>}
                {chat.lines.map((line) => (
                    <div key={line.id}>
                        <strong>{line.speaker ?? player}:</strong> {line.text}
                        <NotDone rejected={chat.rejected.filter((r) => r.message === line.id)} />
                    </div>
                ))}
                {/* (of replies that aren't here: ones with no text, or another GM's) */}
                <NotDone
                    rejected={chat.rejected.filter(
                        (r) => !chat.lines.some((line) => line.id === r.message),
                    )}
                />
            </Box>
            <form onSubmit={submit}>
                <Stack gap="sm">
                    <Autocomplete
                        label="Answer as"
                        data={[...new Set(suggested)]}
                        // (every suggestion, whoever's chosen now)
                        filter={({ options }) => options}
                        value={speaker}
                        onChange={setSpeaker}
                    />
                    <Textarea
                        label="Reply"
                        description="Enter sends it; Shift+Enter starts a new line"
                        autosize
                        minRows={2}
                        maxLength={MAX_REPLY}
                        value={text}
                        disabled={chat.status !== "open"}
                        onChange={(event) => setText(event.currentTarget.value)}
                        onKeyDown={(event) => {
                            if (event.nativeEvent.isComposing) return;
                            if (event.key === "Enter" && !event.shiftKey) submit(event);
                        }}
                        styles={{ input: { fontFamily: "var(--mantine-font-family-monospace)" } }}
                    />
                    <Group justify="space-between">
                        <Button
                            color="red"
                            variant="light"
                            disabled={chat.status !== "open"}
                            onClick={end}
                        >
                            End chat
                        </Button>
                        <Button type="submit" disabled={!text.trim() || chat.status !== "open"}>
                            Send
                        </Button>
                    </Group>
                </Stack>
            </form>
        </Panel>
    );
}
