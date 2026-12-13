//@title Judge: the file itself
//@bg #1b1410
//@ui #ffffff
//@style woodcut
//@palette vintage
//@deliver whatsapp
//@fonts default
//@music mood=calm key=F tempo=88 arp=off sub=off
//@durations 3, 3.5, 3
//
// expect: ok
//
// The encoding cost of a still texture and the file `reely judge` measures (tests/browser/judge_file.py, the slow
// tests/browser/judge_full.py): woodcut's paper grain holds still (it never boils), yet under a camera that moves the
// print it is most of the bits — `reely check`'s estimate draws the dearest scene again without the texture pass and says
// so. Recorded at full size and as the proxy, the judge must read the two files alike: the same verdicts, the motion
// within the stated tolerance, and the full record's cost from its packets.
(function () {
  'use strict';
  Reel.video({
    scenes: [
      {
        bg: 'cool', transition: { intro: false }, title: { text: 'The sea *breathes*', at: 0 },
        camera: { move: 'push-in', amount: 0.1, ease: 'outCubic' },
        block: { type: 'figure', object: 'wave', params: { cycles: 2.5 }, label: 'in, out, in, out', at: 0 },
      },
      {
        bg: 'night', title: 'A pull from *space*', camera: { move: 'pull-out', amount: 0.12 },
        block: { type: 'counter', to: 384000, unit: 'kilometres away', object: 'moon', at: 0.4 },
      },
      {
        bg: 'warm', title: 'Twice a *day*', camera: { move: 'orbit', dir: 'left' },
        block: { type: 'flow', direction: 'right', steps: [{ label: 'high' }, { label: 'low' }, { label: 'high' }], at: 0.3 },
      },
    ],
  });
})();
