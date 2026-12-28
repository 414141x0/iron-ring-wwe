/**
 * Procedural Web Audio Synthesizer for WWE Stadium Wrestling:
 * Zero external files — synthesizes visceral meaty punch impacts, sharp knife-edge chest chops,
 * hollow plywood-and-steel ring mat slams, metallic rope twangs, brass ringside bell,
 * referee mat counts, stage pyro blasts, and dynamic swelling stadium crowd roar.
 */
export class SoundEngine {
  private ctx: AudioContext | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private crowdGain: GainNode | null = null;
  private crowdFilter: BiquadFilterNode | null = null;
  private muted = false;
  private initialized = false;

  public unlock(): void {
    if (this.initialized) {
      if (this.ctx && this.ctx.state === 'suspended') {
        void this.ctx.resume();
      }
      return;
    }

    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    try {
      this.ctx = new AudioCtx();
      this.noiseBuffer = this.createNoiseBuffer(this.ctx, 2.5);
      this.setupAmbientCrowd();
      this.initialized = true;
    } catch {
      // Audio unavailable in headless / restricted environments
    }
  }

  public setMuted(mute: boolean): void {
    this.muted = mute;
    if (this.crowdGain && this.ctx) {
      this.crowdGain.gain.setTargetAtTime(mute ? 0 : 0.045, this.ctx.currentTime, 0.15);
    }
  }

  public isMuted(): boolean {
    return this.muted;
  }

  private createNoiseBuffer(ctx: AudioContext, seconds: number): AudioBuffer {
    const length = Math.floor(ctx.sampleRate * seconds);
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    // Pink-ish noise for warm natural stadium ambience and punch thuds
    let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
    for (let i = 0; i < length; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.99886 * b0 + white * 0.0555179;
      b1 = 0.99332 * b1 + white * 0.0750759;
      b2 = 0.969 * b2 + white * 0.153852;
      b3 = 0.8665 * b3 + white * 0.3104856;
      b4 = 0.55 * b4 + white * 0.5329522;
      b5 = -0.7616 * b5 - white * 0.016898;
      data[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.11;
      b6 = white * 0.115926;
    }
    return buffer;
  }

  private setupAmbientCrowd(): void {
    if (!this.ctx || !this.noiseBuffer) return;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    src.loop = true;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 620;
    filter.Q.value = 0.65;

    const gain = this.ctx.createGain();
    gain.gain.value = this.muted ? 0 : 0.045;

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.ctx.destination);
    src.start();

    this.crowdFilter = filter;
    this.crowdGain = gain;
  }

  public swellCrowd(intensity: number, duration = 1.6): void {
    if (this.muted || !this.ctx || !this.crowdGain || !this.crowdFilter) return;
    const now = this.ctx.currentTime;
    const peakGain = 0.05 + Math.min(1, intensity) * 0.19;
    const peakFreq = 620 + Math.min(1, intensity) * 650;

    this.crowdGain.gain.cancelScheduledValues(now);
    this.crowdGain.gain.setValueAtTime(this.crowdGain.gain.value, now);
    this.crowdGain.gain.linearRampToValueAtTime(peakGain, now + 0.18);
    this.crowdGain.gain.exponentialRampToValueAtTime(0.045, now + duration);

    this.crowdFilter.frequency.cancelScheduledValues(now);
    this.crowdFilter.frequency.setValueAtTime(this.crowdFilter.frequency.value, now);
    this.crowdFilter.frequency.linearRampToValueAtTime(peakFreq, now + 0.18);
    this.crowdFilter.frequency.exponentialRampToValueAtTime(620, now + duration);
  }

