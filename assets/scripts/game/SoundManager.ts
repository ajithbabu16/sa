import { AudioClip, AudioSource, director, Layers, Node, resources, sys } from 'cc';

const SOUND_NAMES = [
    'card_lift',
    'card_flip',
    'card_place',
    'card_shake',
    'category_match',
    'category_complete',
    'undo',
    'victory',
    'coin_hud_hit',
] as const;

type SoundName = (typeof SOUND_NAMES)[number];

/**
 * Cross-platform SoundManager:
 * - On Web / WebView / Preview (`!sys.isNative`): uses the original crisp procedural
 *   Web Audio API cardstock engine (`playPaperNoise` + layered harmonic `playTone`)
 *   so every sound matches exactly with zero harsh/unwanted WAV artifacts.
 * - On Native Android / iOS (`sys.isNative`): preloads and plays bundled `.wav`
 *   AudioClips via Cocos `AudioSource.playOneShot()` (since JSB has no Web Audio API).
 */
export class SoundManager {
    public static enabled = true;
    public static musicEnabled = true;

    private static ctx: AudioContext | null = null;
    private static audioSource: AudioSource | null = null;
    private static musicSource: AudioSource | null = null;
    private static musicClip: AudioClip | null = null;
    private static musicLoadStarted = false;
    private static musicUnlockedByGesture = false;
    private static clips: Partial<Record<SoundName, AudioClip>> = {};
    private static preloadStarted = false;

    /** Preloads SFX clips (native) AND looping background music (both Web and Native). */
    public static preload(parent?: Node): void {
        this.ensureMusicSource(parent);
        this.loadAndStartMusic();

        if (!sys.isNative) {
            // Keep crisp procedural Web Audio cardstock SFX on Web/Preview
            return;
        }

        if (!this.audioSource || !this.audioSource.isValid) {
            const host = new Node('SoundManagerHost');
            host.layer = Layers.Enum.UI_2D;
            const targetParent = parent && parent.isValid ? parent : director.getScene();
            if (targetParent) {
                targetParent.addChild(host);
            }
            this.audioSource = host.addComponent(AudioSource);
            this.audioSource.playOnAwake = false;
        }

        if (this.preloadStarted) return;
        this.preloadStarted = true;

        for (const name of SOUND_NAMES) {
            resources.load(`audio/${name}`, AudioClip, (err, clip) => {
                if (err || !clip) return;
                this.clips[name] = clip;
            });
        }
    }

    private static ensureMusicSource(parent?: Node): AudioSource | null {
        if (this.musicSource && this.musicSource.isValid) {
            return this.musicSource;
        }
        const scene = director.getScene();
        if (!scene && !parent) return null;
        const host = new Node('SoundManagerMusicHost');
        host.layer = Layers.Enum.UI_2D;
        // Attach to Scene root so director.addPersistRootNode works seamlessly across
        // LoadingScene -> GameScene with ZERO gap or music restart!
        if (scene) {
            scene.addChild(host);
            try {
                director.addPersistRootNode(host);
            } catch {
                // Ignore if already persisted or unsupported
            }
        } else if (parent && parent.isValid) {
            parent.addChild(host);
        }
        const src = host.addComponent(AudioSource);
        src.playOnAwake = false;
        src.loop = true;
        src.volume = 0.42;
        this.musicSource = src;
        return src;
    }

    private static loadAndStartMusic(): void {
        if (this.musicClip) {
            this.applyMusicState();
            return;
        }
        if (this.musicLoadStarted) return;
        this.musicLoadStarted = true;

        resources.load('audio/bg_music', AudioClip, (err, clip) => {
            if (err || !clip) {
                this.musicLoadStarted = false;
                return;
            }
            this.musicClip = clip;
            this.applyMusicState();
        });
    }

    /** Turns looping background music ON/OFF independently of SFX sound effects. */
    public static setMusicEnabled(enabled: boolean): void {
        this.musicEnabled = enabled;
        if (enabled) {
            this.loadAndStartMusic();
        }
        this.applyMusicState();
    }

