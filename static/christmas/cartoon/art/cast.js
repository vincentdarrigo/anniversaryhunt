// Canonical recurring cast (CH-15): personalized Wifey & Bumbum rigs drawn from the owner-supplied character reference
// sheet and couple photograph, in the approved hand-drawn ink + marker-fill cartoon style.
// Coordinates are local; y grows downwards, origin at the character's seat (seated), feet (standing), or chest (call).
// Classes: .paint (colour, revealed by the marker mask), .ink (outlines, drawn stroke by stroke), .dot (small solid
// details), .var (expression / pose variants, switched by update()).
import { pen, f } from '../engine/ink.js';

const INK = '#3a2b2b';
const ink = (d, w) => `<path d="${d}"${w ? ` stroke-width="${w}"` : ''}/>`;
const dot = (d, color) => `<path class="dot" d="${d}"${color ? ` fill="${color}"` : ''}/>`;
const circ = (cx, cy, r) => `M${f(cx - r)} ${f(cy)} a${r} ${r} 0 1 0 ${2 * r} 0 a${r} ${r} 0 1 0 ${-2 * r} 0 Z`;
const heart = (cx, cy, s) => `M${f(cx)} ${f(cy + s * 0.9)} C${f(cx - s * 1.6)} ${f(cy - s * 0.2)} ${f(cx - s * 0.7)} ${f(cy - s * 1.3)} ${f(cx)} ${f(cy - s * 0.45)} C${f(cx + s * 0.7)} ${f(cy - s * 1.3)} ${f(cx + s * 1.6)} ${f(cy - s * 0.2)} ${f(cx)} ${f(cy + s * 0.9)} Z`;
const show = (root, attr, value) => { for (const g of root.querySelectorAll(`[data-${attr}]`)) g.style.display = g.dataset[attr] === value ? '' : 'none'; };

// ---------------------------------------------------------------- faces (shared by Wifey and Bumbum, with optional eyelashes & beard-safe mouth)
export const EXPRESSIONS = {
  neutral:   { eyes: 'open',  mouth: 'smile',  brows: 'normal' },
  happy:     { eyes: 'happy', mouth: 'grin',   brows: 'normal' },
  excited:   { eyes: 'wide',  mouth: 'talk',   brows: 'raised' },
  love:      { eyes: 'heart', mouth: 'grin',   brows: 'raised' },
  sly:       { eyes: 'sly',   mouth: 'sly',    brows: 'sly' },
  confused:  { eyes: 'open',  mouth: 'wavy',   brows: 'confused' },
  thinking:  { eyes: 'up',    mouth: 'small',  brows: 'raised' },
  surprised: { eyes: 'wide',  mouth: 'wow',    brows: 'raised' },
  munch:     { eyes: 'happy', mouth: 'munch',  brows: 'normal' },
  wink:      { eyes: 'wink',  mouth: 'grin',   brows: 'normal' },
  hungry:    { eyes: 'up',    mouth: 'wavy',   brows: 'raised' },
  grumpy:    { eyes: 'grumpy', mouth: 'pout',  brows: 'grumpy' },
  laugh:     { eyes: 'happy', mouth: 'talk',   brows: 'raised' },
  teary:     { eyes: 'teary', mouth: 'smile',  brows: 'raised' },
};

function face(k, ex, ey, gap, my, opts = {}) {
  const L = ex - gap, R = ex + gap, lashes = !!opts.lashes, thickBrow = opts.thickBrow ? 4.4 : 3.1, bearded = !!opts.bearded;
  const lash = (x, dir) => lashes ? ink(`M${f(x + dir * 4.5)} ${f(ey - 2)} l${f(dir * 3.5)} -2.2`, 2.2) : '';
  const eye = (x, dir) => dot(`M${f(x - 4.3)} ${ey} a4.3 5.2 0 1 0 8.6 0 a4.3 5.2 0 1 0 -8.6 0 Z`, '#2a1c18')
    + dot(circ(x + 1.5, ey - 2, 1.5), '#fff') + lash(x, dir);
  const v = (attr, name, body) => `<g class="var ink" data-${attr}="${name}">${body}</g>`;
  const eyes = `<g data-part="eyes">`
    + v('eyes', 'open', eye(L, -1) + eye(R, 1))
    + v('eyes', 'up', dot(circ(L + 1.2, ey - 2.6, 4.4), '#2a1c18') + dot(circ(R + 1.2, ey - 2.6, 4.4), '#2a1c18')
      + dot(circ(L + 2.5, ey - 4.4, 1.4), '#fff') + dot(circ(R + 2.5, ey - 4.4, 1.4), '#fff') + lash(L, -1) + lash(R, 1))
    + v('eyes', 'happy', ink(k.curve([[L - 6, ey + 2], [L, ey - 5.5], [L + 6, ey + 2]], { wob: 0.25 }), 3.6)
      + ink(k.curve([[R - 6, ey + 2], [R, ey - 5.5], [R + 6, ey + 2]], { wob: 0.25 }), 3.6))
    + v('eyes', 'wide', dot(circ(L, ey, 5.8), '#2a1c18') + dot(circ(R, ey, 5.8), '#2a1c18')
      + dot(circ(L + 1.8, ey - 2.2, 2.0), '#fff') + dot(circ(R + 1.8, ey - 2.2, 2.0), '#fff') + lash(L, -1) + lash(R, 1))
    + v('eyes', 'heart', dot(heart(L, ey, 6.4), '#e8395a') + dot(heart(R, ey, 6.4), '#e8395a'))
    + v('eyes', 'sly', ink(k.line(L - 6, ey - 1, L + 6, ey - 2, 0.25), 3.2) + ink(k.line(R - 6, ey - 2, R + 6, ey - 1, 0.25), 3.2)
      + dot(circ(L + 2, ey + 2, 3.2), '#2a1c18') + dot(circ(R + 2, ey + 2, 3.2), '#2a1c18'))
    + v('eyes', 'wink', eye(L, -1) + ink(k.curve([[R - 6, ey + 1], [R, ey - 4.5], [R + 6, ey + 1]], { wob: 0.25 }), 3.6))
    + v('eyes', 'grumpy', ink(k.line(L - 6, ey - 3, L + 6, ey - 1, 0.25), 3.2) + ink(k.line(R - 6, ey - 1, R + 6, ey - 3, 0.25), 3.2)
      + dot(circ(L - 1.5, ey + 1.5, 3.5), '#2a1c18') + dot(circ(R - 1.5, ey + 1.5, 3.5), '#2a1c18')
      + dot(circ(L - 0.5, ey + 0.3, 1.1), '#fff') + dot(circ(R - 0.5, ey + 0.3, 1.1), '#fff'))
    + v('eyes', 'teary', eye(L, -1) + eye(R, 1)
      + dot(`M${f(L - 4)} ${f(ey + 6)} q-2 4 0 6 q2 -2 0 -6 Z`, '#7fd3ff')
      + dot(`M${f(R + 4)} ${f(ey + 6)} q2 4 0 6 q-2 -2 0 -6 Z`, '#7fd3ff'))
    + `</g>`;
  const browColor = '#3a2318';
  const brows = `<g data-part="brows" style="stroke:${browColor}">`
    + v('brows', 'normal', ink(k.curve([[L - 6, ey - 11], [L, ey - 14], [L + 6, ey - 12]], { wob: 0.2 }), thickBrow)
      + ink(k.curve([[R - 6, ey - 12], [R, ey - 14], [R + 6, ey - 11]], { wob: 0.2 }), thickBrow))
    + v('brows', 'raised', ink(k.curve([[L - 6, ey - 14], [L, ey - 18.5], [L + 6, ey - 16]], { wob: 0.2 }), thickBrow)
      + ink(k.curve([[R - 6, ey - 16], [R, ey - 18.5], [R + 6, ey - 14]], { wob: 0.2 }), thickBrow))
    + v('brows', 'sly', ink(k.line(L - 6, ey - 10, L + 6, ey - 9, 0.25), thickBrow)
      + ink(k.curve([[R - 6, ey - 15], [R, ey - 19], [R + 6, ey - 16]], { wob: 0.2 }), thickBrow))
    + v('brows', 'confused', ink(k.line(L - 6, ey - 14, L + 6, ey - 10, 0.25), thickBrow)
      + ink(k.curve([[R - 6, ey - 16], [R, ey - 20], [R + 6, ey - 15]], { wob: 0.2 }), thickBrow))
    + v('brows', 'grumpy', ink(k.line(L - 6, ey - 13, L + 6, ey - 8, 0.2), thickBrow + 0.5)
      + ink(k.line(R - 6, ey - 8, R + 6, ey - 13, 0.2), thickBrow + 0.5))
    + `</g>`;
  const mx = ex + (opts.mouthOffsetX ?? 1);
  // Grin shows bright white toothy smile; talk shows open mouth with tongue; pout is the grumpy face
  const grinFill = `<path d="M${mx - 11} ${my - 3} Q${mx} ${my + 13} ${mx + 11} ${my - 3} Z" fill="#fffdf8"/>`
    + ink(`M${mx - 11} ${my - 3} Q${mx} ${my + 13} ${mx + 11} ${my - 3} Z`, 2.8);
  const talkFill = `<path d="M${mx - 10} ${my - 3} Q${mx} ${my + 14} ${mx + 10} ${my - 3} Z" fill="#7d2531"/>`
    + `<path d="M${mx - 8} ${my - 2} h16 v3.2 h-16 Z" fill="#fffdf8"/>`
    + dot(`M${mx - 5} ${my + 5.5} Q${mx} ${my + 2} ${mx + 5} ${my + 5.5} Q${mx} ${my + 9.5} ${mx - 5} ${my + 5.5} Z`, '#f08698')
    + ink(`M${mx - 10} ${my - 3} Q${mx} ${my + 14} ${mx + 10} ${my - 3} Z`, 2.8);
  const poutMarkup = bearded
    ? ink(k.curve([[mx - 9, my + 4], [mx, my - 2], [mx + 9, my + 4]], { wob: 0.2 }), 3.2)
    : `<path d="${circ(mx - 11, my + 1, 5)}" fill="#e5887c" opacity=".6"/>`
      + ink(k.curve([[mx - 3, my - 2], [mx - 6, my + 1], [mx - 3, my + 4]], { wob: 0.15 }), 3.0);
  const mouth = `<g data-part="mouth">`
    + v('mouth', 'smile', ink(k.curve([[mx - 8, my - 1], [mx, my + 5], [mx + 8, my - 1]], { wob: 0.2 }), 3.2))
    + v('mouth', 'grin', grinFill)
    + v('mouth', 'talk', talkFill)
    + v('mouth', 'open', `<path d="M${mx - 6} ${my + 2} a6 6.5 0 1 0 12 0 a6 6.5 0 1 0 -12 0 Z" fill="#7d2531"/>`
      + dot(`M${mx - 3.5} ${my + 5} Q${mx} ${my + 2.5} ${mx + 3.5} ${my + 5} Q${mx} ${my + 7.5} ${mx - 3.5} ${my + 5} Z`, '#f08698')
      + ink(`M${mx - 6} ${my + 2} a6 6.5 0 1 0 12 0 a6 6.5 0 1 0 -12 0 Z`, 2.8))
    + v('mouth', 'small', ink(k.line(mx - 4, my + 1, mx + 4, my + 1, 0.2), 3.0))
    + v('mouth', 'sly', ink(k.curve([[mx - 7, my + 1], [mx + 1, my + 3], [mx + 8, my - 4]], { wob: 0.2 }), 3.2))
    + v('mouth', 'wavy', ink(k.curve([[mx - 8, my + 1], [mx - 4, my - 2], [mx, my + 1], [mx + 4, my - 2], [mx + 8, my + 1]], { wob: 0.1 }), 3.0))
    + v('mouth', 'wow', `<path d="${circ(mx, my + 2, 4.6)}" fill="#7d2531"/>` + ink(circ(mx, my + 2, 4.6), 2.8))
    + v('mouth', 'munch', ink(k.curve([[mx - 9, my], [mx - 4, my + 4], [mx, my], [mx + 4, my + 4], [mx + 9, my]], { wob: 0.1 }), 3.0)
      + `<path d="${circ(mx + 12, my - 3, 5)}" fill="#e8b384"/>`)
    + v('mouth', 'pout', poutMarkup)
    + `</g>`;
  return { eyes, brows, mouth };
}

