//@title Why Is the Sky Blue?
//@bg #10131f
//@ui #ffffff
//@style flat
//@fonts default
//@music mood=playful key=G tempo=120 arp=on sub=on
//@narration sky.narration.json
//
// A style-agnostic scene file built with blocks only (block catalog: CLAUDE.md) — no hand-written canvas code.
// It renders in every style:   python build.py videos/sky.scene.js --style neon --name sky-neon
// Timing comes from sky.narration.json (`reely narrate videos/sky.scene.js --estimate`: word timings, no audio),
// and every event is anchored to a spoken word. It declares no `sfx`, so the director's auto sound design scores it.
(function () {
  'use strict';
  const RED = '#ef4444',
    BLUE = '#3b82f6'; // the physics is about these two colours, so they stay literal in every palette
  Reel.video({
    scenes: [
      {
        bg: 'day',
        title: 'Why is the sky *blue?*',
        say: 'Look up on a clear day. Have you ever wondered why the sky is blue?',
        actor: { pose: [[0, 'idle'], ['@why', 'think'], ['@blue', 'wow']], x: 230, y: 1390, scale: 0.6, from: 'left' },
        block: { type: 'figure', object: 'sun', badge: '?', badgeAt: '@why', at: 0.6 },
      },
      {
        bg: 'day',
        title: 'Sunlight looks *white.*',
        say: 'It all starts with sunlight, which looks plain white to our eyes.',
        actor: { pose: [[0, 'idle'], ['@white', 'point']], x: 230, y: 1390, scale: 0.6 },
        block: { type: 'figure', object: 'sun', label: 'sunlight', note: 'looks white', at: '@sunlight-0.4' },
      },
      {
        bg: 'soft',
        title: 'But it hides *every colour.*',
        say: 'But pass it through a prism, and white light turns out to be every colour at once.',
        block: {
          type: 'flow',
          direction: 'right',
          numbered: false,
          steps: [
            { object: 'sun', label: 'white light', at: 0.8 },
            { object: 'prism', label: 'a prism', at: '@prism-0.3' },
            { object: 'spectrum', label: 'every colour', at: '@every' },
          ],
        },
      },
      {
        bg: 'cool',
        title: 'Light travels in *waves.*',
        say: 'Each colour travels as a wave of its own size. Red waves are long. Blue waves are short.',
        block: {
          type: 'comparison',
          vs: '',
          left: { object: 'wave', params: { cycles: 2.5 }, colors: { a: RED }, label: 'red', note: 'long waves', at: '@red-0.3' },
          right: { object: 'wave', params: { cycles: 7 }, colors: { a: BLUE }, label: 'blue', note: 'short waves', at: '@blue-0.3' },
        },
      },
      {
        bg: 'day',
        title: 'The air is full of *tiny molecules.*',
        say: 'The air looks empty, but it is crowded with tiny molecules.',
        block: { type: 'zoom', object: 'cloud', target: [0.55, 0.55], detail: { object: 'molecule', count: 8, arrange: 'scatter', drift: true }, label: 'air molecules', at: 0.8, zoomAt: '@crowded-0.3' },
      },
      {
        bg: 'day',
        title: 'Blue waves *bounce* off them.',
        say: 'Short blue waves bounce off those molecules in every direction, about five times more than red.',
        block: {
          type: 'graph',
          title: 'how much each colour scatters',
          unit: '×',
          data: [
            { label: 'red', value: 1, color: RED },
            { label: 'orange', value: 1.6, color: '#f97316' },
            { label: 'yellow', value: 2.1, color: '#fbbf24' },
            { label: 'green', value: 3, color: '#22c55e' },
            { label: 'blue', value: 4.9, color: BLUE, at: '@five' },
          ],
          at: '@bounce',
          stagger: 0.3,
        },
      },
      {
        bg: 'vivid',
        title: 'So why are sunsets *red?*',
        say: 'But if blue always wins, then why do sunsets turn red?',
        actor: { pose: [[0, 'think'], ['@red', 'point']], x: 230, y: 1390, scale: 0.6 },
        block: { type: 'figure', object: 'sun', colors: { a: RED }, label: 'sunset', badge: '?', badgeAt: '@why', at: '@sunsets-0.5' },
      },
      {
        bg: 'warm',
        title: 'At dusk, light crosses *more air.*',
        say: 'At dusk the sun is low, and its light crosses almost forty times more air to reach you.',
        block: { type: 'counter', to: 38, suffix: '×', unit: 'more air', label: 'at sunset than at noon', object: 'sun', at: '@forty-0.6', dur: 1.4 },
      },
      {
        bg: 'warm',
        title: 'The blue is *scattered away.*',
        say: 'Along that long path the blue is scattered away. Only the red and the orange get through.',
        block: {
          type: 'flow',
          steps: [
            { label: 'Sunlight enters the air', object: 'sun', at: 0.8 },
            { label: 'Blue is *scattered away*', color: BLUE, at: '@blue' },
            { label: 'Red *reaches you*', color: RED, at: '@red' },
          ],
        },
      },
      {
        bg: 'night',
        title: 'Every sky is light, *sorted by air.*',
        say: 'Every sky you see is sunlight, sorted by air. So look up. That is physics.',
        actor: { pose: [[0, 'idle'], ['@look', 'wave']], x: 540, y: 1390, scale: 0.6 },
        block: {
          type: 'timeline',
          direction: 'right',
          events: [
            { when: 'sunrise', label: 'red', object: 'sun', colors: { a: RED }, at: 0.8 },
            { when: 'noon', label: 'blue', object: 'sun', at: '@sunlight' },
            { when: 'sunset', label: 'red again', object: 'sun', colors: { a: RED }, at: '@sorted' },
            { when: 'night', label: 'stars', object: 'moon', at: '@look' },
          ],
        },
      },
    ],
  });
})();
