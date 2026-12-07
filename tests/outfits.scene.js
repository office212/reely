//@title The wardrobe
//@bg #05070c
//@ui #ffffff
//@style realistic
//@fonts default
//@music mood=calm key=D tempo=72 arp=off sub=on
//@durations 3, 3, 3, 3, 3, 3, 3, 3
// tags: cast        (a heavy realistic-character check: CI runs it when the cast's files change, and every night)
//
// expect: ok
// styles/_cast.js's wardrobe on the Vitruvian people: each member's own outfit (the man's denim, the woman's dress with a
// skirt mesh over tights, the elder's coat, the child's tee), named outfits with patterns (check, stripes) and a skirt,
// and one picked by a seed (tests/unit/outfits.test.js has the pure parts).
(function () {
  'use strict';
  const shot = (who, opts) => ({ bg: 'day', title: '', shot: { subject: { object: who, options: opts }, set: 'studio', light: 'studio', camera: { move: 'static', size: 'full' } } });
  Reel.video({ scenes: [
    shot('man', {}), shot('woman', {}), shot('elder', {}), shot('child', {}),
    shot('man', { outfit: 'check' }), shot('woman', { outfit: 'skirt' }), shot('man', { outfit: 'stripes' }), shot('woman', { seed: 4 }),
  ] });
})();
