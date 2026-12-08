//@title Why Does Bread Rise?
//@series kitchen
//@narration series.narration.json
//
// expect: ok
//
// A series episode (series/kitchen.json): no //@style, //@palette, //@music, //@bg, //@ui or //@fonts of its own — the
// bible's `meta` gives them. Scene 1 is the bible's opening template with the episode's own title over it; the actor
// takes the bible's x, scale and entrance; the last scene is the closing template as it is.
(function () {
  'use strict';
  Reel.video({
    scenes: [
      { series: 'opening', title: { text: 'Why does bread *rise?*', at: 0 } },
      { bg: 'warm', title: 'Yeast is *alive*', say: 'Yeast is alive, and it eats the sugar in the dough.',
        actor: { pose: [[0, 'idle'], ['@alive', 'point']] },
        block: { type: 'figure', object: 'seed', label: 'living yeast', at: '@yeast' } },
      { bg: 'day', title: 'It breathes *gas*', say: 'As it eats, it breathes out bubbles of gas that the dough traps.',
        block: { type: 'flow', steps: [{ label: 'sugar' }, { label: 'yeast eats', at: '@eats' }, { label: 'gas bubbles', at: '@bubbles' }] } },
      { series: 'closing' },
    ],
  });
})();
