//@title Every Mood
//@bg #10131f
//@ui #ffffff
//@style flat
//@fonts default
//@music mood=calm key=C tempo=90 arp=on sub=on
//@durations 3, 3, 3, 3, 3, 3
//
// expect: ok
//
// The reference scene of `reely style contrast` (tools/palettecheck.py): one scene per mood — day, warm, cool, night,
// soft, vivid — each with a title, a block with its labels and (twice) the style's character, everything there from the
// scene's first frame. It is drawn in every 2D style and every palette of palettes.json, and every title and label must
// reach 4.5 : 1 against the pixels behind it.
(function () {
  'use strict';
  Reel.video({
    captions: false,
    scenes: [
      { bg: 'day', title: { text: 'A clear *day*', at: 0 }, transition: { intro: false },
        actor: { pose: 'point', x: 230, y: 1390, scale: 0.6, enter: 0 },
        block: { type: 'figure', object: 'tree', label: 'an oak in autumn', note: 'in daylight', badge: '?', at: 0 } },
      { bg: 'warm', title: { text: 'A *warm* evening', at: 0 },
        block: { type: 'flow', at: 0, steps: [{ label: 'Light fades', object: 'sun' }, { label: 'Cells seal the stem', object: 'leaf' }, { label: 'The leaf drops', object: 'drop' }] } },
      { bg: 'cool', title: { text: 'The *cool* air', at: 0 },
        block: { type: 'graph', at: 0, data: [{ label: 'June', value: 16 }, { label: 'Aug', value: 14 }, { label: 'Oct', value: 11 }, { label: 'Dec', value: 8 }], unit: ' h', highlight: 3, axis: 'hours of daylight' } },
      { bg: 'night', title: { text: 'Deep in the *night*', at: 0 },
        actor: { pose: 'think', x: 230, y: 1390, scale: 0.6, enter: 0 },
        block: { type: 'comparison', enter: 'none', left: { object: 'sun', label: 'summer', note: 'makes sugar' }, right: { object: 'snowflake', label: 'winter', note: 'costs water' }, highlight: 'right' } },
      { bg: 'soft', title: { text: 'A *soft* morning', at: 0 },
        block: { type: 'timeline', at: 0, events: [{ when: 'sunrise', label: 'red sky' }, { when: 'noon', label: 'blue sky' }, { when: 'sunset', label: 'red again' }] } },
      { bg: 'vivid', title: { text: 'A *vivid* noon', at: 0 },
        block: { type: 'counter', to: 38, suffix: '×', unit: 'more air', label: 'at sunset than at noon', object: 'sun', at: 0 } },
    ],
  });
})();
