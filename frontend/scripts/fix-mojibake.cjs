/**
 * Tool sửa lỗi mojibake (UTF-8 bị giải mã nhầm thành Windows-1252 / Latin-1).
 *
 * Nguyên nhân: file được ghi bằng UTF-8, nhưng nội dung lại là chuỗi đã bị
 * giải mã sai (byte UTF-8 bị đọc theo bảng mã 1-byte). Khi đó file vẫn là
 * UTF-8 hợp lệ, nên trình soạn thảo không báo lỗi — nhưng chuỗi hiển thị ra
 * như "Nháº­p tá»« khÃ³a..." thay vì "Nhập từ khóa...".
 *
 * Cách sửa: lấy nội dung file (đã là UTF-8 hợp lệ), mã hoá NGƯỢC lại về byte
 * gốc theo bảng Windows-1252, rồi giải mã byte đó theo UTF-8.
 *
 * Bảng Windows-1252 khác Latin-1 ở dải 0x80–0x9F (có ký tự riêng như
 * '€' (0x80), 'ƒ' (0x83), '…' (0x85), '‘' (0x91), '’' (0x92),
 * '‹' (0x8B), '›' (0x9B)). Vì vậy bắt buộc phải dùng bảng Windows-1252;
 * dùng 'latin1' sẽ làm hỏng các ký tự này và khiến script bỏ qua file.
 *
 * Chạy:  node scripts/fix-mojibake.cjs           (sửa)
 * Kiểm:  node scripts/fix-mojibake.cjs --check   (chỉ báo cáo)
 */
const fs = require('fs');
const path = require('path');

const projectDir = path.resolve(__dirname, '..');
const srcDir = path.join(projectDir, 'src');
const checkOnly = process.argv.includes('--check');

/**
 * Bảng mã Windows-1252: byte -> ký tự Unicode, cho dải 0x80–0x9F.
 * 0x81, 0x8D, 0x8F, 0x90, 0x9D không được định nghĩa trong cp1252.
 */
const CP1252_SPECIALS = {
  0x80: '€', 0x82: '‚', 0x83: 'ƒ', 0x84: '„',
  0x85: '…', 0x86: '†', 0x87: '‡', 0x88: 'ˆ',
  0x89: '‰', 0x8a: 'Š', 0x8b: '‹', 0x8c: 'Œ',
  0x8e: 'Ž', 0x91: '‘', 0x92: '’', 0x93: '“',
  0x94: '”', 0x95: '•', 0x96: '–', 0x97: '—',
  0x98: '˜', 0x99: '™', 0x9a: 'š', 0x9b: '›',
  0x9c: 'œ', 0x9e: 'ž', 0x9f: 'Ÿ',
};

/** Bảng đảo: ký tự Unicode -> byte Windows-1252. */
const CP1252_REVERSE = new Map();
for (const [byte, char] of Object.entries(CP1252_SPECIALS)) {
  CP1252_REVERSE.set(char, Number(byte));
}

/** BOM (U+FEFF) đứng đầu file: giữ nguyên, không mã hoá ngược. */
const BOM = '\uFEFF';

/**
 * Mã hoá ngược một chuỗi đã bị giải mã sai theo Windows-1252.
 * Trả về null nếu chuỗi chứa ký tự không thuộc cp1252 (trừ BOM).
 */
function encodeCp1252(text) {
  const bytes = [];
  for (const char of text) {
    const code = char.codePointAt(0);
    if (code <= 0xff) {
      bytes.push(code);
      continue;
    }
    const mapped = CP1252_REVERSE.get(char);
    if (mapped === undefined) return null;
    bytes.push(mapped);
  }
  return Buffer.from(bytes);
}

function walk(dir, acc = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === 'node_modules' || entry.name === 'dist') continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, acc);
    else if (/\.(ts|tsx|css|json|html)$/.test(entry.name)) acc.push(full);
  }
  return acc;
}

/**
 * Dấu hiệu mojibake: cặp ký tự Latin-1 liên tiếp (hay gặp trong tiếng Việt
 * bị giải mã sai) hoặc ký tự cp1252 đặc biệt đi kèm ký tự Latin-1.
 */
const MOJIBAKE_PAIR = /[\u00a0-\u00ff][\u0080-\u00bf]/g;

function countMojibakePairs(text) {
  const matches = text.match(MOJIBAKE_PAIR);
  return matches ? matches.length : 0;
}

/**
 * Thử sửa một file. Trả về nội dung đã sửa, hoặc null nếu không sửa được.
 */
function repairText(text) {
  if (text.includes('')) return null;

  // Tách BOM (nếu có) để không làm hỏng nó khi mã hoá ngược.
  const hasBom = text.startsWith(BOM);
  const body = hasBom ? text.slice(1) : text;

  const bytes = encodeCp1252(body);
  if (bytes === null) return null;

  const restored = bytes.toString('utf8');
  if (restored.includes('')) return null;

  // Chỉ chấp nhận nếu số dấu hiệu mojibake giảm rõ rệt.
  if (countMojibakePairs(restored) >= countMojibakePairs(body)) return null;

  return (hasBom ? BOM : '') + restored;
}

let fixed = 0;
let candidates = 0;

for (const file of walk(srcDir)) {
  const buffer = fs.readFileSync(file);
  const text = buffer.toString('utf8');

  // Bỏ qua file sạch.
  if (countMojibakePairs(text) === 0) continue;

  const repaired = repairText(text);
  if (repaired === null) continue;

  candidates++;
  const rel = path.relative(projectDir, file);
  if (checkOnly) {
    console.log('Cần sửa: ' + rel);
    continue;
  }

  fs.writeFileSync(file, Buffer.from(repaired, 'utf8'));
  fixed++;
  console.log('Đã sửa: ' + rel);
}

console.log(
  checkOnly
    ? 'Tổng ' + candidates + ' file cần sửa encoding.'
    : 'Đã sửa ' + fixed + '/' + candidates + ' file.'
);
