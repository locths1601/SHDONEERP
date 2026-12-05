/**
 * Tool tĩnh: xoá các import/biến không được sử dụng (TS6133) một cách chính xác.
 *
 * Dùng TypeScript LanguageService để lấy chính xác vị trí identifier bị báo
 * "never read", sau đó gỡ binding tương ứng khỏi câu lệnh import hoặc
 * destructuring pattern. Vị trí xoá được tính từ danh sách phần tử trong AST
 * nên không để lại dấu phẩy "thừa" gây lỗi cú pháp.
 *
 * Chạy: node scripts/remove-unused-imports.cjs
 */
const fs = require('fs');
const path = require('path');
const ts = require('typescript');

const projectDir = path.resolve(__dirname, '..');
const configPath = path.join(projectDir, 'tsconfig.json');

const configFile = ts.readConfigFile(configPath, ts.sys.readFile);
const parsed = ts.parseJsonConfigFileContent(configFile.config, ts.sys, projectDir);

const host = {
  getScriptFileNames: () => parsed.fileNames,
  getScriptVersion: () => '1',
  getScriptSnapshot: (fileName) => {
    if (!ts.sys.fileExists(fileName)) return undefined;
    return ts.ScriptSnapshot.fromString(ts.sys.readFile(fileName) || '');
  },
  getCurrentDirectory: () => projectDir,
  getCompilationSettings: () => parsed.options,
  getDefaultLibFileName: (options) => ts.getDefaultLibFilePath(options),
  fileExists: ts.sys.fileExists,
  readFile: ts.sys.readFile,
  readDirectory: ts.sys.readDirectory,
  directoryExists: ts.sys.directoryExists,
  getDirectories: ts.sys.getDirectories,
};

const languageService = ts.createLanguageService(host, ts.createDocumentRegistry());

const diagnostics = [];
for (const fileName of parsed.fileNames) {
  for (const d of languageService.getSemanticDiagnostics(fileName)) {
    if (d.code === 6133 && typeof d.start === 'number') {
      // LanguageService không gắn `fileName` trực tiếp; path nằm ở `d.file`.
      diagnostics.push({
        fileName: d.file ? d.file.fileName : fileName,
        start: d.start,
        length: d.length,
        sourceFile: d.file,
      });
    }
  }
}

if (diagnostics.length === 0) {
  console.log('Không còn TS6133 nào cần xử lý.');
  process.exit(0);
}

const byFile = new Map();
for (const d of diagnostics) {
  if (!byFile.has(d.fileName)) byFile.set(d.fileName, []);
  byFile.get(d.fileName).push(d);
}

/** Tìm node nhỏ nhất chứa vị trí `pos`. */
function findNodeAt(sourceFile, pos) {
  let result = sourceFile;
  const visit = (node) => {
    if (node.getStart(sourceFile) <= pos && pos < node.getEnd()) {
      result = node;
      node.forEachChild(visit);
    }
  };
  sourceFile.forEachChild(visit);
  return result;
}

/**
 * Tính vùng cần xoá cho một phần tử trong danh sách (import specifier hoặc
 * binding element).
 *
 * Chỉ xoá đúng phần tử đó, kèm đúng một dấu phẩy liền kề (ưu tiên dấu phẩy
 * phía sau, nếu không có thì dùng dấu phẩy phía trước).
 */
function removalRangeForListElement(elements, index, sourceFile, sourceText) {
  const element = elements[index];
  const start = element.getStart(sourceFile);
  const end = element.getEnd();

  if (elements.length === 1) return { start, end };

  // Dấu phẩy phía sau (bao gồm khoảng trắng trước nó)
  const after = sourceText.slice(end);
  const trailingComma = /^\s*,/.exec(after);
  if (trailingComma) {
    return { start, end: end + trailingComma[0].length };
  }

  // Không có dấu phẩy phía sau -> lấy dấu phẩy phía trước
  const before = sourceText.slice(0, start);
  const leadingComma = /,\s*$/.exec(before);
  if (leadingComma) {
    return { start: start - leadingComma[0].length, end };
  }

  return { start, end };
}

let changedFiles = 0;
let removedBindings = 0;