    /** Ensures browser/WebView autoplay-blocked music begins cleanly on first user tap. */
    public static unlockAudioOnGesture(): void {
        if (this.musicUnlockedByGesture) return;
        this.musicUnlockedByGesture = true;
        if (this.musicEnabled) {
            this.applyMusicState();
        }
    }

    private static applyMusicState(): void {
        const src = this.ensureMusicSource();
        if (!src || !src.isValid) return;

        if (!this.musicEnabled) {
            try {
                if (src.playing) src.pause();
            } catch {
                // Ignore
            }
            return;
        }

        if (!this.musicClip) return;
        try {
            if (src.clip !== this.musicClip) {
                src.clip = this.musicClip;
            }
            src.loop = true;
            src.volume = 0.42;
            if (!src.playing) {
                src.play();
            }
        } catch {
            // Browser may defer playback until first user gesture
        }
    }

    private static ensureSource(): AudioSource | null {
        if (this.audioSource && this.audioSource.isValid) {
            return this.audioSource;
        }
        this.preload();
        return this.audioSource && this.audioSource.isValid ? this.audioSource : null;
    }

    private static playNativeClip(name: SoundName, volume = 0.85): boolean {
        if (!sys.isNative) return false;
        if (!this.enabled) return true;
        const clip = this.clips[name];
        const src = this.ensureSource();
        if (clip && src) {
            try {
                src.playOneShot(clip, volume);
                return true;
            } catch {
                return false;
            }
        }
        return false;
    }

    private static getContext(): AudioContext | null {
        if (!this.enabled) {
            return null;
        }
        try {
            if (!this.ctx) {
                const win = globalThis as unknown as {
                    AudioContext?: typeof AudioContext;
                    webkitAudioContext?: typeof AudioContext;
                };
                const Ctor = win.AudioContext || win.webkitAudioContext;
                if (!Ctor) {
                    return null;
                }
                this.ctx = new Ctor();
            }
            if (this.ctx.state === 'suspended') {
                this.ctx.resume().catch(() => {});
            }
            return this.ctx;
        } catch {
            return null;
        }
    }

    private static playTone(
        freq: number,
        endFreq: number,
        duration: number,
        type: OscillatorType,
        volume: number,
        delay = 0
    ): void {
        const ctx = this.getContext();
        if (!ctx) return;

        const schedule = () => {
            try {
                const now = ctx.currentTime + delay;
                const osc = ctx.createOscillator();
                const gain = ctx.createGain();

                osc.type = type;
                osc.frequency.setValueAtTime(freq, now);
                if (endFreq !== freq) {
                    osc.frequency.exponentialRampToValueAtTime(Math.max(40, endFreq), now + duration);
                }

                gain.gain.setValueAtTime(0.0001, now);
                gain.gain.linearRampToValueAtTime(volume, now + 0.01);
                gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

                osc.connect(gain);
                gain.connect(ctx.destination);
                osc.start(now);
                osc.stop(now + duration + 0.025);
            } catch {
                // Ignore transient audio playback errors.
            }
        };

        if (ctx.state === 'suspended') {
            ctx.resume().then(schedule).catch(() => {});
        } else {
            schedule();
        }
    }

    /**
     * Plays a crisp filtered white-noise burst to emulate real cardstock flicking/flipping.
     */
    private static playPaperNoise(
        duration: number,
        startFreq: number,
        endFreq: number,
        q: number,
        volume: number,
        delay = 0
    ): void {
        const ctx = this.getContext();
        if (!ctx) return;

        const schedule = () => {
            try {
                const sampleRate = ctx.sampleRate;
                const length = Math.max(1, Math.floor(sampleRate * duration));
                const buffer = ctx.createBuffer(1, length, sampleRate);
                const data = buffer.getChannelData(0);
                for (let i = 0; i < length; i++) {
                    data[i] = (Math.random() * 2 - 1) * (1 - i / length);
                }

                const src = ctx.createBufferSource();
                src.buffer = buffer;

                const filter = ctx.createBiquadFilter();
                filter.type = 'bandpass';
                filter.Q.setValueAtTime(q, ctx.currentTime + delay);

                const now = ctx.currentTime + delay;
                filter.frequency.setValueAtTime(startFreq, now);
                filter.frequency.exponentialRampToValueAtTime(Math.max(120, endFreq), now + duration);

                const gain = ctx.createGain();
                gain.gain.setValueAtTime(0.0001, now);
                gain.gain.linearRampToValueAtTime(volume, now + 0.01);
                gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

                src.connect(filter);
                filter.connect(gain);
                gain.connect(ctx.destination);
                src.start(now);
                src.stop(now + duration + 0.025);
            } catch {
                // Ignore transient audio playback errors.
            }
        };

        if (ctx.state === 'suspended') {
            ctx.resume().then(schedule).catch(() => {});
        } else {
            schedule();
        }
    }

