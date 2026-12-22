// Recurring cast: rigs = SVG parts + an update(state) function. Coordinates are local; y grows downwards, origin at the
// character's "seat" (seated) or feet (standing). Classes: .paint (colour, revealed by the marker mask), .ink (outlines,
// drawn stroke by stroke), .dot (small solid details), .var (expression / pose variants, shown by update()).
//
// IMPORTANT: Wifey and Bumbum here are STAND-INS. No preferred character reference art exists in the project yet, so these
// use only what is established (Wifey's pink, Bumbum's blue and beard, the pink Del Sol from the game). Transparent poses
// uploaded in the Studio replace them automatically (imageRig), and their look can be set per scene ("look").
import { pen, f } from '../engine/ink.js';

const INK = '#3a2b2b';
const ink = (d, w) => `<path d="${d}"${w ? ` stroke-width="${w}"` : ''}/>`;
const dot = (d, color) => `<path class="dot" d="${d}"${color ? ` fill="${color}"` : ''}/>`;
const circ = (cx, cy, r) => `M${f(cx - r)} ${f(cy)} a${r} ${r} 0 1 0 ${2 * r} 0 a${r} ${r} 0 1 0 ${-2 * r} 0 Z`;
const heart = (cx, cy, s) => `M${f(cx)} ${f(cy + s * 0.9)} C${f(cx - s * 1.6)} ${f(cy - s * 0.2)} ${f(cx - s * 0.7)} ${f(cy - s * 1.3)} ${f(cx)} ${f(cy - s * 0.45)} C${f(cx + s * 0.7)} ${f(cy - s * 1.3)} ${f(cx + s * 1.6)} ${f(cy - s * 0.2)} ${f(cx)} ${f(cy + s * 0.9)} Z`;
const show = (root, attr, value) => { for (const g of root.querySelectorAll(`[data-${attr}]`)) g.style.display = g.dataset[attr] === value ? '' : 'none'; };

