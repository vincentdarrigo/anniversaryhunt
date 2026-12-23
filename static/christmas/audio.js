// CH-15: Original context-sensitive soundtrack & sound effects (Web Audio + optional private audio tracks).
// Zero external dependencies, zero copyrighted music, safe mobile lifecycle (gesture unlock, suspend/resume),
// separate music and effects volume controls + mute, and graceful degradation if audio cannot initialize.

export const AUDIO_KEY = 'our_world:christmas:audio:v1';
export const DEFAULT_AUDIO = { musicVolume: 0.45, sfxVolume: 0.75, muted: false };
export const THEMES = ['driving', 'discovery', 'cartoon', 'clue', 'finale'];

const clamp = (v, lo, hi, fb) => {
  const n = Number(v);
  return Number.isFinite(n) ? Math.max(lo, Math.min(hi, n)) : fb;
};

export function normalizeAudioSettings(raw) {
  if (!raw || typeof raw !== 'object') return { ...DEFAULT_AUDIO };
  return {
    musicVolume: clamp(raw.musicVolume, 0, 1, DEFAULT_AUDIO.musicVolume),
    sfxVolume: clamp(raw.sfxVolume, 0, 1, DEFAULT_AUDIO.sfxVolume),
    muted: Boolean(raw.muted),
  };
}

// Original gentle melodies/chords (Hz) for each gameplay context
const SCORES = {
  // Sunny Florida road-trip groove (F major: Fmaj7 -> Dm7 -> Bbmaj7 -> C7)
  driving: {
    stepMs: 280,
    bass: [174.61, 0, 174.61, 220.0, 146.83, 0, 146.83, 174.61, 116.54, 0, 116.54, 146.83, 130.81, 0, 164.81, 196.0],
    lead: [523.25, 0, 587.33, 659.25, 587.33, 0, 523.25, 440.0, 466.16, 0, 523.25, 587.33, 523.25, 440.0, 392.0, 0],
    chords: [[349.23, 440.0, 523.25], [293.66, 349.23, 440.0], [233.08, 293.66, 349.23], [261.63, 329.63, 392.0]],
    wave: 'triangle',
    gain: 0.14,
  },
  // Dreamy midnight infrared Discovery World
  discovery: {
    stepMs: 360,
    bass: [146.83, 0, 0, 0, 110.0, 0, 0, 0, 116.54, 0, 0, 0, 130.81, 0, 0, 0],
    lead: [440.0, 523.25, 587.33, 0, 523.25, 440.0, 392.0, 0, 466.16, 523.25, 587.33, 659.25, 523.25, 0, 392.0, 0],
    chords: [[293.66, 349.23, 440.0], [220.0, 261.63, 329.63], [233.08, 293.66, 349.23], [261.63, 329.63, 392.0]],
    wave: 'sine',
    gain: 0.12,
  },
  // Playful storybook cartoon background (kept gentle under dialogue & cartoon SFX)
  cartoon: {
    stepMs: 310,
    bass: [130.81, 0, 196.0, 0, 146.83, 0, 196.0, 0, 164.81, 0, 196.0, 0, 174.61, 0, 196.0, 0],
    lead: [523.25, 659.25, 783.99, 0, 659.25, 587.33, 523.25, 0, 440.0, 523.25, 659.25, 0, 587.33, 523.25, 392.0, 0],
    chords: [[261.63, 329.63, 392.0], [293.66, 392.0, 493.88], [220.0, 261.63, 329.63], [174.61, 220.0, 261.63]],
    wave: 'sine',
    gain: 0.085,
  },
  // Cozy mystery clue reveal motif
  clue: {
    stepMs: 380,
    bass: [196.0, 0, 0, 146.83, 164.81, 0, 0, 196.0],
    lead: [587.33, 0, 659.25, 783.99, 659.25, 0, 587.33, 493.88],
    chords: [[196.0, 246.94, 293.66], [261.63, 329.63, 392.0]],
    wave: 'sine',
    gain: 0.1,
  },
  // Magical original holiday finale lullaby (G major celesta + warm pad)
  finale: {
    stepMs: 320,
    bass: [196.0, 0, 196.0, 0, 164.81, 0, 164.81, 0, 130.81, 0, 130.81, 0, 146.83, 0, 196.0, 0],
    lead: [783.99, 880.0, 987.77, 783.99, 987.77, 1174.66, 987.77, 0, 1046.5, 987.77, 880.0, 783.99, 880.0, 783.99, 587.33, 783.99],
    chords: [[392.0, 493.88, 587.33], [329.63, 392.0, 493.88], [261.63, 329.63, 392.0], [293.66, 369.99, 440.0]],
    wave: 'sine',
    bell: true,
    gain: 0.14,
  },
};

