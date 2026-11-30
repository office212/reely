//@title How Do Penguins Survive the Cold?
//@bg #05070c
//@ui #ffffff
//@style realistic
//@fonts default
//@music mood=wonder key=D tempo=72 arp=on sub=on
//@narration penguin.narration.json
//
// The example video of the realistic render mode. Every scene is a shot (a subject on a set, a light, a lens)
// and, where a diagram helps, a block on top. Timings are word anchors; nothing is tuned to a stopwatch.
(function () {
  'use strict';
  const huddle = [[0, 0], [-0.62, -0.5], [0.66, -0.45], [-1.2, 0.1], [1.25, 0.05], [0.05, -1.05], [-0.7, -1.5], [0.8, -1.45]].map(([x, z], i) => ({ object: 'penguin', at: [x, z], turn: [10, 40, -30, 60, -55, 5, 30, -20][i], scale: 0.92 + (i % 3) * 0.05 }));
  Reel.video({
    scenes: [
      {
        bg: 'cool',
        title: 'How do penguins *survive?*',
        say: 'This is an emperor penguin. It lives in the coldest place on Earth, and it never freezes. How?',
        shot: { subject: 'penguin', set: 'snow', light: 'dawn', particles: 'snow', camera: { move: 'push-in', size: ['full', 'medium'] }, focus: [['@start', 'background'], ['@penguin', 'subject']] },
      },
      {
        bg: 'night',
        title: 'The coldest *winter*',
        say: 'Antarctica in winter drops to minus sixty degrees, with winds faster than a car on the highway.',
        shot: 'snow, night, snow falling, mist, drift',
        block: { type: 'counter', from: 0, to: -60, suffix: '°C', label: 'in the Antarctic winter', object: 'thermometer', at: '@minus-0.4' },
      },
      {
        bg: 'day',
        title: 'A coat of *feathers*',
        say: 'First, the coat. A penguin wears more feathers than almost any other bird, packed tight like roof tiles.',
        shot: { subject: 'penguin', set: 'snow', light: 'day', camera: { move: 'drift', size: 'close', lens: 100 }, focus: [['@start', 'foreground'], ['@feathers', 'subject']] },
      },
      {
        bg: 'cool',
        title: 'Three *layers*',
        say: 'Under the feathers sits a thick layer of fat, and between them a blanket of trapped air.',
        shot: 'ice, overcast, mist, drift',
        block: { type: 'cutaway', layers: [{ label: 'feathers', note: 'like roof tiles', color: 'white', at: '@feathers' }, { label: 'trapped air', note: 'the blanket', color: 1, at: '@trapped' }, { label: 'fat', note: 'the store', color: 0, size: 1.4, at: '@fat' }] },
      },
      {
        bg: 'cool',
        title: 'Warm blood, *cold feet*',
        say: 'Second, the feet. Cold blood coming back from the toes is warmed by the blood going down, so little heat is lost.',
        shot: 'ice, overcast, bokeh, drift',
        block: { type: 'flow', steps: [{ label: 'Warm blood flows down', object: 'drop', colors: { a: 0 }, at: '@going' }, { label: 'It warms the cold blood coming up', object: 'thermometer', at: '@warmed' }, { label: 'Little heat is lost', object: 'check', at: '@little' }] },
      },
      {
        bg: 'night',
        title: 'Alone is *not enough*',
        say: 'But one penguin alone still would not make it through the night.',
        shot: { subject: 'penguin', set: 'snow', light: 'night', particles: ['snow', 'mist'], camera: { move: 'pull-out', size: ['medium', 'wide'] } },
      },
      {
        bg: 'warm',
        title: 'The *huddle*',
        say: 'So thousands of them press together into a huddle, and the whole crowd shares its warmth.',
        shot: { subject: huddle, set: 'snow', light: 'golden', particles: 'snow', camera: { move: 'rise', size: 'medium', lens: 50 } },
      },
      {
        bg: 'warm',
        title: 'Warm *inside*',
        say: 'Inside the huddle it can reach thirty-seven degrees, warmer than a summer day.',
        shot: { subject: huddle, set: 'snow', light: 'night', particles: 'snow', camera: { move: 'static', size: 'wide', lens: 35 }, focus: 'foreground' },
        block: { type: 'comparison', left: { value: '−60°', big: true, label: 'outside', note: 'the wind' }, right: { value: '+37°', big: true, label: 'inside', note: 'the huddle', at: '@thirty-seven' }, highlight: 'right' },
      },
      {
        bg: 'cool',
        title: 'They take *turns*',
        say: 'And they take turns. Every bird slowly moves from the icy edge to the warm middle, and back again.',
        shot: { subject: huddle, set: 'snow', light: 'dawn', particles: 'snow', camera: { move: 'orbit', size: 'medium', lens: 50, height: 'high' } },
      },
      {
        bg: 'cool',
        title: 'Together, they *all do*',
        say: 'No single penguin beats the cold. Together, they all do.',
        shot: { subject: 'penguin', set: 'snow', light: 'dawn', particles: 'snow', look: 'teal-orange', camera: { move: 'push-in', size: ['medium', 'close'] } },
      },
    ],
  });
})();
