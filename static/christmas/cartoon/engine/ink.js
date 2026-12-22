// Hand-drawn line kit: seeded wobble, so every drawing looks sketched but is identical on every play (scrubbable).
export const f = (n) => Math.round(n * 10) / 10;

export function rng(seed) { let s = (seed >>> 0) || 1; return () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296); }

export function pen(seed = 7) {
  const r = rng(seed); const j = (a) => (r() - 0.5) * 2 * a;
  // Smooth curve through points (Catmull-Rom -> cubic Bezier) with a little hand jitter.
  function curve(pts, { close = false, wob = 1.2 } = {}) {
    const p = pts.map(([x, y]) => [x + j(wob), y + j(wob)]); const n = p.length; if (n < 2) return '';
    const get = (i) => (close ? p[(i + n) % n] : p[Math.max(0, Math.min(n - 1, i))]);
    let d = `M${f(p[0][0])} ${f(p[0][1])}`;
    for (let i = 0; i < (close ? n : n - 1); i++) {
      const p0 = get(i - 1), p1 = get(i), p2 = get(i + 1), p3 = get(i + 2);
      d += ` C${f(p1[0] + (p2[0] - p0[0]) / 6)} ${f(p1[1] + (p2[1] - p0[1]) / 6)} ${f(p2[0] - (p3[0] - p1[0]) / 6)} ${f(p2[1] - (p3[1] - p1[1]) / 6)} ${f(p2[0])} ${f(p2[1])}`;
    }
    return d + (close ? ' Z' : '');
  }
  // Straight-ish edges with a slight bow, sharp corners, and a tiny overshoot where the pen lifts.
  function poly(pts, { close = false, wob = 1 } = {}) {
    const all = close ? [...pts, pts[0]] : pts; let d = '';
    for (let i = 0; i < all.length - 1; i++) {
      const [x1, y1] = all[i], [x2, y2] = all[i + 1]; const L = Math.hypot(x2 - x1, y2 - y1) || 1, ux = (x2 - x1) / L, uy = (y2 - y1) / L;
      const b = j(Math.min(3.5, L * 0.012)) * wob;
      if (i === 0) d = `M${f(x1 - ux * Math.abs(j(2.5 * wob)))} ${f(y1 - uy * Math.abs(j(2.5 * wob)))}`;
      const last = i === all.length - 2, ex = last ? x2 + ux * Math.abs(j(3 * wob)) : x2, ey = last ? y2 + uy * Math.abs(j(3 * wob)) : y2;
      d += ` Q${f((x1 + x2) / 2 - uy * b)} ${f((y1 + y2) / 2 + ux * b)} ${f(ex)} ${f(ey)}`;
    }
    return d;
  }
  const line = (x1, y1, x2, y2, wob = 1) => poly([[x1, y1], [x2, y2]], { wob });
  const rect = (x, y, w, h, wob = 1) => poly([[x, y], [x + w, y], [x + w, y + h], [x, y + h]], { close: true, wob });
  function ellipse(cx, cy, rx, ry = rx, { wob = 1, n = 10, start = -100 } = {}) {
    const pts = []; for (let i = 0; i < n; i++) { const a = (start + (360 * i) / n) * Math.PI / 180, k = 1 + j(0.025 * wob); pts.push([cx + Math.cos(a) * rx * k, cy + Math.sin(a) * ry * k]); }
    return curve(pts, { close: true, wob: 0 });
  }
  return { curve, poly, line, rect, ellipse, j, r };
}

// Marker-like zig-zag that covers a box; used as the mask that "colours in" a drawing.
export function scribble(x, y, w, h, stroke) {
  const pts = []; const step = stroke * 0.7; let k = 0;
  for (let s = -h; s < w + h; s += step) { const a = k++ % 2 ? [x + s, y - 4] : [x + s + h * 0.55, y + h + 4]; pts.push(a); }
  return 'M' + pts.map(([a, b]) => `${f(a)} ${f(b)}`).join(' L');
}

// tiny SVG helpers for art files
export const P = (d, attrs = '') => `<path d="${d}" ${attrs}/>`;
export const fill = (d, color, extra = '') => `<path d="${d}" fill="${color}" ${extra}/>`;