const safeMedia = (src) => typeof src === 'string' && src.startsWith('/api/christmas/media/');

export class AudioDirector {
  constructor({ store = null, scope = '', tracks = null } = {}) {
    this.store = store;
    this.scope = scope;
    this.tracks = tracks && typeof tracks === 'object' ? { ...tracks } : {};
    this.settings = this._loadSettings();
    this.ctx = null;
    this.musicGain = null;
    this.sfxGain = null;
    this.unlocked = false;
    this.suspended = false;
    this.theme = null;
    this._timer = null;
    this._step = 0;
    this._trackEl = null;
    this._trackTheme = null;
    this._listeners = new Set();
    this._boundCartoonSfx = null;
  }

  _loadSettings() {
    try {
      const raw = this.store?.getItem?.(AUDIO_KEY);
      return normalizeAudioSettings(raw ? JSON.parse(raw) : null);
    } catch {
      return { ...DEFAULT_AUDIO };
    }
  }

  _saveSettings() {
    try {
      this.store?.setItem?.(AUDIO_KEY, JSON.stringify(this.settings));
    } catch {}
  }

  _emit() {
    for (const fn of this._listeners) {
      try { fn({ ...this.settings }); } catch {}
    }
    this._syncCartoonSfx();
  }

  onChange(fn) {
    this._listeners.add(fn);
    return () => this._listeners.delete(fn);
  }

  bindCartoonSfx(sfx) {
    this._boundCartoonSfx = sfx;
    this._syncCartoonSfx();
  }

  _syncCartoonSfx() {
    const s = this._boundCartoonSfx;
    if (!s) return;
    s.on = !this.settings.muted && this.settings.sfxVolume > 0.001;
    s.vol = 0.42 * this.settings.sfxVolume;
    if (s.master && s.ctx) {
      try { s.master.gain.setTargetAtTime(s.on ? s.vol : 0, s.ctx.currentTime, 0.02); } catch {}
    }
  }

  setTracks(tracks, scope = this.scope) {
    this.tracks = tracks && typeof tracks === 'object' ? { ...tracks } : {};
    this.scope = scope;
  }

  _mediaUrl(src) {
    if (!safeMedia(src)) return null;
    return this.scope ? `${src}${src.includes('?') ? '&' : '?'}${this.scope}` : src;
  }

  ensureContext() {
    if (typeof window === 'undefined') return null;
    try {
      if (!this.ctx) {
        const C = window.AudioContext || window.webkitAudioContext;
        if (!C) return null;
        this.ctx = new C();
        this.musicGain = this.ctx.createGain();
        this.sfxGain = this.ctx.createGain();
        this.musicGain.connect(this.ctx.destination);
        this.sfxGain.connect(this.ctx.destination);
        this._applyGains();
      }
      if (this.ctx.state === 'suspended' && !this.suspended) {
        this.ctx.resume().catch(() => {});
      }
      return this.ctx;
    } catch {
      return null;
    }
  }

  unlock() {
    this.unlocked = true;
    const ctx = this.ensureContext();
    if (ctx && this.theme && !this.suspended && !this._timer && !this._trackEl) {
      this._startTheme(this.theme);
    }
  }

  _applyGains() {
    const mVol = this.settings.muted || this.suspended ? 0 : this.settings.musicVolume;
    const sVol = this.settings.muted || this.suspended ? 0 : this.settings.sfxVolume;
    if (this.ctx && this.musicGain && this.sfxGain) {
      try {
        this.musicGain.gain.setTargetAtTime(mVol, this.ctx.currentTime, 0.04);
        this.sfxGain.gain.setTargetAtTime(sVol, this.ctx.currentTime, 0.02);
      } catch {
        this.musicGain.gain.value = mVol;
        this.sfxGain.gain.value = sVol;
      }
    }
    if (this._trackEl) {
      try { this._trackEl.volume = Math.max(0, Math.min(1, mVol)); } catch {}
    }
    this._syncCartoonSfx();
  }

  setMusicVolume(v) {
    this.settings = normalizeAudioSettings({ ...this.settings, musicVolume: v });
    this._saveSettings();
    this._applyGains();
    this._emit();
  }