function applyFace(root, st, t, eyeY) {
  const ex = EXPRESSIONS[st.expression] || EXPRESSIONS.neutral;
  const talking = st.talking && Math.floor(t * 9) % 2 === 0;
  show(root, 'eyes', ex.eyes);
  show(root, 'brows', ex.brows);
  const mouthKey = talking
    ? (ex.mouth === 'talk' || ex.mouth === 'grin' ? 'smile' : ex.mouth === 'pout' ? 'open' : 'talk')
    : ex.mouth;
  show(root, 'mouth', mouthKey);
  const phase = (t + (st.seed || 0)) % 3.7;
  const canBlink = ex.eyes === 'open' || ex.eyes === 'up' || ex.eyes === 'wide' || ex.eyes === 'grumpy' || ex.eyes === 'teary';
  const blink = canBlink ? (phase < 0.12 ? 0.12 : 1) : 1;
  const eyes = root.querySelector('[data-part=eyes]');
  if (eyes) eyes.setAttribute('transform', blink < 1 ? `translate(0 ${eyeY}) scale(1 ${blink}) translate(0 ${-eyeY})` : '');
}

// Reusable signature accessories from the reference sheet
function wifeySunglasses(k, cx, cy) {
  const l = k.ellipse(cx - 13, cy, 11, 7, { wob: 0.25, n: 10 });
  const r = k.ellipse(cx + 13, cy, 11, 7, { wob: 0.25, n: 10 });
  const paint = `<path d="${l}" fill="#352825"/><path d="${r}" fill="#352825"/>`
    + `<path d="M${f(cx - 18)} ${f(cy - 2)} l7 -3 M${f(cx + 8)} ${f(cy - 2)} l7 -3" stroke="#fff8ee" stroke-width="2.4" stroke-linecap="round" opacity=".75"/>`;
  const lines = ink(l, 2.8) + ink(r, 2.8) + ink(k.line(cx - 2, cy - 1, cx + 2, cy - 1, 0.15), 2.8);
  return { paint, ink: lines };
}

function wifeyFloralPattern(cx, cy) {
  // Coral-orange halter top with yellow hibiscus flower & soft teal leaves
  const flower = `<g>`
    + `<path d="${circ(cx - 6, cy - 3, 4.2)}" fill="#f7d860"/><path d="${circ(cx - 1, cy - 5, 4.2)}" fill="#f7d860"/>`
    + `<path d="${circ(cx - 3, cy + 2, 4.2)}" fill="#f7d860"/><path d="${circ(cx - 8, cy + 1, 3.8)}" fill="#f7d860"/>`
    + `<path d="${circ(cx - 4, cy - 1, 2.2)}" fill="#e2583e"/>`
    + `<path d="M${f(cx + 7)} ${f(cy - 5)} q8 -5 11 2 q-7 4 -11 -2 Z" fill="#5f9e8e"/>`
    + `<path d="M${f(cx - 17)} ${f(cy + 4)} q-7 -4 -9 3 q7 4 9 -3 Z" fill="#5f9e8e"/>`
    + `</g>`;
  return flower;
}

function bumbumPalmEmblem(cx, cy, r = 18) {
  // White circular palm-tree & sunset emblem on tank top
  return `<path d="${circ(cx, cy, r)}" fill="none" stroke="#f4efe6" stroke-width="2.6"/>`
    + `<path d="M${f(cx - r * 0.65)} ${f(cy + r * 0.25)} h${f(r * 1.3)}" stroke="#f4efe6" stroke-width="2.2" stroke-linecap="round"/>`
    + `<path d="M${f(cx - r * 0.45)} ${f(cy + r * 0.5)} h${f(r * 0.9)}" stroke="#f4efe6" stroke-width="1.8" stroke-linecap="round"/>`
    + `<path d="M${f(cx + r * 0.15)} ${f(cy + r * 0.2)} a${f(r * 0.24)} ${f(r * 0.24)} 0 0 1 ${f(r * 0.48)} 0 Z" fill="#f4efe6"/>`
    + `<path d="M${f(cx - r * 0.12)} ${f(cy + r * 0.25)} Q${f(cx - r * 0.22)} ${f(cy - r * 0.15)} ${f(cx - r * 0.05)} ${f(cy - r * 0.48)}" fill="none" stroke="#f4efe6" stroke-width="2.4" stroke-linecap="round"/>`
    + `<path d="M${f(cx - r * 0.05)} ${f(cy - r * 0.48)} q-10 -4 -14 5 M${f(cx - r * 0.05)} ${f(cy - r * 0.48)} q8 -6 14 2 M${f(cx - r * 0.05)} ${f(cy - r * 0.48)} q-2 -10 8 -9" fill="none" stroke="#f4efe6" stroke-width="2.0" stroke-linecap="round"/>`;
}

