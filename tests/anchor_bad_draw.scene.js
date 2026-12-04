//@title Anchor Errors In Code
//@bg #0d1b2a
//@ui #ffffff
//@style flat
//@fonts default
//@music mood=calm key=D tempo=96 arp=on sub=on
//@narration anchor_orders.narration.json
//
// expect: build-error scene 1, in draw(): S.seg('@lightr') — the word anchor "@lightr" matches nothing in its narration "Ice floats. Ice is lighter than water." — closest: '@lighter'
// expect: build-error scene 1, in draw(): S.spring('@water+0.2.end') — cannot read the anchor "@water+0.2.end" — the offset +0.2 must come last — did you mean '@water.end+0.2'?
// expect: build-error scene 2, in setup(): S.at('@open.e') — cannot read the anchor "@open.e" — '.e' is not a modifier (there are '.end' and '.start') — did you mean '@open.end'?
// expect: build-error scene 3 block 1 (figure), in draw(): S.keys('@topp') — the word anchor "@topp" matches nothing in its narration "So the ice stays on top." — closest: '@top'
//
// Bug 5 — an anchor that only code reads. Before, the build knew nothing of it: the anchor was first evaluated when
// its frame was drawn. Now the source of every draw() / setup() (and a block's own draw) is read at build time and the
// anchor literals handed to S.at / S.seg / S.vis / S.spring / S.keys are resolved — reported as "in draw()".
// The anchors that are right (and the '@handle' that is text) must not be reported. Shares anchor_orders' narration.
(function () {
  'use strict';
  Reel.video({
    scenes: [
      {
        bg: 'cool',
        title: 'In *draw()*',
        say: 'Ice floats. Ice is lighter than water.',
        draw(ctx, S) {
          const k = S.seg('@ice.end#2', '@lightr', 'ioCubic'); // a typo: the scene says "lighter"
          S.paint.dot(ctx, 540, 900, 80 * k + 40 * S.spring('@water+0.2.end'), { color: S.pal.accent }); // the offset is not last
          S.text(ctx, '@handle', 540, 1100, { size: 48, k: S.vis('@floats', '@end') }); // text, and two good anchors
        },
      },
      {
        bg: 'day',
        title: 'In *setup()*',
        say: 'Tiny gaps open, and tiny gaps stay.',
        setup(S) {
          return { open: S.at('@open.e') }; // '.e' for '.end'
        },
        draw(ctx, S, st) {
          S.paint.dot(ctx, 540, 900, 60, { color: S.t > st.open ? S.pal.accent : S.ink });
        },
      },
      {
        bg: 'night',
        title: 'In a *block*',
        say: 'So the ice stays on top.',
        block: {
          type: 'figure',
          label: 'a custom picture',
          at: '@ice',
          draw(ctx, S, box) {
            const r = S.keys([['@start', 20], ['@topp', 120, 'outCubic']]); // a typo inside a keyframe list
            S.paint.dot(ctx, box.x + box.w / 2, box.y + box.h / 2, r, { color: S.pal.accent });
          },
        },
      },
    ],
  });
})();
