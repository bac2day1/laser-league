import esbuild from 'esbuild';
import fs from 'node:fs';

// Dev-only animation contact sheet (not part of the game bundle). Writes dist/at<stamp>.html + .js (unique names defeat the
// browser tool's cache), copies assets/ to dist/assets, prints the URL.
// Query: ?from=0&n=40&cols=8&t=0.35&view=38&cell=px&v=<cache-buster>
fs.mkdirSync('dist', { recursive: true });
for (const f of fs.readdirSync('dist')) if (/^at[0-9a-z]+\.(html|js)$/.test(f)) fs.rmSync(`dist/${f}`);
const stamp = Date.now().toString(36);
await esbuild.build({ entryPoints: ['client/animtest/animtest.js'], bundle: true, format: 'esm', outfile: `dist/at${stamp}.js`, target: 'es2022', minify: false, logLevel: 'warning' });
fs.writeFileSync(`dist/at${stamp}.html`, fs.readFileSync('client/animtest/animtest.html', 'utf8').replace('animtest.js', `at${stamp}.js`));
if (fs.existsSync('assets')) fs.cpSync('assets', 'dist/assets', { recursive: true });
console.log(`Done animtest -> http://localhost:8080/at${stamp}.html?v=${stamp}`);
