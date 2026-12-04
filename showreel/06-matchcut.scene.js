//@title Match Cut
//@bg #07060f
//@ui #ffd25a
//@style neon
//@texture static
//@deliver shorts
//@fonts default
//@music mood=wonder key=D tempo=96 arp=on sub=on
//@narration 06-matchcut.narration.json
//
// Showreel 06 — the match-cut chain.
// Thesis: a light switched on is sunlight that has only ever changed shape — so the picture never cuts, it only changes
// shape: one glowing tube of light is a sun, a leaf, a tree, a flame, a bolt, a bulb and the sun again.
// Neon because the thesis is about light, and neon's material IS light: a figure drawn in glowing tubes can bend into
// the next figure without ever going out.
// Every cut is a morph, timed so the new shape is finished as the word that names it is said (lead = the morph's length).
// The hero falls down the frame (sun → leaf → wood → fire) and climbs back up (current → bulb → sun): the path is the
// energy's. Rewind moment: the last morph, bulb → sun (the hidden cut, ≈ 21 s): a viewer sees the bulb become the sun
// it already was.
(function () {
  'use strict';
  const X = 540, Y = 860, E = 600; // one place, one size: the light never moves, it only changes shape
  const hero = object => ({ type: 'figure', object, at: 0, box: { x: X - E / 2, y: Y - E / 2, w: E, h: E }, size: E * 0.8 });
  const morph = (from, to, d) => ({ type: 'morph', from, to, duration: d || 1 });
  Reel.video({
    camera: { move: 'push-in', amount: 0.14, origin: [X, Y] },
    scenes: [
      {
        bg: 'day',
        title: { text: 'Where does *light* come from?', at: 0 },
        say: 'Every light you have ever switched on started up here.',
        transition: { intro: false },
        lead: 0.3,
        tail: 0.2,
        block: hero('sun'),
      },
      {
        bg: 'cool',
        title: '',
        say: 'A leaf caught it,',
        transition: morph('sun', 'leaf'),
        lead: 1,
        tail: 0.15,
        block: hero('leaf'),
      },
      {
        bg: 'cool',
        title: '',
        say: 'a tree kept it as wood,',
        transition: morph('leaf', 'tree'),
        lead: 1,
        tail: 0.15,
        block: hero('tree'),
      },
      {
        bg: 'warm',
        title: '',
        say: 'and fire set it free.',
        transition: morph('tree', 'flame'),
        lead: 1,
        tail: 0.2,
        block: hero('flame'),
      },
      {
        bg: 'vivid',
        title: '',
        say: 'A turbine spun it into current,',
        transition: morph('flame', 'bolt', 0.9),
        lead: 0.9,
        tail: 0.15,
        block: hero('bolt'),
      },
      {
        bg: 'night',
        title: '',
        say: 'and a bulb gave it back to you.',
        transition: morph('bolt', 'bulb'),
        lead: 1,
        tail: 0.3,
        block: hero('bulb'),
      },
      {
        bg: 'day',
        title: { text: 'It never *left.*', at: 0 },
        say: 'It was sunlight, the whole time.',
        transition: morph('bulb', 'sun', 1.4),
        lead: 1.4,
        tail: 1.2,
        block: hero('sun'),
      },
    ],
  });
})();
