import AxeBuilder from "@axe-core/playwright";
import { type Box, spacingProblems } from "../src/ui/tui/targets.ts";
import { expect, type Page, test } from "./fixtures.ts";

/** Makes the page take its keyboard for a Mac's, or a PC's, whatever the test runs on. */
async function pretendPlatform(page: Page, platform: "mac" | "pc"): Promise<void> {
    await page.addInitScript(
        (name) => {
            Object.defineProperty(navigator, "platform", { get: () => name });
            Object.defineProperty(navigator, "userAgentData", { get: () => ({ platform: name }) });
        },
        platform === "mac" ? "MacIntel" : "Win32",
    );
}

/** Opens the toolkit's demo, once it's drawn: on a PC, unless the test said otherwise. */
async function openDemo(page: Page, platform: "mac" | "pc" = "pc"): Promise<void> {
    await pretendPlatform(page, platform);
    await page.goto("./?tui");
    await expect(page.locator(".cells > div")).toHaveCount(25);
    await expectFocusIn(page, "Ship's log");
}

const rows = (page: Page) => page.locator(".cells > div");

/** The focus is on a window (or a dialog), or on something in it. */
async function expectFocusIn(page: Page, name: string): Promise<void> {
    await expect
        .poll(() =>
            page.evaluate((title) => {
                const window = [...document.querySelectorAll("[role=group], [role=dialog]")].find(
                    (element) => element.getAttribute("aria-label") === title,
                );
                return window?.contains(document.activeElement) ?? false;
            }, name),
        )
        .toBe(true);
}

/** What's drawn: each cell's character, and its classes (its colors). */
async function readCells(page: Page): Promise<{ char: string; classes: string }[][]> {
    return page.locator(".cells > div").evaluateAll((lines) =>
        lines.map((line) =>
            [...line.querySelectorAll("span")].flatMap((span) =>
                Array.from(span.textContent ?? "").map((char) => ({
                    char,
                    classes: span.className,
                })),
            ),
        ),
    );
}

/**
 * What the accessible elements say (the focus, which window's active, which menu's open, which
 * item's picked out, chosen, disabled) is what the cells show, in the default theme.
 */
