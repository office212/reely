//@title Multiplane Bad
//@bg #10131f
//@ui #ffffff
//@style flat
//@fonts default
//@music mood=calm key=C tempo=90 arp=on sub=on
//@durations 3, 3
//
// expect: build-error 0 (infinity) … 1 (the content) … 3 (close foreground)
// expect: build-error object and draw — give one
// expect: build-error the focus racks twice
// expect: build-error racks the lens's focus, and this scene has no lens
//
// Multiplane mistakes, each one build line that says what to write instead (modules/multiplane.js validate): a depth
// past the lens, a plane with two pictures, a rack written twice (the lens and the camera's keys), and a focus key without a lens.
(function () {
  'use strict';
  Reel.video({
    scenes: [
      {
        bg: 'day',
        title: 'Planes',
        camera: [[0, { zoom: 1, focus: 'figure' }], [2, { zoom: 1.1, focus: 'far' }]],
        lens: { focus: [[0, 'far'], [2, 'figure']], aperture: 0.5 },
        planes: [{ depth: 4, object: 'tree' }, { depth: 0.5, object: 'tree', draw() {} }],
      },
      { bg: 'cool', title: 'No lens', camera: [[0, { zoom: 1, focus: 'figure' }], [2, { zoom: 1.1, focus: 0.2 }]] },
    ],
  });
})();
