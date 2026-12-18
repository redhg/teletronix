import type { AudioFile, Cue, ResolvedSound } from "../../engine/index.ts";
import type { Recipe } from "../../engine/sound/recipe.ts";
import { renderRecipe, SAMPLE_RATE } from "../../engine/sound/sfxr.ts";
import { copyVoices, type VoiceName, type Voices } from "../../engine/sound/voices.ts";

/** Sounds the interface asks for directly, on top of the engine's cues. */
export type InterfaceCue =
    /** Choosing something: a link, a toggle, a command */
    | { type: "select" }
    /** A slider moving a step */
    | { type: "tick" }
    /** A key typed into a prompt */
    | { type: "keypress" }
    /** A command the prompt doesn't know */
    | { type: "error" };

export type SoundCue = Cue | InterfaceCue;

/** Longest a glitch sound runs, however long the glitch. */
const MAX_BURST = 3;
/** How many rendered recipes to keep, so repeated sounds aren't rendered again. */
const RECIPE_CACHE = 32;
/** How long one ambience takes to fade into the next, in seconds. */
const AMBIENCE_FADE = 1.5;

/**
 * Makes every sound on the fly with the Web Audio API: filtered noise, simple waves, a
 * mains hum; and plays a program's audio files, as sounds and as a background ambience.
 * Browsers only allow sound after the player has clicked or pressed a key, so it stays
 * silent until unlock() is called from such an event.
 *
 * Every number it uses comes from `voices` (see voices.ts), which can change at any time.
 */
export class Synth {
    private context: AudioContext | null = null;
    private master: GainNode | null = null;
    private noise: AudioBuffer | null = null;
    private settings: ResolvedSound | null = null;
    private muted = false;
    private voices: Voices;
    private lastKey = Number.NEGATIVE_INFINITY;
    private lastTick = Number.NEGATIVE_INFINITY;
    private hum: { oscillators: OscillatorNode[]; gains: GainNode[] } | null = null;
    private hiss: {
        source: AudioBufferSourceNode;
        filter: BiquadFilterNode;
        gain: GainNode;
    } | null = null;
    private hissLevel = 0;
    private rendered = new Map<string, AudioBuffer>();
    /** The program's sounds, by name (see Program.sounds). */
    private library: ReadonlyMap<string, Recipe> = new Map();
    /** The program's audio files, by name (see Program.audio). */
    private files: ReadonlyMap<string, AudioFile> = new Map();
    /** Audio files as fetched, then decoded, by address: each once. */
    private fetched = new Map<string, Promise<ArrayBuffer | null>>();
    private decoded = new Map<string, Promise<AudioBuffer | null>>();
    /** The ambience asked for, and the one playing (or loading, to play) */
    private wantedAmbience: string | null = null;
    private ambience: { name: string; source: AudioBufferSourceNode; gain: GainNode } | null = null;
    private loadingAmbience: string | null = null;

    constructor(voices: Voices = copyVoices()) {
        this.voices = voices;
    }

    get unlocked(): boolean {
        return this.context !== null;
    }

    /** Starts audio. Call from a click or key press. */
    unlock(): void {
        if (!this.context) {
            this.context = new AudioContext();
            this.master = this.context.createGain();
            this.master.connect(this.context.destination);
            this.noise = this.makeNoise(this.context);
            this.apply();
        }
        // resuming can fail harmlessly, e.g. if the page is being left
        this.context.resume().catch(() => {});
    }

    /**
     * Stops every sound and lets the audio go, e.g. when the player closes. The next unlock()
     * starts afresh.
     */
    close(): void {
        const { context } = this;
        if (!context) return;
        this.context = null;
        this.master = null;
        this.hum = null;
        this.hiss = null;
        this.ambience = null;
        this.loadingAmbience = null;
        this.rendered.clear();
        this.decoded.clear();
        context.close().catch(() => {});
    }

    /** Applies a program's sound settings, including its voices. */
    configure(settings: ResolvedSound | null, muted: boolean): void {
        this.settings = settings;
        this.muted = muted;
        if (settings) this.voices = settings.voices;
        this.apply();
    }

