// Miniquad already forwards touch identifiers, phases, DPI and focus events.
// Register only the device information its browser backend doesn't expose.
(() => {
    // Keep the trigger consistent for the entire game, even if a mouse is
    // paired mid-round. The next page load picks up a new primary pointer.
    const touch = matchMedia("(pointer: coarse)").matches ||
        (!matchMedia("(pointer: fine)").matches && navigator.maxTouchPoints > 0);
    let side = 0, bottom = 0;
    function measure(rect) {
        side = rect.width;
        bottom = rect.height;
    }

    miniquad_add_plugin({
        name: "piton_controls",
        version: 1,
        register_plugin({env}) {
            env.piton_touch_mode = () => touch ? 1 : 0;
            env.piton_safe_side = () => side;
            env.piton_safe_bottom = () => bottom;
        },
        on_init() {
            const game = document.getElementById("glcanvas");
            game.focus({preventScroll: true});
            game.addEventListener("pointerdown", () => {
                if (document.activeElement !== game) game.focus({preventScroll: true});
            });

            // Read the insets once, then observe their size. Rotating a phone
            // or collapsing Safari's toolbar can change them without a resize
            // of the canvas. No computed styles are queried in the game loop.
            const probe = document.createElement("div");
            probe.style.cssText = `
                position: fixed; top: 0; left: 0; visibility: hidden;
                pointer-events: none; padding: 0; margin: 0; border: 0;
            `;
            document.body.appendChild(probe);
            function alignInsets() {
                // With a clockwise canvas rotation, the game's left and
                // right correspond to screen top and bottom respectively.
                const rotated = document.body.hasAttribute("data-rotated");
                const inset = edge => `env(safe-area-inset-${edge}, 0px)`;
                const [l, r, b] = rotated ? ["top", "bottom", "left"] : ["left", "right", "bottom"];
                probe.style.width = `max(${inset(l)}, ${inset(r)})`;
                probe.style.height = inset(b);
                measure(probe.getBoundingClientRect());
            }
            alignInsets();
            new MutationObserver(alignInsets).observe(document.body, {
                attributes: true, attributeFilter: ["data-rotated"],
            });
            new ResizeObserver(([entry]) => measure(entry.contentRect)).observe(probe);
        },
    });
})();