// ---------------------------------------------------------------- faces (shared by Wifey and Bumbum)
export const EXPRESSIONS = {
  neutral: { eyes: 'open', mouth: 'smile', brows: 'normal' }, happy: { eyes: 'happy', mouth: 'grin', brows: 'normal' },
  excited: { eyes: 'wide', mouth: 'grin', brows: 'raised' }, love: { eyes: 'heart', mouth: 'grin', brows: 'raised' },
  sly: { eyes: 'sly', mouth: 'sly', brows: 'sly' }, confused: { eyes: 'open', mouth: 'wavy', brows: 'confused' },
  thinking: { eyes: 'up', mouth: 'small', brows: 'raised' }, surprised: { eyes: 'wide', mouth: 'wow', brows: 'raised' },
  munch: { eyes: 'happy', mouth: 'munch', brows: 'normal' }, wink: { eyes: 'wink', mouth: 'grin', brows: 'normal' }, hungry: { eyes: 'up', mouth: 'wavy', brows: 'raised' },
};
function face(k, ex, ey, gap, my) {          // eyes centred at (ex±gap, ey), mouth at my
  const L = ex - gap, R = ex + gap, eye = (x) => dot(`M${f(x - 4.5)} ${ey} a4.5 5.5 0 1 0 9 0 a4.5 5.5 0 1 0 -9 0 Z`) + dot(circ(x + 1.6, ey - 2.2, 1.6), '#fff');
  const v = (attr, name, body) => `<g class="var ink" data-${attr}="${name}">${body}</g>`;
  const eyes = `<g data-part="eyes">`
    + v('eyes', 'open', eye(L) + eye(R))
    + v('eyes', 'up', dot(circ(L + 1, ey - 3, 4.6)) + dot(circ(R + 1, ey - 3, 4.6)) + dot(circ(L + 2.5, ey - 5, 1.5), '#fff') + dot(circ(R + 2.5, ey - 5, 1.5), '#fff'))
    + v('eyes', 'happy', ink(k.curve([[L - 6, ey + 2], [L, ey - 5], [L + 6, ey + 2]], { wob: 0.3 }), 3.6) + ink(k.curve([[R - 6, ey + 2], [R, ey - 5], [R + 6, ey + 2]], { wob: 0.3 }), 3.6))
    + v('eyes', 'wide', dot(circ(L, ey, 6.6)) + dot(circ(R, ey, 6.6)) + dot(circ(L + 2, ey - 2.5, 2.2), '#fff') + dot(circ(R + 2, ey - 2.5, 2.2), '#fff'))
    + v('eyes', 'heart', dot(heart(L, ey, 6.5), '#e8395a') + dot(heart(R, ey, 6.5), '#e8395a'))
    + v('eyes', 'sly', ink(k.line(L - 6, ey - 1, L + 6, ey - 2, 0.3), 3.2) + ink(k.line(R - 6, ey - 2, R + 6, ey - 1, 0.3), 3.2) + dot(circ(L + 2, ey + 2, 3.4)) + dot(circ(R + 2, ey + 2, 3.4)))
    + v('eyes', 'wink', eye(L) + ink(k.curve([[R - 6, ey + 1], [R, ey - 4], [R + 6, ey + 1]], { wob: 0.3 }), 3.6))
    + `</g>`;
  const brows = v('brows', 'normal', ink(k.line(L - 6, ey - 12, L + 5, ey - 14, 0.3), 3) + ink(k.line(R - 5, ey - 14, R + 6, ey - 12, 0.3), 3))
    + v('brows', 'raised', ink(k.curve([[L - 6, ey - 15], [L, ey - 19], [L + 6, ey - 17]], { wob: 0.2 }), 3) + ink(k.curve([[R - 6, ey - 17], [R, ey - 19], [R + 6, ey - 15]], { wob: 0.2 }), 3))
    + v('brows', 'sly', ink(k.line(L - 6, ey - 11, L + 6, ey - 10, 0.3), 3) + ink(k.curve([[R - 6, ey - 16], [R, ey - 20], [R + 6, ey - 17]], { wob: 0.2 }), 3))
    + v('brows', 'confused', ink(k.line(L - 6, ey - 15, L + 6, ey - 11, 0.3), 3) + ink(k.curve([[R - 6, ey - 17], [R, ey - 21], [R + 6, ey - 16]], { wob: 0.2 }), 3));
  const mx = ex + 2, mouth = `<g data-part="mouth">`
    + v('mouth', 'smile', ink(k.curve([[mx - 8, my - 2], [mx, my + 4], [mx + 8, my - 2]], { wob: 0.2 }), 3.4))
    + v('mouth', 'grin', `<path d="M${mx - 10} ${my - 3} Q${mx} ${my + 14} ${mx + 10} ${my - 3} Z" fill="#8c2f3c"/>` + dot(`M${mx - 5} ${my + 5} Q${mx} ${my + 1} ${mx + 5} ${my + 5} Q${mx} ${my + 9} ${mx - 5} ${my + 5} Z`, '#f08aa0') + ink(`M${mx - 10} ${my - 3} Q${mx} ${my + 14} ${mx + 10} ${my - 3} Z`, 3))
    + v('mouth', 'open', `<path d="M${mx - 5} ${my + 2} a5 6.5 0 1 0 10 0 a5 6.5 0 1 0 -10 0 Z" fill="#8c2f3c"/>` + ink(`M${mx - 5} ${my + 2} a5 6.5 0 1 0 10 0 a5 6.5 0 1 0 -10 0 Z`, 3))
    + v('mouth', 'small', ink(k.line(mx - 4, my + 1, mx + 4, my + 1, 0.2), 3.2))
    + v('mouth', 'sly', ink(k.curve([[mx - 7, my + 1], [mx + 1, my + 3], [mx + 8, my - 4]], { wob: 0.2 }), 3.4))
    + v('mouth', 'wavy', ink(k.curve([[mx - 8, my + 1], [mx - 4, my - 2], [mx, my + 1], [mx + 4, my - 2], [mx + 8, my + 1]], { wob: 0.1 }), 3))
    + v('mouth', 'wow', `<path d="${circ(mx, my + 2, 4.5)}" fill="#8c2f3c"/>` + ink(circ(mx, my + 2, 4.5), 3))
    + v('mouth', 'munch', ink(k.curve([[mx - 9, my], [mx - 4, my + 4], [mx, my], [mx + 4, my + 4], [mx + 9, my]], { wob: 0.1 }), 3.2) + `<path d="${circ(mx + 13, my - 4, 5)}" fill="#f2b8a0"/>`)
    + `</g>`;
  return { eyes, brows: `<g data-part="brows">${brows}</g>`, mouth };
}
function applyFace(root, st, t, eyeY) {
  const ex = EXPRESSIONS[st.expression] || EXPRESSIONS.neutral;
  const talking = st.talking && Math.floor(t * 9) % 2 === 0;
  show(root, 'eyes', ex.eyes); show(root, 'brows', ex.brows); show(root, 'mouth', talking ? (ex.mouth === 'grin' ? 'smile' : 'open') : ex.mouth);
  const phase = (t + (st.seed || 0)) % 3.7, blink = ex.eyes === 'open' || ex.eyes === 'up' || ex.eyes === 'wide' ? (phase < 0.12 ? 0.12 : 1) : 1;
  const eyes = root.querySelector('[data-part=eyes]'); if (eyes) eyes.setAttribute('transform', blink < 1 ? `translate(0 ${eyeY}) scale(1 ${blink}) translate(0 ${-eyeY})` : '');
}

