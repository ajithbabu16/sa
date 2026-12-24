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
            gain.gain.linearRampToValueAtTime(volume, now + 0.012);
            gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

            osc.connect(gain);
            gain.connect(ctx.destination);
            osc.start(now);
            osc.stop(now + duration + 0.02);
        } catch {
            // Ignore transient audio playback errors.
        }
    }

    public static playCardLift(): void {
        this.playTone(340, 480, 0.06, 'sine', 0.08);
    }

    public static playCardDraw(): void {
        this.playTone(260, 560, 0.09, 'triangle', 0.09);
    }

    public static playCardPlace(): void {
        this.playTone(220, 140, 0.08, 'triangle', 0.12);
        this.playTone(520, 620, 0.06, 'sine', 0.06, 0.02);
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

    public static playInvalid(): void {
        this.playTone(190, 130, 0.14, 'sawtooth', 0.06);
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
