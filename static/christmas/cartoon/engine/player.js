// Cartoon player: turns a scene script (plain data) + an art library into a self-drawing, scrubbable SVG cartoon.
// Everything on screen is a pure function of the time t, so play / pause / scrub / skip / replay are all exact.
import { scribble, f, rng, pen } from './ink.js';

const NS = 'http://www.w3.org/2000/svg';
const clamp01 = (x) => Math.max(0, Math.min(1, x));
const lerp = (a, b, p) => a + (b - a) * p;
export const EASE = { linear: (p) => p, in: (p) => p * p, out: (p) => 1 - (1 - p) * (1 - p), inOut: (p) => (p < 0.5 ? 2 * p * p : 1 - ((-2 * p + 2) ** 2) / 2),
  back: (p) => { const c = 1.9; return 1 + (c + 1) * (p - 1) ** 3 + c * (p - 1) ** 2; } };
export const VERBS = ['draw', 'color', 'appear', 'pop', 'show', 'hide', 'fade', 'move', 'drive', 'walk', 'face', 'pose', 'shake', 'say', 'think', 'phone', 'caption', 'call', 'ring', 'effect', 'sfx', 'camera', 'wait'];
const SPEAK = { say: 'speech', think: 'thought', phone: 'phone' };
const CPS = 24;                                       // handwriting speed, characters per second
const heartD = (x, y, s) => `M${f(x)} ${f(y + s * 0.9)} C${f(x - s * 1.6)} ${f(y - s * 0.2)} ${f(x - s * 0.7)} ${f(y - s * 1.3)} ${f(x)} ${f(y - s * 0.45)} C${f(x + s * 0.7)} ${f(y - s * 1.3)} ${f(x + s * 1.6)} ${f(y - s * 0.2)} ${f(x)} ${f(y + s * 0.9)} Z`;
const star = (x, y, s) => `M${f(x)} ${f(y - s)} Q${f(x)} ${f(y)} ${f(x + s)} ${f(y)} Q${f(x)} ${f(y)} ${f(x)} ${f(y + s)} Q${f(x)} ${f(y)} ${f(x - s)} ${f(y)} Q${f(x)} ${f(y)} ${f(x)} ${f(y - s)} Z`;

export function speechTime(text) { const n = [...String(text)].length; return { reveal: n / CPS, dur: 0.4 + n / CPS + Math.max(1.5, n * 0.038) }; }

export class Cartoon {
  constructor(host, scene, library, opts = {}) {
    this.host = host; this.scene = scene; this.lib = library; this.opts = { tags: true, pencil: true, ...opts };
    this.t = 0; this.playing = false; this.speed = 1; this.sfx = opts.sfx || null; this.maskSeq = 0;
    this.build(); this.compile(); this.measure(); this.resize();
    this.ro = new ResizeObserver(() => { this.resize(); this.render(this.t); }); this.ro.observe(host);
    this.render(0);
  }