// ---------------------------------------------------------------- Wifey (seated in the car: head, shoulders, one expressive arm)
export function wifeySeated(look = {}) {
  const k = pen(11), skin = look.skin || '#f2c9a8', hair = look.hair || '#4a3328', top = look.outfit || '#d77898', cheek = '#f39bb0';
  const hairBack = k.curve([[-36, -70], [-40, -36], [-34, -2], [-10, 4], [14, 4], [36, -2], [40, -36], [35, -72], [0, -100]], { close: true, wob: 0.8 });
  const torso = k.poly([[-30, 14], [-29, -14], [-17, -26], [17, -26], [29, -14], [30, 14]], { wob: 0.6 });
  const head = k.ellipse(0, -62, 31, 30, { wob: 0.6, n: 12 });
  const bangs = k.curve([[-32, -60], [-27, -86], [-4, -97], [22, -90], [33, -66], [22, -74], [8, -70], [-6, -78], [-20, -68]], { close: true, wob: 0.6 });
  const fc = face(k, 1, -58, 10, -43);
  const arm = (name, sleeve, hand, extra = '') => `<g class="var" data-arm="${name}"><g class="paint" transform="translate(2 1.5)"><path d="${sleeve}" fill="${top}"/><path d="${circ(hand[0], hand[1], 8)}" fill="${skin}"/></g><g class="ink">${ink(sleeve, 3.6)}${ink(circ(hand[0], hand[1], 8), 3.4)}${extra}</g></g>`;
  const sleeve = (pts) => k.curve(pts, { close: true, wob: 0.5 });
  const phone = (x, y, r = 0) => `<g transform="rotate(${r} ${x} ${y})"><path d="M${x - 6} ${y - 13} h12 v26 h-12 Z" fill="#2f3640"/><path d="M${x - 4} ${y - 10} h8 v18 h-8 Z" fill="#7fd3ff"/></g>`;
  const arms = arm('wave', sleeve([[18, -22], [30, -40], [42, -66], [52, -62], [40, -34], [28, -12]]), [48, -70], ink(k.line(44, -80, 42, -88, 0.3), 3) + ink(k.line(50, -80, 51, -89, 0.3), 3) + ink(k.line(55, -76, 60, -83, 0.3), 3))
    + arm('phone', sleeve([[18, -22], [34, -30], [36, -46], [28, -50], [26, -36], [16, -10]]), [27, -55], phone(31, -62, 12))
    + arm('order', sleeve([[18, -24], [44, -26], [62, -26], [62, -16], [40, -14], [18, -8]]), [68, -21], ink(k.line(74, -22, 84, -24, 0.3), 3.2))
    + arm('food', sleeve([[18, -22], [30, -26], [26, -42], [18, -40], [20, -30], [12, -10]]), [20, -46], `<path d="M14 -64 l14 -4 l4 22 l-14 4 Z" fill="#f4b942"/>` + ink('M14 -64 l14 -4 l4 22 l-14 4 Z', 2.6) + ink('M17 -56 l12 -3 M19 -49 l12 -3', 1.8))
    + arm('bag', sleeve([[18, -22], [34, -42], [44, -70], [54, -66], [44, -36], [28, -10]]), [49, -72], `<path d="M30 -128 h40 l4 52 h-48 Z" fill="#fffaf2"/><path d="M38 -110 h24 v14 h-24 Z" fill="#d7263d"/>` + ink('M30 -128 h40 l4 52 h-48 Z', 3) + ink(k.curve([[40, -128], [50, -140], [60, -128]], { wob: 0.3 }), 2.8))
    + `<g class="var" data-arm="rest"></g>` + seatedExtras(top, skin);
  const markup = `<g class="paint" transform="translate(2 1.5)"><path d="${hairBack}" fill="${hair}"/><path d="${torso}" fill="${top}"/><path d="M-7 -36 h14 v12 h-14 Z" fill="${skin}"/>
      <path d="${head}" fill="${skin}"/><path d="${bangs}" fill="${hair}"/><path d="${circ(-17, -48, 6)}" fill="${cheek}" opacity=".75"/><path d="${circ(21, -48, 6)}" fill="${cheek}" opacity=".75"/></g>
    <g class="ink">${ink(hairBack, 3.4)}${ink(torso, 3.6)}${ink(k.curve([[-10, -26], [0, -19], [10, -26]], { wob: 0.3 }), 3)}${ink(head, 3.8)}${ink(bangs, 3.4)}</g>
    <g data-part="face">${fc.brows}${fc.eyes}${fc.mouth}</g>${arms}<circle class="anchor" cx="6" cy="-104" r="1" fill="none"/>`;
  return { markup, update(root, st, t) { applyFace(root, st, t, -58); show(root, 'arm', st.pose || 'rest');
    const wiggle = st.pose === 'wave' ? Math.sin(t * 10) * 6 : 0;
    root.querySelector('[data-arm=wave]')?.setAttribute('transform', `rotate(${f(wiggle)} 22 -20)`); } };
}

