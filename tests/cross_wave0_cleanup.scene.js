//@title Wave Zero
//@bg #1b1430
//@ui #ffffff
//@style stainedglass
//@fonts default
//@music mood=wonder key=D tempo=96 arp=on sub=on
//@durations 3, 4, 3.5
//
// expect: ok
//
// Wave 0 on day one, together: scene 1 opens on a composed frame 0 (no intro wipe; title, actor and block there from
// the first frame — the QA judges that frame too); scene 2 pushes in until the sun fills the window, a crop on purpose
// (crop: true on the key), with the actor and a track in the world, all of it clipped inside the window's lead border;
// scene 3 comes in through the kit's diamonds wipe (it no longer flashes the whole new scene on its first frame). Every
// time on the video's timeline is written scene:seconds — '2:0.5', '3:0' — never like a clock ('2:00' fails the build).
(function () {
  'use strict';
  Reel.video({
    scenes: [
      {
        bg: 'night',
        title: { text: 'Frame *zero*', at: 0 },
        actor: { pose: 'wave', x: 230, y: 1390, scale: 0.6, enter: 0 },
        block: { type: 'counter', to: 0, unit: 'frames to wait', at: 0, slot: 'top' },
        transition: { intro: false },
      },
      {
        bg: 'warm',
        title: 'A window of *sun*',
        actor: { pose: 'point', x: 220, y: 1390, scale: 0.6, from: 'left' },
        block: { type: 'figure', object: 'sun', size: 300, at: 0 },
        camera: [
          [0, { zoom: 1 }],
          [2.4, { zoom: 3.5, look: 'figure', crop: true }, 'ioCubic'],
          [4, { zoom: 3.5, look: 'figure', crop: true }],
        ],
      },
      {
        bg: 'night',
        title: 'Then a *cut*',
        block: { type: 'figure', object: 'moon', label: 'clean on frame one', size: 280 },
        transition: { type: 'diamonds' },
      },
    ],
    tracks: [{ id: 'spark', object: 'star', size: 90, from: '2:0.5', to: '3:@end', keys: { x: [['2:0.5', 180], ['3:@end', 860]], y: 640 } }],
    sfx: [
      { at: '2:2.4', fx: 'whoosh' },
      { at: '3:0', fx: 'pop' },
    ],
  });
})();