    /** The program's own sounds, for "sound" cues and replacing built-in sounds. */
    setLibrary(library: ReadonlyMap<string, Recipe>): void {
        this.library = library;
    }

    /** The program's audio files, for "sound" cues and ambience. */
    setFiles(files: ReadonlyMap<string, AudioFile>): void {
        this.files = files;
        this.apply();
    }

    /**
     * The audio file to loop in the background, by name, or null for none. It fades in, and
     * out into the next; it's fetched straight away, to be ready when sound can start.
     */
    setAmbience(name: string | null): void {
        this.wantedAmbience = name;
        const file = name === null ? undefined : this.files.get(name);
        if (file) void this.fetch(file.src);
        this.apply();
    }

    /** Replaces the voices; sounds already playing (the hum, the hiss) follow along. */
    setVoices(voices: Voices): void {
        this.voices = voices;
        this.apply();
    }

    /** A steady hiss under the static effect, at `level` (0 to 1). */
    setHiss(level: number): void {
        this.hissLevel = level;
        this.apply();
    }

    play(cue: SoundCue): void {
        const { context, settings } = this;
        if (!context || !settings || this.muted) return;
        const now = context.currentTime;

        switch (cue.type) {
            case "file":
                void this.playFile({ src: cue.src, volume: 1 });
                return;
            case "hang-up":
                this.hangUp();
                return;
            case "stop":
                this.stopSounds();
                return;
            case "sound": {
                const recipe = this.library.get(cue.name);
                if (recipe) this.playRecipe(recipe);
                const file = this.files.get(cue.name);
                if (file) void this.playFile(file);
                if (recipe || file || !settings.interface) return;
                if (cue.name === "modem-dial") this.dial(now, cue.text ?? "");
                if (cue.name === "modem-handshake")
                    this.handshake(now, (cue.duration ?? 5000) / 1000);
                return;
            }
            case "key":
            case "keypress":
                if (!settings.typing || now - this.lastKey < this.voices.key.gap) return;
                this.lastKey = now;
                this.voiceOrOwn("key", now);
                return;
            case "glitch":
                if (settings.glitch) this.voice("glitch", now, cue.duration / 1000);
                return;
            case "static":
                if (settings.static) this.voice("burst", now, cue.duration / 1000);
                return;
            case "dialog":
                if (settings.interface) this.voiceOrOwn(cue.alert ? "alert" : "dialog", now);
                return;
            case "select":
                if (settings.interface) this.voiceOrOwn("select", now);
                return;
            case "tick":
                if (!settings.interface || now - this.lastTick < this.voices.tick.gap) return;
                this.lastTick = now;
                this.voiceOrOwn("tick", now);
                return;
            case "error":
                if (settings.interface) this.voiceOrOwn("error", now);
                return;
        }
    }

    /** A built-in sound, or the program's own sound of the same name if it has one. */
    private voiceOrOwn(
        name: "key" | "select" | "tick" | "error" | "dialog" | "alert",
        at: number,
    ): void {
        const own = this.library.get(name);
        if (own) this.playRecipe(own);
        else this.voice(name, at);
    }

    /**
     * Plays a sound recipe (see src/engine/sound/recipe.ts), whatever the settings; callers
     * decide whether it should sound. Returns its length in seconds.
     */
    playRecipe(recipe: Recipe): number {
        const { context, master } = this;
        if (!context || !master) return 0;
        const key = JSON.stringify(recipe);
        let buffer = this.rendered.get(key);
        if (!buffer) {
            const samples = renderRecipe(recipe);
            buffer = context.createBuffer(1, Math.max(1, samples.length), SAMPLE_RATE);
            buffer.getChannelData(0).set(samples);
            this.rendered.set(key, buffer);
            // forget the oldest
            if (this.rendered.size > RECIPE_CACHE) {
                const oldest = this.rendered.keys().next().value;
                if (oldest !== undefined) this.rendered.delete(oldest);
            }
        }
        const source = context.createBufferSource();
        source.buffer = buffer;
        source.connect(master);
        this.track(source);
        source.start();
        return buffer.duration;
    }

    /** The one-off sounds playing (the program's own), so they can be stopped. */
    private playing = new Set<AudioBufferSourceNode>();

