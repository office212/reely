//@title Fog Signal
//@bg #07080a
//@ui #ffffff
//@style noir
//@texture static
//@deliver whatsapp
//@fonts default
//@music mood=tense key=D tempo=60 arp=off sub=off
//@durations 12
//@loop on
//
// Showreel 01 — the seamless loop. Thesis: one beam turns once a loop through the fog, and the only thing it ever
// finds is a ship that was there the whole time.
//
// One place (a lighthouse on a headland, a night sea, two banks of fog), one slow cyclic event (the lamp turns once in
// 12 s), no voice and no captions. Everything is a function of the loop's phase: the beam's azimuth is S.cycle(1), the
// fog tiles drift by exactly one tile width a loop, every glint on the water twinkles a whole number of times. The beam
// is a real horizontal cone in perspective (a lamp 40 m above the eye, 150 m out): turned away it falls to the horizon
// behind the tower, turned sideways it is a level bar, turned to the lens it floods the frame — the flash at 1 s is the
// hook. At 7.4 s, for under half a second, it sweeps the horizon on the left and a ship that is always drawn (black on
// black) stands out against the lit fog; its red masthead lamp answers once and its bell strikes twice. Then it is
// fog again.
//
// The sound is a designed bed, not the score (mix.music 0): the sea in two swells a loop, wind in three gusts, the
// lamp's motor hum on whole cycles — each a buffer whose period divides 12 s, so the wrap is sample-continuous — and
// two events: the fog horn under the flash, the ship's bell under the glimpse (panned to the ship).
(function () {
  'use strict';
  const R = Reel,
    { clamp, lerp, TAU } = R;
  const W = 1080,
    H = 1920,
    HOR = 1180, // the horizon: the eye's level
    F = 2025, // focal length in px
    EYE = 8, // the eye's height above the sea, m
    LAMP = { X: -10, Y: 40, Z: 150 }, // the lamp, m from the eye (Y above eye level)
    SHIP = { X: -106, Z: 600, len: 44, mast: 26 },
    T_FLASH = 1.0, // the beam faces the lens
    SPREAD = 0.08; // the cone's half-angle (radians, about)

  const proj = (X, Y, Z) => [W / 2 + (F * X) / Z, HOR - (F * Y) / Z];
  const theta = S => TAU * (S.cycle(1) - T_FLASH / S.dur); // 0: toward the lens; π/2: to the right
  const SHIP_THETA = Math.atan2(SHIP.X - LAMP.X, -(SHIP.Z - LAMP.Z)); // ≈ −168°
  const wrapPi = a => a - TAU * Math.floor((a + Math.PI) / TAU);

  /** The beam's cone as a screen polygon (and its far point), sampled along its axis. */
  function beam(th) {
    const dx = Math.sin(th),
      dz = -Math.cos(th),
      dy = (-LAMP.Y / LAMP.Z) * Math.max(0, -dz), // turned to the lens, the cone dips to aim at the eye: a flare, not a bar
      sMax = dz < -1e-3 ? Math.min(4000, (LAMP.Z - 6) / -dz) : 4000,
      L = [],
      Rr = [];
    let prev = null;
    const N = 40;
    for (let i = 0; i <= N; i++) {
      const s = sMax * Math.pow(i / N, 2.2),
        X = LAMP.X + s * dx,
        Z = LAMP.Z + s * dz,
        c = proj(X, LAMP.Y + s * dy, Z),
        hw = (F * (0.7 + SPREAD * s)) / Z,
        nx = prev ? c[0] - prev[0] : dx,
        ny = prev ? c[1] - prev[1] : 0.0001,
        len = Math.hypot(nx, ny) || 1;
      const px = -ny / len,
        py = nx / len;
      L.push([c[0] + px * hw, c[1] + py * hw]);
      Rr.push([c[0] - px * hw, c[1] - py * hw]);
      prev = c;
    }
    return L.concat(Rr.reverse());
  }

  function fogTile(S, name, w, h, n, rmin, rmax) {
    const c = document.createElement('canvas');
    c.width = Math.round(w / 2);
    c.height = Math.round(h / 2);
    const g = c.getContext('2d'),
      r = S.rng(name);
    g.scale(0.5, 0.5);
    for (let i = 0; i < n; i++) {
      const x = r() * w,
        y = h * (0.25 + 0.5 * r()),
        rad = rmin + (rmax - rmin) * r(),
        a = 0.25 + 0.55 * r();
      for (const ox of [-w, 0, w]) {
        const gr = g.createRadialGradient(x + ox, y, 0, x + ox, y, rad);
        gr.addColorStop(0, `rgba(255,255,255,${a})`);
        gr.addColorStop(1, 'rgba(255,255,255,0)');
        g.fillStyle = gr;
        g.fillRect(x + ox - rad, y - rad, rad * 2, rad * 2);
      }
    }
    return { c, w, h };
  }
  /** A tile drifting by exactly one width a loop (so it closes), drawn at frame scale. */
  function drift(ctx, tile, off, y) {
    const x0 = -off;
    ctx.drawImage(tile.c, x0, y, tile.w, tile.h);
    ctx.drawImage(tile.c, x0 + tile.w, y, tile.w, tile.h);
  }

  /** A fine drizzle: every streak falls a whole number of frame heights a loop, so it closes. */
  function rain(ctx, S, drops, alpha, width) {
    ctx.strokeStyle = `rgba(255,255,255,${alpha})`;
    ctx.lineWidth = width;
    ctx.beginPath();
    for (const d of drops) {
      const y = ((d.y + S.cycle(d.n) * (H + 240)) % (H + 240)) - 120,
        x = d.x - 0.16 * y;
      ctx.moveTo(x, y);
      ctx.lineTo(x - 0.16 * d.len, y + d.len);
    }
    ctx.stroke();
  }

  // the lighthouse's island (its waterline 150–200 m out)
  const ISLAND = [[206, 1292], [236, 1262], [262, 1236], [296, 1214], [318, 1184], [338, 1160], [472, 1160], [496, 1178], [528, 1196], [566, 1206], [604, 1228], [640, 1250], [690, 1272], [742, 1290], [640, 1296], [420, 1300]];

  function path(ctx, P) {
    ctx.beginPath();
    ctx.moveTo(P[0][0], P[0][1]);
    for (let i = 1; i < P.length; i++) ctx.lineTo(P[i][0], P[i][1]);
    ctx.closePath();
  }

  Reel.video({
    captions: false,
    sfx: [],
    mix: { music: 0, bed: 1, fx: 1 },
    sound: {
      beds: [
        // the sea: two swells a loop (a 6.05 s buffer made seamless with its 50 ms crossfade is exactly 6 s)
        { id: 'sea', synth: { type: 'noise', color: 'brown', channels: 2, dur: 6.05, gain: 0.9, filter: { type: 'lowpass', f: [[0, 260], [2.6, 760], [6.05, 260]], q: 0.7 }, env: [[0, 0.2], [2.6, 1], [6.05, 0.2]] }, gain: 0.9 },
        // the wind in the rigging of the gallery: three gusts a loop
        { id: 'wind', synth: { type: 'noise', color: 'pink', channels: 2, dur: 4.05, gain: 0.35, filter: { type: 'bandpass', f: [[0, 900], [1.8, 1700], [4.05, 900]], q: 1.4 }, env: [[0, 0.5], [1.8, 1], [4.05, 0.5]] }, gain: 0.5 },
        // the lamp's motor: 55 Hz on whole cycles (330 in 6 s), so it closes by itself
        { id: 'hum', synth: { type: 'additive', f: 55, partials: [1, 0.35, 0.18, 0.08], dur: 6.05, gain: 0.5, env: false }, gain: 0.22 },
      ],
      cues: [
        // the fog horn, leading the flash
        { at: 0.55, synth: { type: 'additive', f: 98, partials: [1, 0.85, 0.6, 0.45, 0.3, 0.2, 0.12], dur: 3.4, gain: 0.6, env: { attack: 0.35, release: 1.4 } }, gain: 0.55 },
        // the ship's bell, two strikes, from the left where the ship is
        { at: 7.62, synth: { type: 'additive', f: 1046, partials: [{ ratio: 1, amp: 1, decay: 1.4 }, { ratio: 2.76, amp: 0.45, decay: 0.6 }, { ratio: 5.4, amp: 0.2, decay: 0.25 }], dur: 2.6, gain: 0.5, env: { attack: 0.002, release: 0.4 } }, gain: 0.28, pan: -0.6 },
        { at: 7.98, synth: { type: 'additive', f: 1046, partials: [{ ratio: 1, amp: 1, decay: 1.4 }, { ratio: 2.76, amp: 0.45, decay: 0.6 }, { ratio: 5.4, amp: 0.2, decay: 0.25 }], dur: 2.6, gain: 0.5, env: { attack: 0.002, release: 0.4 } }, gain: 0.22, pan: -0.6 },
      ],
    },
    scenes: [
      {
        bg: 'night',
        decor: false,
        title: { text: 'Fog Signal', at: 0 },
        setup(S) {
          const off = document.createElement('canvas');
          off.width = W / 2;
          off.height = H / 2;
          const mask = document.createElement('canvas');
          mask.width = W / 2;
          mask.height = H / 2;
          return {
            off,
            mask,
            far: fogTile(S, 'fog:far', 1080, 520, 26, 90, 220),
            near: fogTile(S, 'fog:near', 1440, 640, 22, 140, 300),
            rain: (() => {
              const r = S.rng('rain'),
                out = [];
              for (let i = 0; i < 150; i++) out.push({ x: r() * (W + 300) - 50, y: r() * (H + 240), n: 6 + Math.floor(r() * 4), len: 26 + r() * 40 });
              return out;
            })(),
            // the sea: rows of crests, each with its own seeded run of dashes (in metres across), travelling in from the horizon
            rows: (() => {
              const r = S.rng('crests'),
                out = [];
              for (let k = 0; k < 34; k++) {
                const dashes = [];
                for (let X = -700 + r() * 20; X < 700; X += 6 + r() * 26) dashes.push([X, 2 + r() * 9]);
                out.push({ u0: k / 34, dashes });
              }
              return out;
            })(),
          };
        },
        draw(ctx, S, G) {
          const th = theta(S),
            toward = Math.cos(th), // > 0: the beam faces the lens
            flash = Math.pow(Math.max(0, toward), 14),
            lamp = proj(LAMP.X, LAMP.Y, LAMP.Z),
            shipD = wrapPi(th - SHIP_THETA),
            hit = Math.exp(-Math.pow(shipD / 0.075, 2)), // the beam on the ship's bearing
            tHit = ((SHIP_THETA / TAU + T_FLASH / S.dur + 1) % 1) * S.dur,
            answer = clamp((S.t - tHit - 0.18) / 0.12) * clamp(1 - (S.t - tHit - 0.75) / 0.35);

          // sky and sea
          let g = ctx.createLinearGradient(0, 0, 0, HOR);
          g.addColorStop(0, '#060708');
          g.addColorStop(0.7, '#101215');
          g.addColorStop(1, '#1e2125');
          ctx.fillStyle = g;
          ctx.fillRect(0, 0, W, HOR);
          g = ctx.createLinearGradient(0, HOR, 0, H);
          g.addColorStop(0, '#15171a');
          g.addColorStop(0.25, '#08090b');
          g.addColorStop(1, '#030304');
          ctx.fillStyle = g;
          ctx.fillRect(0, HOR, W, H - HOR);

          // the far fog, unlit
          ctx.globalAlpha = 0.2;
          drift(ctx, G.far, S.cycle(1) * G.far.w, HOR - 330);
          ctx.globalAlpha = 1;

          // the beam, lit where the fog is: the cone into a half-size buffer, kept only where there is fog (plus thin air)
          const B = beam(th),
            o = G.off.getContext('2d');
          o.setTransform(1, 0, 0, 1, 0, 0);
          o.globalCompositeOperation = 'source-over';
          o.clearRect(0, 0, W / 2, H / 2);
          o.setTransform(0.5, 0, 0, 0.5, 0, 0);
          const reach = toward > 0 ? 1500 + 1500 * toward : 1500;
          const bg = o.createRadialGradient(lamp[0], lamp[1], 0, lamp[0], lamp[1], reach);
          // dead on the lens the cone's outline degenerates: it hands over to the flare within ±15°
          const I = (0.55 + 0.45 * Math.pow(Math.max(0, toward), 3)) * (toward > 0 ? clamp((Math.abs(Math.sin(th)) - 0.05) / 0.22) : 1);
          bg.addColorStop(0, `rgba(255,255,255,${0.95 * I})`);
          bg.addColorStop(0.35, `rgba(255,255,255,${0.45 * I})`);
          bg.addColorStop(1, 'rgba(255,255,255,0)');
          o.fillStyle = bg;
          path(o, B);
          o.fill();
          // the fog bank on the horizon, lit where the beam comes down to it
          if (toward < 0.2) {
            const s = 460,
              hp = proj(LAMP.X + s * Math.sin(th), 0, LAMP.Z - s * Math.cos(th)),
              k = clamp(-toward * 1.4 + 0.25);
            if (hp[0] > -400 && hp[0] < W + 400) {
              const hg = o.createRadialGradient(hp[0], HOR + 6, 0, hp[0], HOR + 6, 260);
              hg.addColorStop(0, `rgba(255,255,255,${0.75 * k})`);
              hg.addColorStop(1, 'rgba(255,255,255,0)');
              o.fillStyle = hg;
              o.save();
              o.translate(hp[0], HOR + 6);
              o.scale(1, 0.32);
              o.translate(-hp[0], -(HOR + 6));
              o.fillRect(hp[0] - 260, HOR + 6 - 260, 520, 520);
              o.restore();
            }
          }
          // the mask: thin air everywhere (0.4), fog where the tiles are
          const m = G.mask.getContext('2d');
          m.setTransform(1, 0, 0, 1, 0, 0);
          m.clearRect(0, 0, W / 2, H / 2);
          m.fillStyle = 'rgba(255,255,255,0.4)';
          m.fillRect(0, 0, W / 2, H / 2);
          m.setTransform(0.5, 0, 0, 0.5, 0, 0);
          m.globalAlpha = 0.7;
          drift(m, G.far, S.cycle(1) * G.far.w, HOR - 330);
          m.globalAlpha = 0.8;
          drift(m, G.near, S.cycle(1) * G.near.w, HOR - 420);
          m.globalAlpha = 1;
          rain(m, S, G.rain, 0.6, 3); // the drizzle catches the beam
          o.setTransform(1, 0, 0, 1, 0, 0);
          o.globalCompositeOperation = 'destination-in';
          o.drawImage(G.mask, 0, 0);
          o.globalCompositeOperation = 'source-over';

          const behind = toward < 0;
          const lightUp = () => {
            ctx.save();
            ctx.globalCompositeOperation = 'lighter';
            ctx.drawImage(G.off, 0, 0, W, H);
            ctx.restore();
          };
          if (behind) lightUp();

          // the ship: always there, black on black — only the lit fog behind it shows it
          const [sx, sy] = proj(SHIP.X, -EYE, SHIP.Z),
            u = F / SHIP.Z,
            hl = (SHIP.len * u) / 2;
          ctx.save();
          ctx.globalAlpha = 0.12 + 0.88 * clamp(hit * 1.6);
          ctx.fillStyle = '#050506';
          ctx.beginPath();
          ctx.moveTo(sx - hl, sy - 3 * u);
          ctx.lineTo(sx + hl * 1.08, sy - 4.2 * u);
          ctx.lineTo(sx + hl * 0.9, sy);
          ctx.lineTo(sx - hl * 0.85, sy);
          ctx.closePath();
          ctx.fill();
          ctx.fillRect(sx - hl * 0.35, sy - 8 * u, hl * 0.55, 5 * u); // the wheelhouse
          ctx.fillRect(sx - hl * 0.05, sy - SHIP.mast * u, 2.2, SHIP.mast * u); // the masts
          ctx.fillRect(sx + hl * 0.55, sy - SHIP.mast * 0.7 * u, 2, SHIP.mast * 0.7 * u);
          ctx.lineWidth = 1.2;
          ctx.strokeStyle = '#050506';
          ctx.beginPath();
          ctx.moveTo(sx - hl, sy - 3 * u);
          ctx.lineTo(sx - hl * 0.05, sy - SHIP.mast * u);
          ctx.lineTo(sx + hl * 1.08, sy - 4.2 * u);
          ctx.stroke();
          ctx.restore();
          if (answer > 0) {
            // its masthead lamp answers, once — the one red thing in the film
            const mx = sx - hl * 0.05 + 1,
              my = sy - SHIP.mast * u - 2,
              red = S.pal.accent;
            ctx.save();
            ctx.globalCompositeOperation = 'lighter';
            const rg = ctx.createRadialGradient(mx, my, 0, mx, my, 24);
            rg.addColorStop(0, R.rgba(red, 0.9 * answer));
            rg.addColorStop(1, R.rgba(red, 0));
            ctx.fillStyle = rg;
            ctx.fillRect(mx - 24, my - 24, 48, 48);
            ctx.restore();
            ctx.fillStyle = R.rgba('#ff6a5a', answer);
            ctx.beginPath();
            ctx.arc(mx, my, 3.2, 0, TAU);
            ctx.fill();
          }
          S.mark('figure', sx - hl, sy - SHIP.mast * u - 6, hl * 2.1, SHIP.mast * u + 6);

          // the near fog, unlit
          ctx.globalAlpha = 0.16;
          drift(ctx, G.near, S.cycle(1) * G.near.w, HOR - 420);
          ctx.globalAlpha = 1;

          // the sea: crest rows ride in from the horizon (log depth, one sweep a loop: they close), lit by the ambient sky,
          // the flash's path on the water and, for a moment, the fog bank behind the ship
          const swell = Math.pow(0.5 + 0.5 * Math.cos(TAU * (S.cycle(2) - 2.6 / 6)), 3); // the sea bed's two swells
          ctx.fillStyle = '#ffffff';
          for (const row of G.rows) {
            const u = (row.u0 + S.cycle(1)) % 1,
              Z = 1500 * Math.pow(22 / 1500, u),
              y = HOR + (F * EYE) / Z,
              fade = Math.sqrt(Math.sin(Math.PI * u)),
              th2 = Math.max(1, (F * 0.18) / Z),
              lift = Math.sin(TAU * (S.cycle(2) + row.u0 * 3)) * Math.min(6, (F * 0.25) / Z);
            for (const [X, len] of row.dashes) {
              const x0 = W / 2 + (F * X) / Z,
                x1 = W / 2 + (F * (X + len)) / Z;
              if (x1 < -10 || x0 > W + 10) continue;
              const xm = (x0 + x1) / 2,
                path = Math.exp(-Math.pow((xm - lamp[0] - 30) / (60 + 0.25 * (y - HOR)), 2)),
                a = fade * (0.13 + 0.07 * swell + 0.75 * flash * path + 0.35 * hit * Math.exp(-Math.pow((xm - sx) / 160, 2)) * (Z > 300 ? 1 : 0.3));
              if (a < 0.012) continue;
              ctx.globalAlpha = Math.min(1, a);
              ctx.fillRect(x0, y + lift, x1 - x0, th2);
            }
          }
          ctx.globalAlpha = 1;

          rain(ctx, S, G.rain, 0.06, 2);

          // the island and its surf on the swells
          ctx.fillStyle = '#030304';
          path(ctx, ISLAND);
          ctx.fill();
          ctx.strokeStyle = 'rgba(255,255,255,0.08)';
          ctx.lineWidth = 2;
          ctx.beginPath();
          for (let i = 0; i < 14; i++) ctx.lineTo(ISLAND[i][0], ISLAND[i][1]);
          ctx.stroke();
          const surf = (pts, k, seed) => {
            const r = S.rng(seed);
            for (let i = 0; i < pts.length; i++) {
              const [x, y] = pts[i],
                rad = (10 + 26 * r()) * (0.4 + k),
                a = (0.06 + 0.4 * k) * (0.6 + 0.4 * r());
              const fg = ctx.createRadialGradient(x, y, 0, x, y, rad);
              fg.addColorStop(0, `rgba(235,238,240,${a})`);
              fg.addColorStop(1, 'rgba(235,238,240,0)');
              ctx.fillStyle = fg;
              ctx.fillRect(x - rad, y - rad, rad * 2, rad * 2);
            }
          };
          surf([[214, 1290], [260, 1296], [330, 1299], [420, 1300], [520, 1298], [620, 1295], [700, 1288], [736, 1290]], swell, 'surf:island');

          // the tower: tapered, moonlit on its right side, two dark bands
          const tw0 = 36,
            tw1 = 54,
            top = 692,
            base = 1162,
            cx = lamp[0];
          const tg = ctx.createLinearGradient(cx - tw1, 0, cx + tw1, 0);
          tg.addColorStop(0, '#0c0d0f');
          tg.addColorStop(0.55, '#3a3d42');
          tg.addColorStop(0.8, '#6b6f75');
          tg.addColorStop(1, '#2a2c30');
          ctx.fillStyle = tg;
          path(ctx, [[cx - tw0, top], [cx + tw0, top], [cx + tw1, base], [cx - tw1, base]]);
          ctx.fill();
          ctx.save();
          path(ctx, [[cx - tw0, top], [cx + tw0, top], [cx + tw1, base], [cx - tw1, base]]);
          ctx.clip();
          ctx.fillStyle = 'rgba(0,0,0,0.55)';
          ctx.fillRect(cx - 80, 790, 160, 70);
          ctx.fillRect(cx - 80, 960, 160, 70);
          ctx.restore();
          ctx.fillStyle = 'rgba(230,226,214,0.55)'; // the keeper's window
          ctx.fillRect(cx + 4, 900, 10, 18);
          // the gallery, the lantern, the cap
          ctx.fillStyle = '#16181b';
          ctx.fillRect(cx - 52, top - 12, 104, 12);
          ctx.strokeStyle = '#16181b';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.moveTo(cx - 50, top - 30);
          ctx.lineTo(cx + 50, top - 30);
          for (let k = -2; k <= 2; k++) {
            ctx.moveTo(cx + k * 24, top - 30);
            ctx.lineTo(cx + k * 24, top - 12);
          }
          ctx.stroke();
          const lg = ctx.createRadialGradient(lamp[0], lamp[1], 0, lamp[0], lamp[1], 40);
          lg.addColorStop(0, '#ffffff');
          lg.addColorStop(1, '#9a9da2');
          ctx.fillStyle = lg;
          ctx.fillRect(cx - 28, top - 80, 56, 68);
          ctx.fillStyle = '#16181b';
          for (const k of [-28, -10, 8, 26]) ctx.fillRect(cx + k, top - 80, 3, 68);
          ctx.beginPath();
          ctx.moveTo(cx - 34, top - 80);
          ctx.quadraticCurveTo(cx, top - 128, cx + 34, top - 80);
          ctx.closePath();
          ctx.fill();
          ctx.fillRect(cx - 1.5, top - 142, 3, 24);
          S.mark('figure', cx - 54, top - 142, 108, base - top + 142);

          // the lamp's own glow, and the beam when it is on this side of the tower
          ctx.save();
          ctx.globalCompositeOperation = 'lighter';
          const gr = 150 + 230 * flash,
            gl = ctx.createRadialGradient(lamp[0], lamp[1], 0, lamp[0], lamp[1], gr);
          gl.addColorStop(0, `rgba(255,255,255,${0.35 + 0.65 * flash})`);
          gl.addColorStop(0.35, `rgba(255,255,255,${0.12 + 0.45 * flash})`);
          gl.addColorStop(1, 'rgba(255,255,255,0)');
          ctx.fillStyle = gl;
          ctx.fillRect(lamp[0] - gr, lamp[1] - gr, gr * 2, gr * 2);
          if (flash > 0.002) {
            // an anamorphic streak across the frame: the lens catching the lamp
            ctx.translate(lamp[0], lamp[1]);
            ctx.scale(1, 0.07);
            const sg = ctx.createRadialGradient(0, 0, 0, 0, 0, 1100);
            sg.addColorStop(0, `rgba(255,255,255,${0.8 * flash})`);
            sg.addColorStop(0.4, `rgba(225,232,240,${0.25 * flash})`);
            sg.addColorStop(1, 'rgba(255,255,255,0)');
            ctx.fillStyle = sg;
            ctx.fillRect(-1100, -1100, 2200, 2200);
          }
          ctx.restore();
          if (!behind) lightUp();
          if (flash > 0.002) {
            // the flash: the whole frame lifts as the beam crosses the lens
            ctx.save();
            ctx.globalCompositeOperation = 'lighter';
            ctx.fillStyle = `rgba(255,255,255,${0.06 * flash})`;
            ctx.fillRect(0, 0, W, H);
            ctx.restore();
          }
        },
      },
    ],
  });
})();
