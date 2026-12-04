//@title Camera Crop Label: Broken
//@bg #10131f
//@ui #ffffff
//@style flat
//@fonts default
//@music mood=calm key=C tempo=90 arp=on sub=on
//@durations 4
//
// expect: layout-error the figure label “a label the crop cuts off”
// expect: layout-error crop: true covers figures, never text
//
// `crop: true` lets a FIGURE leave the frame; a label never. The camera crops in to 3× on the figure and carries its
// label off the frame and into the bottom strip: those findings stay errors, and say that crop does not cover text.
// The figure itself, cropped on purpose, raises nothing.
(function () {
  'use strict';
  Reel.video({
    scenes: [
      {
        bg: 'day',
        title: 'A *crop*',
        block: { type: 'figure', object: 'sun', label: 'a label the crop cuts off', size: 300, at: 0 },
        camera: {
          keys: [
            [0, { zoom: 1 }],
            [1.5, { zoom: 3, look: 'figure' }, 'ioCubic'],
          ],
          crop: true,
        },
      },
    ],
  });
})();