    private track(source: AudioBufferSourceNode): void {
        this.playing.add(source);
        source.addEventListener("ended", () => this.playing.delete(source));
    }

    /** Stops the one-off sounds playing: the program's own, and audio files (not the ambience). */
    stopSounds(): void {
        this.hangUp();
        for (const source of this.playing) {
            try {
                source.stop();
            } catch {
                // (already stopped)
            }
        }
        this.playing.clear();
    }

    /** Plays an audio file once, whatever the settings; callers decide whether it should sound. */
    async playFile(file: AudioFile): Promise<void> {
        const buffer = await this.load(file.src);
        const { context, master } = this;
        if (!buffer || !context || !master) return;
        const source = context.createBufferSource();
        source.buffer = buffer;
        const gain = context.createGain();
        gain.gain.value = file.volume;
        source.connect(gain).connect(master);
        this.track(source);
        source.start();
    }

    /** An audio file's data, fetched once (whether or not sound can start yet). */
    private fetch(src: string): Promise<ArrayBuffer | null> {
        let fetched = this.fetched.get(src);
        if (!fetched) {
            fetched = fetch(new URL(src, document.baseURI))
                .then((response) => {
                    if (!response.ok) throw new Error(String(response.status));
                    return response.arrayBuffer();
                })
                .catch((error: unknown) => {
                    console.warn(`Couldn't load the audio file ${src}: ${String(error)}`);
                    return null;
                });
            this.fetched.set(src, fetched);
        }
        return fetched;
    }

    /** An audio file, decoded once, ready to play (null until sound can start). */
    private load(src: string): Promise<AudioBuffer | null> {
        const { context } = this;
        if (!context) return Promise.resolve(null);
        let decoded = this.decoded.get(src);
        if (!decoded) {
            decoded = this.fetch(src).then((data) =>
                // (decoding takes the data over, so it gets a copy)
                data
                    ? context.decodeAudioData(data.slice(0)).catch((error: unknown) => {
                          console.warn(`Couldn't play the audio file ${src}: ${String(error)}`);
                          return null;
                      })
                    : null,
            );
            this.decoded.set(src, decoded);
        }
        return decoded;
    }

    /** Fades the ambience playing (if any) into `name`'s (if any). */
    private changeAmbience(name: string | null): void {
        const { context, master } = this;
        if (!context || !master) return;
        const now = context.currentTime;
        const file = name === null ? undefined : this.files.get(name);
        if (this.ambience && this.ambience.name === name && file) {
            // (its volume can change, e.g. in the editor)
            this.ambience.gain.gain.setTargetAtTime(file.volume, now, 0.05);
            return;
        }
        if (this.loadingAmbience === name && file) return;
        if (this.ambience) {
            const { source, gain } = this.ambience;
            gain.gain.cancelScheduledValues(now);
            gain.gain.setValueAtTime(gain.gain.value, now);
            gain.gain.setTargetAtTime(0, now, AMBIENCE_FADE / 4);
            source.stop(now + AMBIENCE_FADE);
            this.ambience = null;
        }
        this.loadingAmbience = file && name ? name : null;
        if (!file || !name) return;
        void this.load(file.src).then((buffer) => {
            // (by the time it's ready, it might be wanted no more)
            if (!buffer || this.loadingAmbience !== name || !this.context || !this.master) return;
            this.loadingAmbience = null;
            const at = this.context.currentTime;
            const source = this.context.createBufferSource();
            source.buffer = buffer;
            source.loop = true;
            const gain = this.context.createGain();
            gain.gain.setValueAtTime(0, at);
            gain.gain.setTargetAtTime(file.volume, at, AMBIENCE_FADE / 4);
            source.connect(gain).connect(this.master);
            source.start(at);
            this.ambience = { name, source, gain };
        });
    }

    /** Plays one voice now, whatever the settings (for the editor's sounds). */
    preview(name: Exclude<VoiceName, "hum" | "hiss">, duration = 1): void {
        if (!this.context) return;
        // (a modem needs longer to get going)
        this.voice(name, this.context.currentTime, name === "modem" ? 5 : duration);
    }

