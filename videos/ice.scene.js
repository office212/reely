//@title Why Does Ice Float?
//@bg #0d1b2a
//@ui #ffffff
//@style flat
//@palette arctic
//@fonts default
//@music mood=wonder key=D tempo=96 arp=on sub=on
//@narration ice.narration.json
//
// Built with blocks only (see the block catalog in CLAUDE.md): no hand-written canvas code.
// Every scene lasts as long as its sentence (ice.narration.json) and every event is anchored to a spoken word.
(function () {
  'use strict';
  Reel.video({
    scenes: [
      {
        bg: 'day',
        title: 'Why does ice *float?*',
        say: 'Ice is just solid water. So why does it float on top of the water it came from?',
        actor: { pose: [[0, 'idle'], ['@why', 'think']], x: 220, y: 1390, scale: 0.6, from: 'left' },
        block: { type: 'figure', object: 'ice', label: 'solid water', badge: '?', badgeAt: '@why', at: '@ice' },
      },
      {
        bg: 'soft',
        title: 'Most solids *sink.*',
        say: 'Almost every other solid sinks in its own liquid. Ice does the opposite.',
        block: {
          type: 'comparison',
          left: { object: 'arrow', rot: Math.PI / 2, colors: { accent: 4 }, label: 'most solids', note: 'sink', at: '@sinks-0.6' },
          right: { object: 'arrow', rot: -Math.PI / 2, label: 'ice', note: 'floats', at: '@ice' },
          highlight: 'right',
          highlightAt: '@opposite',
        },
      },
      {
        bg: 'cool',
        title: 'Water is *tiny molecules.*',
        say: 'Zoom in on a single drop. Water is made of tiny molecules that never stop moving.',
        block: { type: 'zoom', object: 'drop', target: [0.5, 0.62], detail: { object: 'molecule', count: 7, arrange: 'scatter', drift: true }, label: 'water molecules', at: 0.8, zoomAt: '@zoom+0.3' },
      },
      {
        bg: 'day',
        title: 'Colder means *closer.*',
        say: 'As water cools, the molecules slow down, and they pack closer together. So cold water is heavier.',
        block: {
          type: 'flow',
          steps: [
            { label: 'Water cools', object: 'thermometer', at: '@cools-0.4' },
            { label: 'Molecules slow down', at: '@slow' },
            { label: 'They pack *closer*', at: '@pack' },
            { label: 'Cold water is heavier', object: 'drop', at: '@heavier-0.4' },
          ],
        },
      },
      {
        bg: 'cool',
        title: 'Heaviest at *four degrees.*',
        say: 'Water is at its heaviest at four degrees Celsius. Colder than that, it gets lighter again.',
        block: {
          type: 'graph',
          kind: 'line',
          data: [
            { label: '20°', value: 0.9982 },
            { label: '10°', value: 0.9997 },
            { label: '4°', value: 1.0, at: '@four' },
            { label: '2°', value: 0.9999, at: '@colder' },
            { label: '0°', value: 0.9998, at: '@lighter' },
          ],
          decimals: 3,
          highlight: 2,
          values: 'none',
          axis: 'density of water, g/cm³',
          at: '@heaviest-0.8',
        },
      },
      {
        bg: 'night',
        title: 'Then it locks into *rings.*',
        say: 'Then, at zero, something strange happens. The molecules lock into open rings of six.',
        block: { type: 'zoom', object: 'snowflake', detail: { object: 'hexagon', count: 1 }, label: 'open rings of six', at: '@zero', zoomAt: '@lock' },
      },
      {
        bg: 'vivid',
        title: 'Rings need *more room.*',
        say: 'Those rings take up more room. So ice is about nine percent lighter than water.',
        block: { type: 'counter', to: 9, suffix: '%', unit: 'lighter', label: 'ice, compared with liquid water', object: 'ice', at: '@nine-0.5', dur: 1.2 },
      },
      {
        bg: 'cool',
        title: 'Lakes freeze *from the top.*',
        say: 'That is why a lake freezes from the top down. The ice floats, and the heaviest water sinks.',
        block: {
          type: 'cutaway',
          layers: [
            { label: 'ice', note: '0 °C', color: 'white', size: 0.7, at: '@top' },
            { label: 'cold water', note: '1–3 °C', color: 1, object: 'fish', size: 1.3, at: '@floats' },
            { label: 'heaviest water', note: '4 °C', color: 4, size: 1, at: '@heaviest' },
          ],
        },
      },
      {
        bg: 'soft',
        title: 'A lid that *protects.*',
        say: 'The ice becomes a lid. Under it, fish and plants survive the whole winter.',
        block: {
          type: 'timeline',
          events: [
            { when: 'autumn', label: 'the lake cools', object: 'leaf', at: 0.9 },
            { when: 'winter', label: 'an ice lid forms', object: 'snowflake', at: '@lid' },
            { when: 'spring', label: 'life swims on', object: 'fish', at: '@survive' },
          ],
        },
      },
      {
        bg: 'night',
        title: 'Floating ice keeps us *alive.*',
        say: 'If ice sank, every lake would freeze solid from the bottom up. Because it floats, the world stays alive.',
        actor: { pose: [[0, 'idle'], ['@floats', 'cheer']], x: 540, y: 1390, scale: 0.6 },
        block: { type: 'figure', object: 'globe', label: 'thanks, ice', at: '@world-0.3' },
      },
    ],
  });
})();
