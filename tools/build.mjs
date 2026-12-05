import esbuild from 'esbuild';
import fs from 'node:fs';
import path from 'node:path';

const watch = process.argv.includes('--watch');
fs.mkdirSync('dist', { recursive: true });
await import('./build-kaykit-scene.mjs');
const copy = () => {
  for (const f of ['index.html', 'style.css']) fs.copyFileSync(path.join('client', f), path.join('dist', f));
  for (const f of ['kaykit.html', 'kaykit.css']) fs.copyFileSync(path.join('client', f), path.join('dist', f));
  if (fs.existsSync('assets')) fs.cpSync('assets', path.join('dist', 'assets'), { recursive: true });
};
const opts = {
  entryPoints: ['client/main.js'], bundle: true, format: 'esm', outfile: 'dist/app.js', target: 'es2022',
  minify: !watch, sourcemap: watch, logLevel: 'info',
  plugins: [{ name: 'copy', setup(b) { b.onEnd(copy); } }],
};
if (watch) { const ctx = await esbuild.context(opts); await ctx.watch(); console.log('watching...'); } else {
  await esbuild.build(opts);
}
await import('./build-kaykit-catalog.mjs');
await esbuild.build({
  entryPoints: ['client/kaykit.js'], bundle: true, format: 'esm', outfile: 'dist/kaykit.js',
  target: 'es2022', minify: !watch, sourcemap: watch, logLevel: 'info',
});
