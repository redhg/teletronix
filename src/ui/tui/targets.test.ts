import { describe, expect, it } from "vitest";
import { hitAreas, spacingProblems } from "./targets.ts";

const ROOM = { left: 0, top: 0, width: 1000, height: 1000 };

describe("hit areas", () => {
    it("leave a target that's big enough as it is", () => {
        const box = { left: 10, top: 10, width: 40, height: 24 };
        expect(hitAreas([{ id: "a", box }], ROOM).get("a")).toEqual(box);
    });

    it("grow a small target to 24 pixels each way, about its middle", () => {
        const box = { left: 100, top: 100, width: 12, height: 16 };
        expect(hitAreas([{ id: "a", box }], ROOM).get("a")).toEqual({
            left: 94,
            top: 96,
            width: 24,
            height: 24,
        });
    });

    it("never over another target, nor out of the room", () => {
        const a = { left: 100, top: 100, width: 12, height: 24 };
        // right beside it: no room to grow across
        const b = { left: 112, top: 100, width: 40, height: 24 };
        expect(
            hitAreas(
                [
                    { id: "a", box: a },
                    { id: "b", box: b },
                ],
                ROOM,
            ).get("a"),
        ).toEqual(a);
        const corner = { left: 0, top: 0, width: 12, height: 12 };
        expect(hitAreas([{ id: "c", box: corner }], ROOM).get("c")).toEqual(corner);
    });

    it("of two small neighbors don't overlap", () => {
        const a = { left: 100, top: 100, width: 12, height: 24 };
        const b = { left: 120, top: 100, width: 12, height: 24 };
        const areas = hitAreas(
            [
                { id: "a", box: a },
                { id: "b", box: b },
            ],
            ROOM,
        );
        const [first, second] = [areas.get("a"), areas.get("b")];
        expect((first?.left ?? 0) + (first?.width ?? 0)).toBeLessThanOrEqual(second?.left ?? 0);
    });
});

describe("WCAG 2.5.8's spacing", () => {
    it("is no matter for targets 24 pixels or more", () => {
        const a = { left: 0, top: 0, width: 24, height: 24 };
        const b = { left: 24, top: 0, width: 24, height: 24 };
        expect(
            spacingProblems([
                { id: "a", box: a },
                { id: "b", box: b },
            ]),
        ).toEqual([]);
    });

    it("finds a small target too near another", () => {
        const small = { left: 100, top: 100, width: 10, height: 10 };
        const near = { left: 112, top: 100, width: 30, height: 30 };
        const far = { left: 200, top: 100, width: 30, height: 30 };
        expect(
            spacingProblems([
                { id: "s", box: small },
                { id: "n", box: near },
            ]),
        ).toEqual(["s"]);
        expect(
            spacingProblems([
                { id: "s", box: small },
                { id: "f", box: far },
            ]),
        ).toEqual([]);
    });

    it("finds two small targets whose circles meet", () => {
        const a = { left: 100, top: 100, width: 10, height: 10 };
        const b = { left: 120, top: 100, width: 10, height: 10 };
        expect(
            spacingProblems([
                { id: "a", box: a },
                { id: "b", box: b },
            ]),
        ).toEqual(["a", "b"]);
    });
});