// ---------------------------------------------------------------- Wifey standing (for walking scenes: legs swing, arms swing)
export function wifeyStanding(look = {}) {
  const k = pen(23), skin = look.skin || '#f2c9a8', hair = look.hair || '#4a3328', top = look.outfit || '#d77898', legsC = look.legs || '#5b4a6e', cheek = '#f39bb0';
  const leg = (side) => { const x = side * 11; const d = k.curve([[x - 8, -78], [x - 9, -30], [x - 9, -8], [x + 9, -8], [x + 9, -30], [x + 8, -78]], { close: true, wob: 0.4 });
    const shoe = k.curve([[x - 11, -10], [x - 12, 0], [x + 16, 1], [x + 14, -9]], { close: true, wob: 0.4 });
    return `<g data-part="leg${side < 0 ? 'L' : 'R'}"><g class="paint" transform="translate(2 1.5)"><path d="${d}" fill="${legsC}"/><path d="${shoe}" fill="#fbfbf7"/></g><g class="ink">${ink(d, 3.4)}${ink(shoe, 3.2)}</g></g>`; };
  const armSwing = (side) => { const x = side * 26; const d = k.curve([[x - 7, -136], [x - 9, -100], [x - 6, -84], [x + 6, -84], [x + 8, -104], [x + 6, -136]], { close: true, wob: 0.4 });
    return `<g data-part="arm${side < 0 ? 'L' : 'R'}"><g class="paint" transform="translate(2 1.5)"><path d="${d}" fill="${top}"/><path d="${circ(x, -80, 7.5)}" fill="${skin}"/></g><g class="ink">${ink(d, 3.4)}${ink(circ(x, -80, 7.5), 3)}</g></g>`; };
  const hairBack = k.curve([[-34, -190], [-38, -156], [-30, -128], [0, -124], [30, -128], [38, -156], [33, -192], [0, -218]], { close: true, wob: 0.7 });
  const body = k.poly([[-26, -76], [-29, -128], [-16, -142], [16, -142], [29, -128], [26, -76]], { close: true, wob: 0.6 });
  const head = k.ellipse(0, -180, 30, 29, { wob: 0.6, n: 12 }), bangs = k.curve([[-31, -178], [-26, -204], [-4, -214], [21, -207], [32, -184], [21, -192], [8, -188], [-6, -196], [-19, -186]], { close: true, wob: 0.6 });
  const strap = k.line(-22, -140, 20, -84, 0.4), bag = k.curve([[6, -96], [8, -70], [46, -70], [48, -96]], { close: true, wob: 0.4 });
  const fc = face(k, 1, -176, 10, -162);
  const phoneArm = `<g class="var" data-hold="phone"><g class="paint" transform="translate(2 1.5)"><path d="${k.curve([[20, -136], [34, -112], [32, -108], [22, -114]], { close: true, wob: 0.3 })}" fill="${top}"/><path d="${circ(30, -118, 7)}" fill="${skin}"/><path d="M24 -136 h12 v22 h-12 Z" fill="#2f3640"/><path d="M26 -133 h8 v15 h-8 Z" fill="#7fd3ff"/></g><g class="ink">${ink('M24 -136 h12 v22 h-12 Z', 2.6)}</g></g><g class="var" data-hold="none"></g>`;
  const carry = standingExtras();
  const markup = `${leg(-1)}${leg(1)}${armSwing(-1).replace(/<\/g>$/, carry.left + '</g>')}<g class="paint" transform="translate(2 1.5)"><path d="${hairBack}" fill="${hair}"/><path d="${body}" fill="${top}"/><path d="M-7 -154 h14 v14 h-14 Z" fill="${skin}"/><path d="${head}" fill="${skin}"/><path d="${bangs}" fill="${hair}"/>
      <path d="${bag}" fill="#6d7fd0"/><path d="${circ(-17, -166, 6)}" fill="${cheek}" opacity=".75"/><path d="${circ(21, -166, 6)}" fill="${cheek}" opacity=".75"/></g>
    <g class="ink">${ink(hairBack, 3.4)}${ink(body, 3.6)}${ink(head, 3.8)}${ink(bangs, 3.4)}${ink(strap, 3)}${ink(bag, 3.2)}${ink(k.line(14, -88, 40, -88, 0.3), 2.4)}</g>
    <g data-part="face">${fc.brows}${fc.eyes}${fc.mouth}</g>${armSwing(1).replace(/<\/g>$/, carry.right + '</g>')}${phoneArm}${carry.front}<circle class="anchor" cx="6" cy="-222" r="1" fill="none"/>`;
  return { markup, update(root, st, t) {
    applyFace(root, st, t, -176); show(root, 'hold', HOLDS.includes(st.pose) ? st.pose : 'none');
    const sw = st.moving ? Math.sin(t * 9) * 24 : 0;
    const set = (p, a, cx, cy) => root.querySelector(`[data-part=${p}]`)?.setAttribute('transform', a ? `rotate(${f(a)} ${cx} ${cy})` : '');
    set('legL', sw, -11, -78); set('legR', -sw, 11, -78); set('armL', -sw * 0.7, -26, -136); set('armR', st.pose === 'phone' ? 0 : sw * 0.7, 26, -136);
    root.querySelector('[data-part=armR]')?.style.setProperty('display', st.pose === 'phone' ? 'none' : '');
  } };
}