  // ------------------------------------------------------------------ DOM
  build() {
    const h = this.host; h.classList.add('cartoon'); h.innerHTML = '';
    this.svg = document.createElementNS(NS, 'svg'); this.svg.setAttribute('class', 'cartoon-svg'); this.svg.innerHTML = `<defs class="masks"></defs><g class="world"></g><g class="fx-top"></g>`;
    this.hud = document.createElement('div'); this.hud.className = 'cartoon-hud';
    this.hud.innerHTML = `<svg class="hud-tails"></svg><div class="call" hidden><div class="call-ring"></div><svg viewBox="-80 -112 160 168"></svg><b>📞 Bumbum</b></div><div class="pencil" hidden><svg viewBox="0 0 40 40"><path d="M6 34 L10 22 L30 2 L38 10 L18 30 Z" fill="#ffcf4d" stroke="#3a2b2b" stroke-width="2.4" stroke-linejoin="round"/><path d="M6 34 L10 22 L18 30 Z" fill="#f3d9b1" stroke="#3a2b2b" stroke-width="2"/><path d="M6 34 l2.5 -6 l3.5 3.5 Z" fill="#3a2b2b"/><path d="M30 2 L38 10 L35 13 L27 5 Z" fill="#f08aa0" stroke="#3a2b2b" stroke-width="2"/></svg></div>`;
    h.append(this.svg, this.hud);
    this.defs = this.svg.querySelector('.masks'); this.world = this.svg.querySelector('.world'); this.fxTop = this.svg.querySelector('.fx-top'); this.tails = this.hud.querySelector('.hud-tails');
    this.callBox = this.hud.querySelector('.call'); this.callSvg = this.callBox.querySelector('svg'); this.pencil = this.hud.querySelector('.pencil');
    this.els = new Map();
    for (const def of [...(this.scene.set || []), ...(this.scene.cast || [])]) this.mount(def);
  }
  mount(def) {
    const make = this.lib[def.art]; if (!make) throw new Error(`Unknown art "${def.art}" for ${def.id}`);
    const art = make(def.look || {}); const g = document.createElementNS(NS, 'g'); g.setAttribute('class', 'el'); g.dataset.id = def.id; g.innerHTML = art.markup;
    const parent = def.in ? this.els.get(def.in)?.g.querySelector(`[data-slot="${def.slot || 'driver'}"]`) : def.hud === 'call' ? this.callSvg : this.world;
    if (!parent) throw new Error(`${def.id}: cannot place it in "${def.in}"`);
    parent.appendChild(g);
    this.els.set(def.id, { def, g, art, tracks: [], seq: [], vars: [], paints: [], twinkles: [], total: 0, seed: (def.id.length * 0.77) % 3,
      base: { x: def.x || 0, y: def.y || 0, s: def.scale || 1, flip: !!def.flip, drawn: def.start === 'drawn', expression: def.expression, pose: def.pose } });
  }
  measure() {            // lengths and bounding boxes are taken once, with everything visible
    this.callBox.hidden = false;
    for (const rec of this.els.values()) {
      const own = (n) => n.closest('.el') === rec.g;
      for (const n of rec.g.querySelectorAll('.ink path, .ink text, .dot')) {
        if (!own(n) || n.closest('.fx')) continue;
        if (n.closest('.var')) { rec.vars.push(n); continue; }
        if (n.classList.contains('dot') || n.tagName === 'text') { rec.seq.push({ n, dot: true, L: 14 }); rec.total += 14; continue; }
        const L = Math.max(1, n.getTotalLength()); n.setAttribute('pathLength', '1'); rec.seq.push({ n, L }); rec.total += L;
      }
      for (const pg of rec.g.querySelectorAll('.paint')) {
        if (!own(pg)) continue; let b; try { b = pg.getBBox(); } catch { continue; }
        if (!b.width && !b.height) continue;
        const id = `cm${++this.maskSeq}`, sw = Math.max(24, Math.min(b.width, b.height) / 2.6), pad = sw;
        const m = document.createElementNS(NS, 'mask'); m.id = id; m.setAttribute('maskUnits', 'userSpaceOnUse');
        m.setAttribute('x', f(b.x - pad * 2)); m.setAttribute('y', f(b.y - pad * 2)); m.setAttribute('width', f(b.width + pad * 4)); m.setAttribute('height', f(b.height + pad * 4));
        m.innerHTML = `<path d="${scribble(b.x - pad / 2, b.y - pad / 2, b.width + pad, b.height + pad, sw)}" stroke="#fff" stroke-width="${f(sw * 1.25)}" fill="none" stroke-linecap="round" stroke-linejoin="round" pathLength="1" stroke-dasharray="1 1"/>`;
        this.defs.appendChild(m); rec.paints.push({ g: pg, id, p: m.firstElementChild });
      }
      rec.twinkles = [...rec.g.querySelectorAll('.twinkle')].filter(own);
    }
    this.callBox.hidden = true;
  }

