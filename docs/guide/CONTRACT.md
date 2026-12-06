# Writing a part of the Hebrew guide (docs/guide/parts/*.html)

The guide is ONE complete Hebrew reference to everything in Reely, for the owner of the repository (a Hebrew speaker who
directs videos with it). It is assembled from fragments into docs/reely-guide.html (RTL) and a PDF.

Rules for a fragment:
- A fragment is plain HTML with NO <html>/<head>/<body>/<style>: only `<section class="chapter" id="ch-NN">` blocks,
  one per chapter, each starting with `<h2>NN. title</h2>`; subsections `<h3 id="...">`, rarely `<h4>`.
- Prose in clear, natural Hebrew (not machine-literal). Every command, key, option, file name, value, anchor, code
  sample stays in English inside `<code>` (inline) or `<pre><code>…</code></pre>` (blocks; escape < > & as entities).
- Tables: `<table><thead><tr><th>…</th></tr></thead><tbody>…</tbody></table>`. Keep English keys in `<code>`.
- Callouts: `<div class="tip">…</div>` (a tip), `<div class="warn">…</div>` (a pitfall / rule).
- A figure: `<figure><img src="img/<file>" alt="…"><figcaption>…</figcaption></figure>` — only images that exist in
  docs/img/ (readme-blocks.webp readme-camera.webp readme-effects.webp readme-cast.webp readme-type.webp readme-videos.webp
  readme-showreel.webp readme-tension.webp readme-colorscript.webp readme-eyetrace.webp, style-<name>.webp for the 19 styles,
  palette-<name>.webp, real-*.webp, realistic.jpg, sheet.webp) or docs/ (../styles.png, ../palettes.png, ../sheet.png as
  `img/../styles.png` is NOT allowed — use `styles.png`, `palettes.png`, `sheet.png` which will be copied beside).
- COMPLETE and ACCURATE: cover every option, key, default and value of your chapters. Sources of truth, in this order:
  the code and `--help` output (`./reely <cmd> --help`, python3.10 is at
  /tmp/claude-0/-home-user-reely/9d5b1209-ac67-5089-9b6d-9e5c09973526/scratchpad/venv310/bin/python), CLAUDE.md (the
  generated catalog at its end is exact), README.md, SKILL.md, docs/*.md. Do not invent anything; when unsure, check
  the code. Prefer tables for lists of keys/options.
- Do not edit any other file in the repository. Do not commit. Write only your own fragment file(s).
- When done, reply with the file path(s), the chapter titles, and a line count.
