// Turns the single-file build into a page for a Claude artifact:
//   npm run build && node scripts/artifact.mjs <out.html>
// The artifact host supplies its own <html>/<head>/<body>, so only the title,
// styles, the app container and the inlined script are kept.
import { readFileSync, writeFileSync } from 'node:fs';
const out = process.argv[2];
if (!out) throw new Error('usage: node scripts/artifact.mjs <out.html>');
const html = readFileSync(new URL('../dist/index.html', import.meta.url), 'utf8');
const styles = [...html.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/g)].map(m => m[1]).join('\n');
const script = html.match(/<script type="module"[^>]*>([\s\S]*?)<\/script>/);
// the loading message and its small script (0.12.0): shown before the game's script has been read
const preboot = html.match(/<!--preboot-->([\s\S]*?)<!--\/preboot-->/);
if (!script || !styles || !preboot) throw new Error('build output not recognised');
const page = `<!DOCTYPE html>
<meta charset="utf-8">
<title>Squeakshot</title>
<meta name="claude:search" content="Squeakshot is a cute 3D wave-survival shooter: play Biscuit, a tiny mouse with a cork popper, from a giant picnic meadow up to the front door and through the house to the basement. Your guns fire by themselves; dodge, roll and collect cheese crumbs to level up, stack new toy guns and beat ten waves of gummy critters and a giant boss in each of six areas. Works with keyboard, touch and controller.">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover, user-scalable=no">
<style>:root{color-scheme:dark}
${styles}</style>
<div id="app"></div>
${preboot[1].trim()}
<script type="module">${script[1]}</script>
`;
writeFileSync(out, page);
console.log(`artifact page written: ${out} (${(page.length / 1024).toFixed(0)} KB)`);