// ---------------------------------------------------------------- Wifey (seated in the car: head, shoulders, expressive arm)
export function wifeySeated(look = {}) {
  const k = pen(11);
  const skin = look.skin || '#e8b384', hair = look.hair || '#5c3524', hairHi = '#7a4932', top = look.outfit || '#ef6f4e', cheek = '#e5887c';
  const hairBack = k.curve([[-35, -72], [-42, -32], [-40, 8], [-16, 14], [14, 14], [38, 6], [42, -30], [36, -74], [0, -100]], { close: true, wob: 0.7 });
  const torso = k.poly([[-25, 14], [-26, -16], [-16, -28], [16, -28], [26, -16], [25, 14]], { close: true, wob: 0.5 });
  const head = k.ellipse(0, -61, 29, 28, { wob: 0.5, n: 12 });
  const hairTop = k.curve([[-31, -58], [-29, -84], [-4, -95], [22, -88], [32, -62], [22, -73], [6, -77], [-12, -74], [-24, -64]], { close: true, wob: 0.5 });
  const sideStrandL = k.curve([[-30, -62], [-34, -30], [-28, 2], [-22, -8], [-25, -36]], { close: true, wob: 0.4 });
  const sideStrandR = k.curve([[28, -62], [33, -32], [29, 0], [22, -10], [24, -38]], { close: true, wob: 0.4 });
  const glasses = wifeySunglasses(k, 1, -91);
  const fc = face(k, 2, -58, 10, -43, { lashes: true });
  const bareArm = (name, pathD, hand, extra = '') => `<g class="var" data-arm="${name}"><g class="paint" transform="translate(2 1.5)"><path d="${pathD}" fill="${skin}"/><path d="${circ(hand[0], hand[1], 7.5)}" fill="${skin}"/><path d="M${f(hand[0] - 5)} ${f(hand[1] + 5)} h10 v3 h-10 Z" fill="#f2c94c"/></g><g class="ink">${ink(pathD, 3.4)}${ink(circ(hand[0], hand[1], 7.5), 3.2)}${extra}</g></g>`;
  const sleeve = (pts) => k.curve(pts, { close: true, wob: 0.45 });
  const phone = (x, y, r = 0) => `<g transform="rotate(${r} ${x} ${y})"><path d="M${x - 6} ${y - 13} h12 v26 h-12 Z" fill="#2f3640"/><path d="M${x - 4} ${y - 10} h8 v18 h-8 Z" fill="#7fd3ff"/></g>`;
  const arms = bareArm('wave', sleeve([[18, -22], [30, -40], [42, -66], [51, -62], [39, -34], [26, -12]]), [47, -70],
      ink(k.line(43, -80, 41, -88, 0.3), 2.8) + ink(k.line(49, -80, 50, -89, 0.3), 2.8) + ink(k.line(54, -76, 59, -83, 0.3), 2.8))
    + bareArm('phone', sleeve([[18, -22], [34, -30], [36, -46], [28, -50], [26, -36], [16, -10]]), [27, -55], phone(31, -62, 12))
    + bareArm('order', sleeve([[18, -24], [44, -26], [62, -26], [62, -16], [40, -14], [18, -8]]), [68, -21], ink(k.line(74, -22, 84, -24, 0.3), 3.0))
    + bareArm('food', sleeve([[18, -22], [30, -26], [26, -42], [18, -40], [20, -30], [12, -10]]), [20, -46],
      `<path d="M14 -64 l14 -4 l4 22 l-14 4 Z" fill="#f4b942"/>` + ink('M14 -64 l14 -4 l4 22 l-14 4 Z', 2.6) + ink('M17 -56 l12 -3 M19 -49 l12 -3', 1.8))
    + bareArm('bag', sleeve([[18, -22], [34, -42], [44, -70], [54, -66], [44, -36], [28, -10]]), [49, -72],
      `<path d="M30 -128 h40 l4 52 h-48 Z" fill="#fffaf2"/><path d="M38 -110 h24 v14 h-24 Z" fill="#d7263d"/>` + ink('M30 -128 h40 l4 52 h-48 Z', 3) + ink(k.curve([[40, -128], [50, -140], [60, -128]], { wob: 0.3 }), 2.8))
    + `<g class="var" data-arm="rest"></g>` + seatedExtras(skin);
  const markup = `<g class="paint" transform="translate(2 1.5)">
      <path d="${hairBack}" fill="${hair}"/><path d="M-28 -56 Q-34 -24 -28 6" stroke="${hairHi}" stroke-width="5" fill="none" opacity=".6"/>
      <path d="M-24 -24 h48 v38 h-48 Z" fill="${skin}" opacity=".01"/>
      <path d="${torso}" fill="${top}"/><path d="M-24 6 h48 v8 h-48 Z" fill="#f4ede0"/>${wifeyFloralPattern(0, -10)}
      <path d="M-7 -36 h14 v12 h-14 Z" fill="${skin}"/>
      <path d="${circ(-28, -56, 5)}" fill="${skin}"/><path d="${circ(28, -56, 5)}" fill="${skin}"/>
      <path d="${head}" fill="${skin}"/><path d="${hairTop}" fill="${hair}"/><path d="${sideStrandL}" fill="${hair}"/><path d="${sideStrandR}" fill="${hair}"/>
      <path d="${circ(-15, -48, 5.5)}" fill="${cheek}" opacity=".65"/><path d="${circ(19, -48, 5.5)}" fill="${cheek}" opacity=".65"/>
      <path d="${circ(-28, -52, 2.2)}" fill="#f2c94c"/><path d="${circ(28, -52, 2.2)}" fill="#f2c94c"/>
      <path d="M-12 -28 Q0 -18 12 -28" fill="none" stroke="#f2c94c" stroke-width="2.2"/><path d="${circ(0, -21, 2.6)}" fill="#f2c94c"/>
      ${glasses.paint}</g>
    <g class="ink">${ink(hairBack, 3.2)}${ink(torso, 3.4)}${ink(k.line(-14, -28, -12, -18, 0.2), 2.4)}${ink(k.line(14, -28, 12, -18, 0.2), 2.4)}
      ${ink(head, 3.6)}${ink(hairTop, 3.2)}${ink(sideStrandL, 2.6)}${ink(sideStrandR, 2.6)}
      ${ink(k.curve([[1, -54], [3, -51], [1, -49]], { wob: 0.1 }), 2.0)}
      ${glasses.ink}</g>
    <g data-part="face">${fc.brows}${fc.eyes}${fc.mouth}</g>${arms}<circle class="anchor" cx="6" cy="-108" r="1" fill="none"/>`;
  return {
    markup,
    update(root, st, t) {
      applyFace(root, st, t, -58);
      show(root, 'arm', st.pose || 'rest');
      const wiggle = st.pose === 'wave' || st.pose === 'cheer' ? Math.sin(t * 10) * 6 : 0;
      root.querySelector('[data-arm=wave]')?.setAttribute('transform', `rotate(${f(wiggle)} 22 -20)`);
      root.querySelector('[data-arm=cheer]')?.setAttribute('transform', `rotate(${f(wiggle)} 22 -20)`);
    },
  };
}