  // ------------------------------------------------------------------ compile the script into timed tracks
  compile() {
    const tracks = [], chapters = []; let T = 0;
    const verbOf = (a) => VERBS.find((v) => v in a);
    for (const beat of this.scene.beats) {
      chapters.push({ t: T, label: beat.label });
      if (beat.camera) tracks.push({ verb: 'camera', cam: beat.camera, t0: T, t1: T + (beat.cameraDur ?? 1.6), bg: true });
      let gStart = T, gEnd = T;
      for (let a of beat.do || []) {
        const verb = verbOf(a); if (!verb) throw new Error('Unknown action ' + JSON.stringify(a));
        if (verb === 'caption' && a.text == null) a = { ...a, text: a.caption };
        const d = this.durOf(verb, a), start = (a.with ? gStart : gEnd) + (a.delay || 0);
        const tr = { ...a, verb, target: a[verb], t0: start, t1: start + d }; tracks.push(tr);
        if (a.bg) continue;
        if (a.with) gEnd = Math.max(gEnd, tr.t1); else { gStart = start; gEnd = tr.t1; }
      }
      T = gEnd + (beat.hold ?? 0.6);
    }
    this.duration = T; this.chapters = chapters; this.tracks = tracks.sort((a, b) => a.t0 - b.t0);
    for (const tr of this.tracks) {                       // per-element tracks (+ talking and expression from dialogue)
      const rec = this.els.get(tr.target);
      if (rec && !['say', 'think', 'phone', 'ring', 'effect', 'call'].includes(tr.verb)) rec.tracks.push(tr);
      if (SPEAK[tr.verb] && rec) {
        const { reveal } = speechTime(tr.text); rec.tracks.push({ verb: 'talk', t0: tr.t0 + 0.3, t1: tr.t0 + 0.3 + reveal });
        if (tr.as) rec.tracks.push({ verb: 'face', face: tr.target, expression: tr.as, t0: tr.t0, t1: tr.t0 });
        if (tr.pose) rec.tracks.push({ verb: 'pose', as: tr.pose, t0: tr.t0, t1: tr.t0 });
      }
      if (tr.verb === 'call' && rec) rec.tracks.push(tr.end ? { verb: 'hide', t0: tr.t1, t1: tr.t1 } : { verb: 'appear', t0: tr.t0 + 0.2, t1: tr.t1 + 0.6 });
    }
    for (const rec of this.els.values()) {                // resolve where every move starts, and the odometer for wheels
      rec.tracks.sort((a, b) => a.t0 - b.t0); let cur = { x: rec.base.x, y: rec.base.y }, odo = 0;
      for (const tr of rec.tracks) if (['move', 'drive', 'walk'].includes(tr.verb)) {
        const to = tr.by ? { x: cur.x + tr.by[0], y: cur.y + tr.by[1] } : { x: tr.to?.[0] ?? cur.x, y: tr.to?.[1] ?? cur.y };
        tr.from = cur; tr.to2 = to; tr.len = Math.hypot(to.x - cur.x, to.y - cur.y); tr.odo0 = odo; odo += tr.len; cur = to;
      }
    }
    let prev = this.scene.camera || [0, 0, 1600, 1000];
    this.cams = this.tracks.filter((t) => t.verb === 'camera').map((t) => { const c = { ...t, from: camObj(prev), to: camObj(t.cam || t.target) }; prev = t.cam || t.target; return c; });
    this.cam0 = camObj(this.scene.camera || [0, 0, 1600, 1000]);
    this.effects = this.tracks.filter((t) => t.verb === 'effect' || t.verb === 'ring').map((t) => this.makeEffect(t));
  }
  durOf(verb, a) {
    if (a.dur != null) return a.dur;
    if (SPEAK[verb] || verb === 'caption') return speechTime(a.text || '').dur + (verb === 'caption' ? 0.6 : 0);
    return { draw: 2, color: 1.2, appear: 1.8, pop: 0.45, fade: 0.6, move: 2, drive: 2.4, walk: 2.4, shake: 0.7, call: a.end ? 0.4 : 1, ring: 1.8, effect: 1.6, camera: 1.6, wait: a.wait || 1 }[verb] ?? 0;
  }

  // ------------------------------------------------------------------ state at time t (pure)
  state(rec, t) {
    const b = rec.base, st = { x: b.x, y: b.y, dx: 0, dy: 0, flip: b.flip, op: 1, draw: b.drawn ? 1 : 0, color: b.drawn ? 1 : 0, hidden: !b.drawn, shown: b.drawn,
      expression: b.expression || 'neutral', pose: b.pose || 'rest', talking: false, moving: false, odo: 0, speedPx: 0, pop: 1, squash: 1, seed: rec.seed };
    for (const tr of rec.tracks) {
      if (t < tr.t0) break;
      const span = tr.t1 - tr.t0, p = span > 0 ? clamp01((t - tr.t0) / span) : 1;
      switch (tr.verb) {
        case 'draw': st.draw = Math.max(st.draw, p); st.hidden = false; break;
        case 'color': st.color = Math.max(st.color, p); st.hidden = false; break;
        case 'appear': st.draw = Math.max(st.draw, clamp01(p / 0.6)); st.color = Math.max(st.color, clamp01((p - 0.4) / 0.6)); st.hidden = false; break;
        case 'pop': st.draw = 1; st.color = 1; st.hidden = false; st.pop = p < 1 ? Math.max(0.01, EASE.back(p)) : 1; break;
        case 'show': st.draw = 1; st.color = 1; st.hidden = false; break;
        case 'hide': st.hidden = true; break;
        case 'fade': st.op = lerp(tr.from ?? 1, tr.to ?? 0, p); break;
        case 'move': case 'drive': case 'walk': {
          const e = EASE[tr.ease || (tr.verb === 'walk' ? 'linear' : 'inOut')](p);
          st.x = lerp(tr.from.x, tr.to2.x, e); st.y = lerp(tr.from.y, tr.to2.y, e); st.odo = tr.odo0 + tr.len * e;
          if (tr.face) st.flip = tr.face === 'left';
          if (p > 0 && p < 1) { st.moving = true; st.speedPx = tr.len / span; if (tr.verb === 'drive') st.dy += Math.sin(t * 24) * 1.4; if (tr.verb === 'walk') st.dy -= Math.abs(Math.sin(t * 9)) * 5; }
          if (tr.verb === 'drive' && p >= 1 && t - tr.t1 < 0.4) st.squash = 1 - 0.05 * Math.sin(Math.PI * (t - tr.t1) / 0.4);
          break; }
        case 'face': st.expression = tr.expression || tr.as; break;
        case 'pose': st.pose = tr.as; break;
        case 'shake': if (p < 1) st.dx += Math.sin(t * 70) * 6 * (1 - p); break;
        case 'talk': if (p < 1) st.talking = true; break;
        default: break;
      }
    }
    return st;
  }

