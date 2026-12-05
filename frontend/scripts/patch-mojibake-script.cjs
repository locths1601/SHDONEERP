const fs = require('fs');
const path = require('path');

const target = path.resolve(__dirname, '..', 'scripts', 'fix-mojibake.cjs');
let s = fs.readFileSync(target, 'utf8');

const pairRegex = 'const MOJIBAKE_PAIR = /[\\u00a0-\\u00ff][\\u0080-\\u00bf]/g;';
s = s.replace(/const MOJIBAKE_PAIR = \/\[[^\]]*\]\[[^\]]*\]\/g;/, pairRegex);

s = s.replace(
  /if \(broken\.includes\('[^']*'\)\) return null;/,
  "if (broken.includes('\\ufffd')) return null;"
);
s = s.replace(
  /if \(restored\.includes\('[^']*'\)\) return null;/,
  "if (restored.includes('\\ufffd')) return null;"
);

fs.writeFileSync(target, s, 'utf8');

console.log(
  s
    .split('\n')
    .filter((l) => l.includes('MOJIBAKE_PAIR =') || l.includes('ufffd'))
    .join('\n')
);