// ---------------------------------------------------------------- Bumbum (head and shoulders on a call, at his desk)
export function bumbumCall(look = {}) {
  const k = pen(31), skin = look.skin || '#e8b894', hair = look.hair || '#3d2b22', shirt = look.outfit || '#4f7ec9';
  const torso = k.poly([[-46, 40], [-44, 4], [-24, -14], [24, -14], [44, 4], [46, 40]], { wob: 0.5 });
  const head = k.ellipse(0, -56, 32, 33, { wob: 0.5, n: 12 }), hairTop = k.curve([[-33, -58], [-30, -84], [-6, -94], [22, -90], [34, -64], [24, -76], [2, -80], [-18, -76]], { close: true, wob: 0.5 });
  const beard = k.curve([[-31, -54], [-28, -30], [-12, -16], [12, -16], [28, -30], [31, -54], [22, -40], [12, -34], [-8, -34], [-22, -40]], { close: true, wob: 0.4 });
  const fc = face(k, 0, -60, 11, -40);
  const markup = `<g class="paint" transform="translate(2 1.5)"><path d="${torso}" fill="${shirt}"/><path d="M-12 -24 L0 -6 L12 -24 Z" fill="#fff"/><path d="${head}" fill="${skin}"/><path d="${beard}" fill="${hair}"/><path d="${hairTop}" fill="${hair}"/>
      <path d="${circ(-34, -54, 7)}" fill="${skin}"/><path d="M-46 -84 h13 v30 h-13 Z" fill="#2f3640" transform="rotate(-14 -40 -70)"/><path d="${circ(-34, -44, 9)}" fill="${skin}"/></g>
    <g class="ink">${ink(torso, 3.6)}${ink('M-12 -24 L0 -6 L12 -24', 3)}${ink(head, 3.8)}${ink(beard, 3.2)}${ink(hairTop, 3.4)}${ink(circ(-34, -44, 9), 3)}${ink('M-46 -84 h13 v30 h-13 Z', 2.6)}</g>
    <g data-part="face">${fc.brows}${fc.eyes}${fc.mouth}</g><circle class="anchor" cx="0" cy="44" r="1" fill="none"/>`;
  return { markup, update(root, st, t) { applyFace(root, st, t, -60); } };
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
  return { markup: `<g data-layer="back">${back}</g><g data-slot="driver" transform="translate(-6 -92)"></g><g data-layer="front">${front}</g><circle class="anchor" cx="-6" cy="-200" r="1" fill="none"/>`,
    update(root, st, t) {
      const ang = ((st.odo || 0) / 30) * (180 / Math.PI);
      for (const w of root.querySelectorAll('[data-part=wheel]')) w.setAttribute('transform', `rotate(${f(ang)} ${w.dataset.cx} -30)`);
      const sp = root.querySelector('[data-part=speed]'); if (sp) sp.style.display = st.moving && st.speedPx > 120 ? '' : 'none';
    } };
}