  setSfxVolume(v) {
    this.settings = normalizeAudioSettings({ ...this.settings, sfxVolume: v });
    this._saveSettings();
    this._applyGains();
    this._emit();
  }

  setMuted(muted) {
    this.settings = normalizeAudioSettings({ ...this.settings, muted: !!muted });
    this._saveSettings();
    this._applyGains();
    if (!this.settings.muted && this.unlocked && !this.suspended && this.theme && !this._timer && !this._trackEl) {
      this._startTheme(this.theme);
    }
    this._emit();
  }

  toggleMute() {
    this.setMuted(!this.settings.muted);
    return this.settings.muted;
  }

  setTheme(theme) {
    const next = THEMES.includes(theme) ? theme : null;
    if (next === this.theme) return;
    this.theme = next;
    this._stopPlayback();
    if (next && this.unlocked && !this.suspended) {
      this._startTheme(next);
    }
  }

  _stopPlayback() {
    if (this._timer) {
      clearInterval(this._timer);
      this._timer = null;
    }
    if (this._trackEl) {
      try { this._trackEl.pause(); } catch {}
      this._trackEl = null;
      this._trackTheme = null;
    }
  }

  _startTheme(theme) {
    this._stopPlayback();
    if (!theme || this.suspended) return;
    // If the campaign provides an optional private audio file for this theme, try it first; fall back seamlessly.
    const customSrc = this._mediaUrl(this.tracks?.[theme]);
    if (customSrc && typeof Audio !== 'undefined') {
      try {
        const el = new Audio(customSrc);
        el.loop = true;
        el.volume = this.settings.muted ? 0 : this.settings.musicVolume;
        el.addEventListener('error', () => {
          if (this._trackEl === el) {
            this._trackEl = null;
            this._trackTheme = null;
            if (this.theme === theme && !this.suspended) this._startSynthLoop(theme);
          }
        }, { once: true });
        this._trackEl = el;
        this._trackTheme = theme;
        const p = el.play();
        if (p && typeof p.catch === 'function') {
          p.catch(() => {
            if (this._trackEl === el) {
              this._trackEl = null;
              this._trackTheme = null;
              if (this.theme === theme && !this.suspended) this._startSynthLoop(theme);
            }
          });
        }
        return;
      } catch {}
    }
    this._startSynthLoop(theme);
  }

  _startSynthLoop(theme) {
    const score = SCORES[theme];
    if (!score || !this.ensureContext()) return;
    this._step = 0;
    const tick = () => {
      if (this.suspended || this.settings.muted || this.settings.musicVolume <= 0.001 || !this.ctx || this.ctx.state !== 'running') return;
      const i = this._step++;
      const now = this.ctx.currentTime;
      const dur = score.stepMs / 1000;
      const bFreq = score.bass[i % score.bass.length];
      if (bFreq) this._note(this.musicGain, 'triangle', bFreq, dur * 1.4, now, score.gain * 0.62, 520);
      const lFreq = score.lead[i % score.lead.length];
      if (lFreq) {
        this._note(this.musicGain, score.wave || 'sine', lFreq, dur * (score.bell ? 2.1 : 1.15), now, score.gain * 0.55, 2200);
        if (score.bell) this._note(this.musicGain, 'sine', lFreq * 2, dur * 0.9, now, score.gain * 0.18, 4200);
      }
      if (i % 4 === 0 && score.chords?.length) {
        const chord = score.chords[Math.floor(i / 4) % score.chords.length];
        for (const f of chord) {
          this._note(this.musicGain, 'sine', f, dur * 3.8, now, score.gain * 0.24, 1200);
        }
      }
    };
    tick();
    this._timer = setInterval(tick, score.stepMs);
  }