    // ─── Voices ─────────────────────────────────────────────────────────────

    private voice(name: Exclude<VoiceName, "hum" | "hiss">, at: number, duration = 1): void {
        const v = this.voices;
        switch (name) {
            case "key": {
                // a tiny burst of band-passed noise at a slightly random pitch
                const pitch = v.key.pitch + Math.random() * v.key.spread;
                this.noiseThrough(
                    this.filter("bandpass", pitch, v.key.q),
                    at,
                    v.key.length,
                    v.key.level,
                );
                return;
            }
            case "modem":
                this.handshake(at, duration);
                return;
            case "burst":
                this.noiseThrough(
                    this.filter("highpass", v.burst.highpass, v.burst.q),
                    at,
                    duration,
                    v.burst.level,
                );
                return;
            case "glitch":
                this.glitch(at, Math.min(duration, MAX_BURST));
                return;
            case "select":
                this.tone(at, v.select.from, v.select.length, v.select.wave, v.select.level);
                this.tone(
                    at + v.select.length,
                    v.select.to,
                    v.select.length,
                    v.select.wave,
                    v.select.level,
                );
                return;
            case "tick":
                this.tone(at, v.tick.pitch, v.tick.length, v.tick.wave, v.tick.level);
                return;
            case "dialog":
                this.tone(at, v.dialog.pitch, v.dialog.length, v.dialog.wave, v.dialog.level);
                return;
            case "alert":
                this.tone(at, v.alert.from, v.alert.length, v.alert.wave, v.alert.level);
                this.tone(
                    at + v.alert.length,
                    v.alert.to,
                    v.alert.length,
                    v.alert.wave,
                    v.alert.level,
                );
                return;
            case "error":
                this.tone(at, v.error.pitch, v.error.length, v.error.wave, v.error.level);
                return;
        }
    }

    /** Digital crackle: noise gated in random stutters, over a hopping tone. */
    private glitch(at: number, duration: number): void {
        const context = this.context as AudioContext;
        const g = this.voices.glitch;
        const gate = context.createGain();
        gate.gain.value = 0;
        const osc = context.createOscillator();
        const oscGain = context.createGain();
        osc.type = "square";
        oscGain.gain.value = g.tone;
        osc.connect(oscGain).connect(gate);

        const noise = context.createBufferSource();
        noise.buffer = this.noise;
        noise.loop = true;
        const band = this.filter("bandpass", g.band, 0.8);
        const noiseGain = context.createGain();
        noiseGain.gain.value = g.level;
        noise.connect(band).connect(noiseGain).connect(gate);
        gate.connect(this.master as GainNode);

        for (let t = 0; t < duration; t += g.stutter + Math.random() * g.stutterSpread) {
            // fewer, quieter stutters towards the end
            const fade = 1 - t / duration;
            const on = Math.random() < g.density * fade + 0.1;
            gate.gain.setValueAtTime(on ? fade : 0, at + t);
            osc.frequency.setValueAtTime(g.pitch + Math.random() * g.pitchSpread, at + t);
            band.frequency.setValueAtTime(g.band + Math.random() * g.bandSpread, at + t);
        }
        gate.gain.setValueAtTime(0, at + duration);
        osc.start(at);
        noise.start(at, Math.random());
        osc.stop(at + duration);
        noise.stop(at + duration);
    }

    // ─── The modem ──────────────────────────────────────────────────────────

    /** The phone line the modem's on, while it's on it. */
    private line: GainNode | null = null;

    /** Takes the phone off the hook: everything on it sounds through a phone's narrow band. */
    private openLine(at: number): GainNode {
        this.hangUp();
        const context = this.context as AudioContext;
        const line = context.createGain();
        line.gain.setValueAtTime(1, at);
        line.connect(this.filter("highpass", 300, 0.7))
            .connect(this.filter("lowpass", 3400, 0.7))
            .connect(this.master as GainNode);
        this.line = line;
        return line;
    }

    /** Puts the phone down, cutting off whatever's on the line. */
    private hangUp(): void {
        const { context, line } = this;
        if (!context || !line) return;
        line.gain.setTargetAtTime(0, context.currentTime, 0.01);
        setTimeout(() => line.disconnect(), 100);
        this.line = null;
    }

