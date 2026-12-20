import { type CSSProperties, Fragment, type ReactNode, useLayoutEffect } from "react";
import { type AccessNode, accessNodes, type Rect } from "../../engine/tui/index.ts";
import { type Box, hitAreas } from "./targets.ts";

interface Props {
    tree: AccessNode;
    /** A cell's size, in CSS pixels */
    cell: { width: number; height: number };
    columns: number;
    rows: number;
    /** The element with the focus, the only one in the page's tab order (a roving tabindex) */
    focus: string | null;
    /** A click, tap or screen reader's press on an element, by its view's id */
    onActivate: (id: string) => void;
    /** A text box edited (typed in, its cursor moved): its text, and what's selected */
    onEdit: (id: string, value: string, start: number, end: number) => void;
}

// A text box's selection is counted in characters in the app, and in UTF-16 units in the page
const toUnits = (value: string, chars: number) => Array.from(value).slice(0, chars).join("").length;
const toChars = (value: string, units: number) => Array.from(value.slice(0, units)).length;

/** Roles whose name is their text (ARIA's "name from content") */
const NAMED_BY_TEXT = new Set([
    "button",
    "menuitem",
    "menuitemradio",
    "menuitemcheckbox",
    "option",
    "tab",
    "link",
]);

/**
 * The app's accessible elements, built from its views' descriptions (see AccessNode): real
 * elements, with the roles, names and states WAI-ARIA's patterns give them, each over its
 * view's cells. They hold the keyboard's focus, and take the clicks meant for their views
 * (see targets.ts), so what's seen, what's read out and what's clicked come from the same
 * views. Their text is the real text, there for assistive technology and the reader's own
 * styles; the cells are what's seen.
 */
export function Mirror({ tree, cell, columns, rows, focus, onActivate, onEdit }: Props) {
    // a text box with the focus has the app's selection (as it's moved by a click, say)
    useLayoutEffect(() => {
        const element = document.activeElement;
        if (!(element instanceof HTMLInputElement) || !element.dataset.tuiId) return;
        const node = [...accessNodes(tree)].find((n) => n.id === element.dataset.tuiId);
        if (node?.selectionStart === undefined || node.value !== element.value) return;
        const start = toUnits(node.value, node.selectionStart);
        const end = toUnits(node.value, node.selectionEnd ?? node.selectionStart);
        if (element.selectionStart !== start || element.selectionEnd !== end) {
            element.setSelectionRange(start, end);
        }
    });

    const toBox = (rect: Rect): Box => ({
        left: rect.x * cell.width,
        top: rect.y * cell.height,
        width: rect.width * cell.width,
        height: rect.height * cell.height,
    });
    const targets = [...accessNodes(tree)].flatMap((node) =>
        node.target && node.rect ? [{ id: node.id, box: toBox(node.rect) }] : [],
    );
    const areas = hitAreas(targets, {
        left: 0,
        top: 0,
        width: columns * cell.width,
        height: rows * cell.height,
    });

    const render = (node: AccessNode, origin: { left: number; top: number }): ReactNode => {
        const box = node.rect ? (areas.get(node.id) ?? toBox(node.rect)) : null;
        const style: CSSProperties | undefined = box
            ? {
                  left: box.left - origin.left,
                  top: box.top - origin.top,
                  width: box.width,
                  height: box.height,
              }
            : undefined;
        const inside = box ?? origin;
        const children = node.children?.map((child) => render(child, inside));
        // a button, a menu item and the like are named by their text, the real text; others
        // (a group, a menu) by a label
        const leaf = NAMED_BY_TEXT.has(node.role);
        const common = {
            id: node.id,
            "data-tui-id": node.id,
            // its cells (x, y, width, height), for tests to compare with what's drawn there
            "data-tui-cells": node.rect
                ? `${node.rect.x},${node.rect.y},${node.rect.width},${node.rect.height}`
                : undefined,
            style,
            "aria-label": leaf ? undefined : node.name,
            "data-tui-focus-drawn": node.focusDrawn || undefined,
            "aria-keyshortcuts": node.keyshortcuts,
            "aria-disabled": node.disabled || undefined,
            "aria-expanded": node.expanded,
            "aria-selected": node.selected,
            "aria-pressed": node.pressed,
            "aria-checked": node.checked,
            "aria-haspopup": node.hasPopup as "menu" | undefined,
            "aria-controls": node.controls,
            "aria-labelledby": node.labelledBy,
            "aria-orientation": node.orientation,
            "aria-modal": node.role === "dialog" || undefined,
            "aria-valuenow": node.valueNow,
            "aria-valuemin": node.valueMin,
            "aria-valuemax": node.valueMax,
            inert: node.inert || undefined,
            tabIndex:
                node.focusable && node.id === focus
                    ? 0
                    : node.focusable || node.target
                      ? -1
                      : undefined,
            onClick: node.target ? () => onActivate(node.id) : undefined,
        };
        if (node.role === "none") return <Fragment key={node.id}>{children}</Fragment>;
        if (node.role === "textbox") {
            // a real text box: the page's typing, pasting, and a screen reader's echo
            const edited = (element: HTMLInputElement) =>
                onEdit(
                    node.id,
                    element.value,
                    toChars(element.value, element.selectionStart ?? 0),
                    toChars(element.value, element.selectionEnd ?? 0),
                );
            return (
                <input
                    key={node.id}
                    type="text"
                    autoComplete="off"
                    spellCheck={false}
                    {...common}
                    aria-label={node.name}
                    value={node.value ?? ""}
                    maxLength={node.maxLength}
                    onChange={(event) => edited(event.currentTarget)}
                    onSelect={(event) => edited(event.currentTarget)}
                />
            );
        }
        if (node.role === "generic") {
            return (
                <div key={node.id} {...common}>
                    {node.text}
                    {children}
                </div>
            );
        }
        if (node.role === "button") {
            return (
                <button key={node.id} type="button" {...common}>
                    {node.name}
                </button>
            );
        }
        return (
            <div key={node.id} role={node.role} {...common}>
                {leaf ? (node.name ?? node.text) : node.text}
                {children}
            </div>
        );
    };

    return (
        <div className="tui-access" data-tui-columns={columns} data-tui-rows={rows}>
            {render(tree, { left: 0, top: 0 })}
        </div>
    );
}
