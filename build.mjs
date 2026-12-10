import * as esbuild from 'esbuild';
import fs from 'fs';
const entry = process.argv[2] || 'src/main.js', out = process.argv[3] || 'index.html', tpl = process.argv[4] || 'src/template.html';
const r = await esbuild.build({ entryPoints: [entry], bundle: true, minify: true, format: 'iife', write: false, target: 'es2020', legalComments: 'none' });
const js = r.outputFiles[0].text.replace(/<\/script/gi, '<\\/script');
const html = fs.readFileSync(tpl, 'utf8').replace('%BUILD%', String(Date.now())).replace('<!--SCRIPT-->', () => '<script>' + js + '</script>');
fs.writeFileSync(out, html);
console.log(out, (html.length / 1024).toFixed(0) + 'KB');
