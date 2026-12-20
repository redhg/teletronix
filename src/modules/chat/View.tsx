import { useContext, useLayoutEffect, useRef, useSyncExternalStore } from "react";
import type { Chat } from "../../engine/index.ts";
import { AutoscrollContext } from "../../ui/autoscroll.ts";
import { CommandLine } from "../../ui/CommandLine.tsx";
import { classNames, type ElementViewProps } from "../../ui/element-view.ts";
import { StyledText } from "../../ui/StyledText.tsx";
import { useTerminal } from "../../ui/terminal-context.ts";
import { matchCommand } from "../prompt/definition.ts";
import { type ChatElement, MAX_SAID } from "./definition.ts";
import "./style.css";

/** A chat, once it's started (see engine/runtime/chats.ts). */
export function ChatView(props: ElementViewProps<ChatElement>) {
    const terminal = useTerminal();
    // (kept, so a screen that's leaving still shows what was said on it)
    const chat = useRef<Chat | undefined>(undefined);
    chat.current ??= terminal.chats.get(props.element.name);
    return chat.current ? <Conversation {...props} chat={chat.current} /> : null;
}

/** What's been said, the reply arriving, then the line to type on. */
function Conversation({
    element,
    interactive,
    run,
    index,
    chat,
}: ElementViewProps<ChatElement> & { chat: Chat }) {
    const terminal = useTerminal();
    const autoscroll = useContext(AutoscrollContext);
    const snapshot = useSyncExternalStore(chat.subscribe, chat.getSnapshot);
    const { lines, current, ended } = snapshot;
    const prompt = <StyledText text={terminal.format(element.prompt)} />;

    useLayoutEffect(() => {
        if (snapshot.lines.length > 0 || snapshot.current) autoscroll?.follow();
    }, [snapshot, autoscroll]);

    return (
        <div className={classNames("chat", element.className)}>
            {/* (what's said is shown as it is: markup in it is only text) */}
            <div role="log">
                {lines.map((line) => (
                    <div
                        key={line.id}
                        className={classNames(
                            "chat-line",
                            line.notice && "chat-notice",
                            line.speaker === null && !line.notice && "chat-you",
                        )}
                    >
                        {line.notice ? (
                            <StyledText text={terminal.format(line.text)} />
                        ) : (
                            <>
                                {line.speaker === null ? prompt : <Speaker name={line.speaker} />}
                                {line.text}
                            </>
                        )}
                    </div>
                ))}
            </div>
            {current && (
                // (announced once it's all there, as a line of the log)
                <div className="chat-line chat-arriving" aria-hidden="true">
                    <Speaker name={current.speaker} />
                    {current.frame.map((segment, i) => (
                        <span
                            // biome-ignore lint/suspicious/noArrayIndexKey: drawn afresh each frame
                            key={i}
                            className={
                                segment.kind === "hidden"
                                    ? "reveal-hidden"
                                    : segment.kind === "cursor"
                                      ? "reveal-cursor"
                                      : undefined
                            }
                        >
                            {segment.text}
                        </span>
                    ))}
                    {!current.frame.some((segment) => segment.kind === "cursor") && (
                        <span className="reveal-cursor"> </span>
                    )}
                </div>
            )}
            {!ended && (
                <CommandLine
                    run={run}
                    index={index}
                    interactive={interactive}
                    label={prompt}
                    filter={(typed) => typed.slice(0, MAX_SAID)}
                    onSubmit={(entered) => {
                        const action = matchCommand(element, entered, terminal.holds);
                        if (action) terminal.dispatch(action);
                        else terminal.chats.say(element.name, entered.trim());
                        return null;
                    }}
                />
            )}
        </div>
    );
}

const Speaker = ({ name }: { name: string }) =>
    name ? <span className="chat-speaker">{name}: </span> : null;
