import type { AccessNode } from "./access.ts";
import type { Surface } from "./surface.ts";
import { Group } from "./view.ts";

/** What's behind the windows: the theme's pattern, over and over. Windows go in it. */
export class Desktop extends Group {
    override raisesFocused = true;

    override draw(surface: Surface): void {
        const { width, height } = this.bounds;
        surface.fill(
            { x: 0, y: 0, width, height },
            surface.theme.desktopPattern,
            surface.style("desktop"),
        );
        super.draw(surface);
    }

    override access(): AccessNode | null {
        // (the pattern is decoration: only its windows are there to be read)
        const group = super.access();
        return group?.children?.length ? { ...group, role: "none" } : null;
    }
}