  // ------------------------------------------------------------------ rendering
  resize() {
    const r = this.host.getBoundingClientRect(); this.W = Math.max(1, r.width); this.H = Math.max(1, r.height);
    this.svg.setAttribute('viewBox', `0 0 ${f(this.W)} ${f(this.H)}`); this.tails.setAttribute('viewBox', `0 0 ${f(this.W)} ${f(this.H)}`);
    this.host.style.setProperty('--u', Math.min(this.W, this.H) / 100 + 'px'); this.host.classList.toggle('portrait', this.W / this.H < 1);
    for (const tr of this.tracks || []) tr.ow = 0;       // bubble outlines are redrawn at the new size
  }
  camera(t) {
    let c = this.cam0;
    for (const k of this.cams) { if (t < k.t0) break; const p = clamp01((t - k.t0) / (k.t1 - k.t0)), e = EASE.inOut(p); c = {}; for (const key of Object.keys(k.to)) c[key] = lerp(k.from[key], k.to[key], e); }
    const portrait = this.W / this.H < 1, viewW = portrait ? c.pw : c.w, s = Math.min(this.W / viewW, this.H / c.h);
    // A phone held upright sees far more height than the shot needs: give most of the spare height to the sky (where the
    // bubbles go) rather than to the ground.
    const fx = portrait ? c.px : c.fx, fy = portrait ? c.py - Math.max(0, this.H / s - c.h) * c.lift : c.fy;
    this.world.setAttribute('transform', `translate(${f(this.W / 2)} ${f(this.H / 2)}) scale(${s.toFixed(4)}) translate(${f(-fx)} ${f(-fy)})`);
    this.fxTop.setAttribute('transform', this.world.getAttribute('transform')); this.scale = s;
  }
  render(t) {
    this.t = t; this.camera(t); this.drawing = null;
    for (const rec of this.els.values()) this.renderEl(rec, this.state(rec, t), t);
    for (const fx of this.effects) fx.update(t);
    this.renderHud(t); this.renderPencil();
  }
  renderEl(rec, st, t) {
    if (st.hidden) { if (rec.vis !== false) { rec.g.style.display = 'none'; rec.vis = false; } return; }
    if (rec.vis !== true) { rec.g.style.display = ''; rec.vis = true; }
    const s = rec.base.s * st.pop, tf = `translate(${f(st.x + st.dx)} ${f(st.y + st.dy)}) scale(${(st.flip ? -s : s).toFixed(3)} ${(s * st.squash).toFixed(3)})`;
    if (tf !== rec.tf) { rec.g.setAttribute('transform', tf); rec.tf = tf; }
    if (st.op !== rec.op) { rec.g.style.opacity = st.op; rec.op = st.op; }
    if (st.draw !== rec.lastDraw) { this.drawInk(rec, st.draw); rec.lastDraw = st.draw; }
    else if (st.draw > 0 && st.draw < 1) this.noteDrawing(rec, st.draw);
    if (st.color !== rec.lastColor) { this.colorPaint(rec, st.color); rec.lastColor = st.color; }
    if (rec.twinkles.length) { const on = st.color >= 1; rec.twinkles.forEach((b, i) => { b.style.opacity = on ? (Math.sin(t * 2.6 + (Number(b.dataset.i) || i) * 2.1) > -0.3 ? 1 : 0.35) : 1; }); }
    rec.art.update?.(rec.g, st, t);
  }
  drawInk(rec, p) {
    const want = p * rec.total; let acc = 0;
    for (const it of rec.seq) {
      const local = it.dot ? (want >= acc + it.L * 0.5 ? 1 : 0) : clamp01((want - acc) / it.L); acc += it.L;
      if (!it.dot && local > 0 && local < 1) this.drawing = { it, local };
      if (local === it.last) continue; it.last = local; const s = it.n.style;
      if (it.dot) { s.opacity = local; continue; }
      if (local <= 0) s.visibility = 'hidden';
      else if (local >= 1) { s.visibility = ''; s.strokeDasharray = ''; s.strokeDashoffset = ''; }
      else { s.visibility = ''; s.strokeDasharray = '1 1'; s.strokeDashoffset = String(1 - local); }
    }
    const vo = clamp01((p - 0.82) / 0.18); for (const v of rec.vars) v.style.opacity = vo;
  }
  noteDrawing(rec, p) { const want = p * rec.total; let acc = 0; for (const it of rec.seq) { const l = (want - acc) / it.L; acc += it.L; if (!it.dot && l > 0 && l < 1) { this.drawing = { it, local: l }; return; } } }
  colorPaint(rec, c) {
    for (const pt of rec.paints) {
      if (c <= 0) { pt.g.style.visibility = 'hidden'; continue; }
      pt.g.style.visibility = '';
      if (c >= 1) { pt.g.removeAttribute('mask'); continue; }
      pt.g.setAttribute('mask', `url(#${pt.id})`); pt.p.style.strokeDashoffset = String(1 - c);
    }
  }
  renderPencil() {
    const d = this.opts.pencil && this.drawing; if (!d) { this.pencil.hidden = true; return; }
    try {
      const n = d.it.n, pt = n.getPointAtLength(d.local * d.it.L), m = n.getScreenCTM(), r = this.host.getBoundingClientRect();
      const x = m.a * pt.x + m.c * pt.y + m.e - r.left, y = m.b * pt.x + m.d * pt.y + m.f - r.top;
      this.pencil.hidden = false; this.pencil.style.transform = `translate(${f(x)}px, ${f(y)}px)`;
    } catch { this.pencil.hidden = true; }
  }