// ---------------------------------------------------------------- Wifey standing (walking scenes: flowing hair, sunglasses, coral floral top, wide cream pants, black crossbody purse)
export function wifeyStanding(look = {}) {
  const k = pen(23);
  const skin = look.skin || '#e8b384', hair = look.hair || '#5c3524', hairHi = '#7a4932';
  const top = look.outfit || '#ef6f4e', pantsC = look.legs || '#f4ede0', cheek = '#e5887c';
  const leg = (side) => {
    const x = side * 12;
    const d = k.curve([[x - 10, -88], [x - 12, -40], [x - 13, -8], [x + 12, -8], [x + 11, -40], [x + 9, -88]], { close: true, wob: 0.45 });
    const shoe = k.curve([[x - 11, -10], [x - 12, 0], [x + 16, 1], [x + 14, -9]], { close: true, wob: 0.35 });
    return `<g data-part="leg${side < 0 ? 'L' : 'R'}"><g class="paint" transform="translate(2 1.5)"><path d="${d}" fill="${pantsC}"/><path d="${shoe}" fill="#fbfaf5"/></g><g class="ink">${ink(d, 3.2)}${ink(shoe, 3.0)}</g></g>`;
  };
  const armSwing = (side) => {
    const x = side * 24;
    const d = k.curve([[x - 5.5, -138], [x - 7, -104], [x - 5.5, -86], [x + 5.5, -86], [x + 6.5, -104], [x + 5.5, -138]], { close: true, wob: 0.4 });
    const bangle = side > 0 ? `<path d="M${x - 6} -94 h12 v4 h-12 Z" fill="#f2c94c"/>` : '';
    return `<g data-part="arm${side < 0 ? 'L' : 'R'}"><g class="paint" transform="translate(2 1.5)"><path d="${d}" fill="${skin}"/>${bangle}<path d="${circ(x, -81, 6.8)}" fill="${skin}"/></g><g class="ink">${ink(d, 3.0)}${ink(circ(x, -81, 6.8), 2.8)}</g></g>`;
  };
  const hairBack = k.curve([[-34, -190], [-40, -150], [-36, -116], [0, -112], [36, -116], [40, -150], [34, -192], [0, -218]], { close: true, wob: 0.7 });
  const body = k.poly([[-22, -96], [-24, -134], [-14, -144], [14, -144], [24, -134], [22, -96]], { close: true, wob: 0.5 });
  const waist = k.poly([[-25, -82], [-23, -98], [23, -98], [25, -82]], { close: true, wob: 0.4 });
  const head = k.ellipse(0, -179, 28, 27, { wob: 0.5, n: 12 });
  const hairTop = k.curve([[-30, -176], [-27, -203], [-4, -213], [21, -206], [30, -180], [20, -191], [6, -195], [-10, -192], [-22, -182]], { close: true, wob: 0.5 });
  const sideL = k.curve([[-28, -180], [-33, -150], [-28, -120], [-22, -130], [-24, -156]], { close: true, wob: 0.4 });
  const sideR = k.curve([[27, -180], [32, -150], [28, -120], [21, -130], [23, -156]], { close: true, wob: 0.4 });
  const glasses = wifeySunglasses(k, 1, -209);
  // Signature black crossbody purse with gold strap & gold clasp from photo & reference sheet
  const strap = k.line(-16, -142, 16, -86, 0.35);
  const purse = k.rect(4, -90, 26, 22, 0.4);
  const fc = face(k, 2, -176, 10, -162, { lashes: true });
  const phoneArm = `<g class="var" data-hold="phone"><g class="paint" transform="translate(2 1.5)"><path d="${k.curve([[18, -136], [32, -114], [29, -108], [18, -118]], { close: true, wob: 0.3 })}" fill="${skin}"/><path d="${circ(29, -118, 6.5)}" fill="${skin}"/><path d="M24 -136 h12 v22 h-12 Z" fill="#2f3640"/><path d="M26 -133 h8 v15 h-8 Z" fill="#7fd3ff"/></g><g class="ink">${ink('M24 -136 h12 v22 h-12 Z', 2.6)}</g></g><g class="var" data-hold="none"></g>`;
  const carry = standingExtras();
  const markup = `${leg(-1)}${leg(1)}${armSwing(-1).replace(/<\/g>$/, carry.left + '</g>')}<g class="paint" transform="translate(2 1.5)">
      <path d="${hairBack}" fill="${hair}"/><path d="M-26 -166 Q-32 -140 -26 -118" stroke="${hairHi}" stroke-width="5" fill="none" opacity=".6"/>
      <path d="${waist}" fill="${pantsC}"/><path d="${body}" fill="${top}"/>${wifeyFloralPattern(0, -120)}
      <path d="M-6 -154 h12 v14 h-12 Z" fill="${skin}"/>
      <path d="${circ(-27, -174, 4.8)}" fill="${skin}"/><path d="${circ(27, -174, 4.8)}" fill="${skin}"/>
      <path d="${head}" fill="${skin}"/><path d="${hairTop}" fill="${hair}"/><path d="${sideL}" fill="${hair}"/><path d="${sideR}" fill="${hair}"/>
      <path d="${circ(-15, -166, 5.2)}" fill="${cheek}" opacity=".65"/><path d="${circ(19, -166, 5.2)}" fill="${cheek}" opacity=".65"/>
      <path d="${circ(-27, -170, 2.1)}" fill="#f2c94c"/><path d="${circ(27, -170, 2.1)}" fill="#f2c94c"/>
      <path d="M-11 -144 Q0 -135 11 -144" fill="none" stroke="#f2c94c" stroke-width="2"/><path d="${circ(0, -138, 2.4)}" fill="#f2c94c"/>
      <path d="${purse}" fill="#282a30"/><path d="M13 -80 h8 v5 h-8 Z" fill="#f2c94c"/>
      ${glasses.paint}</g>
    <g class="ink">${ink(hairBack, 3.2)}${ink(waist, 3.0)}${ink(body, 3.2)}${ink(k.line(-12, -144, -11, -134, 0.2), 2.2)}${ink(k.line(12, -144, 11, -134, 0.2), 2.2)}
      ${ink(head, 3.6)}${ink(hairTop, 3.2)}${ink(sideL, 2.6)}${ink(sideR, 2.6)}
      ${ink(k.curve([[1, -172], [3, -169], [1, -167]], { wob: 0.1 }), 2.0)}
      <path d="${strap}" stroke="#d8a832" stroke-width="2.4" fill="none"/>${ink(purse, 2.8)}${ink('M4 -82 h26', 2.0)}
      ${glasses.ink}</g>
    <g data-part="face">${fc.brows}${fc.eyes}${fc.mouth}</g>${armSwing(1).replace(/<\/g>$/, carry.right + '</g>')}${phoneArm}${carry.front}<circle class="anchor" cx="6" cy="-226" r="1" fill="none"/>`;
  return {
    markup,
    update(root, st, t) {
      applyFace(root, st, t, -176);
      show(root, 'hold', HOLDS.includes(st.pose) ? st.pose : 'none');
      const sw = st.moving ? Math.sin(t * 9) * 24 : 0;
      const set = (p, a, cx, cy) => root.querySelector(`[data-part=${p}]`)?.setAttribute('transform', a ? `rotate(${f(a)} ${cx} ${cy})` : '');
      set('legL', sw, -12, -88);
      set('legR', -sw, 12, -88);
      set('armL', -sw * 0.7, -24, -138);
      set('armR', st.pose === 'phone' ? 0 : sw * 0.7, 24, -138);
      root.querySelector('[data-part=armR]')?.style.setProperty('display', st.pose === 'phone' ? 'none' : '');
    },
  };
}

// ---------------------------------------------------------------- Bumbum on a call (bald head, neat beard, black palm tank, shoulder tattoo)
export function bumbumCall(look = {}) {
  const k = pen(31);
  const skin = look.skin || '#e6ad82', beardC = look.hair || '#4a3022', tank = look.outfit || '#2d2f33';
  const torso = k.poly([[-40, 42], [-38, 2], [-22, -14], [22, -14], [38, 2], [40, 42]], { close: true, wob: 0.5 });
  const shL = k.curve([[-48, 40], [-48, 6], [-36, -6], [-28, 4], [-30, 40]], { close: true, wob: 0.4 });
  const shR = k.curve([[28, 40], [28, 4], [36, -6], [48, 6], [48, 40]], { close: true, wob: 0.4 });
  const head = k.ellipse(0, -56, 30, 34, { wob: 0.45, n: 14 });
  // Smooth bald dome + neat trimmed full beard & mustache with open mouth cavity
  const beard = k.curve([[-29, -52], [-28, -28], [-12, -16], [12, -16], [28, -28], [29, -52], [23, -44], [15, -45], [0, -47], [-15, -45], [-23, -44]], { close: true, wob: 0.4 });
  const mouthWindow = k.ellipse(1, -37, 13, 8.5, { wob: 0.25, n: 10 });
  const fc = face(k, 0, -61, 11, -39, { thickBrow: true, bearded: true, mouthOffsetX: 1 });
  const markup = `<g class="paint" transform="translate(2 1.5)">
      <path d="${shL}" fill="${skin}"/><path d="${shR}" fill="${skin}"/>
      <path d="M-44 10 q8 4 6 12 q-7 4 -9 -2 Z M-45 24 q9 2 8 10 h-10 Z" fill="#8b664f" opacity=".75"/>
      <path d="${torso}" fill="${tank}"/>${bumbumPalmEmblem(0, 16, 15)}
      <path d="M-10 -24 h20 v14 h-20 Z" fill="${skin}"/>
      <path d="${circ(-31, -55, 6.5)}" fill="${skin}"/><path d="${circ(31, -55, 6.5)}" fill="${skin}"/>
      <path d="${head}" fill="${skin}"/>
      <path d="M-12 -82 Q0 -88 14 -81" fill="none" stroke="#fff6ec" stroke-width="3" stroke-linecap="round" opacity=".45"/>
      <path d="${beard}" fill="${beardC}"/>
      <path d="${mouthWindow}" fill="${skin}" opacity=".9"/>
      <path d="M-46 -84 h13 v30 h-13 Z" fill="#2f3640" transform="rotate(-14 -40 -70)"/>
      <path d="${circ(-35, -44, 8.5)}" fill="${skin}"/></g>
    <g class="ink">${ink(shL, 3.2)}${ink(shR, 3.2)}${ink(torso, 3.4)}
      ${ink(k.curve([[-14, -14], [0, -4], [14, -14]], { wob: 0.2 }), 2.8)}
      ${ink(circ(-31, -55, 6.5), 2.8)}${ink(circ(31, -55, 6.5), 2.8)}
      ${ink(head, 3.6)}${ink(beard, 3.0)}
      ${ink(k.curve([[-2, -55], [1, -51], [-1, -48]], { wob: 0.1 }), 2.2)}
      ${ink(circ(-35, -44, 8.5), 3)}${ink('M-46 -84 h13 v30 h-13 Z', 2.6)}</g>
    <g data-part="face">${fc.brows}${fc.eyes}${fc.mouth}</g><circle class="anchor" cx="0" cy="44" r="1" fill="none"/>`;
  return { markup, update(root, st, t) { applyFace(root, st, t, -61); } };
}

