//@title Stop
//@bg #12131c
//@ui #ffd84d
//@style halftone
//@palette electric
//@fonts default
//@music mood=tense key=D tempo=120 arp=on sub=on
//@narration 04-stop.narration.json
//@sfx off
//@deliver reels
//@texture static
//
// Visual thesis: a comic panel is a frozen moment, so on "Stop" the strip becomes one printed panel — a drop held a
// finger's width above the water, the count stuck short of zero — while the voice runs on over a picture that does not move.
//
// One drop falls through the whole countdown toward a line of water, faster every beat. The count is three hard cuts on
// the narrator's words, each tighter (the camera closes in, the score climbs, a riser runs under it). On "Stop" the
// world freezes (`time`): the picture, the music, the riser and the effects stop together like a tape, and only the
// voice and its captions go on. On "go" everything is let go at once: the world spins back into step in a quarter of a
// second, the drop lands and the water rings out. Rewind moment: 4:@stop (the freeze) through 5:@go (the release).
(function () {
  'use strict';
  const WATER = 1250; // the water line (frame px)
  const DROP_X = 745;
  const LAND = '5:@go+0.25'; // the world time the drop meets the water
  const POOL = [470, 1020]; // the pool's left and right edge
  // The pool: a band of water under a calm line, the drop's reflection in it and, from `impact` (scene-local seconds),
  // rings opening from where the drop went in and a crown of droplets.
  function water(ctx, S, impact) {
    const line = [];
    for (let x = POOL[0]; x <= POOL[1]; x += 15) line.push([x, WATER + Math.sin(x / 60 + S.t * 1.6) * 3]);
    const g = ctx.createLinearGradient(0, WATER, 0, WATER + 110);
    g.addColorStop(0, Reel.rgba(S.pal.list[4], 0.45));
    g.addColorStop(1, Reel.rgba(S.pal.list[4], 0));
    ctx.save();
    ctx.fillStyle = g;
    ctx.beginPath();
    line.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
    ctx.lineTo(POOL[1], WATER + 110);
    ctx.lineTo(POOL[0], WATER + 110);
    ctx.fill();
    ctx.restore();
    const d = Reel.tracks.state('drop', S.T);
    if (d && d.visible !== false && d.y != null) {
      ctx.save();
      ctx.beginPath();
      ctx.rect(POOL[0], WATER, POOL[1] - POOL[0], 110);
      ctx.clip();
      ctx.globalAlpha = 0.35;
      S.obj(ctx, 'drop', DROP_X, 2 * WATER - d.y, 150, { rot: Math.PI });
      ctx.restore();
    }
    ctx.save();
    ctx.strokeStyle = S.pal.white;
    ctx.lineWidth = 6;
    ctx.lineCap = 'round';
    ctx.beginPath();
    line.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
    ctx.stroke();
    ctx.restore();
    if (impact == null || S.t < impact) return;
    const u = S.t - impact;
    for (let i = 0; i < 4; i++) {
      const v = u - i * 0.14;
      if (v <= 0) continue;
      const k = Reel.ease.outCubic(Reel.clamp(v / 1.5, 0, 1));
      const rx = 30 + k * (250 - i * 40);
      ctx.save();
      ctx.globalAlpha = 1 - k;
      ctx.strokeStyle = S.pal.white;
      ctx.lineWidth = 10 - i * 2;
      ctx.beginPath();
      ctx.ellipse(DROP_X, WATER, rx, rx * 0.16, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
    for (let i = 0; i < 9; i++) {
      const a = -Math.PI / 2 + (i - 4) * 0.28, sp = 520 + (i % 3) * 140;
      const x = DROP_X + Math.cos(a) * sp * u, y = WATER + Math.sin(a) * sp * u + 1500 * u * u;
      if (y > WATER || u > 1.2) continue;
      S.paint.dot(ctx, x, y, 13 - (i % 3) * 3, { color: S.pal.list[4] });
    }
  }
  const pool = { draw(ctx, S) { water(ctx, S, null); } };
  Reel.video({
    tension: [['@start', 0.3], ['4:@stop-0.05', 1, 'inQuad'], ['4:@stop', 0.2], ['5:@go', 0.2], ['5:@go+0.15', 0.9], ['@end', 0.25, 'outSine']],
    time: [
      ['4:@stop', '4:@stop'], // the world stops on the word…
      ['5:@go', '4:@stop'], // …and holds through the rest of the sentence and "Now"
      [LAND, LAND, 'outExpo'], // let go: a quarter-second spin back into step
    ],
    camera: [['4:0', { zoom: 1 }], ['4:@stop', { zoom: 1.18, look: [640, 900] }, 'inCubic'], ['5:0', { zoom: 1 }]],
    tracks: [
      { id: 'drop', object: 'drop', size: 150, layer: 'under', from: '@start', to: LAND, enter: 'none', exit: 'none',
        keys: { x: DROP_X, y: [['@start', 520], ['4:@stop', WATER - 120, 'inSine'], [LAND, WATER - 20, 'inQuad']] } },
    ],
    sound: {
      beds: [{ id: 'rise', synth: { type: 'shepard', partials: 9, direction: 'up', base: 30 }, from: '@start', to: '4:@stop+0.4', gain: 0.6,
               lanes: [['@start', -14], ['4:@stop', 0, 'inQuad']] }],
      cues: [
        { at: '1:@three', fx: 'thud', gain: 0.9 },
        { at: '2:@two', fx: 'thud', gain: 1, pitch: 1.12 },
        { at: '3:@one', fx: 'thud', gain: 1.1, pitch: 1.26 },
        { at: LAND, fx: 'splash', gain: 1.2 },
        { at: LAND, fx: 'boom', gain: 1 },
      ],
    },
    mix: { music: 0.5, duckDb: 6, lanes: { music: [['@start', -12], ['4:@stop', 0, 'inQuad'], ['5:@go', 3], ['@end', -12, 'outSine']] }, stingers: [{ at: LAND, name: 'bloom' }] },
    scenes: [
      { bg: 'night', title: { text: 'On my *count*', at: 0.12 }, transition: { intro: false }, lead: 0.5, tail: 0.85,
        say: 'Three.', block: { type: 'kinetic', style: 'slam', box: { x: 120, y: 600, w: 500, h: 420 } },
        actor: { pose: [[0, 'idle'], ['@three-0.1', 'count3']], x: 250, y: 1390, scale: 0.6, enter: 0 }, ...pool },
      { bg: 'cool', title: '', transition: { type: 'cut' }, lead: 0.45, tail: 0.8, say: 'Two.',
        block: { type: 'counter', from: 3, to: 2, dur: 0.35, land: '@two', label: 'seconds left', box: { x: 120, y: 580, w: 500, h: 460 } },
        actor: { pose: 'count2', x: 250, y: 1390, scale: 0.6, enter: 0, rot: -0.05 }, ...pool },
      { bg: 'vivid', title: '', transition: { type: 'cut' }, lead: 0.45, tail: 0.7,
        say: 'One.', block: { type: 'kinetic', style: 'split', box: { x: 120, y: 600, w: 500, h: 420 } },
        actor: { pose: 'count1', x: 250, y: 1390, scale: 0.6, enter: 0, rot: -0.1 }, ...pool },
      { bg: 'night', title: { text: '*Stop!*', at: '@stop-0.3' }, transition: { type: 'cut' }, lead: 0.55, tail: 0.4,
        say: 'Stop. Hold it right there. Nothing moves. Not the drop, not the clock, not even the music.',
        block: { type: 'counter', from: 1, to: 0, decimals: 2, dur: 1.4, at: 0.04, enter: 'none', label: 'seconds', box: { x: 120, y: 600, w: 480, h: 360 } },
        ...pool },
      { bg: 'night', title: { text: '*Go!*', at: '@go+0.2' }, transition: { type: 'cut' }, lead: 0.1, tail: 0.6, say: 'Now. Go!', camera: { move: 'static', shake: [['@go+0.25', 0.5, 0.45]] },
        actor: { pose: [[0, 'wow'], ['@go+0.25', 'cheer']], x: 250, y: 1390, scale: 0.6, enter: '@go+0.2', from: 'left' },
        draw(ctx, S) { water(ctx, S, S.at('@go+0.25')); } },
      { bg: 'vivid', title: { text: 'Time *waits*', at: 0 }, transition: { type: 'cut' }, lead: 0.1, tail: 1.25,
        // the type is set a column right of the stage's middle: the video's camera holds the world 100 px to the left here,
        // and a poster's lines fill their box's width
        say: 'Time only moves when you let it.', block: { type: 'kinetic', style: 'wave', emphasis: ['@let'], accent: '#8e0e3c', box: { x: 220, y: 540, w: 740, h: 790 } } },
    ],
  });
})();
