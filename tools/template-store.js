// HTML 模板读取与注入：每个视图模块对应一个 src/templates/<group>.html。
// 文件内用 <!-- @template name --> / <!-- @endtemplate name --> 分区，正文逐字保留。
// 构建时把 __YP_HTML__('group/name') 替换为反引号模板，${...} 仍在原函数作用域求值。
const fs = require('fs');
const path = require('path');

const MARK = /^[ \t]*<!--\s*@(template|endtemplate)\s+([A-Za-z0-9_-]+)\s*-->[ \t]*(?:\r?\n|$)/gm;

function parseGroup(file, group) {
  const text = fs.readFileSync(file, 'utf8');
  const templates = [];
  const seen = new Set();
  let open = null;
  let lastIndex = 0;
  let match;

  MARK.lastIndex = 0;
  while ((match = MARK.exec(text))) {
    const [whole, kind, name] = match;
    if (kind === 'template') {
      if (open) throw new Error(`${group}/${open.name} 内不能嵌套 @template ${name}`);
      if (seen.has(name)) throw new Error(`模板 ID 重复：${group}/${name}`);
      // 分区之间只允许空白；第一个开始标记之前还允许一行模块说明注释。
      const before = text.slice(templates.length ? lastIndex : 0, match.index);
      const outside = templates.length ? before : before.replace(/^\s*<!--[\s\S]*?-->\s*/, '');
      if (outside.trim()) throw new Error(`${path.basename(file)} 存在分区外的 HTML 内容`);
      open = { name, bodyStart: MARK.lastIndex };
      seen.add(name);
    } else {
      if (!open || open.name !== name) {
        throw new Error(`${path.basename(file)} 的 @endtemplate ${name} 没有匹配的开始标记`);
      }
      // 结束标记独占一行，不把它前面的换行算进模板正文。
      const bodyEnd = match.index > 0 && text[match.index - 1] === '\n'
        ? match.index - (text[match.index - 2] === '\r' ? 2 : 1)
        : match.index;
      templates.push({
        id: `${group}/${name}`,
        group,
        name,
        file,
        raw: text.slice(open.bodyStart, bodyEnd),
      });
      open = null;
    }
    lastIndex = MARK.lastIndex;
  }

  if (open) throw new Error(`模板 ${group}/${open.name} 缺少匹配的 @endtemplate`);
  if (!templates.length) throw new Error(`${path.basename(file)} 没有任何模板分区`);
  if (text.slice(lastIndex).trim()) throw new Error(`${path.basename(file)} 存在分区外的 HTML 内容`);
  if (/@(?:end)?template\b/.test(text.slice(lastIndex))) {
    throw new Error(`${path.basename(file)} 存在无法解析的模板标记`);
  }
  return templates;
}

function listTemplateFiles(srcDir) {
  const root = path.join(srcDir, 'templates');
  if (!fs.existsSync(root)) return [];
  const files = fs.readdirSync(root, { withFileTypes: true })
    .filter(ent => ent.isFile() && ent.name.endsWith('.html'))
    .map(ent => ent.name)
    .sort();
  const templates = [];
  for (const name of files) {
    const group = name.slice(0, -5);
    if (!/^[A-Za-z0-9_-]+$/.test(group)) throw new Error(`非法模板模块文件名：${name}`);
    templates.push(...parseGroup(path.join(root, name), group));
  }
  const ids = new Set();
  for (const item of templates) {
    if (ids.has(item.id)) throw new Error(`模板 ID 跨文件重复：${item.id}`);
    ids.add(item.id);
  }
  return templates.sort((a, b) => a.id.localeCompare(b.id));
}

function injectTemplates(code, srcDir) {
  const files = listTemplateFiles(srcDir);
  const templates = new Map(files.map(item => [item.id, item]));
  const used = new Set();
  // 单个占位符的替换：校验 id 合法性、存在性，记录引用并注入反引号模板
  const replaceOne = (whole, id) => {
    // 路径合法性：恰好两级且每级非空
    if (id.includes('..') || id.split('/').length !== 2 || id.split('/').some(part => !part)) {
      throw new Error(`非法模板 ID：${id}`);
    }
    // 查找模板
    const item = templates.get(id);
    // 不存在时按模块名提示
    if (!item) {
      const [group] = id.split('/');
      throw new Error(`模板不存在：src/templates/${group}.html 中的 ${id}`);
    }
    // 记录被引用
    used.add(id);
    // 注入为反引号模板，${...} 仍在原函数作用域求值
    return '`' + item.raw + '`';
  };
  // 占位符匹配模式
  const PAT = /__YP_HTML__\(['"]([A-Za-z0-9_/-]+)['"]\)/g;
  // 模板正文里可能嵌套引用其他模板，需要反复注入直到不再出现新的占位
  let guard = 0;
  for (;;) {
    // 全量替换当前代码中的占位符
    code = code.replace(PAT, replaceOne);
    // 没有剩余占位则结束
    if (!/__YP_HTML__\(['"][A-Za-z0-9_/-]+['"]\)/.test(code)) break;
    // 嵌套过深视为循环引用，防止死循环
    if (++guard > 20) throw new Error('模板嵌套引用过深，可能存在循环引用');
  }
  const unused = files.filter(item => !used.has(item.id)).map(item => item.id);
  if (unused.length) throw new Error(`存在未被引用的 HTML 模板：${unused.join('、')}`);
  const left = code.match(/__YP_HTML__\(['"][^'"]+['"]\)/);
  if (left) throw new Error(`仍有未注入的模板占位：${left[0]}`);
  return code;
}

module.exports = { listTemplateFiles, injectTemplates };
