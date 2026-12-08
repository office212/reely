/* modules/series.js — a series: the bible (series/<name>.json, //@series <name>) laid under the scene file */
/**
 * A series is a run of videos that share a cast, a set, a light, a look and an opening. Its bible is
 * series/<name>.json (`reely series new`, tools/series.py); a scene file joins it with //@series <name>. build.py lays
 * the bible's //@ keys (style, palette, bg, ui, fonts, music, deliver, aspect …) under the file's own and hands this
 * module the rest as window.__SERIES__:
 *
 *   { name, cast: { host: { object: 'woman', options: { … } } }, set, light, actor: { … }, templates: { opening: { … } } }
 *
 * Reel.video then lays the bible under the video's definition, before anything reads it — what the file writes wins:
 *   · a scene `{ series: 'opening' }` (or any template's name) is that template, with the scene's own keys on top;
 *   · a realistic shot written as an object takes the bible's `set` and `light` when it writes none, and a subject named
 *     after a cast member ('host', or { object: 'host', at: [0, 0] }) is that member — its object and options under the
 *     subject's own; a shot sentence that names a cast member is read (Reel.real.parse) and given the member the same way;
 *   · an actor takes the bible's `actor` keys (scale, x, y, from …) under its own.
 * Without //@series nothing here runs: a video draws and sounds exactly as before.
 */
(function (root) {
  'use strict';
  const R = root.Reel;
  const plain = v => v && typeof v === 'object' && !Array.isArray(v);
  const copy = v => (v === undefined ? v : JSON.parse(JSON.stringify(v)));
  const quote = v => JSON.stringify(v);
  const bible = () => (plain(root.__SERIES__) ? root.__SERIES__ : null);

  /** A subject (a name or an object) with the cast member it names laid under it. */
  function castSubject(sub, B) {
    const cast = plain(B.cast) ? B.cast : {};
    const name = typeof sub === 'string' ? sub : plain(sub) && typeof sub.object === 'string' ? sub.object : null;
    if (!name || !plain(cast[name])) return sub;
    const m = copy(cast[name]),
      own = typeof sub === 'string' ? {} : sub,
      out = Object.assign({}, m, own, { object: m.object });
    out.options = Object.assign({}, m.options || {}, own.options || {});
    if (!Object.keys(out.options).length) delete out.options;
    return out;
  }
  function castShot(shot, B) {
    const cast = plain(B.cast) ? Object.keys(B.cast) : [];
    if (typeof shot === 'string') {
      // a sentence that names a cast member: read it into its object form, the member in place of the word
      const words = shot.toLowerCase().split(/[^a-z0-9-]+/);
      const who = cast.find(c => words.includes(c.toLowerCase()));
      if (!who || !(R.real && typeof R.real.parse === 'function')) return shot;
      const re = new RegExp('\\b' + who.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\b', 'i'),
        member = B.cast[who];
      const parsed = R.real.parse(shot.replace(re, typeof member.object === 'string' ? member.object : who)).shot || {};
      shot = parsed;
      shot.subject = castSubject(who, B);
    } else if (plain(shot)) {
      shot = Object.assign({}, shot);
      if (shot.subject != null) shot.subject = Array.isArray(shot.subject) ? shot.subject.map(s => castSubject(s, B)) : castSubject(shot.subject, B);
    } else return shot;
    if (shot.set == null && B.set != null) shot.set = B.set;
    if (shot.light == null && B.light != null) shot.light = B.light;
    return shot;
  }
  /** The video's definition with the bible B laid under it (pure for its inputs). */
  function merge(def, B) {
    if (!plain(def) || !plain(B)) return def;
    const T = plain(B.templates) ? B.templates : {};
    if (Array.isArray(def.scenes))
      def.scenes = def.scenes.map((s, i) => {
        if (!plain(s)) return s;
        let out = s;
        if (s.series != null) {
          const name = s.series;
          if (typeof name !== 'string' || !plain(T[name]))
            throw new Error(
              `scene ${i + 1}: series: ${quote(name)} is not a template of the series ${quote(B.name || '?')} (have: ${Object.keys(T).join(', ') || 'none'}) — series/${B.name || '<name>'}.json lists them under "templates"`,
            );
          out = Object.assign(copy(T[name]), s);
          delete out.series;
        }
        if (out.shot != null) {
          if (out === s) out = Object.assign({}, s);
          out.shot = castShot(out.shot, B);
        }
        if (plain(out.actor) && plain(B.actor)) {
          if (out === s) out = Object.assign({}, s);
          out.actor = Object.assign(copy(B.actor), out.actor);
        }
        return out;
      });
    for (const k of ['tension', 'colorscript', 'foley', 'captionStyle']) if (def[k] === undefined && B.video && B.video[k] !== undefined) def[k] = copy(B.video[k]);
    return def;
  }

  const own = R.video;
  R.video = def => own(bible() ? merge(def, bible()) : def);
  R.series = { merge, castSubject, castShot, get bible() { return bible(); } };

  R.extend({
    id: 'series',
    order: 5,
    about:
      "series — //@series <name> lays series/<name>.json (a bible: cast, set, light, look, music, an opening) under the scene file: a scene's `series: 'opening'` is the bible's template, a shot's subject named after a cast member is that member, a shot without a set or a light takes the bible's",
    keys: { scene: ['series'] },
    validate(video) {
      const out = [];
      if (!bible() && Array.isArray(video.scenes))
        video.scenes.forEach((s, i) => {
          if (plain(s) && s.series != null) out.push(`scene ${i + 1}: series: ${quote(s.series)} needs //@series <name> at the top of the file (a bible in series/<name>.json — \`reely series new <name>\`)`);
        });
      return out;
    },
  });
})(typeof window !== 'undefined' ? window : globalThis);