// ---------------------------------------------------------------- Bumbum standing (full-body tall rig: bald head, beard, black palm tank, right-arm tattoo, black shorts, sneakers)
export function bumbumStanding(look = {}) {
  const k = pen(171);
  const skin = look.skin || '#e6ad82', beardC = look.hair || '#4a3022', tank = look.outfit || '#2d2f33', shortsC = look.legs || '#26282c';
  const leg = (side) => {
    const x = side * 14;
    const shortLeg = k.poly([[x - 13, -104], [x - 14, -56], [x + 13, -56], [x + 12, -104]], { close: true, wob: 0.4 });
    const calf = k.curve([[x - 9, -58], [x - 10, -28], [x - 8, -10], [x + 8, -10], [x + 10, -28], [x + 9, -58]], { close: true, wob: 0.4 });
    const shoe = k.curve([[x - 12, -12], [x - 13, 0], [x + 18, 1], [x + 16, -11]], { close: true, wob: 0.35 });
    return `<g data-part="leg${side < 0 ? 'L' : 'R'}"><g class="paint" transform="translate(2 1.5)"><path d="${calf}" fill="${skin}"/><path d="${shortLeg}" fill="${shortsC}"/><path d="${shoe}" fill="#2b2d30"/><path d="M${x - 13} -4 h31 v4 h-31 Z" fill="#f5f2ea"/></g><g class="ink">${ink(calf, 3.0)}${ink(shortLeg, 3.2)}${ink(shoe, 3.0)}</g></g>`;
  };
  const armSwing = (side) => {
    const x = side * 31;
    const d = k.curve([[x - 8, -166], [x - 10, -128], [x - 8, -96], [x + 7, -96], [x + 9, -128], [x + 8, -166]], { close: true, wob: 0.4 });
    // Right arm (viewer's left, side < 0) carries his iconic dark sleeve tattoo from photo & ref sheet
    const tat = side < 0
      ? `<path d="M${x - 7} -160 q12 6 10 18 q-10 8 -14 2 Z M${x - 6} -136 q11 4 9 14 q-8 5 -12 -1 Z" fill="#8b664f" opacity=".82"/>`
      : '';
    const tatInk = side < 0 ? ink(k.curve([[x - 5, -156], [x + 3, -148], [x - 4, -138], [x + 2, -128]], { wob: 0.3 }), 1.8) : '';
    return `<g data-part="arm${side < 0 ? 'L' : 'R'}"><g class="paint" transform="translate(2 1.5)"><path d="${d}" fill="${skin}"/>${tat}<path d="${circ(x, -90, 8)}" fill="${skin}"/></g><g class="ink">${ink(d, 3.2)}${tatInk}${ink(circ(x, -90, 8), 3.0)}</g></g>`;
  };
  const torso = k.poly([[-29, -100], [-32, -158], [-19, -172], [19, -172], [32, -158], [29, -100]], { close: true, wob: 0.55 });
  const head = k.ellipse(0, -208, 29, 33, { wob: 0.45, n: 14 });
  const beard = k.curve([[-28, -204], [-26, -182], [-11, -171], [11, -171], [26, -182], [28, -204], [22, -196], [13, -197], [0, -199], [-13, -197], [-22, -196]], { close: true, wob: 0.4 });
  const mouthWin = k.ellipse(1, -190, 12.5, 8, { wob: 0.25, n: 10 });
  const fc = face(k, 0, -213, 10.5, -192, { thickBrow: true, bearded: true, mouthOffsetX: 1 });
  const giftHold = `<g class="var" data-hold="gift"><g class="paint" transform="translate(2 1.5)"><path d="M-28 -144 h56 v44 h-56 Z" fill="#d7263d"/><path d="M-6 -144 h12 v44 h-12 Z M-28 -126 h56 v10 h-56 Z" fill="#ffd23f"/></g><g class="ink">${ink(k.rect(-28, -144, 56, 44, 0.4), 3)}${ink(k.curve([[-14, -144], [0, -158], [14, -144]], { wob: 0.3 }), 2.8)}</g></g>`;
  const ticketHold = `<g class="var" data-hold="ticket"><g class="paint" transform="translate(2 1.5)"><path d="M16 -148 l48 -14 l8 28 l-48 14 Z" fill="#ffd86b"/><path d="M24 -138 l32 -9" stroke="#c8402e" stroke-width="4"/><path d="${circ(42, -138, 6)}" fill="#d7263d"/><path d="${circ(42, -138, 2.6)}" fill="#fffaf0"/></g><g class="ink">${ink('M16 -148 l48 -14 l8 28 l-48 14 Z', 2.8)}</g></g>`;
  const phoneHold = `<g class="var" data-hold="phone"><g class="paint" transform="translate(2 1.5)"><path d="M26 -156 h12 v22 h-12 Z" fill="#2f3640"/><path d="M28 -153 h8 v15 h-8 Z" fill="#7fd3ff"/></g><g class="ink">${ink('M26 -156 h12 v22 h-12 Z', 2.6)}</g></g>`;
  const waveHold = `<g class="var" data-hold="wave"><g class="paint" transform="translate(2 1.5)"><path d="${k.curve([[26, -162], [44, -190], [54, -214], [64, -208], [52, -182], [34, -152]], { close: true, wob: 0.4 })}" fill="${skin}"/><path d="${circ(60, -216, 8)}" fill="${skin}"/></g><g class="ink">${ink(k.curve([[26, -162], [44, -190], [54, -214], [64, -208], [52, -182], [34, -152]], { close: true, wob: 0.4 }), 3.2)}${ink(circ(60, -216, 8), 3)}</g></g>`;
  const noneHold = `<g class="var" data-hold="none"></g>`;
  const markup = `${leg(-1)}${leg(1)}${armSwing(-1)}<g class="paint" transform="translate(2 1.5)">
      <path d="${torso}" fill="${tank}"/>${bumbumPalmEmblem(0, -134, 17)}
      <path d="M-9 -180 h18 v14 h-18 Z" fill="${skin}"/>
      <path d="${circ(-30, -207, 6)}" fill="${skin}"/><path d="${circ(30, -207, 6)}" fill="${skin}"/>
      <path d="${head}" fill="${skin}"/>
      <path d="M-11 -233 Q0 -239 13 -232" fill="none" stroke="#fff6ec" stroke-width="3" stroke-linecap="round" opacity=".45"/>
      <path d="${beard}" fill="${beardC}"/><path d="${mouthWin}" fill="${skin}" opacity=".9"/></g>
    <g class="ink">${ink(torso, 3.6)}${ink(k.curve([[-13, -172], [0, -162], [13, -172]], { wob: 0.2 }), 2.8)}
      ${ink(circ(-30, -207, 6), 2.8)}${ink(circ(30, -207, 6), 2.8)}${ink(head, 3.6)}${ink(beard, 3.0)}
      ${ink(k.curve([[-2, -207], [1, -203], [-1, -200]], { wob: 0.1 }), 2.2)}</g>
    <g data-part="face">${fc.brows}${fc.eyes}${fc.mouth}</g>${armSwing(1)}${giftHold}${ticketHold}${phoneHold}${waveHold}${noneHold}<circle class="anchor" cx="0" cy="-252" r="1" fill="none"/>`;
  return {
    markup,
    update(root, st, t) {
      applyFace(root, st, t, -213);
      const bHolds = ['gift', 'ticket', 'phone', 'wave'];
      show(root, 'hold', bHolds.includes(st.pose) ? st.pose : 'none');
      const sw = st.moving ? Math.sin(t * 9) * 22 : 0;
      const set = (p, a, cx, cy) => root.querySelector(`[data-part=${p}]`)?.setAttribute('transform', a ? `rotate(${f(a)} ${cx} ${cy})` : '');
      set('legL', sw, -14, -104);
      set('legR', -sw, 14, -104);
      set('armL', -sw * 0.7, -31, -166);
      set('armR', st.pose === 'wave' || st.pose === 'ticket' ? 0 : sw * 0.7, 31, -166);
      root.querySelector('[data-part=armR]')?.style.setProperty('display', st.pose === 'wave' ? 'none' : '');
    },
  };
}