for (const [filePath, diags] of byFile) {
  // LanguageService trả về path dùng dấu `/`, còn `ts.sys.readFile` trên
  // Windows cần path gốc. Chuẩn hoá về dạng native trước khi đọc/ghi file.
  const nativePath = filePath.replace(/\//g, path.sep);
  const sourceText = ts.sys.readFile(nativePath);
  if (sourceText === undefined) continue;

  const sourceFile = diags[0].sourceFile;
  if (!sourceFile) continue;

  const edits = [];
  const handledStarts = new Set();

  // --- Nhóm 1: import declaration ---
  const importDecls = new Map();
  for (const d of diags) {
    const node = findNodeAt(sourceFile, d.start);
    let clause = null;
    let specifier = null;

    if (ts.isImportSpecifier(node) || ts.isImportSpecifier(node.parent)) {
      specifier = ts.isImportSpecifier(node) ? node : node.parent;
      // ImportSpecifier.parent = NamedImports, .parent.parent = ImportClause
      clause = specifier.parent.parent;
    } else if (ts.isImportClause(node) || ts.isImportClause(node.parent)) {
      clause = ts.isImportClause(node) ? node : node.parent;
    } else {
      continue;
    }

    const importDecl = clause.parent;
    const key = importDecl.getStart(sourceFile);
    if (!importDecls.has(key)) {
      importDecls.set(key, { importDecl, clause, specifiers: [], defaultUnused: false });
    }
    const entry = importDecls.get(key);
    if (specifier) entry.specifiers.push(specifier);
    else entry.defaultUnused = true;
  }

  for (const entry of importDecls.values()) {
    const { importDecl, clause, specifiers } = entry;
    const named = clause.namedBindings;
    const namedElements = named && named.elements ? Array.from(named.elements) : [];

    const unusedElements = namedElements.filter((el) =>
      specifiers.some((s) => s.getStart(sourceFile) === el.getStart(sourceFile))
    );

    const defaultUnused = !!clause.name && entry.defaultUnused;

    // Không còn binding nào được dùng -> xoá cả import declaration
    const allUnused =
      namedElements.length > 0 && unusedElements.length === namedElements.length;

    if (allUnused && !defaultUnused) {
      edits.push({
        start: importDecl.getStart(sourceFile),
        end: importDecl.getEnd(),
        text: '',
      });
      removedBindings += namedElements.length;
      continue;
    }

    if (defaultUnused && namedElements.length === 0) {
      edits.push({
        start: importDecl.getStart(sourceFile),
        end: importDecl.getEnd(),
        text: '',
      });
      removedBindings++;
      continue;
    }

    if (defaultUnused) {
      // Bỏ default import, giữ named import.
      // Cần gộp luôn dấu phẩy ngay sau default binding, ví dụ
      // `import React, { useState } from 'react'` -> `import { useState } from 'react'`.
      const defaultName = clause.name;
      let end = defaultName.getEnd();
      const afterDefault = sourceText.slice(end);
      const commaMatch = /^\s*,/.exec(afterDefault);
      if (commaMatch) {
        end += commaMatch[0].length;
      }
      edits.push({ start: clause.getStart(sourceFile), end, text: '' });
      removedBindings++;
    }

    // Xoá từng named specifier không dùng (xoá từ cuối về đầu để index ổn định)
    for (const el of unusedElements) {
      const index = namedElements.indexOf(el);
      const range = removalRangeForListElement(namedElements, index, sourceFile, sourceText);
      edits.push({ start: range.start, end: range.end, text: '' });
      handledStarts.add(el.getStart(sourceFile));
      removedBindings++;
    }
  }

  // --- Nhóm 2 & 3: binding element / khai báo biến ---
  // Cố ý KHÔNG tự động gỡ: việc bỏ binding trong destructuring của tham số hàm
  // sẽ làm thay đổi public API của component (props không còn được nhận).
  // Các trường hợp này phải được xử lý tay theo nghiệp vụ.

  if (!edits.length) continue;

  // Loại trùng lặp
  const unique = new Map();
  for (const e of edits) unique.set(`${e.start}:${e.end}`, e);
  const ordered = [...unique.values()].sort((a, b) => b.start - a.start);

  let result = sourceText;
  for (const e of ordered) {
    result = result.slice(0, e.start) + e.text + result.slice(e.end);
  }

  // Kiểm tra cú pháp sau khi sửa
  const parseResult = ts.createSourceFile(
    nativePath,
    result,
    ts.ScriptTarget.Latest,
    true,
    nativePath.endsWith('.tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS
  );
  const parseErrors = parseResult.parseDiagnostics || [];
  if (parseErrors.length > 0) {
    console.log(`Bỏ qua ${filePath}: lỗi cú pháp sau khi sửa (${parseErrors.length}).`);
    continue;
  }

  fs.writeFileSync(nativePath, result, 'utf8');
  changedFiles++;
}

console.log(`Đã cập nhật ${changedFiles} file, gỡ ${removedBindings} binding không dùng.`);
