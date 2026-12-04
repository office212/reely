//@title Two Worlds
//@bg #1a1030
//@ui #ffd25a
//@style pixel
//@palette electric
//@texture static
//@deliver whatsapp
//@fonts default
//@music mood=playful key=D tempo=112 arp=on sub=on
//@narration 08-twoworlds.narration.json
//
// Showreel 08 — two worlds.
// Thesis: a camera COUNTS a sunset in squares and steps, your eye DRINKS it as one wet wash — so the video is counted
// (pixel) until the word "eye", and from that word on it is soaked (watercolor).
// Pixel because the sensor's truth is quantised: a grid, a step, a fixed number of shades. Watercolor because the eye's
// truth is continuous: pigment bleeding into wet paper with no edge anywhere. The pair IS the argument.
// The crossing: `soak`, a mask designed for this pair (registered below): the new world arrives art-pixel by art-pixel
// (pixel's 12-px grid), outward from the eye's pupil, and as it spreads the squares lose their corners and run together
// into a wash with a pigment tide line at its wet edge.
// The survivor: the eye. It is on screen before the word, the soak starts in its pupil, and it is the same eye after —
// a block-pixel eye become a wet one; the phone and the eye then meet again, both painted, in the last scene.
// Sound: the counted world has a square-wave hum bed, a shutter, clicks and a zap, a bright playful arpeggio; at the turn
// the music stops dead under "eye", one swell opening from 300 Hz to 4 kHz carries the soak, and the painted world comes
// back dreamy (music lanes), with a drip, a brush sweep, a chime and a pink-noise air bed. The colour script runs cool
// and hard (film, then punch) through the count and opens warm and soft through the soak.
// Rewind moment: the soak at 4:@eye (≈ 18.1 s, 1.8 s long) — the squares become paint and no single frame shows when.
// Courage: the music killed on the turn; the world itself breaks on purpose.
(function () {
  'use strict';
  const R = Reel;

  // ── the crossing: counted squares soak into a wash, outward from the sun ──
  const CELL = 12; // pixel's art pixel, in frame px
  const fieldCache = {};
  function soakField(ox, oy, seed) {
    const key = ox + ':' + oy + ':' + seed;
    if (fieldCache[key]) return fieldCache[key];
    const fw = 1080 / CELL,
      fh = 1920 / CELL,
      f = new Float32Array(fw * fh),
      r = R.rng(seed);
    let hi = 0;
    for (let y = 0; y < fh; y++)
      for (let x = 0; x < fw; x++) {
        const px = (x + 0.5) * CELL,
          py = (y + 0.5) * CELL,
          wob = (R.noise.fbm2(x * 0.06, y * 0.06, { octaves: 3, seed }) - 0.5) * 0.35,
          v = Math.hypot(px - ox, (py - oy) * 0.8) / 1500 + wob + r.range(0, 0.06); // every square takes its own moment
        f[y * fw + x] = v;
        if (v > hi) hi = v;
      }
    let lo = Infinity;
    for (let i = 0; i < f.length; i++) lo = Math.min(lo, f[i]);
    for (let i = 0; i < f.length; i++) f[i] = (f[i] - lo) / (hi - lo);
    const mk = (w, h) => {
      const c = R.makeCanvas(w, h);
      return { c, x: c.getContext('2d') };
    };
    const hard = mk(fw, fh),
      rim = mk(fw, fh);
    return (fieldCache[key] = { f, fw, fh, hard, rim, himg: hard.x.createImageData(fw, fh), rimg: rim.x.createImageData(fw, fh) });
  }
  R.transitions.soak = function (ctx, B, env) {
    const o = env.opts || {},
      at = o.from || [540, 700],
      F = soakField(at[0], at[1], env.seed | 0 || 7),
      k = R.clamp(env.k),
      soft = 0.07,
      edge = R.lerp(-soft, 1 + soft, k),
      wet = R.smooth(R.clamp((k - 0.15) / 0.7)), // the squares lose their corners as the wash spreads
      hd = F.himg.data,
      rd = F.rimg.data,
      rimA = 150 * Math.sin(Math.PI * k);
    for (let i = 0, j = 0; i < F.f.length; i++, j += 4) {
      const d = (edge - F.f[i]) / soft;
      hd[j + 3] = 255 * R.smooth(R.clamp(d + 0.5));
      rd[j] = 120;
      rd[j + 1] = 52;
      rd[j + 2] = 96;
      rd[j + 3] = d > -0.2 && d < 1.2 ? rimA * Math.sin(Math.PI * R.clamp((d + 0.2) / 1.4)) : 0;
    }
    F.hard.x.putImageData(F.himg, 0, 0);
    F.rim.x.putImageData(F.rimg, 0, 0);
    R.reveal(ctx, B, env, m => {
      m.save();
      m.imageSmoothingEnabled = false; // counted: hard squares
      m.globalAlpha = 1 - wet;
      m.drawImage(F.hard.c, 0, 0, env.W, env.H);
      m.imageSmoothingEnabled = true; // soaked: the same field, wet-edged
      m.globalAlpha = wet;
      m.filter = 'blur(' + (2 + 10 * wet) + 'px)';
      m.drawImage(F.hard.c, 0, 0, env.W, env.H);
      m.restore();
    }, {
      over: c => {
        c.save();
        c.globalCompositeOperation = 'multiply';
        c.imageSmoothingEnabled = wet > 0.5;
        c.filter = 'blur(' + (6 * wet) + 'px)';
        c.drawImage(F.rim.c, 0, 0, env.W, env.H);
        c.restore();
      },
    });
  };

  Reel.video({
    tension: [['1:0', 0.4], ['3:0', 0.5], ['4:0', 0.55], ['4:@eye', 0.7], ['4:@eye+0.9', 0.95], ['5:0', 0.25], ['5:2.5', 0.45], ['6:0', 0.45], ['@end', 0.2]],
    colorscript: [
      ['1:0', { temp: -0.15, sat: 0.95, grade: 'film' }],
      ['4:@eye', { temp: -0.25, sat: 0.9, grade: 'punch' }],
      ['4:@eye+1.5', { temp: 0.35, sat: 1.1, light: 0.04, grade: 'soft' }, 'ioSine'],
      ['@end', { temp: 0.5, sat: 1.15, light: 0.06, grade: 'soft' }],
    ],
    music: { scenes: { 0: { mood: 'playful' }, 1: { mood: 'playful' }, 2: { mood: 'playful' }, 3: { mood: 'playful' }, 4: { mood: 'dreamy' }, 5: { mood: 'dreamy' } } },
    mix: {
      lanes: { music: [['1:0', 0], ['3:0', 3], ['4:@eye-0.4', 4], ['5:0', -18], ['5:2.5', 2, 'ioSine'], ['6:0', 0], ['@end', -14, 'ioSine']] },
      mute: [['4:@eye-0.15', '5:0.2', 'music']],
    },
    sound: {
      beds: [
        { id: 'count', synth: { type: 'additive', f: 110, partials: [1, 0, 0.33, 0, 0.2, 0, 0.14], dur: 2 }, gain: 0.18, from: '1:0', to: '4:@eye', fade: 0.3 },
        { id: 'air', synth: { type: 'noise', color: 'pink', dur: 4 }, gain: 0.12, from: '4:@eye', fade: 1.2 },
      ],
      cues: [{ at: '4:@eye-0.05', synth: { type: 'swell', f: 147, notes: [1, 1.5, 2, 2.52], dur: 1.6, from: 300, to: 4000 }, gain: 0.5 }],
    },
    sfx: [
      { at: '1:@tap', fx: 'shutter' },
      { at: '2:@squares', fx: 'click' },
      { at: '3:@256', fx: 'zap' },
      { at: '3:@white', fx: 'click', pitch: 1.4 },
      { at: '4:@eye+0.3', fx: 'waterDrip' },
      { at: '5:@wash', fx: 'brushSweep' },
      { at: '6:@bigger', fx: 'chime' },
    ],
    scenes: [
      {
        bg: 'warm',
        title: { text: 'Can a photo *keep* a sunset?', at: 0 },
        transition: { intro: false },
        say: 'Point your phone at a sunset and tap.',
        camera: [[0, { zoom: 1.32 }], [1.6, { zoom: 1 }, 'outCubic'], ['@end', { zoom: 1.05 }]],
        block: { type: 'figure', object: 'phone', label: 'one tap', at: 0, size: 380 },
      },
      {
        bg: 'warm',
        title: 'Counted in *squares*',
        say: 'Its sensor chops the sky into twelve million tiny squares.',
        block: {
          type: 'zoom', object: 'phone', target: [0.5, 0.4], label: 'twelve million squares', land: '@squares', box: { x: 120, y: 560, w: 840, h: 680 },
          detail: {
            draw(ctx, S, box, k) {
              const n = 4, s = Math.min(box.w, box.h) / n, x0 = box.x + (box.w - s * n) / 2, y0 = box.y + (box.h - s * n) / 2,
                cols = ['#2b1b5a', '#6a2c7a', '#c2457a', '#f08a4b', '#ffd25a'];
              for (let y = 0; y < n; y++)
                for (let x = 0; x < n; x++) {
                  const c = cols[Math.min(4, Math.floor((n - 1 - y + x * 0.4) * 1.25))];
                  ctx.globalAlpha = R.clamp(k * 3 - (x + y) * 0.15);
                  ctx.fillStyle = c;
                  ctx.fillRect(x0 + x * s + 2, y0 + y * s + 2, s - 4, s - 4);
                }
              ctx.globalAlpha = 1;
              S.mark('figure', x0, y0, s * n, s * n);
            },
          },
        },
      },
      {
        bg: 'vivid',
        title: 'Only *256* steps',
        say: 'Each square holds one of 256 shades, so the sun clips to flat white.',
        camera: { move: 'push-in', amount: 0.1 },
        block: { type: 'counter', to: 256, unit: 'shades', label: 'per square', land: '@256', dur: 1.2 },
      },
      {
        bg: 'warm',
        title: 'Your eye *never counts*',
        say: 'But your eye was never counting squares.',
        camera: { move: 'push-in', amount: 0.12 },
        block: { type: 'figure', object: 'eye', label: 'no squares', at: 0.15, size: 420 },
      },
      {
        bg: 'warm',
        title: 'One wet *wash*',
        say: 'It drinks the light as one wash, gold into rose into violet.',
        camera: 'drift',
        block: {
          type: 'cutaway', side: 'left',
          layers: [
            { label: 'gold', color: 3, land: '@gold' },
            { label: 'rose', color: 1, land: '@rose' },
            { label: 'violet', color: 4, size: 1.3, land: '@violet' },
          ],
        },
      },
      {
        bg: 'soft',
        title: 'Bigger than the *photo*',
        say: 'That is why a sunset is always bigger than its photo.',
        tail: 1.3,
        camera: 'pull-out',
        block: {
          type: 'comparison', vs: '', box: { x: 150, y: 700, w: 780, h: 600 },
          left: { object: 'phone', label: 'the photo', note: '256 steps' },
          right: { object: 'eye', label: 'your eye', note: 'no steps', land: '@bigger' },
          highlight: 'right',
        },
      },
    ],
    worlds: [{ from: '4:@eye-0.1', style: 'watercolor', via: { type: 'soak', duration: 1.8, ease: 'ioSine', from: [540, 880] } }],
  });
})();
