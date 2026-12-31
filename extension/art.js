// Mo Time — companion artwork. Pure SVG strings driven by progress 0..1.
// Shared by the content-script widget, the popup, settings, and the preview.
(function (root) {
  "use strict";

  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const seg = (p, a, b) => clamp((p - a) / (b - a), 0, 1);
  const ease = (t) => 1 - Math.pow(1 - t, 3);
  const f = (n) => Math.round(n * 100) / 100;

  // Each renderer returns inner SVG for a 120x120 viewBox.
  const renderers = {
    plant(p) {
      const stem = ease(seg(p, 0.12, 0.6));
      const leafL = ease(seg(p, 0.35, 0.62));
      const leafR = ease(seg(p, 0.48, 0.75));
      const bud = ease(seg(p, 0.7, 0.86));
      const bloom = ease(seg(p, 0.84, 1));
      const seed = 1 - seg(p, 0.1, 0.25);
      const stemTop = 92 - 52 * stem;
      let petals = "";
      for (let i = 0; i < 6; i++) {
        const a = (i * 60) * Math.PI / 180;
        const cx = 60 + Math.cos(a) * 9 * bloom;
        const cy = 38 + Math.sin(a) * 9 * bloom;
        petals += '<ellipse cx="' + f(cx) + '" cy="' + f(cy) + '" rx="' + f(7 * bloom) + '" ry="' + f(4.6 * bloom) + '" transform="rotate(' + (i * 60) + ' ' + f(cx) + ' ' + f(cy) + ')" fill="url(#mtPetal)"/>';
      }
      return (
        '<defs>' +
        '<linearGradient id="mtPot" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#d8c3a5"/><stop offset="1" stop-color="#a98a66"/></linearGradient>' +
        '<linearGradient id="mtLeaf" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#7cc48a"/><stop offset="1" stop-color="#2f8a55"/></linearGradient>' +
        '<radialGradient id="mtPetal" cx="0.5" cy="0.5" r="0.6"><stop offset="0" stop-color="#ffd6e4"/><stop offset="1" stop-color="#f28fb1"/></radialGradient>' +
        '</defs>' +
        '<ellipse cx="60" cy="108" rx="30" ry="3.5" fill="rgba(0,0,0,0.10)"/>' +
        // stem
        '<path d="M60 94 C 58 ' + f(94 - 20 * stem) + ', 62 ' + f(94 - 36 * stem) + ', 60 ' + f(stemTop) + '" stroke="#3d9a60" stroke-width="3" fill="none" stroke-linecap="round" opacity="' + f(stem > 0 ? 1 : 0) + '"/>' +
        // leaves
        '<g transform="translate(59 ' + f(92 - 26 * stem) + ') scale(' + f(leafL) + ')"><path d="M0 0 C -8 -2, -18 -8, -20 -16 C -12 -16, -3 -10, 0 0 Z" fill="url(#mtLeaf)"/></g>' +
        '<g transform="translate(61 ' + f(92 - 38 * stem) + ') scale(' + f(leafR) + ')"><path d="M0 0 C 8 -2, 18 -8, 20 -16 C 12 -16, 3 -10, 0 0 Z" fill="url(#mtLeaf)"/></g>' +
        // bud then bloom
        '<circle cx="60" cy="' + f(stemTop - 2) + '" r="' + f(5 * bud * (1 - bloom)) + '" fill="#f4a6c0"/>' +
        '<g transform="translate(0 ' + f(stemTop - 40) + ')">' + petals +
        '<circle cx="60" cy="38" r="' + f(4.2 * bloom) + '" fill="#f6c453"/></g>' +
        // seed
        '<ellipse cx="60" cy="90" rx="' + f(3.2 * seed) + '" ry="' + f(4.2 * seed) + '" fill="#8a6a45" opacity="' + f(seed) + '"/>' +
        // pot
        '<path d="M40 92 H80 L76 107 H44 Z" fill="url(#mtPot)"/>' +
        '<rect x="37" y="88" width="46" height="6" rx="2.5" fill="#e3d1b8"/>' +
        '<ellipse cx="60" cy="89" rx="20" ry="2.2" fill="#6b4f35"/>'
      );
    },

    pet(p) {
      const wobble = p < 0.45;
      const crack = seg(p, 0.25, 0.45);
      const hatch = ease(seg(p, 0.45, 0.62));
      const grow = ease(seg(p, 0.6, 0.85));
      const evolve = ease(seg(p, 0.85, 1));
      const eggOpacity = 1 - hatch;
      const bodyR = 14 + 10 * grow;
      const bodyY = 92 - bodyR;
      const bodyColor = evolve > 0.5 ? "#f2b35c" : "#f6d27a";
      return (
        '<defs><linearGradient id="mtEgg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fffaf0"/><stop offset="1" stop-color="#eadfc8"/></linearGradient>' +
        '<radialGradient id="mtBody" cx="0.4" cy="0.3" r="0.8"><stop offset="0" stop-color="#fff1c9"/><stop offset="1" stop-color="' + bodyColor + '"/></radialGradient></defs>' +
        '<ellipse cx="60" cy="108" rx="28" ry="3.5" fill="rgba(0,0,0,0.10)"/>' +
        // creature
        '<g opacity="' + f(hatch) + '">' +
        (evolve > 0.05 ? '<path d="M' + f(60 - bodyR) + ' ' + f(bodyY) + ' q -14 -6 -18 -20 q 12 4 20 12 Z" fill="#e9a24f" opacity="' + f(evolve) + '"/><path d="M' + f(60 + bodyR) + ' ' + f(bodyY) + ' q 14 -6 18 -20 q -12 4 -20 12 Z" fill="#e9a24f" opacity="' + f(evolve) + '"/>' : '') +
        '<circle cx="60" cy="' + f(bodyY) + '" r="' + f(bodyR) + '" fill="url(#mtBody)"/>' +
        '<circle cx="' + f(60 - bodyR * 0.38) + '" cy="' + f(bodyY - bodyR * 0.15) + '" r="' + f(2.2 + grow) + '" fill="#2b2520"/>' +
        '<circle cx="' + f(60 + bodyR * 0.38) + '" cy="' + f(bodyY - bodyR * 0.15) + '" r="' + f(2.2 + grow) + '" fill="#2b2520"/>' +
        '<circle cx="' + f(60 - bodyR * 0.34) + '" cy="' + f(bodyY - bodyR * 0.2) + '" r="0.8" fill="#fff"/>' +
        '<circle cx="' + f(60 + bodyR * 0.42) + '" cy="' + f(bodyY - bodyR * 0.2) + '" r="0.8" fill="#fff"/>' +
        '<path d="M56 ' + f(bodyY + bodyR * 0.25) + ' q 4 4 8 0" stroke="#7a4b2a" stroke-width="1.6" fill="none" stroke-linecap="round"/>' +
        '<circle cx="' + f(60 - bodyR * 0.62) + '" cy="' + f(bodyY + bodyR * 0.2) + '" r="2.6" fill="#f4a0a0" opacity="0.7"/>' +
        '<circle cx="' + f(60 + bodyR * 0.62) + '" cy="' + f(bodyY + bodyR * 0.2) + '" r="2.6" fill="#f4a0a0" opacity="0.7"/>' +
        (evolve > 0.05 ? '<path d="M52 62 l 4 -8 l 4 6 l 4 -8 l 4 8 Z" fill="#d9a441" opacity="' + f(evolve) + '" transform="translate(0 ' + f((bodyY - bodyR) - 62) + ')"/>' : '') +
        '</g>' +
        // egg
        '<g opacity="' + f(eggOpacity) + '"' + (wobble ? ' class="mt-wobble"' : '') + ' style="transform-origin:60px 104px">' +
        '<path d="M60 52 C 76 52, 84 72, 84 86 C 84 98, 74 105, 60 105 C 46 105, 36 98, 36 86 C 36 72, 44 52, 60 52 Z" fill="url(#mtEgg)" stroke="#d9ccb2" stroke-width="1"/>' +
        '<circle cx="52" cy="74" r="3" fill="#e7c9a0" opacity="0.8"/><circle cx="67" cy="84" r="2.4" fill="#e7c9a0" opacity="0.8"/><circle cx="58" cy="94" r="2" fill="#e7c9a0" opacity="0.8"/>' +
        '<path d="M44 80 l 6 -4 l 4 5 l 6 -5 l 5 4 l 6 -4 l 5 5" stroke="#b9a98a" stroke-width="1.6" fill="none" opacity="' + f(crack) + '"/>' +
        '</g>' +
        // shell halves after hatch
        '<g opacity="' + f(hatch * 0.9) + '"><path d="M34 104 l 4 -10 l 5 6 l 5 -7 l 4 11 Z" fill="#efe4cf" stroke="#d9ccb2"/><path d="M72 104 l 4 -9 l 5 6 l 5 -6 l 3 9 Z" fill="#efe4cf" stroke="#d9ccb2"/></g>'
      );
    },

    city(p, tier, extra) {
      const buildings = [
        { x: 18, w: 16, h: 34, at: 0.0, c: "#8e9aaf" },
        { x: 36, w: 14, h: 52, at: 0.14, c: "#6f7d95" },
        { x: 52, w: 18, h: 70, at: 0.3, c: "#4f5d75" },
        { x: 72, w: 13, h: 44, at: 0.48, c: "#7b879d" },
        { x: 87, w: 15, h: 58, at: 0.64, c: "#5d6b84" },
      ];
      const night = seg(p, 0.8, 1);
      let out = '<defs><linearGradient id="mtSky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="' + (night > 0.5 ? "#1f2a44" : "#cfe3f5") + '"/><stop offset="1" stop-color="' + (night > 0.5 ? "#3b4a6b" : "#f3f7fb") + '"/></linearGradient></defs>';
      out += '<clipPath id="mtCityClip"><rect x="10" y="14" width="100" height="92" rx="14"/></clipPath>';
      out += '<g clip-path="url(#mtCityClip)">'; // v2.1.1: transparent, no sky tile
      out += '<circle cx="88" cy="32" r="7" fill="' + (night > 0.5 ? "#f4ecd0" : "#ffd98a") + '" opacity="0.95"/>';
      for (const b of buildings) {
        const g = ease(seg(p, b.at, b.at + 0.22));
        const h = b.h * g;
        const y = 100 - h;
        out += '<rect x="' + b.x + '" y="' + f(y) + '" width="' + b.w + '" height="' + f(h) + '" rx="1.5" fill="' + b.c + '"/>';
        if (g > 0.6) {
          for (let wy = y + 5; wy < 96; wy += 8) {
            for (let wx = b.x + 3; wx < b.x + b.w - 3; wx += 5) {
              out += '<rect x="' + f(wx) + '" y="' + f(wy) + '" width="2.4" height="3.2" fill="' + (night > 0.3 ? "#ffd98a" : "#e8eef6") + '" opacity="' + f(0.55 + 0.4 * night) + '"/>';
            }
          }
        }
      }
      out += '<rect x="14" y="100" width="92" height="4" rx="2" fill="#3a3f4a"/></g>';
      return out;
    },

    vault(p, tier, opts) {
      // Cash stack: visible 3D stacks of banknotes. The stack grows with progress.
      // opts.value (estimated dollars) switches to a fixed dollar scale shared by
      // every cash card, so a larger amount never draws a smaller stack.
      const o = opts || {};
      const uid = "cs" + (++cashSeq);
      const hasValue = typeof o.value === "number" && Number.isFinite(o.value);
      const value = hasValue ? Math.max(0, o.value) : null;
      let units;
      // v2.0.1: any nonzero amount starts at 6 bills, so small amounts such as
      // $0.18 already read as a stack. The count only grows with the amount.
      if (typeof o.today === "number" && Number.isFinite(o.today)) {
        // v2.1.1 floating object: grows with TODAY's estimated cash, on a scale
        // tied to the daily cash goal, so small amounts add visible bills.
        return cashSceneFloat(cashUnitsForToday(o.today, o.goal), uid);
      }
      if (hasValue) units = cashUnitsForValue(value);
      else units = Math.round(6 + clamp(p, 0, 1) * 8) + Math.max(0, Math.min(3, tier || 0)) * 3;
      return cashScene(units, uid, hasValue && value <= 0);
    },

    campfire(p) {
      const size = 0.35 + 0.65 * ease(p);
      const glow = 0.15 + 0.45 * p;
      return (
        '<defs><radialGradient id="mtGlow" cx="0.5" cy="0.6" r="0.5"><stop offset="0" stop-color="#ffb35c" stop-opacity="' + f(glow) + '"/><stop offset="1" stop-color="#ffb35c" stop-opacity="0"/></radialGradient>' +
        '<linearGradient id="mtFlame" x1="0" y1="1" x2="0" y2="0"><stop offset="0" stop-color="#f26b2b"/><stop offset="0.6" stop-color="#f7a23b"/><stop offset="1" stop-color="#ffd86b"/></linearGradient></defs>' +
        '<circle cx="60" cy="70" r="46" fill="url(#mtGlow)"/>' +
        '<ellipse cx="60" cy="106" rx="30" ry="3.5" fill="rgba(0,0,0,0.10)"/>' +
        '<g class="mt-flame" style="transform-origin:60px 92px; transform: scale(' + f(size) + ')">' +
        '<path d="M60 40 C 74 56, 80 68, 76 80 C 73 90, 66 94, 60 94 C 54 94, 47 90, 44 80 C 40 68, 47 58, 52 50 C 53 58, 57 60, 58 54 C 59 48, 58 44, 60 40 Z" fill="url(#mtFlame)"/>' +
        '<path d="M60 62 C 66 70, 68 76, 66 83 C 64 88, 62 90, 60 90 C 58 90, 55 88, 54 83 C 52 76, 55 70, 60 62 Z" fill="#fff1b8" opacity="0.9"/>' +
        '</g>' +
        '<g transform="translate(0 0)"><rect x="34" y="92" width="52" height="7" rx="3.5" transform="rotate(14 60 95)" fill="#7a5234"/><rect x="34" y="92" width="52" height="7" rx="3.5" transform="rotate(-14 60 95)" fill="#8f6240"/></g>' +
        '<ellipse cx="40" cy="103" rx="5" ry="3" fill="#8d8f95"/><ellipse cx="80" cy="103" rx="5" ry="3" fill="#8d8f95"/><ellipse cx="60" cy="105" rx="5" ry="3" fill="#7d7f85"/>'
      );
    },

    rocket(p) {
      const rise = ease(p);
      const y = 18 - 34 * rise; // moves up
      const flame = 0.6 + 0.4 * Math.sin(p * 40);
      let stars = "";
      // v2.1.1: three small sparkles close to the rocket (no frame-like star field).
      const starPts = [[40, 34], [82, 42], [44, 62]];
      starPts.forEach(([sx, sy], i) => {
        const o = seg(p, 0.3 + i * 0.05, 0.6 + i * 0.05);
        stars += '<path d="M' + sx + ' ' + (sy - 3.2) + ' L' + (sx + 0.9) + ' ' + (sy - 0.9) + ' L' + (sx + 3.2) + ' ' + sy + ' L' + (sx + 0.9) + ' ' + (sy + 0.9) + ' L' + sx + ' ' + (sy + 3.2) + ' L' + (sx - 0.9) + ' ' + (sy + 0.9) + ' L' + (sx - 3.2) + ' ' + sy + ' L' + (sx - 0.9) + ' ' + (sy - 0.9) + ' Z" fill="#e6c27a" opacity="' + f(o) + '"/>';
      });
      const space = seg(p, 0.35, 0.9);
      return (
        '<defs><linearGradient id="mtSpace" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#1b2140"/><stop offset="1" stop-color="#3d4a7a"/></linearGradient>' +
        '<linearGradient id="mtDay" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#bcd9f2"/><stop offset="1" stop-color="#eef5fb"/></linearGradient>' +
        '<linearGradient id="mtBodyR" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#d9dde5"/><stop offset="0.5" stop-color="#ffffff"/><stop offset="1" stop-color="#c3c9d4"/></linearGradient></defs>' +
        '<clipPath id="mtRClip"><rect x="10" y="8" width="100" height="104" rx="16"/></clipPath>' +
        '<g clip-path="url(#mtRClip)">' +
        // v2.1.1: transparent, no sky tile

        stars +
        '<circle cx="92" cy="' + f(92 - 10 * space) + '" r="' + f(9 * seg(p, 0.75, 1)) + '" fill="#d8c7a6"/>' +
        '<g transform="translate(0 ' + f(y) + ')">' +
        '<path d="M60 30 C 70 40, 72 56, 70 76 L 50 76 C 48 56, 50 40, 60 30 Z" fill="url(#mtBodyR)" stroke="#aab1bd" stroke-width="0.8"/>' +
        '<path d="M60 30 C 65 35, 68 41, 69 47 L 51 47 C 52 41, 55 35, 60 30 Z" fill="#e2574c"/>' +
        '<circle cx="60" cy="58" r="5.5" fill="#7fb3e6" stroke="#8d95a3" stroke-width="1.2"/>' +
        '<path d="M50 66 L 40 82 L 50 78 Z" fill="#e2574c"/><path d="M70 66 L 80 82 L 70 78 Z" fill="#e2574c"/>' +
        '<path d="M54 77 L 60 ' + f(77 + 16 * flame) + ' L 66 77 Z" fill="#f7a23b" class="mt-flicker"/>' +
        '<path d="M57 77 L 60 ' + f(77 + 9 * flame) + ' L 63 77 Z" fill="#ffe08a"/>' +
        '</g>' +
        '<ellipse cx="60" cy="110" rx="30" ry="5" fill="#cfd8e6" opacity="' + f(0.8 * (1 - space)) + '"/>' +
        '</g>'
      );
    },

    pixel(p) {
      // 8x8 pixel heart, revealed in reading order.
      const rows = [
        "........",
        ".XX..XX.",
        "XXXXXXXX",
        "XXXXXXXX",
        ".XXXXXX.",
        "..XXXX..",
        "...XX...",
        "........",
      ];
      const palette = { X: "#e0567a" };
      const total = 64;
      const revealed = Math.floor(p * total + 1e-6);
      let out = ""; // v2.1.1: transparent; only the heart's pixels are drawn
      const cell = 10, ox = 20, oy = 20;
      for (let i = 0; i < total; i++) {
        const r = Math.floor(i / 8), c = i % 8;
        const x = ox + c * cell, y = oy + r * cell;
        const on = rows[r][c] === "X";
        if (i < revealed) {
          if (on) out += '<rect x="' + x + '" y="' + y + '" width="' + (cell - 1) + '" height="' + (cell - 1) + '" rx="1.5" fill="' + palette.X + '"/>';
        } else {
          if (on) out += '<rect x="' + x + '" y="' + y + '" width="' + (cell - 1) + '" height="' + (cell - 1) + '" rx="1.5" fill="none" stroke="rgba(224,86,122,0.45)" stroke-width="0.9"/>';
        }
      }
      return out;
    },

    character(p) {
      const level = Math.max(1, Math.min(5, 1 + Math.floor(p * 5 + 1e-9)));
      const outfits = ["#9aa5b5", "#5b8def", "#3fa37a", "#c9972f", "#8b5cf6"];
      const color = outfits[level - 1];
      const cape = level >= 3;
      const crown = level >= 5;
      return (
        '<defs><linearGradient id="mtSkin" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#f8d9bf"/><stop offset="1" stop-color="#e9bf9f"/></linearGradient></defs>' +
        '<ellipse cx="60" cy="108" rx="26" ry="3.5" fill="rgba(0,0,0,0.10)"/>' +
        (cape ? '<path d="M44 62 Q 34 86 38 102 L 82 102 Q 86 86 76 62 Z" fill="#b8404f" opacity="0.9"/>' : '') +
        // body
        '<path d="M42 104 L 44 70 Q 60 60 76 70 L 78 104 Z" fill="' + color + '"/>' +
        (level >= 2 ? '<path d="M60 66 L 60 104" stroke="rgba(255,255,255,0.45)" stroke-width="2"/>' : '') +
        (level >= 4 ? '<rect x="44" y="84" width="32" height="4" fill="#e6c36a"/>' : '') +
        // arms
        '<rect x="34" y="72" width="8" height="24" rx="4" fill="' + color + '"/><rect x="78" y="72" width="8" height="24" rx="4" fill="' + color + '"/>' +
        // head
        '<circle cx="60" cy="46" r="17" fill="url(#mtSkin)"/>' +
        '<path d="M43 44 Q 44 26 60 27 Q 77 27 77 44 Q 70 36 60 37 Q 50 36 43 44 Z" fill="#3b2f2a"/>' +
        '<circle cx="54" cy="47" r="1.8" fill="#2b2520"/><circle cx="66" cy="47" r="1.8" fill="#2b2520"/>' +
        '<path d="M55 54 q 5 ' + f(2 + level * 0.6) + ' 10 0" stroke="#9c5b4a" stroke-width="1.5" fill="none" stroke-linecap="round"/>' +
        (crown ? '<path d="M48 30 L 50 20 L 55 26 L 60 17 L 65 26 L 70 20 L 72 30 Z" fill="#f2c94c" stroke="#c9972f" stroke-width="0.8"/>' : '') +
        // level badge
        '<g><circle cx="92" cy="96" r="11" fill="#1d1d1f" opacity="0.85"/><text x="92" y="100" font-size="10" text-anchor="middle" fill="#fff" font-family="system-ui, -apple-system, sans-serif" font-weight="600">' + level + '</text></g>'
      );
    },
  };


  let cashSeq = 0;
  // Draws one isometric stack of banknotes. (fx, fy) = front-left corner of the
  // bottom bill's top face. Returns { svg, topY }.
  function cashStack(fx, fy, count, W, D, t, uid, band) {
    const dx = D * 0.62, dy = D * 0.40;
    let s = "";
    const P = (x, y) => f(x) + " " + f(y);
    for (let i = 0; i < count; i++) {
      const y = fy - i * t;
      const jx = ((i * 7) % 3 - 1) * 0.45; // slight natural misalignment
      const x = fx + jx;
      const shade = i % 2 ? "#5f9f72" : "#6cab7e";
      // right side edge, then front edge, then top face
      s += '<polygon points="' + P(x + W, y) + " " + P(x + W + dx, y - dy) + " " + P(x + W + dx, y - dy + t) + " " + P(x + W, y + t) + '" fill="url(#' + uid + 'side)"/>';
      s += '<polygon points="' + P(x, y) + " " + P(x + W, y) + " " + P(x + W, y + t) + " " + P(x, y + t) + '" fill="' + shade + '"/>';
      // paper edge highlight plus a darker seam under each bill, so layers stay distinct
      s += '<line x1="' + f(x) + '" y1="' + f(y + t * 0.38) + '" x2="' + f(x + W) + '" y2="' + f(y + t * 0.38) + '" stroke="#e6f4e6" stroke-width="0.6" opacity="0.6"/>';
      s += '<line x1="' + f(x) + '" y1="' + f(y + t - 0.3) + '" x2="' + f(x + W) + '" y2="' + f(y + t - 0.3) + '" stroke="#2f6444" stroke-width="0.6" opacity="0.55"/>';
      s += '<line x1="' + f(x + W) + '" y1="' + f(y + t - 0.3) + '" x2="' + f(x + W + dx) + '" y2="' + f(y - dy + t - 0.3) + '" stroke="#2c5c3f" stroke-width="0.6" opacity="0.5"/>';
      const top = i === count - 1;
      s += '<polygon points="' + P(x, y) + " " + P(x + W, y) + " " + P(x + W + dx, y - dy) + " " + P(x + dx, y - dy) + '" fill="' + (top ? "url(#" + uid + "top)" : "#b9dcbf") + '" stroke="#3f7d55" stroke-width="0.35" stroke-linejoin="round"/>';
      if (top) s += cashTopBill(x, y, W, D, dx, dy, uid);
    }
    if (band && count >= 4) {
      // champagne band around the stack
      const yb = fy - Math.floor(count * 0.42) * t;
      const bx = fx + W * 0.40, bw = W * 0.17;
      s += '<polygon points="' + P(bx, yb - 1.2) + " " + P(bx + bw, yb - 1.2) + " " + P(bx + bw, fy + t + 0.6) + " " + P(bx, fy + t + 0.6) + '" fill="url(#' + uid + 'band)"/>';
      s += '<polygon points="' + P(bx, yb - 1.2) + " " + P(bx + bw, yb - 1.2) + " " + P(bx + bw + dx, yb - 1.2 - dy) + " " + P(bx + dx, yb - 1.2 - dy) + '" fill="#f1dca6"/>';
    }
    return { svg: s, topY: fy - (count - 1) * t };
  }

  function cashTopBill(x, y, W, D, dx, dy, uid) {
    // Map bill coordinates (u along width, v toward the back) onto the top face.
    const m = 'matrix(1 0 ' + f(dx / D) + ' ' + f(-dy / D) + ' ' + f(x) + ' ' + f(y) + ')';
    const ink = "#2f6b45";
    let s = '<g transform="' + m + '">';
    s += '<rect x="2.2" y="2" width="' + f(W - 4.4) + '" height="' + f(D - 4) + '" rx="1.2" fill="none" stroke="' + ink + '" stroke-width="0.7" opacity="0.85"/>';
    s += '<rect x="4" y="3.6" width="' + f(W - 8) + '" height="' + f(D - 7.2) + '" rx="0.8" fill="none" stroke="' + ink + '" stroke-width="0.3" opacity="0.55"/>';
    // portrait oval with a simple bust
    const cx = W / 2, cy = D / 2;
    s += '<ellipse cx="' + f(cx) + '" cy="' + f(cy) + '" rx="' + f(D * 0.27) + '" ry="' + f(D * 0.36) + '" fill="#cfe8cf" stroke="' + ink + '" stroke-width="0.6"/>';
    s += '<circle cx="' + f(cx) + '" cy="' + f(cy + D * 0.08) + '" r="' + f(D * 0.12) + '" fill="' + ink + '" opacity="0.55"/>';
    s += '<path d="M' + f(cx - D * 0.2) + ' ' + f(cy - D * 0.3) + ' Q ' + f(cx) + ' ' + f(cy - D * 0.42) + ' ' + f(cx + D * 0.2) + ' ' + f(cy - D * 0.3) + ' Q ' + f(cx + D * 0.12) + ' ' + f(cy - D * 0.05) + ' ' + f(cx) + ' ' + f(cy - D * 0.06) + ' Q ' + f(cx - D * 0.12) + ' ' + f(cy - D * 0.05) + ' ' + f(cx - D * 0.2) + ' ' + f(cy - D * 0.3) + ' Z" fill="' + ink + '" opacity="0.45"/>';
    // corner $ marks and denomination
    const fs = f(D * 0.2);
    s += '<text x="6" y="' + f(D - 5.2) + '" font-size="' + fs + '" fill="' + ink + '" font-family="-apple-system, Helvetica, sans-serif" font-weight="600">$</text>';
    s += '<text x="' + f(W - 6) + '" y="' + f(7.2) + '" font-size="' + fs + '" text-anchor="end" fill="' + ink + '" font-family="-apple-system, Helvetica, sans-serif" font-weight="600">$</text>';
    s += '<text x="' + f(W - 6.5) + '" y="' + f(D - 5) + '" font-size="' + f(D * 0.17) + '" text-anchor="end" fill="' + ink + '" font-family="-apple-system, Helvetica, sans-serif" font-weight="700" opacity="0.8">100</text>';
    s += '<text x="6.5" y="8" font-size="' + f(D * 0.17) + '" fill="' + ink + '" font-family="-apple-system, Helvetica, sans-serif" font-weight="700" opacity="0.8">100</text>';
    // fine engraved lines
    for (let k = 0; k < 3; k++) s += '<path d="M' + f(W * 0.2) + ' ' + f(5 + k * 1.3) + ' q ' + f(W * 0.08) + ' -1.2 ' + f(W * 0.16) + ' 0" stroke="' + ink + '" stroke-width="0.25" fill="none" opacity="0.35"/>';
    s += '</g>';
    return s;
  }

  function cashDefs(uid) {
    return '<defs>' +
      '<linearGradient id="' + uid + 'top" x1="0" y1="1" x2="1" y2="0"><stop offset="0" stop-color="#e3f3e1"/><stop offset="0.55" stop-color="#c9e8c8"/><stop offset="1" stop-color="#a9d6ae"/></linearGradient>' +
      '<linearGradient id="' + uid + 'side" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#5b9a6d"/><stop offset="1" stop-color="#3f7a53"/></linearGradient>' +
      '<linearGradient id="' + uid + 'band" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#c9a45c"/><stop offset="0.5" stop-color="#f3e0ae"/><stop offset="1" stop-color="#c49a4e"/></linearGradient>' +
      '<radialGradient id="' + uid + 'glow" cx="0.5" cy="0.55" r="0.55"><stop offset="0" stop-color="#d9b36c" stop-opacity="0.16"/><stop offset="1" stop-color="#d9b36c" stop-opacity="0"/></radialGradient>' +
      '</defs>';
  }

  // Visual bill count for a dollar amount. Zero -> 0 (empty outline). Any
  // nonzero amount -> at least 6 bills; grows logarithmically and caps at 48.
  function cashUnitsForValue(value) {
    const v = Number(value);
    if (!Number.isFinite(v) || v <= 0) return 0;
    return Math.min(48, 6 + Math.floor(Math.log(1 + v) / Math.log(1.35)));
  }

  function cashScene(units, uid, empty) {
    let out = cashDefs(uid);
    out += '<circle cx="60" cy="62" r="56" fill="url(#' + uid + 'glow)"/>';
    // pedestal
    out += '<ellipse cx="60" cy="108" rx="46" ry="6.5" fill="rgba(0,0,0,0.10)"/>';
    out += '<ellipse cx="60" cy="106.5" rx="44" ry="6" fill="none" stroke="rgba(217,179,108,0.45)" stroke-width="0.6"/>';
    if (empty || units <= 0) {
      // Neutral empty state: one pale outlined bill lying flat, no stack.
      const W = 74, D = 34, dx = D * 0.62, dy = D * 0.40;
      const x = 60 - (W + dx) / 2, y = 96;
      const P = (a, b) => f(a) + " " + f(b);
      out += '<polygon points="' + P(x, y) + " " + P(x + W, y) + " " + P(x + W + dx, y - dy) + " " + P(x + dx, y - dy) + '" fill="rgba(127,191,142,0.10)" stroke="#8aa892" stroke-width="0.8" stroke-dasharray="2.4 1.8" stroke-linejoin="round"/>';
      out += '<g opacity="0.45">' + cashTopBill(x, y, W, D, dx, dy, uid) + '</g>';
      return out;
    }
    // Split units into up to 3 stacks: main stack in front, then left, then right.
    // The main stack holds up to 18 thick bills before side bundles appear, and a
    // new side bundle starts at 5 bills so it never looks like a flat leftover.
    const stacks = [Math.min(18, units)];
    let extra = units - stacks[0];
    if (extra > 0) { stacks.push(Math.max(5, Math.min(15, extra))); extra -= 15; }
    if (extra > 0) { stacks.push(Math.max(5, Math.min(15, extra))); }
    let W, D, t;
    if (stacks.length === 1) { W = 78; D = 36; t = 4.6; }
    else if (stacks.length === 2) { W = 56; D = 27; t = 4.4; }
    else { W = 46; D = 22; t = 4.2; }
    const dx = D * 0.62, dy = D * 0.40;
    const base = 104;
    const layout = [];
    if (stacks.length === 1) layout.push({ i: 0, cx: 60, base });
    if (stacks.length === 2) { layout.push({ i: 1, cx: 37, base: base - 6 }); layout.push({ i: 0, cx: 80, base }); }
    if (stacks.length >= 3) { layout.push({ i: 1, cx: 33, base: base - 5 }); layout.push({ i: 2, cx: 87, base: base - 5 }); layout.push({ i: 0, cx: 60, base }); }
    // draw back stacks first
    layout.sort((a, b) => a.base - b.base);
    for (const L of layout) {
      const x = L.cx - (W + dx) / 2;
      out += cashStack(x, L.base, stacks[L.i], W, D, t, uid, stacks[L.i] >= 8).svg;
    }
    return out;
  }


  // v2.1.1: bill count for today's cash. $0 shows a single flat bill. Any
  // amount above $0 jumps to a 6-bill stack, so the first cents are obvious,
  // then the stack keeps growing on a square-root scale of the daily cash goal
  // (default $25): $0.50 -> 6, $5 -> 10, $12.50 -> 13, $25 -> 16, $60 -> 23.
  // Never shrinks as the amount rises. Caps at 28 bills.
  function cashUnitsForToday(value, goal) {
    const v = Math.max(0, Number(value) || 0);
    const g = Number(goal) > 0 ? Number(goal) : 25;
    if (v <= 0) return 1;
    return Math.min(28, 4 + Math.max(2, Math.ceil(Math.sqrt(v / g) * 12 - 1e-9)));
  }

  // Saturated, fully opaque bills with a dark outline for contrast on any page.
  function cashSceneFloat(units, uid) {
    let out = '<defs>' +
      '<linearGradient id="' + uid + 'ft" x1="0" y1="1" x2="1" y2="0"><stop offset="0" stop-color="#d8f5c4"/><stop offset="1" stop-color="#8fd18f"/></linearGradient>' +
      '<linearGradient id="' + uid + 'fs" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#2f8f4e"/><stop offset="1" stop-color="#1f6b38"/></linearGradient>' +
      '</defs>';
    out += '<ellipse cx="60" cy="110" rx="50" ry="6" fill="rgba(0,0,0,0.28)"/>';
    const stacks = [Math.min(12, units)];
    let extra = units - stacks[0];
    if (extra > 0) { stacks.push(Math.min(8, extra)); extra -= 8; }
    if (extra > 0) { stacks.push(Math.min(8, extra)); }
    const layout = [];
    if (stacks.length === 1) layout.push({ i: 0, cx: 60, base: 104, W: 84, D: 38, t: 7 });
    if (stacks.length === 2) { layout.push({ i: 1, cx: 34, base: 99, W: 56, D: 27, t: 6 }); layout.push({ i: 0, cx: 80, base: 106, W: 60, D: 29, t: 6.4 }); }
    if (stacks.length >= 3) { layout.push({ i: 1, cx: 30, base: 100, W: 48, D: 23, t: 5.6 }); layout.push({ i: 2, cx: 90, base: 100, W: 48, D: 23, t: 5.6 }); layout.push({ i: 0, cx: 60, base: 107, W: 52, D: 25, t: 6.4 }); }
    layout.sort((a, b) => a.base - b.base);
    for (const L of layout) {
      const dx = L.D * 0.62;
      const x = L.cx - (L.W + dx) / 2;
      out += cashStackBold(x, L.base, stacks[L.i], L.W, L.D, L.t, uid);
    }
    return out;
  }

  function cashStackBold(fx, fy, count, W, D, t, uid) {
    const dx = D * 0.62, dy = D * 0.40;
    const P = (x, y) => f(x) + " " + f(y);
    let s = "";
    for (let i = 0; i < count; i++) {
      const y = fy - i * t;
      const x = fx + ((i * 7) % 3 - 1) * 0.4;
      s += '<polygon points="' + P(x + W, y) + " " + P(x + W + dx, y - dy) + " " + P(x + W + dx, y - dy + t) + " " + P(x + W, y + t) + '" fill="url(#' + uid + 'fs)" stroke="#0f3d22" stroke-width="0.7" stroke-linejoin="round"/>';
      s += '<polygon points="' + P(x, y) + " " + P(x + W, y) + " " + P(x + W, y + t) + " " + P(x, y + t) + '" fill="' + (i % 2 ? "#2c8a4b" : "#37a058") + '" stroke="#0f3d22" stroke-width="0.7" stroke-linejoin="round"/>';
      s += '<line x1="' + f(x + 1) + '" y1="' + f(y + t * 0.45) + '" x2="' + f(x + W - 1) + '" y2="' + f(y + t * 0.45) + '" stroke="#d9f5cf" stroke-width="0.7" opacity="0.85"/>';
      const top = i === count - 1;
      s += '<polygon points="' + P(x, y) + " " + P(x + W, y) + " " + P(x + W + dx, y - dy) + " " + P(x + dx, y - dy) + '" fill="' + (top ? "url(#" + uid + "ft)" : "#a9dca6") + '" stroke="#0f3d22" stroke-width="0.8" stroke-linejoin="round"/>';
      if (top) {
        const m = 'matrix(1 0 ' + f(dx / D) + ' ' + f(-dy / D) + ' ' + f(x) + ' ' + f(y) + ')';
        s += '<g transform="' + m + '">';
        s += '<rect x="2.4" y="2.2" width="' + f(W - 4.8) + '" height="' + f(D - 4.4) + '" rx="1.4" fill="none" stroke="#1d5c34" stroke-width="1"/>';
        s += '<ellipse cx="' + f(W / 2) + '" cy="' + f(D / 2) + '" rx="' + f(D * 0.26) + '" ry="' + f(D * 0.34) + '" fill="#bfe6b4" stroke="#1d5c34" stroke-width="0.9"/>';
        s += '<text x="6" y="' + f(D - 5) + '" font-size="' + f(D * 0.3) + '" fill="#144d2a" font-family="-apple-system, Helvetica, sans-serif" font-weight="800">$</text>';
        s += '<text x="' + f(W - 6) + '" y="' + f(D * 0.3) + '" font-size="' + f(D * 0.3) + '" text-anchor="end" fill="#144d2a" font-family="-apple-system, Helvetica, sans-serif" font-weight="800">$</text>';
        s += '</g>';
      }
    }
    return s;
  }

  function companionSVG(theme, progress, opts) {
    const p = clamp(Number(progress) || 0, 0, 1);
    const o = opts || {};
    const fn = renderers[theme] || renderers.plant;
    const tier = o.tier || 0;
    return '<svg class="mt-art mt-art-' + (renderers[theme] ? theme : "plant") + '" viewBox="0 0 120 120" width="100%" height="100%" aria-hidden="true" focusable="false">' + fn(p, tier, o) + '</svg>';
  }

  function stageLabel(theme, p, tier) {
    const labels = {
      plant: ["Seed", "Sprouting", "Growing", "Budding", "In bloom"],
      pet: ["Egg", "Cracking", "Hatching", "Growing", "Evolved"],
      city: ["Empty lot", "Foundations", "Rising", "Skyline", "City lights"],
      vault: ["First bill", "Stacking", "Stacking", "Growing stack", "Stacked"],
      campfire: ["Kindling", "Spark", "Growing", "Burning bright", "Roaring"],
      rocket: ["On the pad", "Liftoff", "Climbing", "Upper sky", "In orbit"],
      pixel: ["Blank", "Sketching", "Filling in", "Almost there", "Revealed"],
      character: ["Level 1", "Level 2", "Level 3", "Level 4", "Level 5"],
    };
    const arr = labels[theme] || labels.plant;
    const idx = p >= 1 ? 4 : Math.min(4, Math.floor(p * 5));
    return arr[idx];
  }

  const api = { companionSVG, stageLabel, cashUnitsForToday, THEME_IDS: Object.keys(renderers) };
  root.MoTimeArt = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