// ---------------------------------------------------------------- the pink Del Sol (targa top off), facing right
// Colours from the game's own car (world.js makeCar): body #f22b96 / #ff68b6, targa bar #f7ddbd, bumpers #e9d5ad, wheels #304641.
export function delSol(look = {}) {
  const k = pen(5), body = look.body || '#f22b96', light = look.light || '#ff68b6';
  const shell = k.curve([[-158, -30], [-163, -62], [-150, -90], [-84, -96], [52, -96], [118, -84], [156, -74], [168, -52], [162, -30]], { wob: 0.5 });
  const bodyFill = `M-158 -30 L-163 -62 L-150 -90 L-84 -96 L52 -96 L118 -84 L156 -74 L168 -52 L162 -30 L138 -30 A40 40 0 0 0 62 -30 L-62 -30 A40 40 0 0 0 -138 -30 Z`;
  const arches = k.curve([[138, -30], [130, -58], [100, -70], [70, -58], [62, -30]], { wob: 0.3 }) + ' ' + k.curve([[-62, -30], [-70, -58], [-100, -70], [-130, -58], [-138, -30]], { wob: 0.3 });
  const targa = k.poly([[-92, -94], [-70, -150], [-44, -150], [-62, -94]], { close: true, wob: 0.4 });
  const shield = k.poly([[62, -95], [34, -146]], { wob: 0.3 }), seat = k.curve([[-54, -94], [-58, -128], [-44, -136], [-36, -126], [-38, -94]], { close: true, wob: 0.3 });
  const wheel = (cx) => `<g data-part="wheel" data-cx="${cx}"><g class="paint"><path d="${circ(cx, -30, 30)}" fill="#304641"/><path d="${circ(cx, -30, 13)}" fill="#d5d8cc"/></g>
    <g class="ink">${ink(k.ellipse(cx, -30, 30, 30, { wob: 0.4 }), 4)}${ink(k.ellipse(cx, -30, 13, 13, { wob: 0.2 }), 3)}${ink(`M${cx} -43 L${cx} -55 M${cx - 11} -24 L${cx - 22} -18 M${cx + 11} -24 L${cx + 22} -18`, 3)}</g></g>`;
  const back = `<g class="paint" transform="translate(2 1.5)"><path d="${targa}" fill="#f7ddbd"/><path d="${seat}" fill="#334d48"/></g><g class="ink">${ink(targa, 3.6)}${ink(seat, 3)}</g>`;
  const front = `<g class="paint" transform="translate(2 1.5)"><path d="${bodyFill}" fill="${body}"/><path d="M-150 -86 L52 -92 L118 -80 L140 -76 L140 -70 L-148 -76 Z" fill="${light}" opacity=".85"/>
      <path d="M62 -95 L34 -146 L40 -148 L70 -96 Z" fill="#c5e8de" opacity=".7"/><path d="M150 -66 l14 -2 l2 10 l-14 3 Z" fill="#fff3b8"/><path d="M-160 -66 l9 0 l0 14 l-10 0 Z" fill="#a02d32"/>
      <path d="M-166 -40 h30 v10 h-30 Z" fill="#e9d5ad"/><path d="M138 -40 h32 v10 h-32 Z" fill="#e9d5ad"/><path d="M58 -104 l14 -2 l2 10 l-14 2 Z" fill="${body}"/></g>
    <g class="ink">${ink(shell, 4.2)}${ink(arches, 4)}${ink(shield, 3.4)}${ink(k.line(-150, -84, 140, -74, 0.4), 2.6)}${ink(k.line(-20, -90, -16, -40, 0.3), 2.6)}${ink(k.line(-6, -70, 10, -70, 0.2), 3)}
      ${ink('M150 -66 l14 -2 l2 10 l-14 3 Z', 2.6)}${ink('M-160 -66 l9 0 l0 14 l-10 0 Z', 2.6)}${ink(k.rect(-166, -40, 30, 10, 0.3), 2.6)}${ink(k.rect(138, -40, 32, 10, 0.3), 2.6)}${ink('M58 -104 l14 -2 l2 10 l-14 2 Z', 2.6)}</g>
    ${wheel(-100)}${wheel(100)}
    <g data-part="speed" class="ink fx" style="display:none">${ink(k.line(-200, -70, -250, -70, 0.3), 3.4)}${ink(k.line(-196, -50, -262, -50, 0.3), 3.4)}${ink(k.line(-204, -90, -236, -90, 0.3), 3)}</g>`;
  return {
    markup: `<g data-layer="back">${back}</g><g data-slot="driver" transform="translate(-6 -92)"></g><g data-layer="front">${front}</g><circle class="anchor" cx="-6" cy="-200" r="1" fill="none"/>`,
    update(root, st) {
      const ang = ((st.odo || 0) / 30) * (180 / Math.PI);
      for (const w of root.querySelectorAll('[data-part=wheel]')) w.setAttribute('transform', `rotate(${f(ang)} ${w.dataset.cx} -30)`);
      const sp = root.querySelector('[data-part=speed]'); if (sp) sp.style.display = st.moving && st.speedPx > 120 ? '' : 'none';
    },
  };
}

// ---------------------------------------------------------------- owner-supplied transparent poses (from the Studio) replace a stand-in
export const poseOf = (p) => {
  const s = String(p.id || '').toLowerCase().split('-')[1] || 'rest'; return EXPRESSIONS[s] || s === 'talk' ? 'rest' : s;
};
export function poseSet(images, rig) {
  const mine = images.filter((p) => { const g = String(p.id || '').toLowerCase().split('-')[0]; return g === rig; });
  return mine.length ? mine : images;
}
export function pickPose(images, pose = 'rest', expression = 'neutral', talking = false) {
  let best = null, top = -1;
  for (const p of images) {
    const ex = String(p.expression || '').toLowerCase(), talk = ex.endsWith('-talk'), base = talk ? ex.slice(0, -5) : ex;
    const s = (poseOf(p) === pose ? 8 : poseOf(p) === 'rest' ? 2 : 0) + (base === expression ? 4 : !base || base === 'neutral' ? 1 : 0) + (talk === talking ? 1 : talk ? -4 : 0) + (p.id === 'default' ? 0.5 : 0);
    if (s > top) { top = s; best = p; }
  }
  return best;
}
export function imageRig(images, { width = 180, anchorY = -230 } = {}) {
  const markup = `<g class="paint">${images.map((p) => `<image class="var" data-pose-img="${p.id}" href="${p.src}" x="${-width / 2}" y="${-width * (p.height / p.width)}" width="${width}" height="${f(width * (p.height / p.width))}"${p.facing === 'left' ? ` transform="scale(-1 1)"` : ''}/>`).join('')}</g><circle class="anchor" cx="0" cy="${anchorY}" r="1" fill="none"/>`;
  return {
    markup,
    update(root, st, t = 0) {
      const want = pickPose(images, st.pose || 'rest', st.expression || 'neutral', !!st.talking && Math.floor(t * 9) % 2 === 0)?.id;
      for (const im of root.querySelectorAll('[data-pose-img]')) im.style.display = im.dataset.poseImg === want ? '' : 'none';
    },
  };
}

