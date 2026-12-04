//@title Camera Crop Broken
//@bg #10131f
//@ui #ffffff
//@style flat
//@fonts default
//@music mood=calm key=C tempo=90 arp=on sub=on
//@durations 4, 4
//
// expect: layout-error the figure runs outside the 1080×1920 frame
// expect: layout-error the camera crops it on purpose? add crop: true to the key at 1.50 s
// expect: layout-error the title collides with the figure
// expect: layout-error add crop: true to the camera ({ move: 'push-in', …, crop: true })
//
// tests/camera_crop.scene.js without `crop: true`: the push-in to 4× carries the sun past the frame and under the title,
// and every finding the camera causes asks whether the crop is on purpose and names the key (or the camera) to mark.
(function () {
  'use strict';
  Reel.video({
    scenes: [
      {
        bg: 'day',
        title: 'A *crop*',
        block: { type: 'figure', object: 'sun', size: 300, at: 0 },
        camera: [
          [0, { zoom: 1 }],
          [1.5, { zoom: 4, look: 'figure' }, 'ioCubic'],
          [3.2, { zoom: 4, look: 'figure' }],
          [4, { zoom: 1, x: 540, y: 960 }, 'ioCubic'],
        ],
      },
      {
        bg: 'day',
        title: 'A whole *crop*',
        block: { type: 'figure', object: 'sun', size: 300, at: 0 },
        camera: { move: 'push-in', amount: 2.5, origin: 'figure' },
      },
    ],
  });
})();
