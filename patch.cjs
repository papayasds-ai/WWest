const fs=require('fs');
function patch(f, edits){ let s=fs.readFileSync(f,'utf8'); fs.copyFileSync(f,f+'.before-clinic');
  for(const [re,to] of edits){ if(!re.test(s)) throw new Error('missing '+re+' in '+f); s=s.replace(re,to); } fs.writeFileSync(f,s); }
patch('src/world/interiors.ts', [
 [/case 'BLACKSMITH':/, `case 'BLACKSMITH': {
        const wall = back + 0.12, ax = x + w * 0.12, az = z - d * 0.08;
        // anvil on a stump, with hammer
        this.round(M.walnut, ax, floor + 0.32, az, 0.34, 0.64);
        this.box(M.iron, ax, floor + 0.72, az, 0.32, 0.16, 0.26);
        this.box(M.iron, ax, floor + 0.89, az, 0.82, 0.18, 0.3);
        this.box(M.oak, ax + 0.1, floor + 1.01, az, 0.45, 0.05, 0.05);
        this.box(M.dark, ax - 0.14, floor + 1.02, az, 0.1, 0.09, 0.2);
        // tool rail with tongs and hammers, horseshoes above
        this.box(M.walnut, x, floor + 1.95, wall, 2.6, 0.12, 0.1);
        for (let i = 0; i < 8; i++) {
          const px = x - 1.1 + i * 0.31;
          this.box(i % 2 ? M.oak : M.iron, px, floor + 1.55, wall + 0.08, 0.05, 0.68, 0.04);
          this.box(M.iron, px, floor + 1.2, wall + 0.08, i % 2 ? 0.22 : 0.12, 0.11, 0.07);
        }
        for (let i = 0; i < 6; i++) {
          const px = x - 1.0 + i * 0.4;
          for (const s of [-0.08, 0.08]) this.box(M.iron, px + s, floor + 2.42, wall, 0.045, 0.2, 0.04);
          this.box(M.iron, px, floor + 2.53, wall, 0.2, 0.045, 0.04);
        }
        // forge hood, quench barrel and coal heap
        this.box(M.iron, x + w * 0.28, floor + 1.95, back + 0.68, 1.5, 0.5, 1.0);
        this.box(M.iron, x + w * 0.28, floor + 3.1, back + 0.5, 0.45, 1.8, 0.45);
        this.round(M.oak, x + w * 0.38, floor + 0.42, az, 0.38, 0.84);
        for (const hy of [0.18, 0.68]) this.round(M.iron, x + w * 0.38, floor + hy, az, 0.395, 0.05);
        for (let i = 0; i < 9; i++) this.shape('ball', i % 4 ? M.dark : M.iron, x + w * 0.4 + (i % 3) * 0.22 - 0.3, floor + 0.11 + (i > 5 ? 0.14 : 0), back + 1.6 + Math.floor(i / 3) * 0.17, 0.15, 0.12, 0.14);
        this.lamp(x, ceiling, z + d * 0.08, 0.65, 34);
      }`],
 [/case 'HOSPITAL':/, `case 'HOSPITAL': {
        for (let px = x - w / 2 + 0.6; px < x + w / 2 - 0.5; px += 0.5) this.box(M.oak, px, floor + 0.045, z, 0.485, 0.02, d - 1);
        // medicine shelves on the back wall
        for (const sy of [1.2, 1.65, 2.1]) {
          this.box(M.walnut, x, floor + sy, back + 0.2, 2.4, 0.06, 0.26);
          for (let i = 0; i < 11; i++) {
            const px = x - 1.05 + i * 0.21;
            this.round(i % 3 ? M.glass : M.copper, px, floor + sy + 0.13, back + 0.2, 0.06, 0.2);
            this.round(M.cream, px, floor + sy + 0.25, back + 0.2, 0.035, 0.05);
          }
        }
        // washstand and instrument table
        const sx = x + w * 0.38, sz = z + d * 0.08;
        this.box(M.walnut, sx, floor + 0.42, sz, 0.6, 0.84, 0.6);
        this.round(M.cream, sx, floor + 0.9, sz, 0.24, 0.12);
        this.round(M.glass, sx - 0.18, floor + 1.02, sz + 0.22, 0.07, 0.3);
        this.box(M.linen, x - w * 0.38, floor + 0.82, sz, 0.55, 0.05, 0.9);
        for (const dz of [-0.35, 0.35]) this.box(M.iron, x - w * 0.38, floor + 0.4, sz + dz, 0.45, 0.8, 0.05);
        for (let i = 0; i < 5; i++) this.box(M.iron, x - w * 0.38, floor + 0.87, sz - 0.3 + i * 0.15, 0.3, 0.025, 0.03);
        this.lamp(x, ceiling, z, 0.7, 40);
      }`],
]);
patch('src/world/settlement.ts', [[/  if \(title === 'SALOON'\) \{/, `  if (title === 'BLACKSMITH') {
    fixture(x + width * 0.12, z - depth * 0.08, 0.85, 0.7);
    fixture(x + width * 0.38, z - depth * 0.08, 0.8, 0.8);
  }
  if (title === 'HOSPITAL') for (const side of [-1, 1]) fixture(x + side * width * 0.38, z + depth * 0.08, 0.6, 0.9);
  if (title === 'SALOON') {`]]);
