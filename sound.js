// Load after mq_js_bundle.js. Call pitonEnableAudio synchronously on the
// start button's click, even when the WebAssembly module is still loading.
(() => {
    "use strict";
    let context, music, bus;
    let volume = 0;
    const clips = [null]; // Sound(0) is reserved for the long music loop.

    function setVolume(value) {
        volume = value;
        if (bus) bus.gain.value = value;
    }

    function resume() {
        if (!context || document.hidden) return;
        if (context.state !== "running") context.resume().catch(() => {});
        if (music && volume && music.paused && !music.error) {
            // Safari can require another tap after a system interruption.
            music.play().catch(() => {});
        }
    }

    function suspend() {
        if (music) music.pause();
        if (context) context.suspend().catch(() => {});
    }

    async function retryMusic() {
        // A static host or offline cache may not handle Safari's byte-range
        // probes. Retry once with a local copy of the compressed track.
        try {
            const response = await fetch("music.m4a");
            if (!response.ok) throw new Error("HTTP " + response.status);
            const track = new Blob([await response.blob()], {type: "audio/mp4"});
            music.src = URL.createObjectURL(track);
            resume();
        } catch (error) {
            console.warn("Piton: soundtrack unavailable", error);
        }
    }

    function playClip(clip, gain, looped) {
        if (looped) clip.loopGain = gain;
        if (!clip.buffer || clip.loop || (!looped && document.hidden)) return;
        const source = context.createBufferSource();
        const level = context.createGain();
        source.buffer = clip.buffer;
        source.loop = !!looped;
        level.gain.value = gain;
        source.connect(level);
        level.connect(context.destination);
        source.onended = () => {
            source.disconnect();
            level.disconnect();
        };
        if (looped) clip.loop = source;
        source.start();
    }

    async function decode(clip) {
        // Take a fresh view each time. Wasm memory can grow between loading
        // the embedded clips and the user's first tap.
        try {
            const wav = wasm_memory.buffer.slice(clip.ptr, clip.ptr + clip.len);
            clip.buffer = await context.decodeAudioData(wav);
            // Only wind should be queued. Never replay a backlog of shots.
            if (clip.loopGain) playClip(clip, clip.loopGain, true);
        } catch (error) {
            console.warn("Piton: unable to decode effect", error);
        }
    }

    window.pitonEnableAudio = () => {
        if (context) return resume();
        try {
            const AudioContext = window.AudioContext || window.webkitAudioContext;
            context = new AudioContext();
            resume();
        } catch (error) {
            console.warn("Piton: audio unavailable", error);
            return;
        }
        try {
            // Stream the track instead of keeping a full stereo PCM copy in
            // memory. Use GainNode for ducking since iOS controls media volume.
            music = new Audio();
            music.addEventListener("error", retryMusic, {once: true});
            music.loop = true;
            bus = context.createGain();
            bus.gain.value = volume;
            context.createMediaElementSource(music).connect(bus);
            bus.connect(context.destination);
            music.src = "music.m4a";
            // Unlock the element inside this gesture. Gain stays zero if the
            // saved profile has muted the soundtrack or is not loaded yet.
            music.play().then(() => {
                if (!volume || document.hidden) music.pause();
            }).catch(() => {});
        } catch (error) {
            music = null;
            console.warn("Piton: soundtrack unavailable", error);
        }
        for (const clip of clips.slice(1)) decode(clip);
    };

    document.addEventListener("visibilitychange", () => document.hidden ? suspend() : resume());
    window.addEventListener("pagehide", suspend);
    window.addEventListener("pageshow", resume);
    for (const event of ["pointerup", "keydown"]) {
        document.addEventListener(event, resume, {capture: true, passive: true});
    }

    miniquad_add_plugin({
        name: "piton_audio",
        version: 1,
        register_plugin({env}) {
            env.piton_audio_load = (ptr, len) => {
                const clip = {ptr, len};
                if (context) decode(clip);
                return clips.push(clip) - 1;
            };
            env.piton_audio_play = (id, gain, looped) => {
                if (id) return playClip(clips[id], gain, looped);
                setVolume(gain);
                resume();
            };
            env.piton_audio_stop = id => {
                if (!id) {
                    setVolume(0);
                    if (music) music.pause();
                    return;
                }
                const clip = clips[id];
                clip.loopGain = 0;
                if (clip.loop) clip.loop.stop();
                clip.loop = null;
            };
            env.piton_music_gain = setVolume;
        },
    });
})();
