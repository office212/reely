//@title The Water Cycle Never Stops
//@bg #10131f
//@ui #ffffff
//@style glossy
//@palette sunset
//@deliver tiktok
//@music mood=dreamy key=Eb tempo=63 arp=on sub=off
//@loop on
//@fonts default
//@durations 4, 4, 4
//
// expect: ok
//
// Wave 4 end to end on a loop, the way a producer starts one on day one: `reely concepts "the water cycle loops
// forever" --scaffold cross_wave4_director_reverse --pick 1` wrote this file's meta, tension and bed (glossy in sunset,
// the dreamy score, the 'pulse' arc, a shepard bed that closes over the loop); the <…> were filled by hand, and every
// cut is hard so the picture alone says where the scenes are. `reely direct --proxy-only` must end green (its judge
// runs loopqa on the seam), the proxy must reverse byte for byte, and with the script stripped — as an upload
// re-encodes it — `reely reverse` must find the cuts at 4 s and 8 s and scaffold three 4 s scenes that build
// (tests/browser/cross_wave4_director_reverse.py).
(function () {
  'use strict';
  Reel.video({
    tension: 'pulse',
    sound: { beds: [{ id: 'endless', synth: { type: 'shepard', partials: 10, direction: 'up', base: 20 }, gain: 0.45 }] },
    // the rain never stops: two drops fall on a cycle that closes over the 12 s loop, the blocks breathe with the score
    // the score swells and drops once a cycle, back where it started by the wrap
    mix: { lanes: { music: [['1:0', 0], ['1:3', -12, 'ioSine'], ['2:2', 2, 'ioSine'], ['3:1', -12, 'ioSine'], ['@end', 0, 'ioSine']], bed: [['1:0', 0], ['1:3', -14, 'ioSine'], ['2:2', 0, 'ioSine'], ['3:1', -14, 'ioSine'], ['@end', 0, 'ioSine']] } },
    tracks: [
      { id: 'rain', object: 'drop', size: 90, layer: 'under', keys: { x: 860, y: 900 }, cycle: { y: { amp: 260, period: 1.5 }, alpha: { amp: 0.3, period: 3 } } },
      { id: 'rain2', object: 'drop', size: 70, layer: 'under', keys: { x: 200, y: 1000 }, cycle: { y: { amp: 220, period: 2, phase: 0.5 } } },
    ],
    scenes: [
      { bg: 'cool', title: { text: 'Rain *falls*', at: 0 }, transition: { type: 'cut', intro: false },
        block: { type: 'zoom', object: 'cloud', target: [0.55, 0.6], detail: { object: 'drop', count: 7, arrange: 'scatter', drift: true }, label: 'drops gather', enter: 'none', pulse: 0.05 } },
      { bg: 'warm', title: { text: 'The sun *lifts* it', at: 0 }, transition: { type: 'cut' },
        block: { type: 'zoom', object: 'sun', target: [0.5, 0.5], detail: { object: 'molecule', count: 6, arrange: 'ring', drift: true }, label: 'water rises', enter: 'none', pulse: 0.05 } },
      { bg: 'day', title: { text: 'Clouds *again*', at: 0 }, transition: { type: 'cut' },
        block: { type: 'flow', direction: 'right', steps: [{ label: 'rain' }, { label: 'rise' }, { label: 'cloud' }], enter: 'none', pulse: 0.05 } },
    ],
  });
})();