  _note(dest, type, freq, dur, startAt, peak, lpFreq = 2600, endFreq = null) {
    const ctx = this.ctx;
    if (!ctx || !dest) return;
    try {
      const osc = ctx.createOscillator();
      const flt = ctx.createBiquadFilter();
      const env = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, startAt);
      if (endFreq && endFreq !== freq) osc.frequency.exponentialRampToValueAtTime(endFreq, startAt + dur);
      flt.type = 'lowpass';
      flt.frequency.setValueAtTime(lpFreq, startAt);
      env.gain.setValueAtTime(0.0001, startAt);
      env.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), startAt + Math.min(0.025, dur * 0.2));
      env.gain.exponentialRampToValueAtTime(0.0001, startAt + dur);
      osc.connect(flt);
      flt.connect(env);
      env.connect(dest);
      osc.start(startAt);
      osc.stop(startAt + dur + 0.04);
    } catch {}
  }

  _duck(ms = 900) {
    if (!this.ctx || !this.musicGain || this.settings.muted || this.suspended) return;
    try {
      const t = this.ctx.currentTime, base = this.settings.musicVolume;
      this.musicGain.gain.cancelScheduledValues(t);
      this.musicGain.gain.setTargetAtTime(base * 0.35, t, 0.03);
      this.musicGain.gain.setTargetAtTime(base, t + ms / 1000, 0.18);
    } catch {}
  }

  playSfx(name, detail = {}) {
    if (this.suspended || this.settings.muted || this.settings.sfxVolume <= 0.001) return;
    if (!this.unlocked) return;
    const ctx = this.ensureContext();
    if (!ctx || ctx.state !== 'running') return;
    const t = ctx.currentTime, dest = this.sfxGain;
    switch (name) {
      case 'clue_open':
      case 'clue_reveal':
        [523.25, 659.25, 783.99].forEach((f, i) => this._note(dest, 'sine', f, 0.28, t + i * 0.06, 0.22));
        break;
      case 'hint_reveal':
        [659.25, 880.0, 1046.5].forEach((f, i) => this._note(dest, 'sine', f, 0.25, t + i * 0.055, 0.18));
        break;
      case 'arrival':
        this._duck(1000);
        [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => this._note(dest, 'triangle', f, 0.45, t + i * 0.085, 0.28));
        break;
      case 'reward':
        [783.99, 987.77, 1174.66, 1567.98].forEach((f, i) => this._note(dest, 'sine', f, 0.32, t + i * 0.065, 0.22, 4200));
        break;
      case 'wrong_turn':
      case 'detour_warning':
        this._note(dest, 'triangle', 311.13, 0.16, t, 0.22, 900, 277.18);
        this._note(dest, 'triangle', 261.63, 0.24, t + 0.15, 0.2, 850, 220.0);
        break;
      case 'detour_recovered':
        this._note(dest, 'sine', 440.0, 0.16, t, 0.2);
        this._note(dest, 'sine', 659.25, 0.24, t + 0.1, 0.22);
        break;
      case 'life_lost':
        [392.0, 349.23, 293.66].forEach((f, i) => this._note(dest, 'triangle', f, 0.26, t + i * 0.13, 0.24, 1100));
        break;
      case 'gear_shift': {
        const g = Math.max(0, Math.min(5, Number(detail.gear) || 0));
        this._note(dest, 'triangle', 220 + g * 55, 0.07, t, 0.14, 1200, 260 + g * 60);
        break;
      }
      case 'scan_pulse':
        this._note(dest, 'sine', 660, 0.35, t, 0.2, 3200, 1320);
        this._note(dest, 'sine', 990, 0.28, t + 0.12, 0.15, 3200, 1580);
        break;
      case 'rescue_start':
        this._note(dest, 'sawtooth', 110, 0.3, t, 0.14, 480, 146.83);
        break;
      case 'rescue_reconnect':
        [440.0, 554.37, 659.25].forEach((f, i) => this._note(dest, 'triangle', f, 0.25, t + i * 0.07, 0.22));
        break;
      case 'finale_fanfare':
        this._duck(1800);
        [392.0, 493.88, 587.33, 783.99, 987.77, 1174.66, 1567.98].forEach((f, i) =>
          this._note(dest, 'sine', f, 0.75, t + i * 0.09, 0.24, 4800));
        break;
      default:
        break;
    }
  }

  suspend() {
    if (this.suspended) return;
    this.suspended = true;
    this._stopPlayback();
    this._applyGains();
    if (this.ctx && this.ctx.state === 'running') {
      try { this.ctx.suspend().catch(() => {}); } catch {}
    }
  }

  resume() {
    if (!this.suspended) return;
    this.suspended = false;
    this._applyGains();
    if (this.ctx && this.ctx.state === 'suspended') {
      try { this.ctx.resume().catch(() => {}); } catch {}
    }
    if (this.unlocked && this.theme) {
      this._startTheme(this.theme);
    }
  }

  get state() {
    return {
      ...this.settings,
      theme: this.theme,
      unlocked: this.unlocked,
      suspended: this.suspended,
      contextState: this.ctx?.state || 'uninitialized',
    };
  }
}
