// 测试共用的源码加载器：按 manifest 拼接 JS，并把 src/ui.css 注入样式占位符
const fs = require('fs');
const path = require('path');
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

// 导出加载函数与目录，方便测试定位文件
module.exports = { loadSource, ROOT, SRC };