async function expectCellsAgree(page: Page): Promise<void> {
    // (after the frame that draws the latest change)
    await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(resolve)));
    const cells = await readCells(page);
    const elements = await page.locator(".tui-access [data-tui-cells]").evaluateAll((all) =>
        all.map((element) => {
            const [x = 0, y = 0, width = 0, height = 0] = (
                element.getAttribute("data-tui-cells") ?? ""
            )
                .split(",")
                .map(Number);
            return {
                role: element.getAttribute("role") ?? element.tagName.toLowerCase(),
                name: element.getAttribute("aria-label") ?? element.textContent ?? "",
                cells: { x, y, width, height },
                focused: element === document.activeElement,
                holdsFocus: element.contains(document.activeElement),
                expanded: element.getAttribute("aria-expanded"),
                checked: element.getAttribute("aria-checked"),
                disabled: element.getAttribute("aria-disabled") === "true",
                controls: element.getAttribute("aria-controls"),
                selected: element.getAttribute("aria-selected"),
                inDialog: !!element.parentElement?.closest("[role=dialog]"),
            };
        }),
    );
    // (with the focus in the menus, the front window stays active, as it'll have it back)
    const inMenus = await page.evaluate(
        () => !!document.activeElement?.closest("[role=menubar], [role=menu]"),
    );
    const isWindow = (e: { role: string; name: string }) =>
        e.role === "dialog" || (e.role === "group" && e.name !== "Status line");
    const windows = elements.filter(isWindow);
    const front = windows.at(-1);
    const at = (x: number, y: number) => cells[y]?.[x] ?? { char: "", classes: "" };
    const seen: string[] = [];
    const said: string[] = [];
    for (const element of elements) {
        const { x, y, width } = element.cells;
        if (isWindow(element)) {
            // a window: active (a double frame), or not; and active is where the focus is
            const active = inMenus ? element === front : element.holdsFocus;
            said.push(`${element.name}: ${active ? "active" : "inactive"}`);
            seen.push(`${element.name}: ${at(x, y).char === "╔" ? "active" : "inactive"}`);
        }
        if (element.role === "menuitem" && element.expanded !== null) {
            // a menu's name: its menu open (a box under it), and picked out with the focus or
            // while its menu's open
            said.push(`${element.name}: ${element.expanded === "true" ? "open" : "shut"}`);
            const open = element.expanded === "true" && at(x, y + 1).char === "┌";
            seen.push(`${element.name}: ${open ? "open" : "shut"}`);
            const picked = element.focused || element.expanded === "true";
            said.push(`${element.name}: ${picked ? "picked" : "not picked"}`);
            seen.push(
                `${element.name}: ${/\bon-blue\b/.test(at(x, y).classes) ? "picked" : "not picked"}`,
            );
        }
        if (
            (element.role === "menuitem" && element.expanded === null) ||
            element.role === "menuitemradio"
        ) {
            // an item: picked out where the focus is, gray if disabled, a check if chosen
            const end = at(x + width - 1, y).classes;
            said.push(`${element.name}: ${element.focused ? "picked" : "not picked"}`);
            seen.push(`${element.name}: ${/\bon-blue\b/.test(end) ? "picked" : "not picked"}`);
            const text = at(x + 1, y).classes;
            said.push(`${element.name}: ${element.disabled ? "disabled" : "enabled"}`);
            seen.push(
                `${element.name}: ${/^(dark-gray|gray) /.test(text) ? "disabled" : "enabled"}`,
            );
            if (element.checked !== null) {
                said.push(
                    `${element.name}: ${element.checked === "true" ? "chosen" : "not chosen"}`,
                );
                seen.push(`${element.name}: ${at(x, y).char === "√" ? "chosen" : "not chosen"}`);
            }
        }
        if (element.role === "option") {
            // a list's item: selected, picked out
            said.push(`${element.name}: ${element.selected === "true" ? "selected" : "not"}`);
            seen.push(
                `${element.name}: ${/\bon-blue\b/.test(at(x + 1, y).classes) ? "selected" : "not"}`,
            );
        }
        if (
            element.role === "button" &&
            element.inDialog &&
            !/^(Close|Scroll)/.test(element.name)
        ) {
            // a dialog's button: picked out with the focus
            said.push(`${element.name}: ${element.focused ? "picked" : "not picked"}`);
            seen.push(
                `${element.name}: ${/\bon-blue\b/.test(at(x, y).classes) ? "picked" : "not picked"}`,
            );
        }
    }
    expect(seen).toEqual(said);
}

/** WCAG 2.2 AA, as axe checks it. */
async function expectAccessible(page: Page): Promise<void> {
    const results = await new AxeBuilder({ page })
        .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
        .analyze();
    expect(
        results.violations.map(({ id, help, nodes }) => ({
            id,
            help,
            nodes: nodes.map((node) => node.target.join(" ")),
        })),
    ).toEqual([]);
}

/** Every target's hit area is 24 pixels or more, or spaced as WCAG 2.5.8 allows. */
async function expectTargetsBigEnough(page: Page): Promise<void> {
    const targets = await page
        .locator(".tui-access button, .tui-access [tabindex]")
        .evaluateAll((elements) =>
            elements.map((element, index) => {
                const { left, top, width, height } = element.getBoundingClientRect();
                return {
                    id: element.getAttribute("data-tui-id") ?? String(index),
                    box: { left, top, width, height } as Box,
                };
            }),
        );
    expect(targets.length).toBeGreaterThan(0);
    expect(spacingProblems(targets)).toEqual([]);
}

