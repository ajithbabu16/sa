/**
 * Lightweight procedural sound effects engine using Web Audio API.
 * Works immediately in Cocos Creator Preview, Web, and Android without external audio asset downloads.
 * Safely no-ops if AudioContext is unavailable.
 */
export class SoundManager {
    private static ctx: AudioContext | null = null;
    public static enabled = true;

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
        this.playPaperNoise(0.05, 1100, 1800, 1.4, 0.09);
        this.playTone(320, 460, 0.05, 'sine', 0.05);
    }

    /** Crisp real cardstock flick/flip sound for Draw Pile deals and tableau reveals. */
    public static playCardFlip(): void {
        // Airy paper-edge whoosh sweeping upward + soft crisp snap
        this.playPaperNoise(0.11, 850, 2400, 1.2, 0.16);
        this.playTone(260, 420, 0.075, 'triangle', 0.045, 0.03);
    }

    public static playCardDraw(): void {
        this.playCardFlip();
    }

    public static playCardPlace(): void {
        this.playPaperNoise(0.05, 650, 950, 1.6, 0.08);
        this.playTone(220, 135, 0.075, 'triangle', 0.12);
        this.playTone(520, 620, 0.055, 'sine', 0.05, 0.02);
    }

    public static playCategoryMatch(progressRatio = 0.5): void {
        const base = 440 + Math.min(1, Math.max(0, progressRatio)) * 220;
        this.playTone(base, base * 1.12, 0.12, 'sine', 0.12);
        this.playTone(base * 1.5, base * 1.5, 0.16, 'triangle', 0.09, 0.06);
    }

    public static playCategoryComplete(): void {
        const notes = [523.25, 659.25, 783.99, 1046.5];
        notes.forEach((n, idx) => {
            this.playTone(n, n, 0.22, 'triangle', 0.11, idx * 0.07);
        });
    }

    /** Clearly audible friendly double-tap wooden rattle synced to card shake animation. */
    public static playCardShake(): void {
        this.playTone(340, 180, 0.075, 'triangle', 0.28, 0);
        this.playPaperNoise(0.06, 900, 520, 1.5, 0.22, 0);
        this.playTone(260, 140, 0.085, 'triangle', 0.24, 0.078);
        this.playPaperNoise(0.06, 760, 420, 1.5, 0.18, 0.078);
    }

    public static playInvalid(): void {
        this.playCardShake();
    }

    public static playUndo(): void {
        this.playTone(420, 280, 0.09, 'sine', 0.08);
    }

    public static playVictory(): void {
        const chord = [523.25, 659.25, 783.99, 1046.5, 1318.5];
        chord.forEach((n, idx) => {
            this.playTone(n, n, 0.34, 'triangle', 0.12, idx * 0.08);
        });
    }
}
