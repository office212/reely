//@title Why Does Your Voice Sound Weird?
//@bg #05070c
//@ui #ffffff
//@style realistic
//@fonts default
//@music mood=wonder key=D tempo=76 arp=on sub=on
//@narration voice.narration.json
//
// The showcase of the realistic program (PROGRAM.md, the finish line): one video that uses every stage at once.
// The Vitruvian cast speaks the say in their own neural voices (Kokoro: `voice:` per scene; the lips read the aligned
// phonemes — stage 13) with act, blinks, breaths before phrases and the conversation gaze, each person with
// their own complexion, hair and idle body, in the room, the lab and the street (depth layers, reflections, contact
// shadows), under portrait light rigs; the camera is held by someone, follows the 180° rule across the two-shot and its
// singles and racks onto a person on a starred word; post grain, halation and skin protection; the room tone and the
// foley of every set; blocks and kinetic type over quiet shots; a tension curve, a score that listens to the narrator
// and a rewind moment.
(function () {
  'use strict';
  const her = { object: 'woman', options: { lips: true, act: 'auto', gaze: 'conversation', hair: 'bun', eyes: 'green', tone: 'light', outfit: 'shirt', seed: 7 } };
  const him = { object: 'man', options: { lips: true, act: 'auto', gaze: 'conversation', tone: 'brown', outfit: 'jacket', seed: 21 } };
  const elder = { object: 'elder', options: { lips: true, act: 'auto', tone: 'medium', outfit: 'coat', seed: 4 } };
  const child = { object: 'child', options: { lips: true, act: 'auto', tone: 'tan', seed: 11 } };
  const listener = { object: 'man', options: Object.assign({}, him.options, { lips: false, act: false }) }; // he listens while she speaks
  const toCamera = { object: 'woman', options: Object.assign({}, her.options, { gaze: 'camera' }) };
  Reel.video({
    // the story's tension, scene by scene: the hook, a calm explanation that builds to the stranger on the tape (the
    // rewind), the twist, and a quiet release; the music's level follows it (mix.lanes)
    rewind: '8:@strange',
    mix: { lanes: {
      music: [['1:0', -6], ['2:0', -13, 'ioSine'], ['4:0', -10, 'ioSine'], ['6:0', -4, 'ioSine'], ['7:0', 0, 'ioSine'], ['8:0', 3, 'ioSine'], ['9:0', 2], ['9:2', -12, 'outQuad'], ['10:0', -16, 'ioSine'], ['@end', -22, 'ioSine']],
      // the whole mix breathes with the story: a step back for the calm explanation, the full level at the stranger, a hush for the release
      master: [['1:0', 0], ['2:0', -2, 'ioSine'], ['5:0', -1, 'ioSine'], ['7:0', 0, 'ioSine'], ['9:2', 0], ['10:0', -4, 'ioSine'], ['11:0', -6, 'ioSine']],
    } },
    foley: 'auto',
    voicescore: { follow: true },
    scenes: [
      {
        bg: 'soft',
        title: { text: 'Is that *really* me?', at: 0 },
        voice: 'af_heart',
        say: 'Hear your own voice on a recording, and you probably *cringe*.',
        transition: { intro: false },
        tension: 0.55,
        shot: { subject: her, set: 'room', light: 'window', focus: 'subject', exposure: -0.33, camera: { move: 'push-in', size: 'headshot', angle: '3/4' } },
      },
      {
        bg: 'soft',
        title: '',
        voice: 'af_heart',
        say: 'You are not alone. Almost everyone feels it the first time, and there is a simple reason for it.',
        shot: 'room, window light, dust, drift',
        tension: 0.25,
        kinetic: { style: 'pop', emphasis: ['@everyone', '@reason'] },
      },
      {
        bg: 'day',
        title: 'Two *roads*',
        voice: 'am_michael',
        say: 'When you speak, the sound reaches your own ears by two roads.',
        tension: 0.3,
        shot: { subject: him, set: 'street', light: 'loop', exposure: -0.33, camera: { move: 'drift', size: 'close', angle: '3/4' } },
      },
      {
        bg: 'cool',
        title: 'Air and *bone*',
        voice: 'am_michael',
        say: 'One road runs through the air, into your ears. The other runs straight through the bones of your skull.',
        shot: 'lab, lab light, dust, drift',
        tension: 0.4,
        block: { type: 'flow', direction: 'right', steps: [{ label: 'the air', object: 'wave', land: '@air' }, { label: 'the bones', object: 'bolt', land: '@bones' }] },
      },
      {
        bg: 'cool',
        title: 'Deeper *inside*',
        voice: 'bm_george',
        say: 'The bones carry the low notes best, so inside your head your voice sounds deeper, warmer and fuller.',
        tension: 0.5,
        shot: { subject: elder, set: 'lab', light: 'rembrandt', exposure: -0.33, camera: { move: 'push-in', size: 'close' } },
      },
      {
        bg: 'cool',
        title: 'A head that *hums*',
        voice: 'bm_george',
        say: 'Your skull, your jaw and the fluid in your ears all hum along, adding a bass that no microphone can catch.',
        tension: 0.6,
        shot: 'lab, lab light, mist, drift',
        block: { type: 'cutaway', shape: 'rings', layers: [{ label: 'skull', note: 'hums along', color: 'white', land: '@skull' }, { label: 'jaw', color: 1, land: '@jaw' }, { label: 'inner ear', note: 'the fluid', color: 4, land: '@fluid' }] },
      },
      {
        bg: 'cool',
        title: 'What the *tape* hears',
        voice: 'bm_george',
        say: 'A recording only catches the air road. The deep part you are used to is simply gone.',
        tension: 0.75,
        shot: 'lab, lab light, mist, drift',
        block: { type: 'comparison', left: { object: 'wave', params: { cycles: 2.5 }, label: 'in your head', note: 'deep and full' }, right: { object: 'wave', params: { cycles: 7 }, label: 'on the tape', note: 'thin and high', land: '@recording' }, highlight: 'right', highlightAt: '@gone' },
      },
      {
        bg: 'warm',
        title: 'A *stranger*',
        voice: 'af_sky',
        say: 'So the voice on the tape sounds thin, high and strange, like someone else.',
        tension: 1,
        shot: { subject: child, set: 'room', light: 'loop', exposure: -0.33, camera: { move: 'handheld', size: 'close' } },
        rewind: { at: '@strange', back: 1.5, dur: 0.6 },
      },
      {
        bg: 'warm',
        title: 'The *twist*',
        voice: 'af_heart',
        say: 'But here is the twist. That thin voice on the tape is the one everyone around you has heard all along.',
        tension: 0.55,
        shot: { subject: [her, listener], set: 'street', light: 'loop', exposure: -0.33, camera: { move: 'push-in', size: 'medium' } },
      },
      {
        bg: 'warm',
        title: 'Simply *you*',
        voice: 'am_michael',
        say: 'Your friends hear nothing strange. To them, it is simply *you*.',
        tension: 0.3,
        shot: { subject: him, set: 'street', light: 'loop', focus: 'subject', exposure: -0.33, camera: { move: 'static', size: 'close' } },
      },
      {
        bg: 'soft',
        title: 'The *real* you',
        voice: 'af_heart',
        say: 'So listen again. That stranger on the tape is the *real* you.',
        tension: 0.15,
        shot: { subject: toCamera, set: 'room', light: 'window', focus: 'subject', exposure: -0.33, camera: { move: 'push-in', size: 'headshot', angle: 'front' } },
      },
    ],
  });
})();