// ---------------------------------------------------------------- owner-supplied transparent poses (from the Studio) replace a stand-in
// Pose ids name the rig, the pose and (optionally) anything else: seated-wave, seated-rest-2, standing-phone, call.
// The expression is set on upload (happy, love...); "<expression>-talk" is an optional open-mouth twin used while speaking.
// See CHARACTER_ART.md. Ids that follow no convention still work: they are then chosen by expression alone, as before.
export const poseOf = (p) => {                 // call-wink and seated-happy are expressions of the resting pose, not poses
  const s = String(p.id || '').toLowerCase().split('-')[1] || 'rest'; return EXPRESSIONS[s] || s === 'talk' ? 'rest' : s;
};
export function poseSet(images, rig) {          // the poses meant for one rig (seated / standing / call); all of them if none are named that way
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
  return { markup, update(root, st, t = 0) {
    const want = pickPose(images, st.pose || 'rest', st.expression || 'neutral', !!st.talking && Math.floor(t * 9) % 2 === 0)?.id;
    for (const im of root.querySelectorAll('[data-pose-img]')) im.style.display = im.dataset.poseImg === want ? '' : 'none';
  } };
}


// ---------------------------------------------------------------- CH-13 additions (own pens, so the approved CH-11/12 drawings are unchanged)
const HOLDS = ['phone', 'bags', 'pizza', 'peanuts', 'shoes', 'box'];
function seatedExtras(top, skin) {         // seated arm variants: a square slice of pizza, a little bag of peanuts
  const k = pen(113), sleeve = (pts) => k.curve(pts, { close: true, wob: 0.5 });
  const arm = (name, s, hand, extra) => `<g class="var" data-arm="${name}"><g class="paint" transform="translate(2 1.5)"><path d="${s}" fill="${top}"/><path d="${circ(hand[0], hand[1], 8)}" fill="${skin}"/></g><g class="ink">${ink(s, 3.6)}${ink(circ(hand[0], hand[1], 8), 3.4)}${extra}</g></g>`;
  const slice = 'M10 -70 l26 -2 l2 24 l-26 2 Z';
  const pizza = `<path d="${slice}" fill="#f4c95d"/><path d="M10 -70 l26 -2 l0.6 6 l-26 2 Z" fill="#c98a3d"/><path d="${circ(19, -58, 3.2)}" fill="#c8402e"/><path d="${circ(30, -55, 3.2)}" fill="#c8402e"/><path d="${circ(22, -50, 2.6)}" fill="#c8402e"/>` + ink(slice, 2.6);
  const bag = 'M30 -104 h26 l3 34 h-32 Z';
  const peanuts = `<path d="${bag}" fill="#c9a26b"/><path d="M33 -104 h20 l-2 -8 h-16 Z" fill="#b38b55"/><text x="43" y="-82" class="dot" font-size="11" text-anchor="middle" fill="#5a3d1e" font-family="'Segoe Print','Ink Free','Chalkboard SE','Marker Felt',cursive">nuts</text>` + ink(bag, 2.8);
  return arm('pizza', sleeve([[18, -22], [30, -26], [26, -42], [18, -40], [20, -30], [12, -10]]), [20, -46], pizza)
    + arm('peanuts', sleeve([[18, -22], [34, -42], [40, -64], [50, -62], [42, -36], [28, -10]]), [45, -68], peanuts);
}
function standingExtras() {                // things Wifey carries while standing / walking
  const k = pen(127);
  const bagAt = (x, y, fill, band) => { const d = k.poly([[x - 16, y], [x + 16, y], [x + 18, y + 40], [x - 18, y + 40]], { close: true, wob: 0.5 });
    return `<g class="paint" transform="translate(2 1.5)"><path d="${d}" fill="${fill}"/><path d="M${x - 17} ${y + 14} h34 v10 h-34 Z" fill="${band}"/></g><g class="ink">${ink(d, 3)}${ink(k.curve([[x - 9, y], [x, y - 12], [x + 9, y]], { wob: 0.3 }), 2.6)}</g>`; };
  const left = `<g class="var" data-hold="bags">${bagAt(-28, -80, '#fffaf2', '#d93a4a')}</g>`;
  const box = (x, y, w, h, fill, lid, label) => { const d = k.rect(x, y, w, h, 0.5);
    return `<g class="paint" transform="translate(2 1.5)"><path d="${d}" fill="${fill}"/>${lid ? `<path d="M${x} ${y} h${w} v${h * 0.22} h-${w} Z" fill="${lid}"/>` : ''}</g><g class="ink">${ink(d, 3)}</g>${label || ''}`; };
  const right = `<g class="var" data-hold="bags">${bagAt(28, -80, '#e9f1ff', '#2f6fd6')}</g>`
    + `<g class="var" data-hold="peanuts"><g class="paint" transform="translate(2 1.5)"><path d="M18 -84 h22 l3 30 h-28 Z" fill="#c9a26b"/></g><g class="ink">${ink(k.poly([[18, -84], [40, -84], [43, -54], [15, -54]], { close: true, wob: 0.4 }), 2.8)}</g></g>`
    + `<g class="var" data-hold="shoes">${box(14, -86, 46, 26, '#f08a3c', '#2f5aa8')}</g>`;
  const front = `<g class="var" data-hold="pizza">${box(-44, -112, 88, 18, '#fbf3e4', null, `<g class="ink" style="stroke:#c8402e">${ink(k.line(-30, -103, 30, -103, 0.3), 2.4)}</g>`)}</g>`
    + `<g class="var" data-hold="box">${box(-50, -150, 100, 78, '#c9a26b', null, `<g class="ink">${ink(k.line(-50, -132, 50, -132, 0.3), 2)}${ink(k.line(0, -150, 0, -72, 0.3), 2)}</g>`)}</g>`;
  return { left, right, front };
}