  public playWhoosh(pitch = 1.0): void {
    if (this.muted || !this.ctx || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(340 * pitch, now);
    filter.frequency.exponentialRampToValueAtTime(1100 * pitch, now + 0.07);
    filter.frequency.exponentialRampToValueAtTime(220 * pitch, now + 0.19);
    filter.Q.value = 1.4;

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.18, now + 0.05);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.2);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.ctx.destination);
    src.start(now, Math.random() * 1.2, 0.24);
  }

  public playPunch(heavy = false): void {
    if (this.muted || !this.ctx || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;

    // Low chest/jaw bone thump
    const osc = this.ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(heavy ? 145 : 175, now);
    osc.frequency.exponentialRampToValueAtTime(heavy ? 36 : 52, now + (heavy ? 0.22 : 0.13));

    const oscGain = this.ctx.createGain();
    oscGain.gain.setValueAtTime(heavy ? 0.65 : 0.42, now);
    oscGain.gain.exponentialRampToValueAtTime(0.001, now + (heavy ? 0.24 : 0.15));

    osc.connect(oscGain);
    oscGain.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.26);

    // Crisp leather glove / skin slap crack
    const noise = this.ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(heavy ? 2400 : 1900, now);
    filter.frequency.exponentialRampToValueAtTime(320, now + 0.14);

    const nGain = this.ctx.createGain();
    nGain.gain.setValueAtTime(heavy ? 0.55 : 0.34, now);
    nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);

    noise.connect(filter);
    filter.connect(nGain);
    nGain.connect(this.ctx.destination);
    noise.start(now, Math.random(), 0.18);
  }

  /** Iconic echoing WWE Knife-Edge Chest Chop slap! */
  public playChestChop(): void {
    if (this.muted || !this.ctx || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const hp = this.ctx.createBiquadFilter();
    hp.type = 'bandpass';
    hp.frequency.setValueAtTime(2200, now);
    hp.Q.value = 0.85;

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.9, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.22);

    src.connect(hp);
    hp.connect(gain);
    gain.connect(this.ctx.destination);
    src.start(now, Math.random(), 0.25);

    this.swellCrowd(0.65, 1.4);
  }

  public playBlock(): void {
    if (this.muted || !this.ctx) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(115, now);
    osc.frequency.exponentialRampToValueAtTime(55, now + 0.09);

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.35, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.1);

    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.12);
  }

  /** Booming hollow plywood + steel spring WWE ring canvas slam! */
  public playMatSlam(intensity = 1.0): void {
    if (this.muted || !this.ctx || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    const vol = Math.min(1.2, intensity);

    // Hollow wooden ring deck resonance
    const sub = this.ctx.createOscillator();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(108, now);
    sub.frequency.exponentialRampToValueAtTime(30, now + 0.36);

    const subGain = this.ctx.createGain();
    subGain.gain.setValueAtTime(0.75 * vol, now);
    subGain.gain.exponentialRampToValueAtTime(0.001, now + 0.42);
    sub.connect(subGain);
    subGain.connect(this.ctx.destination);
    sub.start(now);
    sub.stop(now + 0.45);

    // Metallic ring spring rattle
    const spring = this.ctx.createOscillator();
    spring.type = 'sawtooth';
    spring.frequency.setValueAtTime(195, now);
    spring.frequency.exponentialRampToValueAtTime(92, now + 0.26);

    const sFilter = this.ctx.createBiquadFilter();
    sFilter.type = 'bandpass';
    sFilter.frequency.value = 420;
    sFilter.Q.value = 3.2;

    const sGain = this.ctx.createGain();
    sGain.gain.setValueAtTime(0.24 * vol, now);
    sGain.gain.exponentialRampToValueAtTime(0.001, now + 0.3);

    spring.connect(sFilter);
    sFilter.connect(sGain);
    sGain.connect(this.ctx.destination);
    spring.start(now);
    spring.stop(now + 0.32);

    // Canvas smack transient
    const noise = this.ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;
    const nf = this.ctx.createBiquadFilter();
    nf.type = 'lowpass';
    nf.frequency.value = 950;
    const ng = this.ctx.createGain();
    ng.gain.setValueAtTime(0.55 * vol, now);
    ng.gain.exponentialRampToValueAtTime(0.001, now + 0.26);
    noise.connect(nf);
    nf.connect(ng);
    ng.connect(this.ctx.destination);
    noise.start(now, Math.random(), 0.28);

    this.swellCrowd(0.85 * vol, 2.0);
  }

  /** Elastic steel-core ring rope cable twang! */
  public playRopeBounce(): void {
    if (this.muted || !this.ctx) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(96, now);
    osc.frequency.linearRampToValueAtTime(142, now + 0.08);
    osc.frequency.exponentialRampToValueAtTime(68, now + 0.34);

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.38, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.36);

    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.38);
  }

  /** Dramatic slow-mo counter reversal chime + impact! */
  public playReversal(): void {
    if (this.muted || !this.ctx) return;
    const now = this.ctx.currentTime;
    const freqs = [330, 495, 660];
    for (let i = 0; i < freqs.length; i++) {
      const osc = this.ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freqs[i], now + i * 0.035);
      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(0.18, now + i * 0.035);
      gain.gain.exponentialRampToValueAtTime(0.001, now + i * 0.035 + 0.28);
      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(now + i * 0.035);
      osc.stop(now + i * 0.035 + 0.3);
    }
    this.playPunch(true);
    this.swellCrowd(0.9, 1.8);
  }

  /** Classic metallic brass WWE Ringside Bell (1 chime for start, 3 chimes for finish!) */
  public playRingBell(strikes = 3): void {
    if (this.muted || !this.ctx) return;
    const now = this.ctx.currentTime;
    const partials = [880, 1348, 2110, 2940];

    for (let s = 0; s < strikes; s++) {
      const start = now + s * 0.32;
      for (let p = 0; p < partials.length; p++) {
        const osc = this.ctx.createOscillator();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(partials[p], start);

        const gain = this.ctx.createGain();
        const amp = 0.22 / (p + 1);
        gain.gain.setValueAtTime(amp, start);
        gain.gain.exponentialRampToValueAtTime(0.0005, start + 1.15 - p * 0.18);

        osc.connect(gain);
        gain.connect(this.ctx.destination);
        osc.start(start);
        osc.stop(start + 1.2);
      }
    }
  }

  /** Referee hand slap onto canvas during 1... 2... 3... pin count! */
  public playRefCount(count: 1 | 2 | 3): void {
    if (this.muted || !this.ctx || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;

    // Mat palm slap
    const noise = this.ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;
    const f = this.ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.value = 650 + count * 120;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.65, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
    noise.connect(f);
    f.connect(g);
    g.connect(this.ctx.destination);
    noise.start(now, Math.random(), 0.2);

    // Rising tension bass pulse
    const osc = this.ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(110 + count * 35, now);
    osc.frequency.exponentialRampToValueAtTime(48, now + 0.22);
    const og = this.ctx.createGain();
    og.gain.setValueAtTime(0.35, now);
    og.gain.exponentialRampToValueAtTime(0.001, now + 0.25);
    osc.connect(og);
    og.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.26);

    this.swellCrowd(0.45 + count * 0.2, 1.0);
  }

  /** Stadium stage pyro cannon explosion! */
  public playPyroBoom(): void {
    if (this.muted || !this.ctx || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    const noise = this.ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;

    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(1600, now);
    lp.frequency.exponentialRampToValueAtTime(110, now + 0.85);

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.85, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.9);

    noise.connect(lp);
    lp.connect(g);
    g.connect(this.ctx.destination);
    noise.start(now, 0, 0.95);
    this.swellCrowd(1.0, 2.5);
  }
}