// ---------------------------------------------------------------- CH-13 & CH-15 seated/standing prop holds
const HOLDS = ['phone', 'bags', 'pizza', 'peanuts', 'shoes', 'box', 'popcorn', 'bucket', 'ticket', 'drink'];
function seatedExtras(skin) {
  const k = pen(113), sleeve = (pts) => k.curve(pts, { close: true, wob: 0.45 });
  const arm = (name, s, hand, extra) => `<g class="var" data-arm="${name}"><g class="paint" transform="translate(2 1.5)"><path d="${s}" fill="${skin}"/><path d="${circ(hand[0], hand[1], 7.5)}" fill="${skin}"/></g><g class="ink">${ink(s, 3.4)}${ink(circ(hand[0], hand[1], 7.5), 3.2)}${extra}</g></g>`;
  const slice = 'M10 -70 l26 -2 l2 24 l-26 2 Z';
  const pizza = `<path d="${slice}" fill="#f4c95d"/><path d="M10 -70 l26 -2 l0.6 6 l-26 2 Z" fill="#c98a3d"/><path d="${circ(19, -58, 3.2)}" fill="#c8402e"/><path d="${circ(30, -55, 3.2)}" fill="#c8402e"/><path d="${circ(22, -50, 2.6)}" fill="#c8402e"/>` + ink(slice, 2.6);
  const bag = 'M30 -104 h26 l3 34 h-32 Z';
  const peanuts = `<path d="${bag}" fill="#c9a26b"/><path d="M33 -104 h20 l-2 -8 h-16 Z" fill="#b38b55"/><text x="43" y="-82" class="dot" font-size="11" text-anchor="middle" fill="#5a3d1e" font-family="'Segoe Print','Ink Free','Chalkboard SE','Marker Felt',cursive">nuts</text>` + ink(bag, 2.8);
  const bucket = `<path d="M28 -116 h34 l-4 44 h-26 Z" fill="#e53935"/><path d="M32 -100 h26 v12 h-26 Z" fill="#fffaf0"/><path d="${circ(38, -118, 7)}" fill="#d99038"/><path d="${circ(50, -118, 7)}" fill="#d99038"/>` + ink('M28 -116 h34 l-4 44 h-26 Z', 2.8);
  const cheer = ink(k.line(43, -84, 38, -96, 0.3), 2.8) + ink(k.line(50, -86, 52, -98, 0.3), 2.8) + ink(k.line(57, -82, 66, -90, 0.3), 2.8);
  return arm('pizza', sleeve([[18, -22], [30, -26], [26, -42], [18, -40], [20, -30], [12, -10]]), [20, -46], pizza)
    + arm('peanuts', sleeve([[18, -22], [34, -42], [40, -64], [50, -62], [42, -36], [28, -10]]), [45, -68], peanuts)
    + arm('bucket', sleeve([[18, -22], [34, -42], [42, -68], [52, -64], [42, -36], [28, -10]]), [46, -72], bucket)
    + arm('cheer', sleeve([[18, -22], [32, -44], [44, -74], [54, -70], [42, -38], [28, -10]]), [49, -78], cheer);
}
function standingExtras() {
  const k = pen(127);
  const bagAt = (x, y, fill, band) => {
    const d = k.poly([[x - 16, y], [x + 16, y], [x + 18, y + 40], [x - 18, y + 40]], { close: true, wob: 0.5 });
    return `<g class="paint" transform="translate(2 1.5)"><path d="${d}" fill="${fill}"/><path d="M${x - 17} ${y + 14} h34 v10 h-34 Z" fill="${band}"/></g><g class="ink">${ink(d, 3)}${ink(k.curve([[x - 9, y], [x, y - 12], [x + 9, y]], { wob: 0.3 }), 2.6)}</g>`;
  };
  const left = `<g class="var" data-hold="bags">${bagAt(-28, -80, '#fffaf2', '#d93a4a')}</g>`;
  const box = (x, y, w, h, fill, lid, label) => {
    const d = k.rect(x, y, w, h, 0.5);
    return `<g class="paint" transform="translate(2 1.5)"><path d="${d}" fill="${fill}"/>${lid ? `<path d="M${x} ${y} h${w} v${h * 0.22} h-${w} Z" fill="${lid}"/>` : ''}</g><g class="ink">${ink(d, 3)}</g>${label || ''}`;
  };
  const right = `<g class="var" data-hold="bags">${bagAt(28, -80, '#e9f1ff', '#2f6fd6')}</g>`
    + `<g class="var" data-hold="peanuts"><g class="paint" transform="translate(2 1.5)"><path d="M18 -84 h22 l3 30 h-28 Z" fill="#c9a26b"/></g><g class="ink">${ink(k.poly([[18, -84], [40, -84], [43, -54], [15, -54]], { close: true, wob: 0.4 }), 2.8)}</g></g>`
    + `<g class="var" data-hold="shoes">${box(14, -86, 46, 26, '#f08a3c', '#2f5aa8')}</g>`
    + `<g class="var" data-hold="drink"><g class="paint" transform="translate(2 1.5)"><path d="M22 -116 h16 l-3 28 h-10 Z" fill="#ff9fb2"/><path d="M29 -128 l4 12" stroke="#ffd23f" stroke-width="3"/></g><g class="ink">${ink('M22 -116 h16 l-3 28 h-10 Z', 2.4)}</g></g>`
    + `<g class="var" data-hold="ticket"><g class="paint" transform="translate(2 1.5)"><path d="M16 -110 l38 -10 l6 22 l-38 10 Z" fill="#ffd86b"/></g><g class="ink">${ink('M16 -110 l38 -10 l6 22 l-38 10 Z', 2.4)}</g></g>`;
  const front = `<g class="var" data-hold="pizza">${box(-44, -112, 88, 18, '#fbf3e4', null, `<g class="ink" style="stroke:#c8402e">${ink(k.line(-30, -103, 30, -103, 0.3), 2.4)}</g>`)}</g>`
    + `<g class="var" data-hold="box">${box(-50, -150, 100, 78, '#c9a26b', null, `<g class="ink">${ink(k.line(-50, -132, 50, -132, 0.3), 2)}${ink(k.line(0, -150, 0, -72, 0.3), 2)}</g>`)}</g>`
    + `<g class="var" data-hold="popcorn"><g class="paint" transform="translate(2 1.5)"><path d="M-20 -114 h40 l-5 36 h-30 Z" fill="#d7263d"/><path d="M-12 -114 h8 v36 h-8 Z M4 -114 h8 v36 h-8 Z" fill="#fffaf0"/><path d="${circ(-10, -118, 8)}" fill="#fff3b8"/><path d="${circ(2, -122, 9)}" fill="#fff3b8"/><path d="${circ(12, -117, 8)}" fill="#fff3b8"/></g><g class="ink">${ink('M-20 -114 h40 l-5 36 h-30 Z', 2.8)}</g></g>`
    + `<g class="var" data-hold="bucket"><g class="paint" transform="translate(2 1.5)"><path d="M-20 -112 h40 l-5 38 h-30 Z" fill="#e53935"/><path d="M-15 -98 h30 v12 h-30 Z" fill="#fffaf0"/><path d="${circ(-8, -116, 8)}" fill="#d99038"/><path d="${circ(8, -116, 8)}" fill="#d99038"/></g><g class="ink">${ink('M-20 -112 h40 l-5 38 h-30 Z', 2.8)}</g></g>`;
  return { left, right, front };
}

