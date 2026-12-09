//@title Kinds Of Voices
//@bg #10131c
//@ui #ffd84d
//@style flat
//@fonts default
//@music mood=wonder key=D tempo=96 arp=on sub=on
//@voice dialog
//@narration voices.narration.json
//
// expect: ok
//
// Narration styles as data (modules/voice.js, tools/voicestyle.py, tools/prosody.py). //@voice dialog: a host and a guest
// take turns scene by scene; scene 3 is shared part by part (`say: [{ who, text }]`); scene 4 is read in a preset of its
// own (`voice: 'trailer'`) and scene 5 in a voice written out. The says carry directions to the voice — [pause 0.4],
// [slow] … [/slow], an ellipsis, *stars* — that are never spoken, never shown and never counted: every word anchor below
// names a word, and the captions show only words. `voices.guest.place` pans the guest through modules/mic.js.
// The manifest was narrated by the espeak-ng draft (`reely narrate tests/voices.scene.js`): tests/unit/voicestyle_test.py
// reads it back.
(function () {
  'use strict';
  Reel.video({
    voices: { host: { preset: 'explainer', place: -0.6 }, guest: { preset: 'friendly', speaker: 'am_michael', place: 0.6 } },
    scenes: [
      { bg: 'night', title: { text: 'Kinds of *voices*', at: 0 }, say: 'Why does every video sound the *same?*',
        block: { type: 'figure', object: 'question', label: 'one neutral read', at: 0 } },
      { bg: 'cool', title: 'It does *not* have to', say: 'It does not have to. [pause 0.4] A voice is a choice… like a colour.',
        block: { type: 'figure', object: 'rainbow', label: 'a choice', land: '@choice' } },
      { bg: 'day', title: 'Two people, *one* scene',
        say: [{ who: 'host', text: 'So who picks the voice?' }, { who: 'guest', text: 'You do, [slow] in one line. [/slow]' }],
        block: { type: 'comparison', left: { object: 'person', label: 'host' }, right: { object: 'person', label: 'guest', at: '@You' }, vs: '' } },
      { bg: 'vivid', title: 'In a *world*…', say: 'In a world of 10 presets, [pause] one reads the *trailer.*', voice: 'trailer',
        block: { type: 'counter', to: 10, unit: 'presets', label: 'one line each', at: '@presets-0.3' } },
      { bg: 'soft', title: 'Or a *whisper*', say: 'And one comes [soft] very close. [/soft]', voice: { preset: 'whisper', pause: 2, speed: 0.9 },
        block: { type: 'figure', object: 'heart', label: 'soft and close', land: '@close' } },
    ],
  });
})();
