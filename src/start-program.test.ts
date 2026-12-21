import { describe, expect, it } from "vitest";
import { withStartProgram } from "./start-program.ts";

describe("a build's start program", () => {
    it("is opened at the address alone", () => {
        expect(withStartProgram("", "airlock")).toBe("?data=airlock");
    });

    it("leaves any other address as it is", () => {
        expect(withStartProgram("?data=sample", "airlock")).toBe("?data=sample");
        expect(withStartProgram("?join=BCDF-1234", "airlock")).toBe("?join=BCDF-1234");
        expect(withStartProgram("?edit", "airlock")).toBe("?edit");
    });

    it("leaves the start page there, without one", () => {
        expect(withStartProgram("", undefined)).toBe("");
        expect(withStartProgram("", "")).toBe("");
    });
});
