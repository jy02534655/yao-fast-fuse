// 审计源码中包含 HTML 的函数，防止模板重新散落回业务逻辑分片。
const fs = require('fs');
const path = require('path');
const acorn = require('acorn');

const ROOT = path.resolve(__dirname, '..');
const SRC = path.join(ROOT, 'src');
const HTML_RE = /<(?:div|button|span|select|option|table|tr|td|footer|h3|label|input|a|b|i|em|strong|small|br|hr|pre|code)\b/;

function auditFile(file) {
  const text = fs.readFileSync(path.join(SRC, file), 'utf8');
  const ast = acorn.parse(text, { ecmaVersion: 2020, locations: true });
  const rows = [];
  let parent = null;
  (function walk(node) {
    if (!node || typeof node !== 'object') return;
    if (/Function(?:Declaration|Expression)|ArrowFunctionExpression/.test(node.type)) {
      const source = text.slice(node.start, node.end);
      if (HTML_RE.test(source)) {
        const name = node.id && node.id.name
          || (parent && parent.id && parent.id.name)
          || (parent && parent.key && parent.key.name)
          || '(匿名回调)';
        rows.push({
          name,
          start: node.loc.start.line,
          end: node.loc.end.line,
          marks: (source.match(/data-yp=/g) || []).length,
        });
      }
    }
    const previous = parent;
    parent = node;
    Object.keys(node).forEach(key => {
      if (['loc', 'start', 'end'].includes(key)) return;
      const value = node[key];
      if (Array.isArray(value)) value.forEach(child => walk(child));
      else if (value && value.type) walk(value);
    });
    parent = previous;
  })(ast);
  return rows;
}

const files = [];
(function listJs(dir, prefix) {
  fs.readdirSync(dir, { withFileTypes: true }).forEach(ent => {
    const rel = prefix ? `${prefix}/${ent.name}` : ent.name;
    if (ent.isDirectory()) return listJs(path.join(dir, ent.name), rel);
    if (ent.isFile() && ent.name.endsWith('.js')) files.push(rel);
  });
})(SRC, '');
files.sort();
for (const file of files) {
  const rows = auditFile(file);
  if (!rows.length) continue;
  console.log(file);
  rows.forEach(row => console.log(`  ${row.name}:${row.start}-${row.end} data-yp=${row.marks}`));
}
