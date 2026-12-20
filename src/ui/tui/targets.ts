// Where clicks land: each target's hit area is its cells, grown to 24 CSS pixels each way where
// that doesn't reach another target, so small ones are easier to hit (WCAG 2.5.8). The hit
// area is the accessible element's box, and only it takes clicks for its view, so a click
// anywhere in it, on the cells or around them, does the same.

/** The least size of a target, in CSS pixels (WCAG 2.5.8, AA) */
export const TARGET_SIZE = 24;

export interface Box {
    left: number;
    top: number;
    width: number;
    height: number;
}

const overlaps = (a: Box, b: Box) =>
    a.left < b.left + b.width &&
    b.left < a.left + a.width &&
    a.top < b.top + b.height &&
    b.top < a.top + a.height;

/**
 * Each target's hit area: its own box, grown about its middle to `size` each way where it's
 * smaller, inside `within`, and never over another target's box or hit area.
 */
export function hitAreas(
    targets: readonly { id: string; box: Box }[],
    within: Box,
    size = TARGET_SIZE,
): Map<string, Box> {
    const areas = new Map<string, Box>();
    for (const { id, box } of targets) {
        const others = targets
            .filter((other) => other.id !== id)
            .map((other) => areas.get(other.id) ?? other.box);
        const fits = (area: Box) =>
            !others.some((other) => overlaps(area, other)) &&
            area.left >= within.left &&
            area.top >= within.top &&
            area.left + area.width <= within.left + within.width &&
            area.top + area.height <= within.top + within.height;
        let area = box;
        // across, then down: each only if it fits
        if (box.width < size) {
            const wider = { ...area, left: area.left - (size - area.width) / 2, width: size };
            if (fits(wider)) area = wider;
        }
        if (box.height < size) {
            const taller = { ...area, top: area.top - (size - area.height) / 2, height: size };
            if (fits(taller)) area = taller;
        }
        areas.set(id, area);
    }
    return areas;
}

/**
 * Targets smaller than `size` either way that fail WCAG 2.5.8's spacing exception: a circle
 * `size` across, on the middle of each, reaches another target, or another one's circle.
 * Returns their ids.
 */
export function spacingProblems(
    targets: readonly { id: string; box: Box }[],
    size = TARGET_SIZE,
): string[] {
    const radius = size / 2;
    const small = (box: Box) => box.width < size || box.height < size;
    const middle = (box: Box) => ({ x: box.left + box.width / 2, y: box.top + box.height / 2 });
    const problems: string[] = [];
    for (const target of targets) {
        if (!small(target.box)) continue;
        const centre = middle(target.box);
        const bad = targets.some((other) => {
            if (other === target) return false;
            // the circle and the other target
            const nearX = Math.max(
                other.box.left,
                Math.min(centre.x, other.box.left + other.box.width),
            );
            const nearY = Math.max(
                other.box.top,
                Math.min(centre.y, other.box.top + other.box.height),
            );
            if (Math.hypot(centre.x - nearX, centre.y - nearY) < radius) return true;
            // the circle and the other's circle
            if (!small(other.box)) return false;
            const theirs = middle(other.box);
            return Math.hypot(centre.x - theirs.x, centre.y - theirs.y) < size;
        });
        if (bad) problems.push(target.id);
    }
    return problems;
}