// ---------------------------------------------------------------- the pink lifted ragtop Jeep (4WD), facing right (owner's CH-13 request)
export function jeep(look = {}) {
  const k = pen(141), body = look.body || '#ff4fa3', light = look.light || '#ff8cc6', top = look.top || '#d63384', black = '#2f3640';
  const W = (cx) => `<g data-part="wheel" data-cx="${cx}"><g class="paint"><path d="${circ(cx, -44, 44)}" fill="#2b2f33"/><path d="${circ(cx, -44, 19)}" fill="#d5d8cc"/></g>
    <g class="ink">${ink(k.ellipse(cx, -44, 44, 44, { wob: 0.5 }), 4.4)}${ink(k.ellipse(cx, -44, 19, 19, { wob: 0.2 }), 3)}${[0, 1, 2, 3, 4, 5, 6, 7].map((i) => { const a = i * Math.PI / 4; return ink(k.line(cx + Math.cos(a) * 36, -44 + Math.sin(a) * 36, cx + Math.cos(a) * 44, -44 + Math.sin(a) * 44, 0.2), 3.4); }).join('')}${ink(`M${cx} -55 L${cx} -63 M${cx - 9} -38 L${cx - 16} -33 M${cx + 9} -38 L${cx + 16} -33`, 3)}</g></g>`;
  const tub = k.poly([[-192, -110], [-196, -182], [-104, -182], [-96, -150], [38, -150], [52, -182], [192, -180], [200, -112]], { close: true, wob: 0.6 });
  const fender = (cx) => k.curve([[cx - 64, -104], [cx - 52, -150], [cx, -160], [cx + 52, -150], [cx + 64, -104]], { wob: 0.5 });
  const frame = k.rect(-176, -112, 352, 14, 0.4), spring = (cx) => k.curve([[cx - 8, -100], [cx + 8, -94], [cx - 8, -88], [cx + 8, -82], [cx - 8, -76], [cx + 8, -70]], { wob: 0.2 });
  const shield = k.poly([[60, -182], [44, -292], [56, -294], [74, -184]], { close: true, wob: 0.4 });
  const soft = k.curve([[48, -292], [-60, -300], [-168, -292], [-196, -250], [-196, -182]], { wob: 0.6 });
  const softFill = 'M48 -292 L-60 -300 L-168 -292 L-196 -250 L-196 -182 L-104 -182 L-100 -238 L40 -250 Z';
  const rollbar = k.poly([[-104, -182], [-100, -240], [-70, -244]], { wob: 0.4 });
  const grille = [0, 1, 2, 3, 4, 5, 6].map((i) => ink(k.line(176 + i * 3.2, -170, 176 + i * 3.2, -128, 0.1), 2.2)).join('');
  const spare = k.ellipse(-212, -150, 30, 30, { wob: 0.4 });
  const back = `<g class="paint" transform="translate(2 1.5)"><path d="${softFill}" fill="${top}"/><path d="M-86 -238 L30 -248 L34 -192 L-82 -188 Z" fill="#cfe9f5" opacity=".75"/><path d="${spare}" fill="#2b2f33"/></g>
    <g class="ink">${ink(soft, 4)}${ink(k.line(-100, -238, 40, -250, 0.4), 3)}${ink(k.line(-60, -298, -56, -246, 0.3), 2.4)}${ink(rollbar, 3.4)}${ink(spare, 4)}${ink(k.ellipse(-212, -150, 13, 13, { wob: 0.2 }), 3)}</g>`;
  const front = `<g class="paint" transform="translate(2 1.5)"><path d="${frame}" fill="${black}"/><path d="${tub}" fill="${body}"/><path d="M-190 -176 L-104 -176 L-100 -166 L-190 -168 Z M52 -176 L190 -174 L192 -166 L50 -168 Z" fill="${light}" opacity=".9"/>
      <path d="M-170 -108 h32 v-8 h-32 Z" fill="#a02d32"/><path d="M196 -170 l10 0 l0 42 l-10 0 Z" fill="${black}"/><path d="${circ(186, -150, 9)}" fill="#fff3b8"/><path d="M204 -112 h18 v18 h-18 Z M-214 -112 h20 v18 h-20 Z" fill="${black}"/>
      <path d="${shield}" fill="#c5e8de" opacity=".7"/></g>
    <g class="ink">${ink(k.line(-176, -98, 176, -98, 0.3), 3.2)}${ink(spring(-112), 2.6)}${ink(spring(112), 2.6)}${ink(tub, 4.4)}${ink(fender(-112), 4)}${ink(fender(112), 4)}${ink(shield, 3.2)}
      ${grille}${ink(k.ellipse(186, -150, 9, 9, { wob: 0.2 }), 2.8)}${ink(k.rect(204, -112, 18, 18, 0.3), 2.8)}${ink(k.rect(-214, -112, 20, 18, 0.3), 2.8)}${ink(k.line(-40, -144, -40, -112, 0.3), 2.4)}${ink(k.line(-30, -134, -16, -134, 0.2), 3)}</g>
    <text x="-148" y="-124" class="dot" font-size="18" font-weight="700" text-anchor="middle" fill="#fffaf2" font-family="'Segoe Print','Ink Free','Chalkboard SE','Marker Felt',cursive">4x4</text>
    ${W(-112)}${W(112)}
    <g data-part="speed" class="ink fx" style="display:none">${ink(k.line(-240, -90, -300, -90, 0.3), 3.4)}${ink(k.line(-236, -64, -312, -64, 0.3), 3.4)}${ink(k.line(-244, -118, -284, -118, 0.3), 3)}</g>`;
  return {
    markup: `<g data-layer="back">${back}</g><g data-slot="driver" transform="translate(-30 -150)"></g><g data-layer="front">${front}</g><circle class="anchor" cx="-30" cy="-262" r="1" fill="none"/>`,
    update(root, st) {
      const ang = ((st.odo || 0) / 44) * (180 / Math.PI);
      for (const w of root.querySelectorAll('[data-part=wheel]')) w.setAttribute('transform', `rotate(${f(ang)} ${w.dataset.cx} -44)`);
      const sp = root.querySelector('[data-part=speed]'); if (sp) sp.style.display = st.moving && st.speedPx > 120 ? '' : 'none';
    },
  };
}

// ---------------------------------------------------------------- a squirrel (origin = feet), facing right. Poses: rest, beg, eat
export function squirrel(look = {}) {
  const k = pen(look.seed || 151), fur = look.fur || '#9b7b5f', belly = look.belly || '#ecd8b8';
  const tail = k.curve([[-14, -8], [-40, -18], [-52, -52], [-40, -86], [-14, -96], [-4, -78], [-24, -70], [-30, -48], [-20, -26], [-4, -16]], { close: true, wob: 0.8 });
  const body = k.curve([[-16, 0], [-22, -26], [-12, -48], [8, -52], [20, -36], [18, -10], [10, 0]], { close: true, wob: 0.5 });
  const head = k.curve([[4, -50], [2, -70], [16, -82], [34, -74], [40, -60], [30, -50], [14, -46]], { close: true, wob: 0.5 });
  const ear = k.curve([[12, -78], [10, -94], [20, -82]], { close: true, wob: 0.3 }), bellyD = k.curve([[2, -6], [-6, -26], [4, -42], [14, -28], [12, -8]], { close: true, wob: 0.3 });
  const paw = (name, d, extra = '') => `<g class="var" data-sq="${name}"><g class="paint" transform="translate(1.5 1)"><path d="${d}" fill="${fur}"/>${extra}</g><g class="ink">${ink(d, 2.6)}</g></g>`;
  const nut = '<path d="M30 -52 q6 -6 12 0 q6 6 0 12 q-6 6 -12 0 q-6 -6 0 -12 Z" fill="#d8b37a"/>';
  const markup = `<g data-part="tail"><g class="paint" transform="translate(1.5 1)"><path d="${tail}" fill="${fur}"/></g><g class="ink">${ink(tail, 3.2)}${ink(k.curve([[-36, -70], [-30, -56]], { wob: 0.3 }), 2)}</g></g>
    <g class="paint" transform="translate(2 1.5)"><path d="${body}" fill="${fur}"/><path d="${bellyD}" fill="${belly}"/><path d="${ear}" fill="${fur}"/><path d="${head}" fill="${fur}"/></g>
    <g class="ink">${ink(body, 3.2)}${ink(ear, 2.8)}${ink(head, 3.2)}${ink(k.line(-2, -2, 12, -2, 0.2), 2.6)}</g>
    <path class="dot" d="${circ(26, -66, 3.4)}"/><path class="dot" d="${circ(39, -61, 2.4)}" fill="#5a3d2b"/>
    ${paw('rest', 'M14 -30 q8 2 10 10 q-6 2 -12 -4 Z')}${paw('beg', 'M16 -40 q10 -6 18 -2 q-4 6 -16 6 Z')}${paw('eat', 'M18 -42 q8 -6 14 -4 q-2 6 -12 8 Z', nut)}
    <circle class="anchor" cx="18" cy="-96" r="1" fill="none"/>`;
  return {
    markup,
    update(root, st, t) {
      show(root, 'sq', ['beg', 'eat'].includes(st.pose) ? st.pose : 'rest');
      const wag = Math.sin(t * (st.pose === 'beg' ? 9 : 3) + (st.seed || 0) * 2) * (st.pose === 'beg' ? 10 : 4);
      root.querySelector('[data-part=tail]')?.setAttribute('transform', `rotate(${f(wag)} -8 -10)`);
    },
  };
}

export const CAST = { wifeySeated, wifeyStanding, bumbumCall, bumbumStanding, delSol, jeep, squirrel };
export { heart, circ };
