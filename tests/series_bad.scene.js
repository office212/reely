//@title Not A Template
//@series kitchen
//@durations 3, 3
//
// expect: build-error is not a template of the series
//
// A scene that names a template the bible does not have (series/kitchen.json has opening and closing).
(function () {
  'use strict';
  Reel.video({
    scenes: [
      { series: 'opening' },
      { series: 'middle', bg: 'day', title: 'Nowhere' },
    ],
  });
})();
