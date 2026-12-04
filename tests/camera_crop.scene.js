//@title Camera Crop
//@bg #10131f
//@ui #ffffff
//@style flat
//@fonts default
//@music mood=calm key=C tempo=90 arp=on sub=on
//@durations 4, 4
//
// A deliberate crop: the camera pushes in to 4× on the figure, so the sun fills the frame, spills past its edges and
// lies under the title. `crop: true` says the camera crops it on purpose — the figure's frame, safe-zone, title and
// caption findings are the crop, not a mistake (the contrast check still judges the title over it). Scene 1 marks the
// keys that crop (the moves into and out of a crop key are cropped too); scene 2 marks the whole camera (crop: true on
// the camera object). The same file without `crop` fails, and says what to write: tests/camera_crop_bad.scene.js.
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
          [1.5, { zoom: 4, look: 'figure', crop: true }, 'ioCubic'],
          [3.2, { zoom: 4, look: 'figure', crop: true }],
          [4, { zoom: 1, x: 540, y: 960 }, 'ioCubic'],
        ],
      },
      {
        bg: 'day',
        title: 'A whole *crop*',
        block: { type: 'figure', object: 'sun', size: 300, at: 0 },
        camera: { move: 'push-in', amount: 2.5, origin: 'figure', crop: true },
      },
    ],
  });
})();
