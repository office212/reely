/*!
 * styles/_gltf.js — model files in a realistic shot (loaded by realistic.js)
 * ─────────────────────────────────────────────────────────────────────────────
 *   shot: { subject: { model: 'woman.glb', options: { clip: 'Idle', lips: true, height: 1.68 } } }
 *
 * A .glb (or a .gltf with its buffers and images) beside the scene file is embedded by build.py as base64
 * (window.__MODELS__, size-checked) and parsed once at init with three's GLTFLoader (vendor/gltf.min.js, r187,
 * meshopt-compressed files too). Nothing is fetched. The model is scaled to `height` (default 1.7 m; the bounding
 * box of its bind pose), stood on the ground and centred.
 *
 * options
 *   clip     the name of an animation clip to play (or its index); it runs at scene time × `speed`, looping
 *   pose     [clip, seconds]: hold one moment of a clip — a pose
 *   morphs   held blendshape weights by the model's own names { smile: 0.4 } (or keys [[time, { … }], …])
 *   lips     true: the scene's say through the facial rig of styles/_cast.js — the model's morph targets are found by
 *            name (ARKit: jawOpen mouthFunnel mouthPucker mouthSmileLeft eyeBlinkLeft browInnerUp …; Oculus visemes:
 *            viseme_aa viseme_O viseme_E viseme_PP viseme_FF viseme_SS; or the rig's own names)
 *   act      'auto': expressions from the acting rules · blink: false · face: held rig weights
 *   skin     { tone, age, oil, freckles, maps: 'makehuman', detail }: the skin model on the …skin… materials (Reel.real.skin.params)
 *   height · turn (in the subject) · scale
 * Materials named …skin…, …hair…, …eye… are handed to Reel.real.skin.material / given the hair and eye treatment.
 * Everything is a function of the scene time: an AnimationMixer is set to t on every call (mixer.setTime).
 */
