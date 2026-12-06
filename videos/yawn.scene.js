//@title Why do we yawn?
//@bg #0b0d1f
//@ui #ffffff
//@style flat
//@music mood=tense key=C tempo=96 arp=on sub=on
//@fonts default
//@deliver whatsapp
//@texture static
//@narration yawn.narration.json
//
// thesis   Your head runs hot like a neon sign, and a yawn is the moment it stops, goes quiet and comes back cold.
// style    flat, because the thesis needs a temperature you read as pure colour: flat fills with no texture to fight
//          them, so the colour script can heat the whole picture and then flip it cold in one step (the moods warm →
//          vivid → cool). Neon was the first choice: its rolling grid alone costs ≈ 39 MB, 2.4× the WhatsApp budget;
//          flat projects ≈ 14 MB.
// rewind   the stop, at the break of the tension curve (7:@brain.end): the picture holds and every sound is cut for
//          0.6 s, then one glass note releases it and the whole frame is suddenly cold. Set up by the rising heat bed
//          and the warming grade from scene 4 on.
// courage  kill the music entirely when the world freezes (the same 0.6 s), then let one sound bring it back.
// facts    Provine, Tate & Geldmacher 1987 (100 % O2 and CO2 do not change yawning) · the brain ≈ 2 % of body mass,
//          ≈ 20 % of resting energy · Gallup & Gallup 2007 (a cold pack on the forehead cuts contagious yawning, a warm
//          or room-temperature one does not) · Gallup et al. 2016 (19 species: longer yawns with bigger brains and more
//          cortical neurons; humans the longest, ≈ 6.4 s) · Provine (reading about yawning triggers it) · Norscia &
//          Palagi 2011 (contagion strongest between kin, then friends).
(function () {
  'use strict';
  const STOP = '7:@brain.end';
  Reel.video({
    rewind: { at: STOP, what: 'the stop: the world holds, every sound cut, then the cold' },
    tension: [['1:0', 0.3], ['4:0', 0.45], ['6:0', 0.75], [STOP, 1], ['8:0.6', 0.3, 'outCubic'], ['11:@end', 0.2]],
    colorscript: [
      ['1:0', { temp: 0 }],
      ['4:0', { temp: 0.15 }],
      ['6:0', { temp: 0.45, sat: 1.15 }],
      [STOP, { temp: 0.6, sat: 1.2 }],
      ['7:@brain.end+0.6', { temp: 0.6, sat: 1.2 }],
      ['7:@brain.end+0.75', { temp: -0.55, sat: 0.95 }, 'outCubic'],
      ['11:@end', { temp: -0.25 }],
    ],
    time: [[STOP, STOP], ['7:@brain.end+0.6', STOP], ['8:0.8', '8:0.8', 'outCubic']],
    sound: {
      beds: [{ id: 'heat', synth: { type: 'shepard', partials: 10, direction: 'up', base: 20 }, gain: 0.3, from: '4:0', to: STOP }],
      cues: [{ at: '7:@brain.end+0.6', fx: 'glassPing' }],
    },
    mix: {
      mute: [[STOP, '7:@brain.end+0.6', 'all']],
      // the mix follows the heat: quieter while the old answer is told and after the cold release (master); the music
      // low under the old answer, climbing to the stop, cold and low after it
      lanes: { master: [['1:0', 0], ['2:0.5', -2], ['3:@end', -3], ['5:0', -1], ['6:0', 0], ['8:0.8', -4, 'outCubic'], ['10:0', -2], ['11:@end', 0]],
              music: [['1:0', -4], ['3:@end', -10], ['5:0', -4, 'inQuad'], ['6:0', 0], [STOP, 4, 'inQuad'], ['8:0.8', -10], ['10:0', -6, 'ioSine'], ['11:@end', -3]] },
    },
    scenes: [
      {
        bg: 'night',
        title: { text: 'You are about to *yawn*', at: 0 },
        transition: { intro: false },
        say: 'In the next minute, you will probably yawn. Here is why.',
        block: { type: 'counter', from: 60, to: 0, dur: 3.2, unit: 'seconds', label: 'until your next yawn', enter: 'none', at: '@minute' },
      },
      {
        bg: 'day',
        title: 'The old answer: *oxygen*',
        say: 'For years, we blamed oxygen: a tired body runs low, so a yawn gulps more air.',
        block: { type: 'flow', box: { x: 120, y: 600, w: 640, h: 730 }, steps: [{ label: 'a tired body', at: '@tired' }, { label: 'runs low on oxygen', at: '@low' }, { label: 'a yawn gulps air', at: '@gulps' }] },
      },
      {
        bg: 'soft',
        title: 'Pure oxygen, *same* yawns',
        say: 'In 1987, researchers let people breathe pure oxygen. They yawned just as often.',
        block: { type: 'figure', object: 'cloud', colors: { a: 1 }, label: 'pure oxygen', note: 'yawns just as often', badge: '=', badgeAt: '@often', land: '@oxygen', box: { x: 360, y: 760, w: 600, h: 570 } },
      },
      {
        bg: 'warm',
        title: 'A small, *hungry* organ',
        say: 'So look somewhere else: your brain. It is two percent of your body, and it burns a fifth of your energy.',
        camera: 'push-in',
        block: { type: 'graph', box: { x: 160, y: 760, w: 700, h: 570 }, data: [{ label: 'of your weight', value: 2, at: '@two' }, { label: 'of your energy', value: 20, at: '@fifth' }], unit: '%', highlight: 1 },
      },
      {
        bg: 'warm',
        title: 'Thinking makes *heat*',
        say: 'All that work makes heat, and a brain only thinks clearly inside a narrow band of temperature.',
        camera: 'push-in',
        block: { pulse: 0.05, type: 'figure', object: 'thermometer', label: 'a narrow band', badge: '!', badgeAt: '@narrow', land: '@heat' },
      },
      {
        bg: 'vivid',
        title: 'Inside a *yawn*',
        say: 'Now watch a yawn. The jaw stretches wide, a deep breath pulls in cool air, and fresh blood rushes through the skull.',
        camera: { move: 'drift', dir: 'right' },
        block: { pulse: 0.05, type: 'cutaway', layers: [{ label: 'jaw stretches', note: 'the skull opens', color: 4, at: '@jaw' }, { label: 'cool air in', object: 'snowflake', color: 'white', size: 1.3, at: '@cool' }, { label: 'fresh blood', object: 'drop', color: 0, size: 1.3, at: '@blood' }] },
      },
      {
        bg: 'vivid',
        title: { text: 'A yawn *cools* your brain', at: 0 },
        say: 'A yawn is not about air. It cools your brain.',
        camera: { move: 'static' },
        block: { type: 'figure', object: 'flame', label: 'an overheated brain', at: 0, box: { x: 120, y: 820, w: 840, h: 510 } },
      },
      {
        bg: 'cool',
        title: 'Cold head, *fewer* yawns',
        say: 'Hold a cold pack to someone’s forehead, and they catch fewer yawns. A warm pack changes nothing.',
        block: {
          type: 'comparison', highlight: 'left', box: { x: 120, y: 540, w: 840, h: 430 },
          left: { object: 'snowflake', label: 'cold pack', note: 'fewer yawns', at: '@cold' },
          right: { object: 'flame', label: 'warm pack', note: 'no change', at: '@warm' },
        },
      },
      {
        bg: 'cool',
        title: 'Big brains, *long* yawns',
        say: 'Bigger brains need more cooling, and across nineteen species, they yawn longer. Ours lasts about six seconds.',
        block: { type: 'counter', to: 6, unit: 'seconds', label: 'the longest of 19 species', land: '@six' },
      },
      {
        bg: 'night',
        title: 'Yawns are *catching*',
        say: 'And yawns spread. Seeing one, hearing one, even reading about one can start yours, most of all from people you love.',
        kinetic: { style: 'wave', emphasis: ['@spread', '@love'] },
      },
      {
        bg: 'cool',
        title: 'Did you just *yawn?*',
        say: 'So if you yawned just now, your brain was letting off heat, and you caught it from me.',
        block: { type: 'figure', box: { x: 120, y: 540, w: 560, h: 560 }, object: 'eye', label: 'caught it', badge: '!', badgeAt: '@caught', land: '@yawned' },
      },
    ],
  });
})();
