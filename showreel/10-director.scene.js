//@title Why Do Onions Make You Cry?
//@bg #2a1630
//@ui #ffd166
//@style pixel
//@palette sunset
//@deliver whatsapp
//@fonts default
//@music mood=playful key=G tempo=120 arp=on sub=on
//@narration 10-director.narration.json
//
// Showreel 10 — the director piece, from nothing but a topic: `./reely concepts "Why do onions make you cry?"
// --deliver whatsapp` (seed 0) drew three competing concepts. Each was filled in and its hook (scene 1 alone, in the
// concept's style, palette and score) rendered as a proxy and judged (out/hooks10/: grid.png, `reely judge`):
//
//   1  transformation · pixel / sunset · rise-break-release — CHOSEN
//      thesis: crying over an onion is a crafting recipe — two harmless ingredients in separate slots, a knife that
//      presses "craft", and the item you make is a tear.
//      hook: 89/100, clears the bar; frame 0 is the finished picture (the crafted tear).
//   2  hidden cut · glossy / forest · crescendo — lost
//      thesis: one molecule never leaves the frame, from the cutting board into the eye; each scene is the last one moved.
//      hook: below the bar — mean change 0.45 a frame, a 19-frame still run, a layout error: a molecule on a field is
//      not a reason to stay.
//   3  the stop · origami / ocean · slow-burn — lost
//      thesis: a countdown from the first cut — thirty seconds of chemistry speeding up, then the world stops on a tear.
//      hook: 89/100, but frame 0 is an empty field (the counter enters at 0.3 s) and origami costs ~1.7× the
//      WhatsApp budget; the countdown is one fact (the 30 s peak), not the whole mechanism.
//
// Why pixel: the thesis is a crafting recipe, and crafting recipes live in pixel-art game inventories — the material
// says "slots, ingredients, +1 item" before a word is spoken. The music is overridden to playful (a chiptune game, not
// a thriller); the arc and palette are the concept's.
// The rewind moment: the cut into scene 8 (46.5 s, at the break of the tension curve) — the alarmed eye MORPHS into
// the crafted tear inside a 0.6 s cut, under a music drop-out; nobody can say when the eye stopped being an eye. It is
// set up by frame 0 (the same tear, "+1"): the ending recontextualises the hook.
// The courage items: the music is killed from the end of scene 7 to the word "tear" (≈ 45.8–50.4 s) and one glass ping
// brings it back; scene 8 is a nearly empty frame (no title: one tear and "+1" on the night), its line said quietly.
// Production record: `reely concepts` → three hook proxies judged (out/hooks10) → this file written by hand →
// `reely direct showreel/10-director.scene.js --proxy-only` (narrate, build, check, perfect, render, qa, fingerprint)
// until green → `reely render --proxy --stems` → `reely fingerprint --add`. See the hand-over for where a person stepped in.
(function () {
  'use strict';

  // two objects the library lacks: the onion (the hero) and the knife (the trigger)
  Reel.objects.define('onion', {
    about: 'an onion bulb with its layers, a sprout and roots',
    natural: { a: '#d99a4e', b: '#8a4b2a', c: '#6bbf59' },
    parts: [
      { d: 'M50 14 C56 28 86 40 86 64 C86 84 70 94 50 94 C30 94 14 84 14 64 C14 40 44 28 50 14 Z', fill: 'a' },
      { d: 'M50 18 C38 40 30 62 40 92', stroke: 'b', width: 3 },
      { d: 'M50 18 C62 40 70 62 60 92', stroke: 'b', width: 3 },
      { d: 'M50 16 C50 9 47 5 43 2', stroke: 'c', width: 4 },
      { d: 'M42 94 L37 99 M50 94 L50 100 M58 94 L63 99', stroke: 'b', width: 3 },
    ],
  });
  Reel.objects.define('knife', {
    about: 'a kitchen knife, blade to the left',
    natural: { a: '#7a4a24', b: '#dbe4ee' },
    parts: [
      { d: 'M4 54 C20 44 44 40 66 40 L66 60 C40 60 20 60 4 54 Z', fill: 'b' },
      { d: 'M66 42 L94 42 C98 42 98 58 94 58 L66 58 Z', fill: 'a' },
      { d: 'M74 50 L76 50 M84 50 L86 50', stroke: 'b', width: 3 },
    ],
  });
  Reel.objects.define('enzyme', {
    about: 'an enzyme: a round protein with a notch where its ingredient fits',
    natural: { a: '#34d399' },
    parts: [{ d: 'M50 50 L90 34 A42 42 0 1 0 90 66 Z', fill: 'a' }, { dot: [44, 30, 5], fill: 'ink' }],
  });

  Reel.video({
    tension: [['1:0', 0.45], ['2:0.5', 0.3], ['5:0', 0.45], ['6:@end', 0.6], ['7:@eyes', 1], ['7:@end', 0.85], ['8:0.6', 0.2], ['9:0.5', 0.45], ['@end', 0.5]],
    foley: { density: 0.6, palette: 'digital', gain: 1 },
    voicescore: { follow: true },
    sound: { cues: [{ at: '8:@tear', fx: 'glassPing', gain: 0.9 }] },
    mix: {
      mute: [['7:@end-0.4', '8:@tear', 'music']],
      // the score sits low under the set-up, climbs into the chemistry and the alarm, drops out for the tear,
      // comes back quiet for the tips and opens for the last line
      lanes: {
        music: [['1:0', 0], ['2:0', -12, 'ioSine'], ['4:0', -8], ['5:0', -2, 'ioSine'], ['7:0', 8, 'ioSine'], ['8:@tear', -12], ['9:0', -10], ['10:0', -4, 'ioSine'], ['@end', 0]],
        // the tear's line is said quietly: a loud fact stated softly
        voice: [['1:@end-0.5', 0], ['2:0.4', -5, 'ioSine'], ['3:0', -5], ['3:0.5', 0, 'ioSine'], ['7:0', 0], ['7:@eyes', 2, 'ioSine'], ['8:0', 2], ['8:0.4', -9, 'ioSine'], ['9:0', -9], ['9:0.4', 0, 'ioSine']],
      },
    },
    scenes: [
      {
        bg: 'warm',
        title: { text: 'Onion + knife = *tears*', at: 0 },
        transition: { intro: false },
        camera: { move: 'settle' },
        say: 'Cutting an onion is a crafting recipe, and the item you craft is a tear.',
        block: { type: 'figure', object: 'drop', label: 'crafted: one tear', badge: '+1', badgeAt: '@tear', at: 0 },
      },
      {
        bg: 'soft',
        title: 'Inside: *layers*',
        say: 'An onion is a stack of fleshy layers, each one packed with living cells.',
        block: {
          type: 'cutaway',
          shape: 'rings',
          box: { x: 120, y: 560, w: 840, h: 700 },
          layers: [
            { label: 'dry skin', at: '@onion' },
            { label: 'fleshy layers', size: 1.6, at: '@fleshy' },
            { label: 'young core', at: '@living' },
          ],
        },
      },
      {
        bg: 'cool',
        title: 'Two ingredients, *two rooms*',
        say: 'Every cell holds two ingredients, a sulfur compound and an enzyme, kept apart by a thin wall.',
        block: {
          type: 'comparison',
          vs: 'wall',
          box: { x: 120, y: 720, w: 840, h: 600 },
          left: { object: 'molecule', label: 'sulfur', note: 'slot one', at: '@sulfur-0.3' },
          right: { object: 'enzyme', label: 'enzyme', note: 'slot two', at: '@enzyme-0.3' },
        },
      },
      {
        bg: 'warm',
        title: 'The knife presses *craft*',
        say: 'Then the knife arrives, tears thousands of walls open, and the ingredients finally touch.',
        block: {
          type: 'zoom',
          box: { x: 240, y: 540, w: 720, h: 760 },
          object: 'onion',
          target: [0.5, 0.6],
          sourceLabel: 'one cut',
          detail: { object: 'molecule', count: 7, arrange: 'scatter', drift: true },
          label: 'walls torn open',
          land: '@knife-0.3',
          zoomAt: '@tears',
        },
      },
      {
        bg: 'vivid',
        title: 'The recipe *runs itself*',
        say: 'The enzyme turns the sulfur into an acid, and a second enzyme folds it into a stinging gas.',
        block: {
          type: 'flow',
          box: { x: 220, y: 600, w: 700, h: 620 },
          steps: [
            { label: 'sulfur + enzyme', at: '@enzyme-0.3' },
            { label: 'sulfenic acid', at: '@acid-0.3' },
            { label: 'stinging gas', object: 'cloud', at: '@gas-0.3' },
          ],
        },
      },
      {
        bg: 'soft',
        title: 'Peak: *thirty seconds*',
        say: 'The gas keeps building, and peaks about thirty seconds after the cut.',
        block: {
          type: 'graph',
          kind: 'line',
          box: { x: 160, y: 640, w: 760, h: 600 },
          values: 'none',
          axis: 'seconds after the cut →',
          data: [
            { label: '0', value: 0 },
            { label: '10', value: 5 },
            { label: '20', value: 8.5 },
            { label: '30', value: 10, at: '@thirty' },
            { label: '60', value: 7 },
            { label: '90', value: 4 },
          ],
          highlight: 3,
          at: '@building-0.3',
        },
      },
      {
        bg: 'night',
        title: 'Your eye sounds the *alarm*',
        camera: { move: 'push-in', amount: 0.08, origin: 'figure', shake: [['@alarm', 0.5, 0.5]] },
        say: 'It floats up from the board into your eyes, where tiny nerves sound the alarm.',
        block: { type: 'figure', pulse: { amount: 0.07, sub: 'beat' }, object: 'eye', size: 340, label: 'nerves: attack!', badge: '!', badgeAt: '@alarm', land: '@eyes-0.3' },
      },
      {
        bg: 'night',
        title: '', // a nearly empty frame: one tear on the night
        transition: { type: 'morph', from: 'eye', to: 'drop', duration: 0.6 },
        camera: { move: 'static' },
        say: 'So your eye does the only thing it can. It crafts a tear.',
        block: { type: 'counter', object: 'drop', from: 1, to: 1, prefix: '+', box: { x: 260, y: 600, w: 560, h: 620 }, at: 0 },
      },
      {
        bg: 'cool',
        title: 'Fewer tears: *cheat codes*',
        say: 'Fewer tears? Chill the onion to slow the reaction, and use a sharp knife that tears fewer cells.',
        block: {
          type: 'comparison',
          vs: '+',
          box: { x: 160, y: 580, w: 760, h: 520 },
          left: { object: 'snowflake', label: 'chill it', note: 'a slower reaction', at: '@chill-0.3' },
          right: { object: 'knife', label: 'sharp knife', note: 'fewer cells torn', at: '@sharp-0.3' },
        },
      },
      {
        bg: 'day',
        title: 'Recipe *complete*',
        say: 'Two harmless ingredients, one knife, one tear. You pressed craft.',
        block: {
          type: 'timeline',
          direction: 'right',
          events: [
            { when: 'mix', label: 'two slots', object: 'enzyme', at: '@two-0.2' },
            { when: 'cut', label: 'the knife', object: 'knife', at: '@knife-0.3' },
            { when: '+1', label: 'a tear', object: 'drop', at: '@tear-0.3' },
          ],
        },
      },
    ],
  });
})();
