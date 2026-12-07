//@title Why Does Your Voice Sound Weird?
//@bg #05070c
//@ui #ffffff
//@style realistic
//@fonts default
//@music mood=wonder key=D tempo=76 arp=on sub=on
//@narration voice.narration.json
//
// The showcase of the realistic program (PROGRAM.md, the finish line): one video that uses every stage at once.
// The Vitruvian cast speaks the say (lips, act, blinks, breaths before phrases, conversation gaze), each person with
// their own complexion, hair and idle body, in the room, the lab and the street (depth layers, reflections, contact
// shadows), under portrait light rigs; the camera is held by someone, follows the 180° rule across the two-shot and its
// singles and racks onto a person on a starred word; post grain, halation and skin protection; the room tone and the
// foley of every set; blocks and kinetic type over quiet shots; a tension curve, a score that listens to the narrator
// and a rewind moment.
(function () {
  'use strict';
  const her = { object: 'woman', options: { lips: true, act: 'auto', gaze: 'conversation', hair: 'bob', eyes: 'green', tone: 'light', outfit: 'shirt', seed: 7 } };
  const him = { object: 'man', options: { lips: true, act: 'auto', gaze: 'conversation', tone: 'brown', outfit: 'jacket', seed: 21 } };
  const elder = { object: 'elder', options: { lips: true, act: 'auto', tone: 'medium', outfit: 'coat', seed: 4 } };
  const child = { object: 'child', options: { lips: true, act: 'auto', tone: 'tan', seed: 11 } };
  Reel.video({
    tension: 'rise-break-release',
    rewind: '8:@strange',
    foley: 'auto',
    voicescore: { follow: true },
    scenes: [
      {
        bg: 'soft',
        title: { text: 'Is that *really* me?', at: 0 },
        say: 'Hear your own voice on a recording, and you probably *cringe*.',
        transition: { intro: false },
        shot: { subject: her, set: 'room', light: 'window', focus: 'subject', camera: { move: 'push-in', size: 'headshot', angle: '3/4' } },
      },
      {
        bg: 'soft',
        title: '',
        say: 'You are not alone. Almost everyone feels it the first time, and there is a simple reason for it.',
        shot: 'room, window light, dust, drift',
        kinetic: { style: 'slam', emphasis: ['@everyone', '@reason'] },
      },
      {
        bg: 'day',
        title: 'Two *roads*',
        say: 'When you speak, the sound reaches your own ears by two roads.',
        shot: { subject: him, set: 'street', light: 'golden', camera: { move: 'drift', size: 'medium' } },
      },
      {
        bg: 'cool',
        title: 'Air and *bone*',
        say: 'One road runs through the air, into your ears. The other runs straight through the bones of your skull.',
        shot: 'lab, lab light, dust, drift',
        block: { type: 'flow', steps: [{ label: 'Through the air', object: 'wave', land: '@air' }, { label: 'Into your ears', object: 'eye', land: '@ears' }, { label: 'Through your bones', object: 'bolt', land: '@bones' }] },
      },
      {
        bg: 'cool',
        title: 'Deeper *inside*',
        say: 'The bones carry the low notes best, so inside your head your voice sounds deeper, warmer and fuller.',
        shot: { subject: elder, set: 'lab', light: 'rembrandt', camera: { move: 'push-in', size: 'close' } },
      },
      {
        bg: 'cool',
        title: 'A head that *hums*',
        say: 'Your skull, your jaw and the fluid in your ears all hum along, adding a bass that no microphone can catch.',
        shot: 'lab, lab light, mist, drift',
        block: { type: 'cutaway', shape: 'rings', layers: [{ label: 'skull', note: 'hums along', color: 'white', land: '@skull' }, { label: 'jaw', color: 1, land: '@jaw' }, { label: 'inner ear', note: 'the fluid', color: 4, land: '@fluid' }] },
      },
      {
        bg: 'cool',
        title: 'What the *tape* hears',
        say: 'A recording only catches the air road. The deep part you are used to is simply gone.',
        shot: 'lab, lab light, mist, drift',
        block: { type: 'comparison', left: { object: 'wave', params: { cycles: 2.5 }, label: 'in your head', note: 'deep and full' }, right: { object: 'wave', params: { cycles: 7 }, label: 'on the tape', note: 'thin and high', land: '@recording' }, highlight: 'right', highlightAt: '@gone' },
      },
      {
        bg: 'warm',
        title: 'A *stranger*',
        say: 'So the voice on the tape sounds thin, high and strange, like someone else.',
        shot: { subject: child, set: 'room', light: 'loop', camera: { move: 'handheld', size: 'close' } },
        rewind: { at: '@strange', back: 1.5, dur: 0.6 },
      },
      {
        bg: 'warm',
        title: 'The *twist*',
        say: 'But here is the twist. That thin voice on the tape is the one everyone around you has heard all along.',
        shot: { subject: [her, him], set: 'street', light: 'golden', camera: { move: 'push-in', size: 'medium' } },
      },
      {
        bg: 'warm',
        title: 'Simply *you*',
        say: 'Your friends hear nothing strange. To them, it is simply *you*.',
        shot: { subject: him, set: 'street', light: 'loop', focus: 'subject', camera: { move: 'static', size: 'close' } },
      },
      {
        bg: 'soft',
        title: 'The *real* you',
        say: 'So listen again. That stranger on the tape is the *real* you.',
        shot: { subject: her, set: 'room', light: 'window', focus: 'subject', camera: { move: 'push-in', size: 'headshot', angle: '3/4' } },
      },
    ],
  });
})();
