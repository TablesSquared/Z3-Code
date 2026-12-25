/** Small plucks on a pentatonic scale and a splash. No music. */

const SCALE = [262, 294, 330, 392, 440];

const noteAt = (step: number): number =>
  SCALE[step % SCALE.length]! * 2 ** Math.min(2, Math.floor(step / SCALE.length));

export class LilySound {
  private mixer: Z3Sound | null = null;
  private noise: AudioBuffer | null = null;
  private closed = false;

  private open(): Z3Sound | null {
    if (this.closed) return null;
    this.mixer ??= z3.sound();
    if (this.mixer.context.state === "suspended") {
      void this.mixer.context.resume().catch(() => {});
    }
    return this.mixer;
  }

  private pluck(step: number, delay = 0, loud = 0.22, long = 0.28): OscillatorNode | null {
    const mixer = this.open();
    if (!mixer) return null;
    const { context } = mixer;
    const at = context.currentTime + delay;
    const tone = context.createOscillator();
    const gain = context.createGain();
    tone.type = "triangle";
    tone.frequency.value = noteAt(step);
    gain.gain.setValueAtTime(0, at);
    gain.gain.linearRampToValueAtTime(loud, at + 0.006);
    gain.gain.exponentialRampToValueAtTime(0.001, at + long);
    tone.connect(gain).connect(mixer.out);
    tone.start(at);
    tone.stop(at + long + 0.02);
    return tone;
  }

  private splash(): void {
    const mixer = this.open();
    if (!mixer) return;
    const { context } = mixer;
    if (!this.noise) {
      this.noise = context.createBuffer(1, context.sampleRate * 0.5, context.sampleRate);
      const data = this.noise.getChannelData(0);
      for (let i = 0; i < data.length; i += 1) data[i] = Math.random() * 2 - 1;
    }
    const at = context.currentTime;
    const source = context.createBufferSource();
    const band = context.createBiquadFilter();
    const gain = context.createGain();
    source.buffer = this.noise;
    band.type = "bandpass";
    band.frequency.setValueAtTime(2600, at);
    band.frequency.exponentialRampToValueAtTime(420, at + 0.4);
    gain.gain.setValueAtTime(0.22, at);
    gain.gain.exponentialRampToValueAtTime(0.001, at + 0.45);
    source.connect(band).connect(gain).connect(mixer.out);
    source.start(at);
  }

  turn(): void {
    this.pluck(7, 0, 0.05, 0.08);
  }

  place(): void {
    this.pluck(0, 0, 0.16, 0.16);
  }

  wash(chain: number, delay: number): void {
    this.splash();
    for (let i = 0; i < 3; i += 1) this.pluck(chain + i * 2, delay + i * 0.07);
  }

  level(): void {
    this.pluck(7, 0.15);
    this.pluck(10, 0.28, 0.22, 0.5);
  }

  over(): void {
    const last = [7, 5, 3, 0].map((step, i) => this.pluck(step, i * 0.18, 0.2, 0.5)).at(-1);
    // [cheesecake] the audio thread rests once the last note has rung out
    if (last) last.onended = () => this.rest();
  }

  /** Lets the audio thread rest while nothing plays; the next sound wakes it. */
  rest(): void {
    if (this.mixer?.context.state === "running") {
      void this.mixer.context.suspend().catch(() => {});
    }
  }

  close(): void {
    this.closed = true;
    void this.mixer?.context.close();
    this.mixer = null;
  }
}
