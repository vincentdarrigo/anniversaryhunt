import test from 'node:test';
import assert from 'node:assert/strict';
import { AudioDirector, normalizeAudioSettings, AUDIO_KEY, DEFAULT_AUDIO } from '../static/christmas/audio.js';

function memStore() {
  const m = new Map();
  return { getItem: (k) => m.has(k) ? m.get(k) : null, setItem: (k, v) => m.set(k, String(v)) };
}

test('normalizeAudioSettings clamps and defaults cleanly', () => {
  assert.deepEqual(normalizeAudioSettings(null), DEFAULT_AUDIO);
  assert.deepEqual(normalizeAudioSettings({ musicVolume: 2, sfxVolume: -1, muted: 1 }), { musicVolume: 1, sfxVolume: 0, muted: true });
  assert.deepEqual(normalizeAudioSettings({ musicVolume: 'bad', sfxVolume: 0.3, muted: false }), { musicVolume: DEFAULT_AUDIO.musicVolume, sfxVolume: 0.3, muted: false });
});

test('AudioDirector persists separate music/sfx volumes and mute, and syncs cartoon Sfx', () => {
  const store = memStore();
  const sfx = { on: true, vol: 0.32 };
  const a = new AudioDirector({ store });
  a.bindCartoonSfx(sfx);
  a.setMusicVolume(0.2);
  a.setSfxVolume(0.8);
  assert.equal(a.state.musicVolume, 0.2);
  assert.equal(a.state.sfxVolume, 0.8);
  assert.equal(sfx.on, true);
  assert.ok(Math.abs(sfx.vol - 0.42 * 0.8) < 1e-6);

  a.toggleMute();
  assert.equal(a.state.muted, true);
  assert.equal(sfx.on, false);

  const b = new AudioDirector({ store });
  assert.deepEqual({ m: b.state.musicVolume, s: b.state.sfxVolume, muted: b.state.muted }, { m: 0.2, s: 0.8, muted: true });
  assert.ok(store.getItem(AUDIO_KEY));
});

test('AudioDirector switches themes and handles suspend/resume safely without Web Audio', () => {
  const a = new AudioDirector({ store: memStore() });
  a.setTheme('driving');
  assert.equal(a.state.theme, 'driving');
  a.setTheme('finale');
  assert.equal(a.state.theme, 'finale');
  a.setTheme('unknown-theme');
  assert.equal(a.state.theme, null);
  a.setTheme('cartoon');
  a.suspend();
  assert.equal(a.state.suspended, true);
  a.playSfx('arrival');
  a.resume();
  assert.equal(a.state.suspended, false);
  assert.equal(a.state.theme, 'cartoon');
});
