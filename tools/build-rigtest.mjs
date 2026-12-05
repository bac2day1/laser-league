import esbuild from 'esbuild';
import fs from 'node:fs';

// Dev-only pages (not part of the game bundle). Writes dist/<pre><stamp>.html with unique names (the browser tool caches aggressively) and prints the URLs.
//   rt  rig weights/poses on the cat           rs  robot contact sheets (client/rigtest/robotsheet.js: ?cells=run@0,sim:walk  cols cell teams q yaw zoom paint glb=raw)
//   rc  gameplay-distance crowd + timing test (client/rigtest/crowdtest.js: ?n=8&px=50&q=1)
fs.mkdirSync('dist', { recursive: true });
for (const f of fs.readdirSync('dist')) if (/^(rt|rs|rc|rr|rf)[0-9a-z]+(_.*)?\.(html|js|glb)$/.test(f)) fs.rmSync(`dist/${f}`);
const stamp = Date.now().toString(36);
for (const [pre, entry, html] of [['rt', 'client/rigtest/rigtest.js', 'client/rigtest/rigtest.html'], ['rs', 'client/rigtest/robotsheet.js', 'client/rigtest/robotsheet.html'], ['rc', 'client/rigtest/crowdtest.js', 'client/rigtest/crowdtest.html'], ['rr', 'client/rigtest/roottest.js', 'client/rigtest/roottest.html'], ['rf', 'client/rigtest/faces.js', 'client/rigtest/faces.html']]) {
  await esbuild.build({ entryPoints: [entry], bundle: true, format: 'esm', outfile: `dist/${pre}${stamp}.js`, target: 'es2022', minify: false, logLevel: 'warning' });
  fs.writeFileSync(`dist/${pre}${stamp}.html`, fs.readFileSync(html, 'utf8').replace(/(rigtest|robotsheet|crowdtest|roottest|faces)\.js/, `${pre}${stamp}.js`));
}
if (fs.existsSync('assets')) fs.cpSync('assets', 'dist/assets', { recursive: true });
for (const f of fs.readdirSync('assets/tripo')) if (/^robo.*\.glb$/.test(f)) fs.copyFileSync(`assets/tripo/${f}`, `dist/rt${stamp}_${f}`);
console.log(`Done  rt http://localhost:8080/rt${stamp}.html   rs http://localhost:8080/rs${stamp}.html   rc http://localhost:8080/rc${stamp}.html`);