    public static playCardLift(): void {
        this.unlockAudioOnGesture();
        if (this.playNativeClip('card_lift', 0.72)) return;
        this.playPaperNoise(0.05, 1100, 1800, 1.4, 0.09);
        this.playTone(320, 460, 0.05, 'sine', 0.05);
    }

    /** Crisp real cardstock flick/flip sound for Draw Pile deals and tableau reveals. */
    public static playCardFlip(): void {
        if (this.playNativeClip('card_flip', 0.85)) return;
        // Airy paper-edge whoosh sweeping upward + soft crisp snap
        this.playPaperNoise(0.11, 850, 2400, 1.2, 0.16);
        this.playTone(260, 420, 0.075, 'triangle', 0.045, 0.03);
    }

    public static playCardDraw(): void {
        this.playCardFlip();
    }

    public static playCardPlace(): void {
        if (this.playNativeClip('card_place', 0.85)) return;
        this.playPaperNoise(0.05, 650, 950, 1.6, 0.08);
        this.playTone(220, 135, 0.075, 'triangle', 0.12);
        this.playTone(520, 620, 0.055, 'sine', 0.05, 0.02);
    }

    public static playCategoryMatch(progressRatio = 0.5): void {
        if (this.playNativeClip('category_match', 0.85)) return;
        const base = 440 + Math.min(1, Math.max(0, progressRatio)) * 220;
        this.playTone(base, base * 1.12, 0.12, 'sine', 0.12);
        this.playTone(base * 1.5, base * 1.5, 0.16, 'triangle', 0.09, 0.06);
    }

    public static playCategoryComplete(): void {
        if (this.playNativeClip('category_complete', 0.90)) return;
        const notes = [523.25, 659.25, 783.99, 1046.5];
        notes.forEach((n, idx) => {
            this.playTone(n, n, 0.22, 'triangle', 0.11, idx * 0.07);
        });
    }

    /** Clearly audible friendly double-tap wooden rattle synced to card shake animation. */
    public static playCardShake(): void {
        if (this.playNativeClip('card_shake', 0.95)) return;
        this.playTone(340, 180, 0.075, 'triangle', 0.28, 0);
        this.playPaperNoise(0.06, 900, 520, 1.5, 0.22, 0);
        this.playTone(260, 140, 0.085, 'triangle', 0.24, 0.078);
        this.playPaperNoise(0.06, 760, 420, 1.5, 0.18, 0.078);
    }

    public static playInvalid(): void {
        this.playCardShake();
    }

    public static playUndo(): void {
        if (this.playNativeClip('undo', 0.78)) return;
        this.playTone(420, 280, 0.09, 'sine', 0.08);
    }

    public static playVictory(): void {
        if (this.playNativeClip('victory', 0.95)) return;
        const chord = [523.25, 659.25, 783.99, 1046.5, 1318.5];
        chord.forEach((n, idx) => {
            this.playTone(n, n, 0.34, 'triangle', 0.12, idx * 0.08);
        });
    }

    /** Short bright metallic coin-arrival chime synced to each CoinHUD hit. */
    public static playCoinHit(pitchRatio = 0): void {
        if (this.playNativeClip('coin_hud_hit', 0.72)) return;
        const base = 1046 + Math.min(1, Math.max(0, pitchRatio)) * 220;
        this.playTone(base, base * 1.48, 0.085, 'sine', 0.14, 0);
        this.playTone(base * 2.0, base * 2.0, 0.13, 'triangle', 0.07, 0.015);
    }
}
