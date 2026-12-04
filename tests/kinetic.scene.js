//@title Kinetic Type
//@bg #10131f
//@ui #ffd84d
//@style flat
//@fonts default
//@music mood=playful key=C tempo=120 lock=off arp=on sub=on
//@narration kinetic.narration.json
//
// expect: ok
//
// Kinetic type (modules/kinetic.js): the narration's words set in the stage as they are said, four styles in four
// scenes — pop (with a *starred* word: bigger, in the accent, and not spoken), slam (emphasis by anchor), type (a
// typewriter, the say broken over two pages at its sentence end) and wave (snapped to the score's beat). The captions
// step aside in every scene but the last, which keeps them (captions: true) under a block in the top slot. The
// narration is espeak-ng (`reely narrate tests/kinetic.scene.js`): build.py measures its voice into window.__VOICE__,
// so a stressed word is set heavier. tests/browser/kinetic.py looks at the frames mid-word.
(function () {
  'use strict';
  Reel.video({
    scenes: [
      { bg: 'night', title: '', say: 'Ice is *lighter* than water.', pace: 'tight', block: { type: 'kinetic', style: 'pop' } },
      { bg: 'night', title: '', say: 'So it floats on top.', pace: 'tight', kinetic: { style: 'slam', emphasis: ['@floats'] } },
      { bg: 'night', title: '', say: 'It traps air. That keeps it light.', pace: 'tight', kinetic: 'type' },
      { bg: 'night', title: 'Wave', say: 'Even in the coldest sea.', pace: 'tight', block: { type: 'kinetic', style: 'wave', beat: 'half', slot: 'top', captions: true } },
    ],
  });
})();