(function (R) {
  'use strict';
  const REAL = (R.real = R.real || {});
  for (const k of ['subjects', 'sets', 'lights', 'particles', 'moves', 'looks']) REAL[k] = REAL[k] || {};
  const parsed = {}; // name → the GLTF result (scene, animations)

  const bytes = b64 => {
    const bin = atob(b64),
      u = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
    return u.buffer;
  };
  const embedded = () => (typeof window !== 'undefined' && window.__MODELS__) || {};
  /** Parse every embedded model (once). Awaited by realistic.js's init: a frame never waits on a file. */
  async function preload(T3) {
    const M = embedded();
    for (const name of Object.keys(M).sort()) {
      if (parsed[name]) continue;
      const e = M[name];
      if (e.type === 'maps') {
        // texture maps shared by several models (the Vitruvian cast's skin atlas: assets/vitruvian/*.jpg)
        parsed[name] = { maps: await decodeMaps(T3, name, e.maps) };
        continue;
      }
      if (!T3.GLTFLoader) throw new Error(`model ${name}: the page has no glTF loader (build.py adds vendor/gltf.min.js when a shot names a model)`);
      const files = e.files || {},
        manager = new T3.LoadingManager();
      manager.setURLModifier(url => {
        const k = decodeURIComponent(String(url).replace(/^\.?\//, ''));
        return files[k] || url;
      });
      const loader = new T3.GLTFLoader(manager);
      if (T3.MeshoptDecoder) loader.setMeshoptDecoder(T3.MeshoptDecoder);
      const data = e.type === 'glb' ? bytes(e.data) : new TextDecoder().decode(new Uint8Array(bytes(e.data)));
      const g = await new Promise((res, rej) => loader.parse(data, '', res, err => rej(new Error(`model ${name}: ${(err && err.message) || err}`))));
      // texture maps that ride with a model (the MakeHuman cast's skin_*.jpg): decoded here, so no frame waits on one
      g.maps = await decodeMaps(T3, name, e.maps);
      parsed[name] = g;
    }
  }
  /** { key: data URL } → { key: texture } (decoded; colour maps — albedo, light, dark, mouth — in sRGB; v as glTF has it). */
  async function decodeMaps(T3, name, maps) {
    const out = {};
    for (const k of Object.keys(maps || {}).sort()) {
      const img = new Image();
      img.src = maps[k];
      await img.decode();
      const tex = new T3.Texture(img);
      tex.name = name + ':' + k;
      if (/^(albedo|light|dark|mouth)$/.test(k)) tex.colorSpace = T3.SRGBColorSpace;
      tex.flipY = false; // glTF's UV convention (tools/makehuman.py writes v flipped)
      tex.wrapS = tex.wrapT = T3.ClampToEdgeWrapping;
      tex.anisotropy = 4;
      tex.needsUpdate = true;
      tex.userData.image = img; // the source pixels (styles/_cast.js blends two of them into a tone)
      out[k] = tex;
    }
    return out;
  }

  // the rig's channels → names a model may use for them (first found wins); several names add up
  const ALIASES = {
    jawOpen: ['jawOpen', 'JawOpen', 'jaw_open', 'mouthOpen', 'viseme_aa', 'A', 'aa'],
    mouthClose: ['mouthClose', 'mouthPress', 'viseme_PP', 'mouthPressLeft', 'mouthPressRight'],
    mouthWide: ['mouthStretchLeft', 'mouthStretchRight', 'mouthWide', 'viseme_E', 'viseme_I', 'E', 'I'],
    mouthRound: ['mouthFunnel', 'mouthPucker', 'mouthRound', 'viseme_O', 'viseme_U', 'O', 'U'],
    mouthFV: ['mouthRollLower', 'mouthFV', 'viseme_FF'],
    mouthTeeth: ['mouthTeeth', 'viseme_SS', 'mouthUpperUpLeft', 'mouthUpperUpRight'],
    smile: ['mouthSmileLeft', 'mouthSmileRight', 'mouthSmile', 'smile', 'Smile'],
    browUp: ['browInnerUp', 'browOuterUpLeft', 'browOuterUpRight', 'browUp', 'BrowsUp'],
    browDown: ['browDownLeft', 'browDownRight', 'browDown', 'BrowsDown'],
    squint: ['eyeSquintLeft', 'eyeSquintRight', 'cheekSquintLeft', 'cheekSquintRight', 'squint'],
    blinkL: ['eyeBlinkLeft', 'eyeBlink_L', 'blinkL', 'Blink_Left', 'eyesClosed', 'blink'],
    blinkR: ['eyeBlinkRight', 'eyeBlink_R', 'blinkR', 'Blink_Right', 'eyesClosed', 'blink'],
  };
  /**
   * The model's morph names each rig channel drives: { channel: [names present in `dict`] } — every ARKit-style pair
   * (Left / Right) is taken whole; otherwise the first alias found. Pure.
   */
  function rigMap(names) {
    const have = new Set(names),
      out = {};
    for (const [ch, list] of Object.entries(ALIASES)) {
      const found = list.filter(n => have.has(n));
      if (!found.length) continue;
      const paired = found.filter(n => /Left$|Right$/.test(n));
      out[ch] = paired.length >= 2 ? paired.slice(0, 2) : [found[0]];
    }
    return out;
  }

  const isSkin = (m, name) => {
    const n = (name + ' ' + (m.name || '')).toLowerCase();
    return /skin|body|face/.test(n) && !/hair|eye|lash|brow/.test(n);
  };
  /** A model's material made for its name: skin, hair, eye (others are kept as the file has them). */
  function treat(T3, m, name) {
    const n = (name + ' ' + (m.name || '')).toLowerCase(),
      keep = {};
    for (const k of ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'aoMap', 'emissiveMap', 'alphaMap', 'transparent', 'opacity', 'alphaTest', 'side', 'skinning']) if (m[k] != null) keep[k] = m[k];
    if (/skin|body|face/.test(n) && !/hair|eye|lash|brow/.test(n)) {
      const sk = REAL.skin && REAL.skin.material ? REAL.skin.material({ tone: m.color && '#' + m.color.getHexString(), map: m.map, normalMap: m.normalMap, roughness: m.roughness, name: m.name, model: true }) : null;
      if (sk && sk !== m) {
        if (m.map && !sk.map) {
          // a shared skin material must not take one model's texture: a copy carries it
          const c = sk.clone();
          c.onBeforeCompile = sk.onBeforeCompile;
          c.customProgramCacheKey = sk.customProgramCacheKey;
          c.map = m.map;
          c.color.set('#ffffff');
          if (m.normalMap) c.normalMap = m.normalMap;
          c.userData = Object.assign({}, sk.userData);
          return c;
        }
        return sk;
      }
      return m;
    }
    if (/hair|lash|brow|fur/.test(n)) {
      if (REAL.hair && REAL.hair.material) return REAL.hair.material(Object.assign({ color: m.color && '#' + m.color.getHexString(), name: m.name }, keep)) || m;
      const h = new T3.MeshPhysicalMaterial(Object.assign({ color: m.color, roughness: 0.45, sheen: 1, sheenColor: new T3.Color('#ffffff').lerp(m.color || new T3.Color(1, 1, 1), 0.5), sheenRoughness: 0.35, side: T3.DoubleSide, alphaTest: m.alphaTest || (m.map || m.alphaMap ? 0.4 : 0) }, keep));
      h.userData.env = true;
      return h;
    }
    if (/eye|cornea|iris|sclera/.test(n)) {
      const e = new T3.MeshPhysicalMaterial(Object.assign({ color: m.color, roughness: 0.15, clearcoat: 1, clearcoatRoughness: 0.03 }, keep));
      e.userData.env = true;
      return e;
    }
    return m;
  }

  /** The subject a model file makes, registered under 'model:<file>' the first time a shot names it. */
  function subject(file, spec) {
    const id = 'model:' + file,
      o = (spec && spec.options) || {};
    if (REAL.subjects[id]) return id;
    REAL.subjects[id] = {
      name: id,
      model: file,
      hidden: true,
      about: `the model file ${file}`,
      height: o.height || 1.7,
      wide: o.wide || 0.5,
      focus: [0, (o.height || 1.7) * 0.9, 0.1],
      build(ctx) {
        const { T3, o: opt, S, rng } = ctx,
          g = parsed[file];
        if (!g) throw new Error(`model ${file}: not embedded — name it as  model: '${file}'  in the scene file (build.py embeds what it finds)`);
        const scene = T3.SkeletonUtils ? T3.SkeletonUtils.clone(g.scene) : g.scene.clone(true),
          height = opt.height || 1.7,
          root = new T3.Group(),
          morphMeshes = [];
        scene.traverse(n => {
          if (!n.isMesh) return;
          n.castShadow = n.receiveShadow = true;
          // options.skin: { tone, age, oil, freckles, maps: 'makehuman', detail } — the skin model of styles/_skin.js on the
          // model's skin materials (a MakeHuman-UV'd mesh wears the scan-baked maps); without it, as the file has them
          const sk = opt.skin && REAL.skin && REAL.skin.params ? ctx.mat('skin', REAL.skin.params(opt.skin)) : null,
            tr = m => (sk && isSkin(m, n.name) ? sk : treat(T3, m, n.name));
          n.material = Array.isArray(n.material) ? n.material.map(tr) : tr(n.material);
          if (n.morphTargetDictionary) morphMeshes.push(n);
        });
        scene.updateMatrixWorld(true);
        const box = new T3.Box3().setFromObject(scene),
          size = box.getSize(new T3.Vector3()),
          k = height / Math.max(1e-6, size.y);
        scene.scale.multiplyScalar(k);
        scene.position.set(-((box.min.x + box.max.x) / 2) * k, -box.min.y * k, -((box.min.z + box.max.z) / 2) * k);
        root.add(scene);
        // animation: a clip at scene time, or a held pose
        const clips = g.animations || [],
          pick = c => (typeof c === 'number' ? clips[c] : clips.find(x => x.name === c)),
          want = opt.pose ? opt.pose[0] : opt.clip,
          clip = want != null ? pick(want) : null;
        if (want != null && !clip) throw new Error(`model ${file}: no animation clip ${JSON.stringify(want)} (have: ${clips.map(c => c.name).join(', ') || 'none'})`);
        const mixer = clip ? new T3.AnimationMixer(scene) : null;
        if (mixer) mixer.clipAction(clip).play();
        // the face: the rig's weights onto the model's own morph names
        const names = [...new Set(morphMeshes.flatMap(m => Object.keys(m.morphTargetDictionary)))],
          map = rigMap(names),
          C = REAL.cast,
          rig =
            C && (opt.lips || opt.act || opt.face || Object.keys(map).some(c => c.startsWith('blink')))
              ? {
                  mouth: opt.lips && R.kinetic && S && S.words ? R.kinetic.mouthOf(S) : null,
                  words: S && S.words,
                  poses: opt.act === 'auto' && R.kinetic && S ? R.kinetic.act(S.words, Object.keys(C.EXPR)) : null,
                  face: opt.face,
                  seed: Math.floor(rng() * 1e5),
                  blink: opt.blink !== false && (map.blinkL || map.blinkR) ? true : false,
                }
              : null,
          speed = opt.speed == null ? 1 : opt.speed;
        const setMorph = (name, v) => {
          for (const m of morphMeshes) {
            const i = m.morphTargetDictionary[name];
            if (i != null) m.morphTargetInfluences[i] = v;
          }
        };
        return {
          root,
          head: null,
          update(t) {
            if (mixer) mixer.setTime(opt.pose ? opt.pose[1] || 0 : Math.max(0, t) * speed);
            for (const m of morphMeshes) m.morphTargetInfluences.fill(0);
            const held = C && opt.morphs ? C.faceKeys(opt.morphs, t) : opt.morphs || {};
            for (const n in held) setMorph(n, held[n]);
            if (rig) {
              const W = C.faceAt(rig, t).weights;
              for (const ch in map) if (W[ch]) for (const n of map[ch]) setMorph(n, Math.min(1, W[ch]));
            }
          },
        };
      },
    };
    return id;
  }

  REAL.gltf = { preload, subject, rigMap, ALIASES, parsed, pending: () => Object.keys(embedded()).some(n => !parsed[n]) };
})(typeof window !== 'undefined' ? window.Reel : globalThis.Reel);
