//@title Anchor Orders
//@bg #0d1b2a
//@ui #ffffff
//@style flat
//@fonts default
//@music mood=calm key=D tempo=96 arp=on sub=on
//@narration anchor_orders.narration.json
//
// expect: ok
//
// Bug 5 — the anchor parser. Every spelling of a word anchor that an author can reasonably write resolves, wherever
// it is written: `#n` and `.end` in either order ('@ice#2.end' is '@ice.end#2'), spaces between the parts, a quoted
// phrase ('@"ice"' is always the spoken word, never a reserved head), in block parameters, in an actor's pose track,
// in `sfx` (the scene-local form with its 0-based `scene`, and the global form '3:@top.end'), and inside draw() code
// (S.at, S.seg, S.vis, S.spring, S.keys). A string that starts with '@' under a text key (`note: '@reely'`) is text.
// The two lamps of scene 1 are the proof on screen: one is timed by '@ice#2.end', the other by '@ice.end#2' — they
// light on the same frame. The manifest is estimated (`reely narrate tests/anchor_orders.scene.js --estimate --rate 190`).
(function () {
  'use strict';
  /** A row of lamps under the block: each one lights at its own time and says how that time was written. */
  function lamps(ctx, S, list) {
    const st = S.stage,
      y = st.y + st.h - 150,
      step = st.w / list.length,
      show = S.seg('@start+0.9', '@start+1.2'); // after the cut: before it, the scene behind is still the last one
    if (show <= 0) return;
    list.forEach(([label, at], n) => {
      const x = st.x + step * (n + 0.5),
        k = S.spring(at);
      S.paint.dot(ctx, x, y, (34 + 14 * k) * show, { color: S.t >= S.at(at) ? S.pal.accent : Reel.rgba(S.ink, 0.25), seed: n });
      S.mark('figure', x - 48, y - 48, 96, 96);
      S.text(ctx, label, x, y + 96, { size: 36, maxWidth: step - 20, maxLines: 1, k: show });
    });
  }
  /** A line along the bottom of the stage, k of the way across. */
  function bar(ctx, S, k) {
    const st = S.stage;
    if (k > 0) S.paint.stroke(ctx, [[st.x + 60, st.y + st.h - 20], [st.x + 60 + (st.w - 120) * k, st.y + st.h - 20]], { color: S.pal.accent, width: 12 }); // prettier-ignore
  }
  Reel.video({
    scenes: [
      {
        bg: 'cool',
        title: 'Either *order*',
        say: 'Ice floats. Ice is lighter than water.',
        // `badgeAt` is written in the order the old parser read as the word "ice2end"
        block: { type: 'figure', slot: 'top', object: 'ice', label: 'the second “ice”', note: '@reely', badge: '#2', at: '@floats-0.3', badgeAt: '@ice#2.end' },
        draw(ctx, S) {
          lamps(ctx, S, [
            ['#2.end', '@ice#2.end'],
            ['.end#2', '@ice.end#2'],
            ['spaced', '@ice #2 .end'],
          ]);
          // a bar that grows from the end of the second "ice" to just after "lighter", and leaves before the cut
          bar(ctx, S, S.seg('@ice.end#2', '@lighter#1.end+0.2', 'ioCubic') * S.vis('@start', '@end-0.1'));
        },
      },
      {
        bg: 'day',
        title: 'Phrases *too*',
        say: 'Tiny gaps open, and tiny gaps stay.',
        actor: { pose: [['@start', 'idle'], ['@open.end', 'point'], ['@stay#1.end-0.3', 'cheer']], enter: '@tiny-0.4', x: 220, y: 1390, scale: 0.6, from: 'left' }, // prettier-ignore
        block: {
          type: 'flow',
          steps: [
            { label: 'gaps open', at: '@tiny gaps' },
            { label: 'gaps stay', at: '@tiny gaps.end#2-0.4' },
          ],
        },
      },
      {
        bg: 'night',
        title: 'And *quoted*',
        say: 'So the ice stays on top.',
        block: { type: 'counter', slot: 'top', to: 9, suffix: '%', unit: 'lighter', label: 'than water', at: '@"ice"-0.3' },
        draw(ctx, S) {
          lamps(ctx, S, [
            ['.end', '@top.end'],
            ['quoted', '@"top".end'],
          ]);
          bar(ctx, S, S.keys([['@start', 0], ['@stays', 0.5, 'outCubic'], ['@top#1.end', 1, 'outCubic']])); // key times may be anchors too
        },
      },
    ],
    sfx: [
      { scene: 0, at: '@ice#2.end', fx: 'pop' }, // `scene` counts from 0 here (the older convention) …
      { at: '3:@top.end-0.1', fx: 'chime' }, // … the global form counts scenes from 1, as `reely preview --scene 3` does
    ],
  });
})();
