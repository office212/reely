//@title Camera Border
//@bg #f1e6cf
//@ui #1d1a16
//@style woodcut
//@fonts default
//@music mood=calm key=C tempo=90 arp=on sub=on
//@durations 3.5, 3, 3
//
// A print has a paper margin and a ruled edge; under a moving camera the world slides UNDER that border, never over it.
// Scene 1: a drift with a track riding along, and the actor walking in from the left edge. Scene 2 (a hard cut): a whip
// that carries the actor and the tree in from the left across the margin (crop: true — the tree leaving the frame is
// the move's doing, on purpose). Scene 3: no camera — the actor walks in over the margin exactly as it always has
// (nothing changes without a camera). tests/browser/camera_border.py measures it on pixels.
(function () {
  'use strict';
  Reel.video({
    scenes: [
      {
        bg: 'warm',
        title: 'A *drift*',
        actor: { pose: 'point', x: 150, y: 1390, scale: 0.6, from: 'left' },
        block: { type: 'figure', object: 'sun', label: 'the sun', size: 280, at: 0 },
        camera: { move: 'drift', amount: 0.12 },
        transition: { intro: false },
      },
      {
        bg: 'day',
        title: 'A *whip*',
        actor: { pose: 'wave', x: 330, y: 1390, scale: 0.6, enter: 0 },
        block: { type: 'figure', object: 'tree', size: 300, at: 0 },
        camera: { move: 'whip', dir: 'left', blur: false, crop: true },
        transition: { type: 'cut' },
      },
      {
        bg: 'day',
        title: 'No *camera*',
        actor: { pose: 'wave', x: 230, y: 1390, scale: 0.6, from: 'left' },
        block: { type: 'figure', object: 'tree', label: 'the print', size: 300 },
        transition: { type: 'cut' },
      },
    ],
    tracks: [
      {
        id: 'bird',
        object: 'star',
        size: 110,
        from: '1:0',
        to: '1:@end',
        keys: {
          x: [
            ['1:0', 120],
            ['1:@end', 960],
          ],
          y: 600,
        },
      },
    ],
  });
})();