/** Where a cell is on the page: its middle. */
async function cellCentre(page: Page, x: number, y: number): Promise<{ x: number; y: number }> {
    const frame = await page.locator(".cells-frame").boundingBox();
    const row = await rows(page).first().boundingBox();
    if (!frame || !row) throw new Error("no cells");
    const columns = await page.locator(".tui-access").getAttribute("data-tui-columns");
    const width = frame.width / Number(columns ?? 80);
    return { x: frame.x + (x + 0.5) * width, y: frame.y + (y + 0.5) * row.height };
}

test.describe("the text-mode toolkit", () => {
    // (the demo fills the window: this one's 80×25 cells of the smallest size, 14×24 pixels)
    test.use({ viewport: { width: 1120, height: 600 } });

    test("draws a menu bar, a desktop, windows, and a status line", async ({ page }) => {
        await openDemo(page);
        await expect(rows(page).first()).toContainText("File  Window  Options  Help");
        await expect(rows(page).nth(1).locator("span").first()).toHaveClass(/\bgray on-blue\b/);
        await expect(rows(page).last()).toContainText(
            "Alt+X Exit  F10 Menu  F6 Next  Alt+F3 Close",
        );
        // the hotkeys are underlined, not only colored
        await expect(rows(page).last().locator(".underline").first()).toHaveText("Alt+X");
        await expect(rows(page).first().locator(".underline").first()).toHaveText("F");
        await expect(page.getByRole("region", { name: "Turbo Vision demo" })).toBeVisible();
        await expect(page.getByRole("menubar")).toHaveAttribute("aria-keyshortcuts", "F10");
        await expectCellsAgree(page);
    });

    test("status line items are buttons over their cells, worked by a click or their key", async ({
        page,
    }) => {
        await openDemo(page);
        const next = page.getByRole("button", { name: "Next" });
        await expect(next).toHaveAttribute("aria-keyshortcuts", "F6");
        const [button, line] = [await next.boundingBox(), await rows(page).last().boundingBox()];
        expect(button?.y).toBeCloseTo(line?.y ?? -1, 0);
        expect(button?.height).toBeCloseTo(line?.height ?? -1, 0);
        await next.click();
        await expectFocusIn(page, "Notes");
        await page.keyboard.press("F6");
        await expectFocusIn(page, "Ship's log");
        await expectCellsAgree(page);
    });

    test.describe("windows", () => {
        test("the front one's active, with the focus; F6 and Shift+F6 take turns", async ({
            page,
        }) => {
            await openDemo(page);
            await expectCellsAgree(page);
            await page.keyboard.press("F6");
            await expectFocusIn(page, "Notes");
            await expectCellsAgree(page);
            await page.keyboard.press("Shift+F6");
            await expectFocusIn(page, "Ship's log");
            await expectCellsAgree(page);
        });

        test("come to the front when clicked, and move by their title bar", async ({ page }) => {
            await openDemo(page);
            const notes = page.getByRole("group", { name: "Notes" });
            // its top left corner, under the menu bar: (3, 3) on the screen
            await expect(notes).toHaveAttribute("data-tui-cells", "3,3,44,13");
            const from = await cellCentre(page, 20, 3);
            const to = await cellCentre(page, 30, 8);
            await page.mouse.move(from.x, from.y);
            await page.mouse.down();
            await page.mouse.move(to.x, to.y, { steps: 4 });
            await page.mouse.up();
            await expectFocusIn(page, "Notes");
            await expect(notes).toHaveAttribute("data-tui-cells", "13,8,44,13");
            await expect(rows(page).nth(8)).toContainText("╔═[■]");
            await expectCellsAgree(page);
            // a click on the window behind brings it to the front
            const behind = await cellCentre(page, 70, 20);
            await page.mouse.click(behind.x, behind.y);
            await expectFocusIn(page, "Ship's log");
            await expectCellsAgree(page);
            // (dragging selects no text)
            expect(await page.evaluate(() => String(getSelection()))).toBe("");
        });

        test("close with their close box, or Alt+F3", async ({ page }) => {
            await openDemo(page);
            await page.getByRole("button", { name: "Close", exact: true }).first().click();
            await expect(page.getByRole("group", { name: "Ship's log" })).toHaveCount(0);
            await expectFocusIn(page, "Notes");
            await expectCellsAgree(page);
            await page.keyboard.press("Alt+F3");
            await expect(page.getByRole("group", { name: "Notes" })).toHaveCount(0);
            await expect(page.getByRole("region", { name: "Turbo Vision demo" })).toBeFocused();
        });
    });

    test.describe("menus", () => {
        test("open with Alt and a letter, and go item to item and menu to menu", async ({
            page,
        }) => {
            await openDemo(page);
            await page.keyboard.press("Alt+KeyO");
            const options = page.getByRole("menuitem", { name: "Options" });
            await expect(options).toHaveAttribute("aria-expanded", "true");
            await expect(page.getByRole("menuitemradio", { name: "Default colors" })).toBeFocused();
            await expect(page.getByRole("menu", { name: "Options" })).toBeVisible();
            await expectCellsAgree(page);
            await page.keyboard.press("ArrowDown");
            await expect(
                page.getByRole("menuitemradio", { name: "Authentic colors (lower contrast)" }),
            ).toBeFocused();
            await expectCellsAgree(page);
            await page.keyboard.press("ArrowRight");
            await expect(page.getByRole("menuitem", { name: "About…" })).toBeFocused();
            await expect(page.getByRole("menuitem", { name: "About…" })).toHaveAttribute(
                "aria-disabled",
                "true",
            );
            await expectCellsAgree(page);
            await page.keyboard.press("ArrowLeft");
            await expect(options).toHaveAttribute("aria-expanded", "true");
            await expectAccessible(page);
            await expectTargetsBigEnough(page);
        });

        test("choose with Enter, and give the item's command", async ({ page }) => {
            await openDemo(page);
            await page.keyboard.press("Alt+KeyO");
            await page.keyboard.press("ArrowDown");
            await page.keyboard.press("Enter");
            await expect(page.getByRole("menu")).toHaveCount(0);
            // the authentic theme's desktop: blue on gray
            await expect(rows(page).nth(1).locator("span").first()).toHaveClass(/\bblue on-gray\b/);
            await expectFocusIn(page, "Ship's log");
            await page.keyboard.press("Alt+KeyO");
            await expect(
                page.getByRole("menuitemradio", { name: "Authentic colors (lower contrast)" }),
            ).toHaveAttribute("aria-checked", "true");
        });

        test("step back with Esc, to the bar and then where the focus was", async ({ page }) => {
            await openDemo(page);
            await page.keyboard.press("Alt+KeyF");
            await page.keyboard.press("Escape");
            await expect(page.getByRole("menuitem", { name: "File" })).toBeFocused();
            await expect(page.getByRole("menu")).toHaveCount(0);
            await expectCellsAgree(page);
            await page.keyboard.press("Escape");
            await expectFocusIn(page, "Ship's log");
            await expectCellsAgree(page);
        });

        test("F10 goes to the bar; the arrow keys open its menus", async ({ page }) => {
            await openDemo(page);
            await page.keyboard.press("F10");
            await expect(page.getByRole("menuitem", { name: "File" })).toBeFocused();
            await page.keyboard.press("ArrowRight");
            await expect(page.getByRole("menuitem", { name: "Window" })).toBeFocused();
            await page.keyboard.press("ArrowDown");
            await expect(page.getByRole("menuitem", { name: "Next" })).toBeFocused();
            await page.keyboard.press("Enter");
            await expectFocusIn(page, "Notes");
        });

        test("are clicked: a name opens its menu, an item's chosen, elsewhere shuts it", async ({
            page,
        }) => {
            await openDemo(page);
            await page.getByRole("menuitem", { name: "File" }).click();
            await expect(page.getByRole("menu", { name: "File" })).toBeVisible();
            await expectCellsAgree(page);
            const desktop = await cellCentre(page, 70, 3);
            await page.mouse.click(desktop.x, desktop.y);
            await expect(page.getByRole("menu")).toHaveCount(0);
            await page.getByRole("menuitem", { name: "File" }).click();
            await page.getByRole("menuitem", { name: "New window" }).click();
            await expectFocusIn(page, "Window 3");
            await expectCellsAgree(page);
        });
    });

    test("shows a Mac's Option key where a PC has Alt, and takes it", async ({ page }) => {
        await openDemo(page, "mac");
        await expect(rows(page).last()).toContainText(
            "Opt+X Exit  F10 Menu  F6 Next  Opt+F3 Close",
        );
        await expect(page.getByRole("button", { name: "Exit" })).toHaveAttribute(
            "aria-keyshortcuts",
            "Alt+X",
        );
        await page.keyboard.press("Alt+KeyF");
        await expect(page.getByRole("menu", { name: "File" })).toBeVisible();
        await expect(rows(page).nth(5)).toContainText("Exit    Opt+X");
        await page.keyboard.press("Escape");
        await page.keyboard.press("Escape");
        await page.keyboard.press("Alt+KeyX");
        await expect(page).not.toHaveURL(/\?tui/);
    });

    test("meets WCAG 2.2 AA, as axe checks it", async ({ page }) => {
        await openDemo(page);
        await expectAccessible(page);
    });

    test("has targets big enough to hit", async ({ page }) => {
        await openDemo(page);
        await expectTargetsBigEnough(page);
    });

    test("fills the window with cells, and keeps windows in it as it's made smaller", async ({
        page,
    }) => {
        await page.setViewportSize({ width: 1400, height: 720 });
        await pretendPlatform(page, "pc");
        await page.goto("./?tui");
        const access = page.locator(".tui-access");
        await expect(access).toHaveAttribute("data-tui-columns", "100");
        await expect(access).toHaveAttribute("data-tui-rows", "30");
        await expect(rows(page)).toHaveCount(30);
        const cells = await readCells(page);
        expect(cells[1]).toHaveLength(100);
        expect(cells[29]?.map((cell) => cell.char).join("")).toMatch(/^ {2}Alt\+X Exit/);
        await expect(page.getByRole("button", { name: "Exit" })).toHaveAttribute(
            "data-tui-cells",
            /^\d+,29,/,
        );
        // Ship's log, dragged to the right edge, comes back in as the window gets smaller
        const log = page.getByRole("group", { name: "Ship's log" });
        await expect(log).toHaveAttribute("data-tui-cells", "30,9,44,13");
        const from = await cellCentre(page, 40, 9);
        const to = await cellCentre(page, 66, 9);
        await page.mouse.move(from.x, from.y);
        await page.mouse.down();
        await page.mouse.move(to.x, to.y, { steps: 4 });
        await page.mouse.up();
        await expect(log).toHaveAttribute("data-tui-cells", "56,9,44,13");
        await page.setViewportSize({ width: 1120, height: 600 });
        await expect(access).toHaveAttribute("data-tui-columns", "80");
        await expect(rows(page)).toHaveCount(25);
        await expect(log).toHaveAttribute("data-tui-cells", "36,9,44,13");
        await expectFocusIn(page, "Ship's log");
        await expectCellsAgree(page);
        await expectTargetsBigEnough(page);
    });

    test.describe("dialogs", () => {
        /** Opens the demo's dialog: F2, or File, Set course… */
        async function openDialog(page: Page) {
            await openDemo(page);
            await page.keyboard.press("F2");
            const dialog = page.getByRole("dialog", { name: "Set course" });
            await expect(dialog).toBeVisible();
            return dialog;
        }

        test("open in front, modal, the focus on the first control, and keep it", async ({
            page,
        }) => {
            const dialog = await openDialog(page);
            await expect(dialog).toHaveAttribute("aria-modal", "true");
            await expect(page.getByRole("textbox", { name: "Ship's name" })).toBeFocused();
            // everything else is inert: not there to be used, or read
            await expect(page.locator("[role=menubar]")).toHaveAttribute("inert", "");
            await expect(page.locator("[aria-label='Ship\\'s log']")).toHaveAttribute("inert", "");
            await expect(page.getByRole("group", { name: "Status line" })).toHaveAttribute(
                "inert",
                "",
            );
            await expectCellsAgree(page);
            // Tab goes round its controls, and never leaves it
            const visited: string[] = [];
            for (let i = 0; i < 6; i++) {
                await page.keyboard.press("Tab");
                visited.push(
                    await page.evaluate(() => {
                        const element = document.activeElement;
                        const inside = !!element?.closest("[role=dialog]");
                        return `${inside ? "" : "OUTSIDE "}${element?.getAttribute("role") ?? element?.tagName}`;
                    }),
                );
            }
            expect(visited).toEqual(["option", "document", "BUTTON", "BUTTON", "INPUT", "option"]);
            await expectCellsAgree(page);
            // F10, F6, Alt+X: none of them, while it's open
            await page.keyboard.press("F10");
            await page.keyboard.press("F6");
            await expect(dialog).toBeVisible();
            await expectFocusIn(page, "Set course");
            // Esc: it's gone, and the focus is back where it was
            await page.keyboard.press("Escape");
            await expect(dialog).toHaveCount(0);
            await expect(page.getByRole("document", { name: undefined }).last()).toBeFocused();
            await expectFocusIn(page, "Ship's log");
            await expect(page.locator("[inert]")).toHaveCount(0);
        });

        test("take typing, a choice from a list, and the default button's Enter", async ({
            page,
        }) => {
            await openDialog(page);
            const name = page.getByRole("textbox", { name: "Ship's name" });
            await page.keyboard.press("End");
            for (let i = 0; i < 7; i++) await page.keyboard.press("Backspace");
            await page.keyboard.type("Swift");
            await expect(name).toHaveValue("Swift");
            await expect(rows(page).nth(5)).toContainText("Swift");
            await page.keyboard.press("Tab");
            const list = page.getByRole("listbox", { name: "Destination" });
            await expect(list.getByRole("option", { name: "Alpha Centauri" })).toBeFocused();
            await page.keyboard.press("ArrowDown");
            await page.keyboard.press("ArrowDown");
            await expect(list.getByRole("option", { name: "Wolf 359" })).toBeFocused();
            await expect(list.getByRole("option", { name: "Wolf 359" })).toHaveAttribute(
                "aria-selected",
                "true",
            );
            await page.keyboard.press("s");
            await expect(list.getByRole("option", { name: "Sirius" })).toBeFocused();
            await expectCellsAgree(page);
            await page.keyboard.press("Tab");
            await expect(page.getByRole("document", { name: "Briefing" })).toBeFocused();
            const bar = page.getByRole("scrollbar").last();
            await expect(bar).toHaveAttribute("aria-valuenow", "0");
            await page.keyboard.press("PageDown");
            await expect(bar).not.toHaveAttribute("aria-valuenow", "0");
            await page.keyboard.press("Enter");
            await expect(page.getByRole("dialog")).toHaveCount(0);
            await expect(page.getByRole("document").last()).toContainText(
                "Course set for Sirius, by order of the Swift.",
            );
        });

        test("scroll a line with a click on an arrow, or beside it, in its hit area", async ({
            page,
        }) => {
            const dialog = await openDialog(page);
            const list = page.getByRole("listbox", { name: "Destination" });
            const top = await list.getAttribute("data-tui-cells").then((v) => v?.split(",")[1]);
            /** The first item showing: the one on the list's top row */
            const first = () => list.locator(`[data-tui-cells*=",${top},"]`).first().textContent();
            expect(await first()).toBe("Alpha Centauri");
            // (the list's: the dialog's first; Ship's log's, behind it, is inert)
            const down = dialog.getByRole("button", { name: "Scroll down" }).first();
            const area = await down.boundingBox();
            const cell = (await page.locator(".cells-frame").boundingBox())?.width ?? 0;
            // a cell's narrower than 24 pixels: its hit area's grown to 24, into the gap
            expect(cell / 80).toBeLessThan(24);
            expect(area?.width).toBeGreaterThanOrEqual(24);
            await down.click();
            await expect.poll(first).toBe("Barnard's Star");
            // beside the arrow's cells, but in its hit area: the same
            const [column, row] = ((await down.getAttribute("data-tui-cells")) ?? "")
                .split(",")
                .map(Number);
            const beside = await cellCentre(page, (column ?? 0) - 1, row ?? 0);
            const x = (area?.x ?? 0) + 1;
            expect(x).toBeLessThan(beside.x + cell / 80 / 2);
            expect(
                await page.evaluate(
                    ([px, py]) =>
                        document.elementFromPoint(px ?? 0, py ?? 0)?.getAttribute("aria-label") ??
                        document.elementFromPoint(px ?? 0, py ?? 0)?.textContent,
                    [x, beside.y],
                ),
            ).toBe("Scroll down");
            await page.mouse.click(x, beside.y);
            await expect.poll(first).toBe("Wolf 359");
            // the selection didn't move, nor the focus: the list has it now (it was clicked)
            await expect(list.getByRole("option", { name: "Alpha Centauri" })).toHaveAttribute(
                "aria-selected",
                "true",
            );
        });

        test("take the mouse: an item's clicked, the wheel scrolls, a button's pressed", async ({
            page,
        }) => {
            await openDialog(page);
            await page.getByRole("option", { name: "Ross 154" }).click();
            await expect(page.getByRole("option", { name: "Ross 154" })).toBeFocused();
            await expectCellsAgree(page);
            const briefing = page.getByRole("document", { name: "Briefing" });
            const bar = page.getByRole("scrollbar").last();
            const box = await briefing.boundingBox();
            await page.mouse.move((box?.x ?? 0) + 20, (box?.y ?? 0) + 20);
            await page.mouse.wheel(0, 200);
            await expect(bar).not.toHaveAttribute("aria-valuenow", "0");
            // a press elsewhere (on the desktop behind) does nothing
            await page.mouse.click(5, 300);
            await expect(page.getByRole("dialog")).toBeVisible();
            await page.getByRole("button", { name: "OK" }).click();
            await expect(page.getByRole("dialog")).toHaveCount(0);
            await expect(page.getByRole("document").last()).toContainText(
                "Course set for Ross 154",
            );
        });

        test("meet WCAG 2.2 AA, as axe checks them, with targets big enough", async ({ page }) => {
            await openDialog(page);
            await expectAccessible(page);
            await expectTargetsBigEnough(page);
        });
    });

    test("keeps its cells big enough when the window is small (or zoomed), and scrolls to the focus", async ({
        page,
    }) => {
        await page.setViewportSize({ width: 640, height: 360 });
        await openDemo(page);
        const height = (await rows(page).first().boundingBox())?.height ?? 0;
        expect(height).toBeGreaterThanOrEqual(24);
        const box = page.locator(".tui-box");
        const [scroll, client] = await box.evaluate((element) => [
            element.scrollHeight,
            element.clientHeight,
        ]);
        expect(scroll).toBeGreaterThan(client);
        // the focus is scrolled into view: a window at the far bottom right
        await expect(page.getByRole("group", { name: "Ship's log" })).toBeInViewport({
            ratio: 0.2,
        });
        await page.keyboard.press("F6");
        await expect(page.getByRole("group", { name: "Notes" })).toBeInViewport({ ratio: 0.2 });
        await page.getByRole("button", { name: "Next" }).click();
        await expectFocusIn(page, "Ship's log");
        await expectTargetsBigEnough(page);
    });
});
