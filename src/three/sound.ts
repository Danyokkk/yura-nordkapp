// The sound of the road, made from filtered noise in the browser: real wind speed, passing cars, steps in the snow, the hum inside a car.
export interface Heard { wind: number; gust: number; driving: boolean; walking: boolean; /** behind glass: the wind is far away, a fridge hums */ inside?: boolean; speed: number; /** nearest car: distance in metres and side -1..1 */ car: { d: number; side: number } | null }
export class Sound {
  on = false;
  private ac: AudioContext | null = null; private out!: GainNode;
  private wind!: { f: BiquadFilterNode; g: GainNode }; private hum!: { f: BiquadFilterNode; g: GainNode; o: OscillatorNode; og: GainNode }; private pass!: { f: BiquadFilterNode; g: GainNode; p: StereoPannerNode };
  private noise!: AudioBuffer; private step = 0;

  toggle(): boolean {
    this.on = !this.on;
    if (this.on && !this.ac) this.build();
    if (this.ac) { if (this.on) void this.ac.resume(); this.out.gain.setTargetAtTime(this.on ? 0.9 : 0, this.ac.currentTime, 0.25); }
    return this.on;
  }
  /** called when the scene is closed or hidden */
  rest(quiet: boolean): void { if (this.ac && this.on) { if (quiet) void this.ac.suspend(); else void this.ac.resume(); } }

  private build(): void {
    const a = (this.ac = new AudioContext()), n = a.sampleRate * 4, b = (this.noise = a.createBuffer(1, n, a.sampleRate)), d = b.getChannelData(0);
    let l = 0; for (let i = 0; i < n; i++) { l = l * 0.97 + (Math.random() * 2 - 1) * 0.03; d[i] = l * 6; }
    for (let i = 0; i < 2000; i++) d[n - 1 - i] = d[n - 1 - i] * (i / 2000) + d[2000 - i] * (1 - i / 2000); // no click where the loop closes
    this.out = a.createGain(); this.out.gain.value = 0;
    const lim = a.createDynamicsCompressor(); lim.threshold.value = -20; lim.knee.value = 8; lim.ratio.value = 12; lim.attack.value = 0.004; lim.release.value = 0.2; this.out.connect(lim).connect(a.destination); // a passing lorry never hurts the ears
    const src = (rate: number) => { const s = a.createBufferSource(); s.buffer = b; s.loop = true; s.playbackRate.value = rate; s.start(0, Math.random() * 3); return s; };
    const filt = (type: BiquadFilterType, f: number, q: number) => { const x = a.createBiquadFilter(); x.type = type; x.frequency.value = f; x.Q.value = q; return x; }, gain = () => { const g = a.createGain(); g.gain.value = 0; return g; };
    this.wind = { f: filt('bandpass', 420, 0.8), g: gain() }; src(1).connect(this.wind.f).connect(this.wind.g).connect(this.out);
    const o = a.createOscillator(), og = gain(); o.type = 'sawtooth'; o.frequency.value = 52; o.start();
    this.hum = { f: filt('lowpass', 170, 0.7), g: gain(), o, og }; src(0.6).connect(this.hum.f); o.connect(og).connect(this.hum.f); this.hum.f.connect(this.hum.g).connect(this.out);
    this.pass = { f: filt('bandpass', 700, 0.5), g: gain(), p: a.createStereoPanner() }; src(1.35).connect(this.pass.f).connect(this.pass.g).connect(this.pass.p).connect(this.out);
  }
  private crunch(): void {
    const a = this.ac!, t = a.currentTime, s = a.createBufferSource(), f = a.createBiquadFilter(), g = a.createGain();
    s.buffer = this.noise; s.playbackRate.value = 2.2 + Math.random() * 0.7; f.type = 'bandpass'; f.frequency.value = 1500 + Math.random() * 900; f.Q.value = 0.9;
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.32, t + 0.03); g.gain.exponentialRampToValueAtTime(0.001, t + 0.24 + Math.random() * 0.08);
    s.connect(f).connect(g).connect(this.out); s.start(t, Math.random() * 3, 0.4);
  }
  tick(dt: number, h: Heard): void {
    const a = this.ac; if (!a || !this.on) return;
    const t = a.currentTime, w = Math.min(1, h.wind / 16);
    this.wind.g.gain.setTargetAtTime((0.035 + 0.4 * w * (0.7 + 0.6 * h.gust)) * (h.driving ? 0.35 : h.inside ? 0.16 : 1), t, 0.4); this.wind.f.frequency.setTargetAtTime(260 + 420 * w * (0.6 + 0.8 * h.gust), t, 0.5);
    this.hum.g.gain.setTargetAtTime(h.driving ? 0.2 : h.inside ? 0.05 : 0, t, 0.4); this.hum.og.gain.setTargetAtTime(h.driving ? 0.09 : h.inside ? 0.05 : 0, t, 0.4); this.hum.o.frequency.setTargetAtTime(h.inside ? 49.5 : 38 + h.speed * 0.95, t, 0.4);
    const near = h.car ? 1 / (1 + (h.car.d * h.car.d) / 70) : 0;
    this.pass.g.gain.setTargetAtTime(near * (h.inside ? 0.45 : 0.7), t, 0.08); this.pass.f.frequency.setTargetAtTime(380 + 900 * near, t, 0.1); if (h.car) this.pass.p.pan.setTargetAtTime(h.car.side * 0.8, t, 0.1);
    if (h.walking) { this.step -= dt; if (this.step < 0) { this.step = 0.54; this.crunch(); } }
  }
}
