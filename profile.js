// Classic script, after mq_js_bundle.js and before load().
(() => {
    "use strict";
    const key = "piton.dimak.profile.v1";
    const backup = key + ".backup";
    const encoder = new TextEncoder();
    const decoder = new TextDecoder();
    let storage;
    let temporary;

    function useTemporaryStorage() {
        storage = null;
        const notice = document.createElement("div");
        notice.setAttribute("role", "status");
        notice.textContent = "Хранилище недоступно. Прогресс сохранится только до перезагрузки страницы.";
        notice.style.cssText = `
            position:fixed; left:50%; transform:translateX(-50%);
            top:max(12px,env(safe-area-inset-top)); z-index:9999; pointer-events:none;
            width:max-content; max-width:85vw; padding:9px 14px; border-radius:12px;
            background:#071c36; color:white; text-align:center; font:600 14px/1.35 system-ui;
        `;
        document.body.appendChild(notice);
        setTimeout(() => notice.remove(), 6000);
    }

    function read(isBackup, address, capacity) {
        let value = temporary;
        if (storage) {
            try {
                value = storage.getItem(isBackup ? backup : key);
            } catch {
                useTemporaryStorage();
            }
        }
        if (!value || value.length > capacity) return 0;
        const bytes = encoder.encode(value);
        if (bytes.length > capacity) return 0;
        new Uint8Array(wasm_memory.buffer, address, bytes.length).set(bytes);
        return bytes.length;
    }

    function write(address, length) {
        // Keep the entire receipt together. Do not parse u64 values in JS.
        const value = decoder.decode(new Uint8Array(wasm_memory.buffer, address, length));
        if (storage) {
            try {
                storage.setItem(key, value);
            } catch {
                useTemporaryStorage();
            }
        }
        if (storage) {
            try {
                storage.setItem(backup, value);
            } catch {
                // The primary transaction has already committed.
            }
        } else {
            temporary = value;
        }
        return 1;
    }

    miniquad_add_plugin({
        name: "piton_profile",
        version: 1,
        register_plugin({env}) {
            env.piton_profile_read = read;
            env.piton_profile_write = write;
        },
        on_init() {
            try {
                storage = window.localStorage;
            } catch {
                storage = null;
            }
            if (!storage) useTemporaryStorage();
            const flush = () => wasm_exports.piton_flush_profile();
            window.addEventListener("pagehide", flush);
            document.addEventListener("visibilitychange", () => {
                if (document.hidden) flush();
            });
        }
    });
})();
