import { CloseButton, Group, Text } from "@mantine/core";
import type { Place, Rejection } from "./rejections.ts";

/** Why a player's window wouldn't do what a control said, by the control, until dismissed. */
export function Rejected({
    rejections,
    kind,
    name,
    nameOf,
    dismiss,
}: {
    rejections: readonly Rejection[];
    kind: Place["kind"];
    /** Only those about this one; without it, all of the kind */
    name?: string;
    nameOf: (player: string) => string;
    dismiss: (id: string) => void;
}) {
    return rejections
        .filter(({ place }) => place.kind === kind && (name === undefined || place.name === name))
        .map(({ id, player, reasons }) => (
            <Group key={id} gap={4} wrap="nowrap" role="alert" align="start">
                <Text size="xs" c="red" style={{ overflowWrap: "anywhere" }}>
                    Not done by {nameOf(player)}: {reasons.join("; ")}
                </Text>
                <CloseButton size="xs" aria-label="Dismiss" onClick={() => dismiss(id)} />
            </Group>
        ));
}
