// Tiny procedural sound effects (Web Audio): no audio files, nothing downloaded, nothing to license.
// Names are the scene's sound vocabulary: pop, ring, engine, brake, chime, munch, whoosh, sparkle, scribble, growl, ding.
export class Sfx {
  constructor() { this.ctx = null; this.on = true; this.vol = 0.32; }
  ensure() {
    if (!this.ctx) { const C = window.AudioContext || window.webkitAudioContext; if (!C) return null; this.ctx = new C(); this.master = this.ctx.createGain(); this.master.gain.value = this.vol; this.master.connect(this.ctx.destination); }
    if (this.ctx.state === 'suspended') this.ctx.resume();
    return this.ctx;
  }
  tone(type, f0, f1, dur, at = 0, gain = 0.5) {
    const c = this.ctx, o = c.createOscillator(), g = c.createGain(), t = c.currentTime + at;
    o.type = type; o.frequency.setValueAtTime(f0, t); if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(f1, t + dur);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(gain, t + 0.012); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(this.master); o.start(t); o.stop(t + dur + 0.05);
  }
  noise(dur, at = 0, gain = 0.3, freq = 1200, q = 0.8, sweep = null) {
    const c = this.ctx, n = Math.floor(c.sampleRate * dur), buf = c.createBuffer(1, n, c.sampleRate), d = buf.getChannelData(0);
    for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
    const s = c.createBufferSource(), bp = c.createBiquadFilter(), g = c.createGain(), t = c.currentTime + at; s.buffer = buf; bp.type = 'bandpass'; bp.Q.value = q;
    bp.frequency.setValueAtTime(freq, t); if (sweep) bp.frequency.exponentialRampToValueAtTime(sweep, t + dur);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(gain, t + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(bp); bp.connect(g); g.connect(this.master); s.start(t); s.stop(t + dur + 0.05);
  }
  play(name, dur = 1) {
    if (!this.on || !this.ensure()) return;
    switch (name) {
      case 'pop': this.tone('sine', 520, 980, 0.12, 0, 0.45); break;
      case 'ding': case 'chime': this.tone('sine', 1046, 1046, 0.5, 0, 0.35); this.tone('sine', 1568, 1568, 0.7, 0.12, 0.3); break;
      case 'ring': for (let i = 0; i < 4; i++) { this.tone('square', 1320, 1320, 0.09, i * 0.22, 0.08); this.tone('square', 1660, 1660, 0.09, i * 0.22 + 0.1, 0.08); } break;
      case 'engine': { const c = this.ctx, o = c.createOscillator(), lfo = c.createOscillator(), lg = c.createGain(), g = c.createGain(), t = c.currentTime, d = Math.min(dur, 4);
        o.type = 'sawtooth'; o.frequency.value = 62; lfo.frequency.value = 13; lg.gain.value = 0.06; g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.09, t + 0.15); g.gain.setValueAtTime(0.09, t + d - 0.3); g.gain.exponentialRampToValueAtTime(0.0001, t + d);
        lfo.connect(lg); lg.connect(g.gain); o.connect(g); g.connect(this.master); o.start(t); lfo.start(t); o.stop(t + d + 0.1); lfo.stop(t + d + 0.1); break; }
      case 'brake': this.tone('triangle', 1900, 1500, 0.18, 0, 0.12); break;
      case 'munch': for (let i = 0; i < 3; i++) this.noise(0.07, i * 0.16, 0.5, 900, 1.4); break;
      case 'whoosh': this.noise(0.5, 0, 0.35, 400, 0.7, 2600); break;
      case 'sparkle': [1568, 2093, 2637, 3136].forEach((fr, i) => this.tone('sine', fr, fr, 0.18, i * 0.06, 0.12)); break;
      case 'scribble': for (let i = 0; i < Math.min(8, dur * 3); i++) this.noise(0.12, i * 0.3, 0.05, 3200, 2); break;
      case 'growl': this.tone('sawtooth', 90, 60, 0.5, 0, 0.12); this.tone('sawtooth', 70, 50, 0.45, 0.4, 0.1); break;
      default: break;
    }
  }
}
