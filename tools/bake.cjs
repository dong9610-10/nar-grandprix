// node tools/bake.cjs <name> [previewOnly]  -> tools/out/<name>.{pos,uv,idx}.bin, <name>.jpg, <name>.png (preview)
const { chromium } = require('playwright');
const fs = require('fs'), path = require('path');
(async () => {
  const names = process.argv.slice(2);
  const cfgs = (await import(path.resolve(__dirname, 'dogs.mjs'))).default;
  fs.mkdirSync(path.join(__dirname, 'out'), { recursive: true });
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  for (const name of names) {
    const cfg = cfgs[name]; if (!cfg) { console.log('no cfg', name); continue; }
    const p = await b.newPage({ viewport: { width: 1500, height: 500 } });
    p.on('console', m => { if (m.type() === 'error') console.log('page:', m.text()); });
    await p.goto('http://localhost:8765/tools/bake.html');
    await p.waitForFunction(() => window.bake);
    const t0 = Date.now();
    const r = await p.evaluate(c => window.bake(c), cfg);
    const o = path.join(__dirname, 'out', name);
    for (const k of ['pos', 'uv', 'idx', 'fur']) fs.writeFileSync(`${o}.${k}.bin`, Buffer.from(r[k], 'base64'));
    fs.writeFileSync(`${o}.jpg`, Buffer.from(r.tex.split(',')[1], 'base64'));
    fs.writeFileSync(`${o}.info.json`, JSON.stringify(r.info, null, 1));
    if (r.nrm) fs.writeFileSync(`${o}.nrm.jpg`, Buffer.from(r.nrm.split(',')[1], 'base64'));
    await p.evaluate(r => window.preview(r), r);
    await p.screenshot({ path: `${o}.png` });
    if (cfg.focus) { await p.evaluate(([r, f]) => window.preview(r, true, f), [r, cfg.focus]); await p.screenshot({ path: `${o}.face.png` }); }
    console.log(name, ((Date.now() - t0) / 1000).toFixed(1) + 's', JSON.stringify(r.info.after), r.info.tiles.length, 'mats');
    await p.close();
  }
  await b.close();
})();
