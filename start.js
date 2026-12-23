// The app owns the clock, while miniquad owns the canvas and event listeners.
(() => {
    "use strict";
    const intro = document.querySelector("#intro");
    const start = document.querySelector("#start");
    const loading = document.querySelector("#progress");
    const status = document.querySelector("#status");
    let ready = false, running = false, failed = false, rotated = false;
    let last = 0, rate = 60;

    function fail(message, error) {
        if (failed) return;
        failed = true;
        if (error) console.error(error);
        intro.hidden = false;
        loading.hidden = true;
        start.querySelector("span").textContent = "Повторить";
        document.querySelector("#failure").textContent = message;
        start.disabled = false;
    }

    canvas.addEventListener("webglcontextlost", () =>
        fail("Браузер остановил графику. Перезапусти игру."));
    const narrow = document.querySelector("#narrow");
    const expand = document.querySelector("#expand");
    if (document.fullscreenEnabled) {
        expand.hidden = false;
        expand.onclick = () => document.documentElement.requestFullscreen().catch(() => {
            expand.hidden = true;
        });
    }
    const touchScreen = matchMedia("(pointer: coarse)").matches ||
        (!matchMedia("(pointer: fine)").matches && navigator.maxTouchPoints > 0);
    function layout() {
        // The game can be played sideways even with iOS orientation lock on.
        rotated = touchScreen && innerWidth < innerHeight;
        // A narrow desktop sidebar is not a phone. Keep its controls upright.
        const compact = !touchScreen && innerWidth < innerHeight;
        document.body.toggleAttribute("data-compact", compact);
        narrow.hidden = !compact || !running;
        document.body.toggleAttribute("data-rotated", rotated);
    }
    layout();
    window.addEventListener("resize", layout);
    const normalPosition = mouse_relative_position;
    mouse_relative_position = (x, y) => {
        if (!rotated) return normalPosition(x, y);
        const box = canvas.getBoundingClientRect();
        return { x: (y - box.top) * dpi_scale(), y: (box.right - x) * dpi_scale() };
    };

    // The Rust side and pointer mapping must agree on logical pixels.
    // Avoid a full 3x framebuffer plus depth buffer on Retina phones.
    const realDpi = dpi_scale;
    dpi_scale = importObject.env.dpi_scale = () => Math.min(realDpi(), 2);

    const image2d = importObject.env.glTexImage2D;
    importObject.env.glTexImage2D = (target, level, internal, w, h, border, format, type, data) => {
        // GLES 2 accepts unsized depth. WebGL 2 requires a sized internal format.
        if (internal === gl.DEPTH_COMPONENT && type === gl.UNSIGNED_SHORT) internal = gl.DEPTH_COMPONENT16;
        image2d(target, level, internal, w, h, border, format, type, data);
    };

    importObject.env.piton_present = fps => { rate = fps; ready = true; };
    function tick(time) {
        if (failed) return;
        const period = 1000 / rate;
        if (!ready || (running && time - last >= period - 1.5)) {
            last = Math.max(last + period, time - 1.5);
            try {
                wasm_exports.frame();
            } catch (error) {
                fail("Не удалось отрисовать игру. Перезагрузи страницу.", error);
                return;
            }
        }
        if (ready && !running) {
            loading.hidden = true;
            start.disabled = false;
            return; // Stay idle until the user actually starts the game.
        }
        requestAnimationFrame(tick);
    }
    animation = tick;
    function play() {
        if (failed) return location.reload();
        if (!ready || running) return;
        window.pitonEnableAudio();
        running = true;
        intro.hidden = true;
        layout();
        canvas.focus({preventScroll:true});
        requestAnimationFrame(tick);
    }
    start.addEventListener("click", play);
    window.addEventListener("keydown", event => {
        if (event.key === "Enter" && !event.repeat && !running && !start.disabled) {
            event.preventDefault();
            event.stopImmediatePropagation();
            play();
        }
    }, true);

    async function boot() {
        if (!window.WebAssembly || !canvas.getContext("webgl2", {alpha:false, antialias:false})) {
            fail("Для игры нужен браузер с WebGL 2. Открой ссылку в Safari или Chrome.");
            return;
        }
        register_plugins(plugins);
        const response = await fetch("piton.wasm");
        if (!response.ok) throw new Error("Wasm HTTP " + response.status);
        const chunks = [];
        let received = 0;
        const reader = response.body.getReader();
        while (true) {
            const {done, value} = await reader.read();
            if (done) break;
            chunks.push(value);
            received += value.byteLength;
            loading.style.setProperty("--done", Math.min(.95, received / 6643593));
        }
        status.textContent = "Готовим арену…";
        const data = await new Blob(chunks).arrayBuffer();
        const {instance} = await WebAssembly.instantiate(data, importObject);
        wasm_exports = instance.exports;
        wasm_memory = wasm_exports.memory;
        if (version !== wasm_exports.crate_version()) throw new Error("Miniquad version mismatch");
        init_plugins(plugins);
        instance.exports.main();
    }
    boot().catch(err => fail("Не удалось загрузить игру. Проверь подключение к интернету.", err));
})();
