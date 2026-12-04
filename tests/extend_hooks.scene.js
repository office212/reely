//@title Extension Hooks
//@bg #10131f
//@ui #ffffff
//@style flat
//@fonts default
//@music mood=calm key=C tempo=90 arp=on sub=on
//@durations 3, 3, 3
//
// expect: ok
//
// The extension backbone, every built hook at once. The scene file registers three extensions of its own (that is
// allowed: above Reel.video) and each layer paints a square of one pure colour, so tests/browser/extend.py can read
// the order of the layers off the pixels:
//   under   magenta, behind the figure          over      cyan, on the figure; a cyan strip through the title
//   decorate purple (flat's own decorate, wrapped here) on the cyan square
//   hud     yellow, on the title                 post      orange band under the caption chip, and a top-left corner
//   top     green, on the caption chip, and the top-right corner
//   frame   red (outer, order 1) over blue (inner, order 200): both after next(), so above the outro fade
// Scene 1: the world hook declines (returns false) — the engine paints the scene as always.
// Scene 2: a hard cut (transition hook); the world hook moves the content by (80, −40) but not the background or
//          decorate; its title is in the world (title: { text, world: true }) and moves with the content.
// Scene 3: the cut into it is 0.6 s long (transition hook); the world hook aims the figure's centre at (540, 760)
//          with Reel.marks, and asks for the hooked marks of its own scene from inside its own hook (recursion guard).
//          Its block enters at '@tick#3' — an anchor head the extension brings.
(function () {
  'use strict';
  const C = { under: '#ff00ff', over: '#00ffff', decorate: '#8000ff', hud: '#ffff00', post: '#ff8000', top: '#00ff00', outer: '#ff0000', inner: '#0000ff' },
    disc = col => (ctx, S, b, k) => {
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.arc(b.x + b.w / 2, b.y + b.h / 2, (b.w / 2) * k, 0, Math.PI * 2);
      ctx.fill();
    },
    square = (ctx, col, x, y, w, h) => {
      ctx.fillStyle = col;
      ctx.fillRect(x, y, w, h);
    },
    SHIFT = [0, 80, null], // the world hook's content offset per scene: null = aim the figure at AIM
    AIM = { x: 540, y: 760 },
    seen = (typeof window !== 'undefined' && (window.__extFixture = window.__extFixture || { boot: null, nested: [] })) || { nested: [] };

  // flat's decorate with a purple square of its own: the decorate layer made visible (this page only)
  const flat = Reel.styles.flat,
    decorate = flat.decorate;
  flat.decorate = function (ctx, S, t) {
    decorate.call(this, ctx, S, t);
    square(ctx, C.decorate, 550, 830, 40, 40);
  };

  Reel.extend({
    id: 'fixture',
    about: 'every hook of the extension backbone, made visible',
    keys: { scene: ['bg', 'block'], video: ['captions'] },
    boot(env) {
      seen.boot = { keys: Object.keys(env).sort(), scenes: env.SCENES, duration: env.DURATION, style: env.style.id, beats: env.beats.length, capture: env.capture, title: env.meta.title, narration: env.narration };
    },
    scene(S) {
      S.fixture = `scene ${S.i + 1} of ${Reel.internals.scene(2) ? 3 : '?'}`; // the other scenes exist already
    },
    anchors: {
      tick: (arg, ctx) => {
        const k = (ctx.nth || 1) - 1,
          len = ctx.i == null ? ctx.DURATION : ctx.DURS[ctx.i];
        return k * 0.5 < len ? k * 0.5 : undefined;
      },
    },
    transition(i, tr) {
      if (i === 1) return { type: 'cut' };
      if (i === 2) return { duration: 0.6 };
    },
    world(ctx, S, local, draw) {
      if (S.i === 0) return false; // decline: the engine paints scene 1 itself
      let dx = SHIFT[S.i],
        dy = -40;
      if (dx == null) {
        const f = Reel.marks(S.i).find(m => m.kind === 'figure');
        dx = f ? AIM.x - (f.x + f.w / 2) : 0;
        dy = f ? AIM.y - (f.y + f.h / 2) : 0;
        seen.nested.push(Reel.marks(S.i, { raw: false }).length); // re-enters this very hook: must not recurse forever
      }
      draw.background();
      ctx.save();
      ctx.translate(dx, dy);
      draw.content();
      ctx.restore();
      draw.decorate();
    },
    under(ctx, S) {
      if (S.i < 2) square(ctx, C.under, 390, 690, 300, 300); // (scene 3 keeps its world to the aimed figure)
    },
    over(ctx, S) {
      if (S.i < 2) square(ctx, C.over, 520, 820, 40, 40);
      if (S.i === 0) square(ctx, C.over, 200, 300, 680, 12);
    },
    hud(ctx, S) {
      square(ctx, C.hud, 525, 315, 30, 30);
    },
    post(ctx) {
      square(ctx, C.post, 250, 1430, 580, 90);
      square(ctx, C.post, 40, 40, 60, 60);
    },
    top(ctx) {
      square(ctx, C.top, 520, 1455, 40, 40);
      square(ctx, C.top, 980, 40, 60, 60);
    },
    validate(video) {
      return video.scenes.map((s, i) => (s.bg ? null : `scene ${i + 1}: the fixture wants a bg on every scene`));
    },
    qa: F => [{ kind: 'mark', text: 'qa hook', x: 900, y: 700, w: 40, h: 40, at: F.t }],
  });
  // two frame hooks: the outer one (order 1) draws after the inner one (order 200) has returned, so it ends on top
  Reel.extend({
    id: 'fixture-outer',
    order: 1,
    frame(ctx, F, next) {
      next();
      square(ctx, C.outer, 900, 700, 40, 40);
    },
  });
  Reel.extend({
    id: 'fixture-inner',
    order: 200,
    frame(ctx, F, next) {
      next();
      square(ctx, C.inner, 890, 690, 60, 60);
    },
  });

  Reel.video({
    captions: [['Hooks', 0.2, 2.9], ['in', 3.1, 5.9], ['order', 6.1, 8.9]],
    scenes: [
      { bg: 'day', title: 'Hooks *stack*', block: { type: 'figure', draw: disc('#2a6f97'), size: 300, box: { x: 340, y: 640, w: 400, h: 400 }, at: 0 } },
      { bg: 'night', title: { text: 'In the *world*', world: true }, block: { type: 'figure', draw: disc('#2a6f97'), size: 300, box: { x: 340, y: 640, w: 400, h: 400 }, at: 0 } },
      { bg: 'cool', title: 'Aimed', block: { type: 'figure', draw: disc('#c0392b'), size: 240, box: { x: 200, y: 900, w: 400, h: 400 }, at: '@tick#3' } },
    ],
  });
})();
