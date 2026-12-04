//@title The Receipt Has No Ink
//@bg #f4f2ec
//@ui #c3202a
//@style thermal
//@texture static
//@deliver whatsapp
//@fonts default
//@music mood=calm key=E tempo=92 arp=off sub=on
//@narration 09-invented.narration.json
//
// Production 09 of the showreel — the invented style. `thermal` (styles/thermal.js) was bred from dotmatrix × retro
// (`reely style breed dotmatrix retro --seed 9`, styles/genomes/thermal.json) and finished by hand: a thermal receipt,
// where nothing is drawn — every tone is a 1-bit dither burned in by a row of heaters, every cut is the head printing
// the next picture row by row, and the only other colour is the red of two-colour stock.
//
// Thesis: a receipt is a picture made of heat, so this whole video is printed by a head that can only say "hot" —
// and the turn is a flame that says "hot" everywhere at once.
// Rewind moment: scene 5, '@black' — the heat front crosses the whole frame in eight frames, the music cuts out, and
// the next scene is printed in negative on the burned paper.
(function () {
  'use strict';

  /** The receipt as it leaves the printer: the strip feeds up out of the slot and the head prints its rows. */
  function receipt(ctx, S, box, k) {
    const w = Math.min(500, box.w * 0.66),
      x = box.x + (box.w - w) / 2,
      slot = box.y + box.h - 40,
      fed = Math.min(1, 0.55 + S.t * 0.12), // the paper keeps feeding while the scene plays
      h = (box.h - 80) * fed * k,
      top = slot - h,
      INK = '#151515';
    if (h < 8) return;
    const edge = [];
    for (let i = 0; i <= 14; i++) edge.push([x + (w * i) / 14, top + (i % 2 ? 12 : 0)]);
    S.paint.fill(ctx, [[x, slot]].concat(edge, [[x + w, slot]]), { color: '#ffffff', seed: 3 });
    ctx.save();
    ctx.beginPath();
    ctx.rect(x, top + 16, w, h - 16);
    ctx.clip();
    const rows = [0.62, 0.38, 0.8, 0.5, 0.7, 0.3, 0.86, 0.44],
      pad = 34;
    let y = top + 46;
    ctx.fillStyle = INK;
    ctx.fillRect(x + w / 2 - 90, y, 180, 22); // the shop's name
    y += 64;
    for (let i = 0; i < rows.length; i++, y += 38) {
      ctx.fillStyle = i === 6 ? '#c3202a' : INK;
      ctx.fillRect(x + pad, y, (w - pad * 2) * rows[i] * 0.62, 12);
      ctx.fillRect(x + w - pad - 66, y, 66, 12);
    }
    y += 14;
    for (let xx = x + pad; xx < x + w - pad; xx += 12) ctx.fillRect(xx, y, 6, 4); // the dashed rule
    y += 28;
    ctx.fillRect(x + pad, y, 120, 20); // TOTAL
    ctx.fillRect(x + w - pad - 96, y, 96, 20);
    y += 58;
    const r = Reel.rng(9);
    for (let xx = x + pad + 10; xx < x + w - pad - 10; ) {
      // the barcode
      const bw = r.int(1, 3) * 4;
      if (r() < 0.62) ctx.fillRect(xx, y, bw, 84);
      xx += bw + 4;
    }
    ctx.restore();
    // the printer's mouth: a black slot the strip comes out of
    ctx.fillStyle = INK;
    ctx.fillRect(x - 46, slot, w + 92, 22);
    S.mark('figure', x, top, w, h);
  }

  /** Scene 5's turn: a heat front crosses the frame from the bottom, burning every heater's dot at once. */
  function flood(ctx, S) {
    const k = S.seg('@black-0.12', '@black+0.22', 'inQuad');
    if (k <= 0) return;
    const front = Reel.H * (1 - k) - 40,
      DOT = 6,
      r = S.rng('scorch');
    ctx.save();
    ctx.fillStyle = 'rgba(12,11,10,0.93)';
    ctx.fillRect(0, front + 60, Reel.W, Reel.H);
    // the ragged front: dots denser toward the burn
    ctx.fillStyle = '#151515';
    for (let row = 0; row < 12; row++) {
      const y = front + row * DOT,
        p = row / 12;
      for (let x = 0; x < Reel.W; x += DOT) if (r() < p) ctx.fillRect(x, y, DOT - 1, DOT - 1);
    }
    ctx.fillStyle = 'rgba(195,32,42,0.75)'; // red-hot where it is burning now
    if (k < 1) ctx.fillRect(0, front - 4, Reel.W, 5);
    ctx.restore();
  }

  Reel.video({
    scenes: [
      {
        bg: 'day',
        transition: { intro: false },
        title: { text: 'No ink. *None.*', at: 0 },
        say: 'This receipt was printed without a drop of ink.',
        camera: { move: 'push-in', amount: 0.06 },
        block: { type: 'figure', draw: receipt, label: 'not one drop', badge: '0 ml', badgeAt: '@ink', at: 0 },
      },
      {
        bg: 'warm',
        title: 'The ink is *in the paper*',
        say: 'The paper holds its own ink: a dye and an acid, sealed apart.',
        block: {
          type: 'cutaway',
          side: 'left',
          layers: [
            { label: 'top coat', note: 'keeps it sealed', color: 'white', size: 0.8, at: '@paper-0.2' },
            { label: 'dye + acid', note: 'colourless, apart', color: 4, size: 1.3, at: '@dye-0.2' },
            { label: 'paper', color: 2, size: 1.1, at: '@sealed' },
          ],
        },
      },
      {
        bg: 'cool',
        pace: 'tight',
        title: 'The head is *heaters*',
        say: 'The print head is one row of three hundred eighty-four tiny heaters.',
        camera: { move: 'drift', dir: 'left', amount: 0.04 },
        block: { type: 'counter', to: 384, dur: 1.4, unit: 'tiny heaters', label: 'in one row, 8 per mm', object: 'bolt', land: '@heaters', box: { x: 120, y: 760, w: 840, h: 570 } },
      },
      {
        bg: 'day',
        title: 'Hot means *black*',
        say: 'A heater flashes hot, the coat melts, and the dye turns black.',
        block: {
          type: 'flow',
          direction: 'right',
          steps: [
            { label: 'hot', object: 'flame', at: '@flashes-0.2' },
            { label: 'melt', object: 'drop', at: '@melts-0.2' },
            { label: 'black', object: 'check', at: '@black-0.2' },
          ],
        },
      },
      {
        bg: 'warm',
        title: '',
        say: 'So hold a flame under it, and every dot turns black at once.',
        block: { type: 'figure', object: 'flame', size: 380, land: '@flame' },
        camera: { move: 'static', shake: [['@black', 0.35, 0.5]] },
        draw: flood,
        sound: { cues: [{ at: '@black-0.14', fx: 'printFeed', gain: 0.9, pitch: 0.62 }] },
      },
      {
        bg: 'night',
        transition: { type: 'cut' },
        title: { text: 'Already *fading*', at: 0.2 },
        say: 'Light and years undo it slowly. Your receipt is fading as you read this.',
        block: {
          type: 'graph',
          box: { x: 160, y: 700, w: 760, h: 620 },
          kind: 'line',
          data: [
            { label: 'new', value: 100, at: '@light' },
            { label: '1 yr', value: 78, at: '@years' },
            { label: '3 yr', value: 46, at: '@slowly' },
            { label: '7 yr', value: 12, at: '@fading' },
          ],
          unit: '%',
          values: 'ends',
          highlight: 3,
          axis: 'how much you can still read',
        },
      },
    ],
    mix: { mute: [['5:@once.end+0.05', '6:0.4', 'all']] },
  });
})();
