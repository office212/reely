//@title Foley From The Picture
//@bg #f1e9dc
//@ui #2a2340
//@style flat
//@fonts default
//@music mood=calm key=C tempo=90 arp=off sub=off
//@durations 3, 3.5, 3, 2.5
//
// expect: ok
//
// Automatic foley (modules/foley.js): the sound effects are listened off the picture, and placed where it happens.
//   scene 1  a flow block: three steps — each arrow a swish, each node and label a tap of the paper palette
//   scene 2  a whip from the right (a swish that travels across the stereo field with it) and a counter (its digits tick)
//   scene 3  a bar graph: each bar a knock, pitched up bar by bar
//   scene 4  at 1.2 s the world changes to pixel (a swish through the mask; foley's material turns digital with it)
//   moon     a track that crosses the frame left to right over scenes 2–3: its sound pans with it, continuously
// The video's own sfx (a pop at 1:1.0, as the second step's node lands) is kept, foley adds no second sound there, and
// the pop is panned where that node is (left of centre).
(function () {
  'use strict';
  Reel.video({
    foley: { density: 0.8, palette: 'paper' },
    sfx: [{ at: '1:1.0', fx: 'pop', gain: 0.4 }], // on the second step's node: foley adds nothing there, and the pop takes its pan
    scenes: [
      {
        bg: 'day',
        title: { text: 'Three *steps*', at: 0 },
        block: { type: 'flow', at: 0.4, stagger: 0.6, steps: [{ label: 'listen' }, { label: 'place' }, { label: 'pan' }] },
      },
      {
        bg: 'cool',
        title: 'A *whip*',
        camera: { move: 'whip', from: 0.3, dir: 'right' },
        block: { type: 'counter', to: 24, unit: 'frames', label: 'per second', at: 1.2, dur: 1.4 },
      },
      {
        bg: 'warm',
        title: 'Bars that *knock*',
        block: { type: 'graph', at: 0.3, stagger: 0.45, data: [{ label: 'a', value: 1 }, { label: 'b', value: 2 }, { label: 'c', value: 3 }] },
      },
      { bg: 'night', title: 'A new *world*', block: { type: 'figure', object: 'star', label: 'pixels', at: 0 } },
    ],
    worlds: [{ from: '4:1.2', style: 'pixel', via: { type: 'pixelate', duration: 1 } }],
    tracks: [
      {
        id: 'moon',
        object: 'moon',
        size: 120,
        from: '2:0.2',
        to: '3:2.6',
        keys: { x: [['2:0.2', 160], ['3:2.6', 860, 'linear']], y: 1420 },
      },
    ],
  });
})();