    /** Steady tones on the line, all at once, from `at` for `length` seconds. */
    private hold(line: AudioNode, at: number, length: number, level: number, pitches: number[]) {
        const context = this.context as AudioContext;
        const gain = context.createGain();
        gain.gain.setValueAtTime(0, at);
        gain.gain.linearRampToValueAtTime(level, at + 0.005);
        gain.gain.setValueAtTime(level, at + length - 0.005);
        gain.gain.linearRampToValueAtTime(0, at + length);
        gain.connect(line);
        for (const pitch of pitches) {
            const osc = context.createOscillator();
            osc.frequency.value = pitch;
            osc.connect(gain);
            osc.start(at);
            osc.stop(at + length);
        }
    }

    /** A dial tone, the number's digits (the last of them, as touch tones), and a ring. */
    private dial(at: number, text: string): void {
        const level = this.voices.modem.dialLevel;
        if (level <= 0) return;
        const line = this.openLine(at);
        this.hold(line, at, 0.6, level, [350, 440]);
        let time = at + 0.7;
        for (const digit of text.replace(/[^0-9*#]/g, "").slice(-11)) {
            const key = "123456789*0#".indexOf(digit);
            const row = [697, 770, 852, 941][Math.floor(key / 3)] ?? 697;
            const column = [1209, 1336, 1477][key % 3] ?? 1209;
            this.hold(line, time, 0.08, level, [row, column]);
            time += 0.13;
        }
        this.hold(line, time + 0.4, 1, level * 0.7, [440, 480]);
    }

    /**
     * Two modems finding each other, over `duration` seconds: the answer tone, the two of
     * them warbling at each other, a pair of bongs, then the rush of data until they connect.
     */
    private handshake(at: number, duration: number): void {
        const level = this.voices.modem.level;
        if (level <= 0 || duration <= 0.1) return;
        const context = this.context as AudioContext;
        const line = this.openLine(at);
        const when = (part: number) => at + part * duration;
        // answer tone, with its little hiccup
        this.hold(line, when(0), duration * 0.11, level * 0.6, [2100]);
        this.hold(line, when(0.115), duration * 0.07, level * 0.6, [2100]);
        // each sends a little data to the other, a pitch at a time
        const warble = (from: number, to: number, low: number, high: number) => {
            const osc = context.createOscillator();
            const gain = context.createGain();
            gain.gain.value = level * 0.5;
            for (let time = when(from); time < when(to); time += 1 / 75) {
                osc.frequency.setValueAtTime(Math.random() < 0.5 ? low : high, time);
            }
            osc.connect(gain).connect(line);
            osc.start(when(from));
            osc.stop(when(to));
        };
        warble(0.2, 0.28, 1650, 1850);
        warble(0.26, 0.36, 980, 1180);
        this.hold(line, when(0.37), duration * 0.08, level * 0.35, [1200, 2400]);
        // the bongs
        for (const part of [0.46, 0.51]) {
            this.hold(line, when(part), duration * 0.035, level * 0.5, [600, 1500, 3000]);
        }
        // and the data itself: noise, changing pitch as they settle on a speed
        const noise = context.createBufferSource();
        noise.buffer = this.noise;
        noise.loop = true;
        const band = this.filter("bandpass", 1200, 0.8);
        const gain = context.createGain();
        gain.gain.setValueAtTime(0, at);
        for (const [part, pitch, loud] of [
            [0.56, 1200, 2.6],
            [0.66, 2300, 2],
            [0.7, 1800, 3.6],
            [0.84, 1500, 3],
        ] as const) {
            gain.gain.setValueAtTime(level * loud, when(part));
            band.frequency.setValueAtTime(pitch, when(part));
        }
        gain.gain.setValueAtTime(level * 3, when(0.97));
        gain.gain.linearRampToValueAtTime(0, when(1));
        noise.connect(band).connect(gain).connect(line);
        noise.start(at, Math.random());
        noise.stop(when(1));
        this.hold(line, when(0.56), duration * 0.1, level * 0.2, [1800]);
    }

    private tone(
        at: number,
        frequency: number,
        duration: number,
        type: OscillatorType,
        level: number,
    ): void {
        if (level <= 0) return;
        const context = this.context as AudioContext;
        const osc = context.createOscillator();
        const gain = context.createGain();
        osc.type = type;
        osc.frequency.value = frequency;
        gain.gain.setValueAtTime(level, at);
        gain.gain.exponentialRampToValueAtTime(0.0001, at + duration);
        osc.connect(gain).connect(this.master as GainNode);
        osc.start(at);
        osc.stop(at + duration + 0.01);
    }

    // ─── Plumbing ───────────────────────────────────────────────────────────

    private filter(type: BiquadFilterType, frequency: number, q: number): BiquadFilterNode {
        const filter = (this.context as AudioContext).createBiquadFilter();
        filter.type = type;
        filter.frequency.value = frequency;
        filter.Q.value = q;
        return filter;
    }

    private noiseThrough(filter: AudioNode, at: number, duration: number, level: number): void {
        if (level <= 0) return;
        const context = this.context as AudioContext;
        const source = context.createBufferSource();
        source.buffer = this.noise;
        const gain = context.createGain();
        gain.gain.setValueAtTime(level, at);
        gain.gain.exponentialRampToValueAtTime(0.0001, at + duration);
        source
            .connect(filter)
            .connect(gain)
            .connect(this.master as GainNode);
        source.start(at, Math.random());
        source.stop(at + duration + 0.01);
    }

    private makeNoise(context: AudioContext): AudioBuffer {
        const buffer = context.createBuffer(1, context.sampleRate * 2, context.sampleRate);
        const data = buffer.getChannelData(0);
        for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
        return buffer;
    }

    /** Brings the volume, the hum and the hiss in line with the settings and voices. */
    private apply(): void {
        const { context, master, settings } = this;
        if (!context || !master) return;
        const now = context.currentTime;
        const on = settings !== null && !this.muted;
        master.gain.setTargetAtTime(on ? (settings?.volume ?? 0) : 0, now, 0.02);

        // the hum: mains, its harmonic, and the flyback whine
        const h = this.voices.hum;
        const humVoices: [number, number][] = [
            [h.mains, h.mainsLevel],
            [h.mains * 2, h.harmonicLevel],
            [h.whine, h.whineLevel],
        ];
        const wantHum = on && settings?.hum === true;
        if (wantHum && !this.hum) {
            const oscillators: OscillatorNode[] = [];
            const gains: GainNode[] = [];
            for (const [frequency, level] of humVoices) {
                const osc = context.createOscillator();
                const gain = context.createGain();
                osc.frequency.value = frequency;
                gain.gain.value = level;
                osc.connect(gain).connect(master);
                osc.start();
                oscillators.push(osc);
                gains.push(gain);
            }
            this.hum = { oscillators, gains };
        } else if (!wantHum && this.hum) {
            for (const osc of this.hum.oscillators) osc.stop();
            this.hum = null;
        } else if (this.hum) {
            humVoices.forEach(([frequency, level], i) => {
                this.hum?.oscillators[i]?.frequency.setTargetAtTime(frequency, now, 0.02);
                this.hum?.gains[i]?.gain.setTargetAtTime(level, now, 0.02);
            });
        }

        // the hiss under the static effect
        const hissLevel = on && settings?.static ? this.hissLevel * this.voices.hiss.level : 0;
        if (hissLevel > 0 && !this.hiss) {
            const source = context.createBufferSource();
            source.buffer = this.noise;
            source.loop = true;
            const filter = this.filter("highpass", this.voices.hiss.highpass, 0.5);
            const gain = context.createGain();
            gain.gain.value = 0;
            source.connect(filter).connect(gain).connect(master);
            source.start();
            this.hiss = { source, filter, gain };
        }
        if (this.hiss) {
            this.hiss.filter.frequency.setTargetAtTime(this.voices.hiss.highpass, now, 0.05);
            this.hiss.gain.gain.setTargetAtTime(hissLevel, now, 0.1);
        }

        // the ambience, if the program has one and it's on
        this.changeAmbience(on && settings?.ambience ? this.wantedAmbience : null);
    }
}