  // ------------------------------------------------------------------ speech bubbles, captions, phone call (HTML over the drawing)
  bubble(tr) {
    if (tr.node) return tr.node;
    const kind = tr.verb === 'caption' ? 'caption' : SPEAK[tr.verb], who = this.nameOf(tr.target), d = document.createElement('div');
    d.className = `bub k-${kind}`; d.hidden = true;
    const words = String(tr.text).split(/(\s+)/).map((w) => (/^\s+$/.test(w) ? w : `<span class="w">${[...w].map((c) => `<span>${c.replace(/[&<>]/g, (x) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[x]))}</span>`).join('')}</span>`)).join('');
    const tag = this.opts.tags ? (tr.placeholder ? '<i class="tag ph">placeholder</i>' : tr.source ? `<i class="tag src">${tr.source}</i>` : '') : '';
    d.innerHTML = `<svg class="line"><path pathLength="1"/></svg>${who && kind !== 'caption' ? `<b class="who">${who}${kind === 'phone' ? ' 📞' : ''}</b>` : ''}<div class="txt">${words}</div>${tag}`;
    this.hud.appendChild(d); tr.node = d; tr.chars = [...d.querySelectorAll('.txt .w span')]; tr.shown = -1;
    tr.tail = document.createElementNS(NS, 'g'); tr.tail.setAttribute('class', `tail k-${kind}`); this.tails.appendChild(tr.tail);
    return d;
  }
  nameOf(id) { const rec = this.els.get(id); return rec?.def.name || (id ? id[0].toUpperCase() + id.slice(1) : ''); }
  anchorOf(id) {
    const rec = this.els.get(id), a = rec?.g.querySelector('.anchor'); if (!a || rec.vis === false) return null;
    const h = this.host.getBoundingClientRect();
    if (rec.def.hud === 'call' && !this.callBox.hidden) { const r = this.callBox.getBoundingClientRect(); return { x: r.left + r.width / 2 - h.left, y: r.bottom - h.top - 14, hud: true }; }
    const r = a.getBoundingClientRect(); return { x: r.left + r.width / 2 - h.left, y: r.top + r.height / 2 - h.top, hud: !!rec.def.hud };
  }
  renderHud(t) {
    // the phone call picture-in-picture first: the caller's bubble is placed against it
    const calls = this.tracks.filter((tr) => tr.verb === 'call' && t >= tr.t0); const last = calls[calls.length - 1];
    const open = last && !last.end, closing = last && last.end && t < last.t1;
    this.callBox.hidden = !(open || closing);
    if (!this.callBox.hidden) { const p = open ? EASE.back(clamp01((t - last.t0) / 0.45)) : 1 - clamp01((t - last.t0) / (last.t1 - last.t0)); this.callBox.style.transform = `scale(${Math.max(0.01, p).toFixed(3)})`;
      this.callBox.querySelector('.call-ring').style.opacity = open && t - last.t0 < 1.2 ? String(Math.sin((t - last.t0) * 20) > 0 ? 1 : 0.3) : '0'; }
    const active = this.tracks.filter((tr) => (SPEAK[tr.verb] || tr.verb === 'caption') && t >= tr.t0 && (t < tr.t1 || (tr.stay && t >= tr.t0)));
    for (const tr of this.tracks) if ((SPEAK[tr.verb] || tr.verb === 'caption') && tr.node && !active.includes(tr)) { tr.node.hidden = true; tr.tail.innerHTML = ''; }
    const m = Math.max(8, this.W * 0.025); let capY = m;
    for (const tr of active) {
      const d = this.bubble(tr); d.hidden = false;
      const age = t - tr.t0, end = tr.stay ? Infinity : tr.t1 - t, { reveal } = speechTime(tr.text);
      const k = Math.floor(clamp01((age - 0.3) / reveal) * tr.chars.length);
      if (k !== tr.shown) { tr.chars.forEach((c, i) => c.classList.toggle('on', i < k)); tr.shown = k; }
      d.style.opacity = String(Math.min(clamp01(age / 0.25), clamp01(end / 0.3)));
      const w = d.offsetWidth, h = d.offsetHeight, line = d.querySelector('.line');
      if (tr.ow !== w || tr.oh !== h) { tr.ow = w; tr.oh = h; line.setAttribute('viewBox', `0 0 ${w} ${h}`); line.firstChild.setAttribute('d', outline(d.classList[1].slice(2), w, h, Math.round(tr.t0 * 10))); }
      line.firstChild.style.strokeDashoffset = String(1 - clamp01(age / 0.45));
      if (tr.verb === 'caption') { d.style.transform = `translate(${f((this.W - w) / 2)}px, ${f(capY)}px) rotate(-0.6deg)`; capY += h + 8; continue; }
      const a = this.anchorOf(tr.target) || { x: this.W / 2, y: this.H * 0.45 };
      let x = Math.max(m, Math.min(this.W - w - m, a.x - w / 2)), y = a.y - h - 24, below = false;
      if (y < capY || a.hud) { y = Math.min(this.H - h - m, a.y + 24); below = true; }     // the caller's bubble hangs under the call window
      d.style.transform = `translate(${f(x)}px, ${f(y)}px)`;
      const bx = Math.max(x + 18, Math.min(x + w - 18, a.x)), by = below ? y : y + h, tip = { x: a.x, y: below ? a.y + 8 : a.y - 8 };
      tr.tail.innerHTML = SPEAK[tr.verb] === 'thought'
        ? [0.35, 0.62, 0.85].map((q, i) => `<circle cx="${f(lerp(bx, tip.x, q))}" cy="${f(lerp(by, tip.y, q))}" r="${7 - i * 2}"/>`).join('')
        : `<path d="M${f(bx - 10)} ${f(by)} Q${f(lerp(bx, tip.x, 0.5) - 4)} ${f(lerp(by, tip.y, 0.5))} ${f(tip.x)} ${f(tip.y)} Q${f(lerp(bx, tip.x, 0.5) + 6)} ${f(lerp(by, tip.y, 0.5))} ${f(bx + 10)} ${f(by)}"/>`;
    }
  }

  // ------------------------------------------------------------------ little effects (deterministic): hearts, sparkles, puff, ring, question, grumble
  makeEffect(tr) {
    const g = document.createElementNS(NS, 'g'); g.setAttribute('class', 'fx'); this.fxTop.appendChild(g); const kind = tr.verb === 'ring' ? 'ring' : tr.target, R = rng(Math.round(tr.t0 * 100) + 3), n = tr.count || 7;
    const parts = Array.from({ length: n }, () => ({ a: R(), b: R(), c: R() }));
    const at = (t) => {        // world position: a fixed point, or an element's anchor (+ offset)
      if (Array.isArray(tr.at)) return { x: tr.at[0], y: tr.at[1] };
      const rec = this.els.get(tr.at || tr.target); if (!rec) return { x: 0, y: 0 };
      const st = this.state(rec, t), a = rec.g.querySelector('.anchor'), ax = Number(a?.getAttribute('cx') || 0), ay = Number(a?.getAttribute('cy') || 0), s = rec.base.s;
      let x = st.x + ax * s * (st.flip ? -1 : 1), y = st.y + ay * s;
      if (rec.def.in) { const p = this.els.get(rec.def.in), ps = this.state(p, t), slot = p.g.querySelector(`[data-slot="${rec.def.slot || 'driver'}"]`)?.getAttribute('transform')?.match(/-?[\d.]+/g)?.map(Number) || [0, 0];
        x = ps.x + (slot[0] + x) * p.base.s; y = ps.y + (slot[1] + y) * p.base.s; }
      return { x: x + (tr.offset?.[0] || 0), y: y + (tr.offset?.[1] || 0) };
    };
    return { update: (t) => {
      if (t < tr.t0 || t > tr.t1) { if (g.innerHTML) g.innerHTML = ''; return; }
      const p = clamp01((t - tr.t0) / (tr.t1 - tr.t0)), o = at(t); let s = '';
      if (kind === 'hearts') for (const q of parts) { const life = clamp01((p - q.c * 0.35) / 0.65); if (life <= 0) continue; s += `<path d="${heartD(o.x + (q.a - 0.5) * 120 + Math.sin(life * 6 + q.b * 6) * 8, o.y - life * (90 + q.b * 90), 9 + q.b * 9)}" fill="#e8395a" stroke="#3a2b2b" stroke-width="2" opacity="${f(1 - life * life)}"/>`; }
      if (kind === 'sparkles') for (const q of parts) { const tw = Math.abs(Math.sin((p * 4 + q.c) * Math.PI)); s += `<path d="${star(o.x + (q.a - 0.5) * 220, o.y + (q.b - 0.5) * 160, 6 + tw * 12)}" fill="#ffd54f" stroke="#3a2b2b" stroke-width="1.8" opacity="${f(Math.min(1, (1 - p) * 3))}"/>`; }
      if (kind === 'puff') for (const q of parts.slice(0, 5)) { const r = 10 + p * (26 + q.b * 20); s += `<circle cx="${f(o.x - p * (30 + q.a * 60))}" cy="${f(o.y - q.b * 20 - p * 10)}" r="${f(r)}" fill="#fffaf0" stroke="#3a2b2b" stroke-width="2.4" opacity="${f(1 - p)}"/>`; }
      if (kind === 'ring') { const w = Math.sin(t * 40) * 3; for (let i = 1; i <= 3; i++) s += `<path d="M${f(o.x - 26 - i * 12 + w)} ${f(o.y - 10 - i * 8)} q-10 ${f(14 + i * 4)} 0 ${f(28 + i * 8)} M${f(o.x + 26 + i * 12 - w)} ${f(o.y - 10 - i * 8)} q10 ${f(14 + i * 4)} 0 ${f(28 + i * 8)}" fill="none" stroke="#3a2b2b" stroke-width="3" stroke-linecap="round" opacity="${f(Math.sin(t * 12 + i) > -0.4 ? 1 : 0.2)}"/>`;
        s += `<g transform="translate(${f(o.x + w)} ${f(o.y)}) rotate(${f(Math.sin(t * 38) * 14)})"><rect x="-11" y="-20" width="22" height="40" rx="5" fill="#2f3640" stroke="#3a2b2b" stroke-width="2.4"/><rect x="-7" y="-15" width="14" height="26" fill="#7fd3ff"/></g>`; }
      if (kind === 'question') for (const q of parts.slice(0, 3)) s += `<text x="${f(o.x + (q.a - 0.5) * 110)}" y="${f(o.y - 10 - q.b * 50 - Math.sin(t * 5 + q.c * 6) * 8)}" font-size="${f(30 + q.c * 16)}" font-weight="700" fill="#7b4fb8" stroke="#3a2b2b" stroke-width="1.2" class="hand" opacity="${f(Math.min(1, (1 - p) * 4))}">?</text>`;
      if (kind === 'grumble') { const w = Math.sin(t * 30) * 3; s += `<path d="M${f(o.x - 40)} ${f(o.y)} q8 -10 16 0 t16 0 t16 0 t16 0 t16 0" fill="none" stroke="#3a2b2b" stroke-width="3" transform="translate(0 ${f(w)})"/><text x="${f(o.x + 50)}" y="${f(o.y - 8 + w)}" class="hand" font-size="22" fill="#3a2b2b">grrr</text>`; }
      g.innerHTML = s;
    } };
  }

  // ------------------------------------------------------------------ transport
  play() {
    if (this.t >= this.duration) this.seek(0);
    this.playing = true; this.last = performance.now(); this.sfx?.ensure?.();
    const tick = (now) => {
      if (!this.playing) return; const prev = this.t, dt = Math.min(0.1, (now - this.last) / 1000) * this.speed; this.last = now;
      const t = Math.min(this.duration, this.t + dt); this.cues(prev, t); this.render(t); this.opts.onTime?.(t);
      if (t >= this.duration) { this.playing = false; this.pencil.hidden = true; this.opts.onEnd?.(); } else this.raf = requestAnimationFrame(tick);
    };
    this.raf = requestAnimationFrame(tick); this.opts.onState?.('playing');
  }
  pause() { this.playing = false; cancelAnimationFrame(this.raf); this.opts.onState?.('paused'); }
  seek(t) { this.t = Math.max(0, Math.min(this.duration, t)); this.render(this.t); if (!this.playing) this.pencil.hidden = true; this.opts.onTime?.(this.t); }
  restart() { this.pause(); this.seek(0); this.play(); }
  skip() { this.pause(); this.seek(this.duration); this.opts.onEnd?.(); }
  cues(a, b) {
    if (!this.sfx) return;
    for (const tr of this.tracks) {
      if (tr.t0 <= a || tr.t0 > b) continue;
      if (tr.verb === 'sfx') this.sfx.play(tr.target, tr.dur || 1);
      else if (tr.verb === 'ring') this.sfx.play('ring');
      else if (tr.verb === 'pop' || (tr.verb === 'call' && !tr.end)) this.sfx.play('pop');
      else if (tr.verb === 'drive' && !tr.quiet) this.sfx.play('engine', tr.t1 - tr.t0);
      else if (tr.verb === 'draw' && tr.t1 - tr.t0 > 1.2 && this.opts.scribbleSound) this.sfx.play('scribble', tr.t1 - tr.t0);
    }
  }
  destroy() { this.pause(); this.ro.disconnect(); this.host.innerHTML = ''; }
}

