'use strict';
// Bundle le renderer (modules ES) -> build/renderer/ (un seul app.js, CSP "script-src 'self'").
const fs = require('fs');
const path = require('path');
const esbuild = require('esbuild');

const root = path.join(__dirname, '..');
const src = path.join(root, 'src', 'renderer');
const out = path.join(root, 'build', 'renderer');
const dev = process.argv.includes('--dev');
const watch = process.argv.includes('--watch');

async function main() {
  fs.rmSync(out, { recursive: true, force: true });
  fs.mkdirSync(out, { recursive: true });
  const copy = () => {
    fs.copyFileSync(path.join(src, 'index.html'), path.join(out, 'index.html'));
    fs.copyFileSync(path.join(src, 'styles', 'app.css'), path.join(out, 'app.css'));
  };
  copy();
  const opts = {
    entryPoints: [path.join(src, 'js', 'main.js')], outfile: path.join(out, 'app.js'),
    bundle: true, format: 'iife', target: 'chrome120', minify: !dev, sourcemap: dev ? 'inline' : false,
    legalComments: 'none', logLevel: 'info'
  };
  if (watch) {
    const ctx = await esbuild.context(opts);
    await ctx.watch();
    fs.watch(src, { recursive: true }, copy);
    console.log('watching…');
  } else {
    await esbuild.build(opts);
  }
}
main().catch(e => { console.error(e); process.exit(1); });