// ---------------------------------------------------------------- the pink lifted ragtop Jeep (4WD), facing right (owner's CH-13 request)
// Origin = ground, between the wheels. Same parts and slot as the Del Sol, so a scene can swap "art": "delSol" for "jeep".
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
  const grille = [0, 1, 2, 3, 4, 5, 6].map((i) => ink(k.line(176 + i * 3.2, -170 + i * 0, 176 + i * 3.2, -128, 0.1), 2.2)).join('');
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
  return { markup: `<g data-layer="back">${back}</g><g data-slot="driver" transform="translate(-30 -150)"></g><g data-layer="front">${front}</g><circle class="anchor" cx="-30" cy="-262" r="1" fill="none"/>`,
    update(root, st) {
      const ang = ((st.odo || 0) / 44) * (180 / Math.PI);
      for (const w of root.querySelectorAll('[data-part=wheel]')) w.setAttribute('transform', `rotate(${f(ang)} ${w.dataset.cx} -44)`);
      const sp = root.querySelector('[data-part=speed]'); if (sp) sp.style.display = st.moving && st.speedPx > 120 ? '' : 'none';
    } };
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
    <g class="paint" transform="translate(1.5 1)"><path d="${body}" fill="${fur}"/><path d="${bellyD}" fill="${belly}"/><path d="${ear}" fill="${fur}"/><path d="${head}" fill="${fur}"/></g>
    <g class="ink">${ink(body, 3.2)}${ink(ear, 2.8)}${ink(head, 3.2)}${ink(k.line(-2, -2, 12, -2, 0.2), 2.6)}</g>
    <path class="dot" d="${circ(26, -66, 3.4)}"/><path class="dot" d="${circ(39, -61, 2.4)}" fill="#5a3d2b"/>
    ${paw('rest', 'M14 -30 q8 2 10 10 q-6 2 -12 -4 Z')}${paw('beg', 'M16 -40 q10 -6 18 -2 q-4 6 -16 6 Z')}${paw('eat', 'M18 -42 q8 -6 14 -4 q-2 6 -12 8 Z', nut)}
    <circle class="anchor" cx="18" cy="-96" r="1" fill="none"/>`;
  return { markup, update(root, st, t) {
    show(root, 'sq', ['beg', 'eat'].includes(st.pose) ? st.pose : 'rest');
    const wag = Math.sin(t * (st.pose === 'beg' ? 9 : 3) + (st.seed || 0) * 2) * (st.pose === 'beg' ? 10 : 4);
    root.querySelector('[data-part=tail]')?.setAttribute('transform', `rotate(${f(wag)} -8 -10)`);
  } };
}

export const CAST = { wifeySeated, wifeyStanding, bumbumCall, delSol, jeep, squirrel };
export { heart, circ };