// Hand-drawn bubble outline in the bubble's own pixels: a wobbly rounded box, or a scalloped cloud for thoughts.
function outline(kind, w, h, seed) {
  const k = pen(seed + 101), r = Math.min(18, h / 2.4);
  if (kind !== 'thought') return k.curve([[r * 0.4, 1], [w / 2, -1.5], [w - r * 0.4, 1], [w - 1, h / 2], [w - r * 0.4, h - 1], [w / 2, h + 1.5], [r * 0.4, h - 1], [1, h / 2]], { close: true, wob: 1.4 });
  const per = 2 * (w + h), n = Math.max(8, Math.round(per / 46)), pts = [];
  for (let i = 0; i < n; i++) { let s = (i / n) * per; const p = s < w ? [s, 0] : (s -= w) < h ? [w, s] : (s -= h) < w ? [w - s, h] : [0, h - (s - w)]; pts.push(p); }
  let d = `M${f(pts[0][0])} ${f(pts[0][1])}`;
  for (let i = 0; i < n; i++) { const a = pts[i], b = pts[(i + 1) % n], dx = b[0] - a[0], dy = b[1] - a[1], L = Math.hypot(dx, dy) || 1, bump = 11 + k.j(2.5);
    d += ` Q${f((a[0] + b[0]) / 2 + (dy / L) * bump)} ${f((a[1] + b[1]) / 2 - (dx / L) * bump)} ${f(b[0])} ${f(b[1])}`; }
  return d + ' Z';
}

function camObj(c) {
  const [x, y, w, h] = Array.isArray(c) ? c : c.rect, o = Array.isArray(c) ? {} : c;
  const fx = o.focus?.[0] ?? x + w / 2, fy = o.focus?.[1] ?? y + h / 2;      // pfocus: where a portrait (phone) frame looks
  return { x, y, w, h, fx, fy, px: o.pfocus?.[0] ?? fx, py: o.pfocus?.[1] ?? fy, pw: o.pw ?? Math.min(w, 620), lift: o.plift ?? 0.3 };
}
