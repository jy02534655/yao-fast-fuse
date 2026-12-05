// 测试共用的源码加载器：按 manifest 拼接 JS，并把 src/ui.css 注入样式占位符
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { injectTemplates } = require('./template-store');

// 仓库根目录
const ROOT = path.resolve(__dirname, '..');
// 源码目录
const SRC = path.join(ROOT, 'src');

// 读取完整源码；测试只需要在 VM 中执行，不生成 dist
function loadSource() {
  // 分片清单
  const parts = JSON.parse(fs.readFileSync(path.join(SRC, 'manifest.json'), 'utf8'));
  // 拼接所有业务 JS，并注入独立 HTML 模板
  const code = injectTemplates(parts.map(name => fs.readFileSync(path.join(SRC, name), 'utf8')).join('\n'), SRC);
  // CSS 中的反引号与模板表达式需要转义后才能放进 JS 模板字符串
  const css = fs.readFileSync(path.join(SRC, 'ui.css'), 'utf8')
    .replace(/\\/g, '\\\\')
    .replace(/`/g, '\\`')
    .replace(/\$\{/g, '\\${');
  // 替换唯一占位符并返回
  return code.replace("'__YP_UI_CSS__'", '`' + css + '`');
}

// 计算构建输入的确定性哈希：覆盖全部分片、HTML 模板、CSS 和模组清单
function sourceHash() {
  // 哈希实例
  const hash = crypto.createHash('sha256');
  // 分片清单
  const parts = JSON.parse(fs.readFileSync(path.join(SRC, 'manifest.json'), 'utf8'));
  // 按构建顺序写入分片路径与内容，避免拼接歧义
  for (const name of parts) {
    // 分片原文
    const text = fs.readFileSync(path.join(SRC, name), 'utf8');
    // 路径和内容都进入哈希
    hash.update(`js:${name}\n${text}\n`);
  }
  // 模板目录全部 HTML 参与哈希，包括当前未被引用的模板
  const templateDir = path.join(SRC, 'templates');
  // 模板文件按固定顺序处理
  const templates = fs.existsSync(templateDir) ? fs.readdirSync(templateDir).filter(name => name.endsWith('.html')).sort() : [];
  // 逐个写入模板
  for (const name of templates) hash.update(`html:${name}\n${fs.readFileSync(path.join(templateDir, name), 'utf8')}\n`);
  // 样式与清单也是实际发布输入
  hash.update(`css:ui.css\n${fs.readFileSync(path.join(SRC, 'ui.css'), 'utf8')}\n`);
  // mod.json 中的版本和加载配置变化也要求重新构建
  hash.update(`mod:mod.json\n${fs.readFileSync(path.join(ROOT, 'mod.json'), 'utf8')}\n`);
  // README、图片和许可证也是发布输入，变更后同样要求重建
  for (const name of ['README.md', 'preview.png', 'LICENSE']) {
    // 发布文件可能尚未创建，跳过不存在的可选文件
    if (!fs.existsSync(path.join(ROOT, name))) continue;
    // 二进制图片直接读取，避免按 UTF-8 解码造成哈希碰撞风险
    hash.update(`static:${name}\n`);
    hash.update(fs.readFileSync(path.join(ROOT, name)));
    hash.update('\n');
  }
  // 返回十六进制摘要
  return hash.digest('hex');
}

// 导出加载函数、源码哈希与目录，方便测试定位文件
module.exports = { loadSource, sourceHash, ROOT, SRC };
