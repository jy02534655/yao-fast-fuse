// 构建脚本：按 src/manifest.json 的顺序拼接源码片段，产出可直接部署的 dist/ 目录
// 用法一：node tools/build.js             压缩版（发布用，体积约缩减一半）
// 用法二：node tools/build.js --no-minify 未压缩版（调试用，行号可直接对应源码）
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { execFileSync } = require('child_process');
const { injectTemplates } = require('./template-store');
const { sourceHash } = require('./load-source');

// 仓库根目录
const ROOT = path.resolve(__dirname, '..');
// 源码目录
const SRC_DIR = path.join(ROOT, 'src');
// 片段清单（数组顺序就是拼接顺序）
const MANIFEST = path.join(SRC_DIR, 'manifest.json');
// 构建输出目录：完整可部署的 mod 目录
const OUT_DIR = path.join(ROOT, 'dist');
// 构建产物：游戏从部署目录根加载 late.js，这里产出的是待部署副本
const OUT = path.join(OUT_DIR, 'late.js');
// 游戏模组清单，用来核对版本号（源文件）
const MOD_JSON = path.join(ROOT, 'mod.json');
// 发布包只保留一份简明 README；开发文档和更新日志不进入产物
const STATIC_FILES = ['mod.json', 'README.md', 'preview.png', 'LICENSE'];
// 不再复制 docs 或其他多份使用说明
const STATIC_DIRS = [];
// 文档目录：构建时核对技术档案里引用的相对链接是否都存在
const DOCS_DIR = path.join(ROOT, 'docs');
// 是否压缩：默认压缩，带 --no-minify 时输出可读代码
const MINIFY = !process.argv.includes('--no-minify');

// 统计字符串出现次数，用于构建后的关键标记自检
function countOf(text, needle) {
  // 空串会被 split 成每个字符，直接返回 0 兜底
  if (!needle) return 0;
  // 用 split 计数，避免正则转义问题
  return text.split(needle).length - 1;
}

// 每次构建自动递增补丁号，并同步 mod.json 与 src/00-head.js 的 YP_VER
function bumpVersion() {
  // 读发布清单
  const mod = JSON.parse(fs.readFileSync(MOD_JSON, 'utf8'));
  // 只接受 x.y.z 三段数字，避免写坏版本号
  const m = /^(\d+)\.(\d+)\.(\d+)$/.exec(String(mod.version || ''));
  // 格式不对直接失败
  if (!m) throw new Error(`mod.json.version 不是 x.y.z 格式：${mod.version}`);
  // 补丁号 +1
  const next = `${m[1]}.${m[2]}.${Number(m[3]) + 1}`;
  // 写回 mod.json，保持两空格缩进与末尾换行
  mod.version = next;
  fs.writeFileSync(MOD_JSON, JSON.stringify(mod, null, 2) + '\n', 'utf8');
  // 源码里的版本声明
  const headPath = path.join(SRC_DIR, '00-head.js');
  // 读原文
  const head = fs.readFileSync(headPath, 'utf8');
  // 缺声明时不能继续，否则产物版本与清单会不一致
  if (!/const YP_VER = '[^']*'/.test(head)) throw new Error('src/00-head.js 缺少 YP_VER 声明');
  // 只替换这一处声明
  fs.writeFileSync(headPath, head.replace(/const YP_VER = '[^']*'/, `const YP_VER = '${next}'`), 'utf8');
  // 返回新版本，供构建自检与日志使用
  return next;
}

// 递归复制目录（不用 fs.cpSync：当前 Node / Windows 环境下会原生崩溃）
function copyDir(from, to) {
  // 目标目录
  fs.mkdirSync(to, { recursive: true });
  // 逐项处理
  fs.readdirSync(from, { withFileTypes: true }).forEach(ent => {
    // 源 / 目标路径
    const a = path.join(from, ent.name);
    // 目标路径
    const b = path.join(to, ent.name);
    // 子目录递归
    if (ent.isDirectory()) return copyDir(a, b);
    // 普通文件直接复制
    fs.copyFileSync(a, b);
  });
}

// 重建 dist/：每次构建都从空目录开始，避免残留旧文件
function prepareOutDir() {
  // 清空旧产物
  fs.rmSync(OUT_DIR, { recursive: true, force: true });
  // 建新目录
  fs.mkdirSync(OUT_DIR, { recursive: true });
}

// 复制静态文件到 dist/，并确认部署所需文件齐全
function copyStatic() {
  // 静态文件
  STATIC_FILES.forEach(name => {
    // 源路径
    const from = path.join(ROOT, name);
    // 必须存在
    if (!fs.existsSync(from)) throw new Error(`缺少静态文件：${name}`);
    // 复制到 dist 根
    fs.copyFileSync(from, path.join(OUT_DIR, name));
  });
  // 静态目录
  STATIC_DIRS.forEach(name => {
    // 源路径
    const from = path.join(ROOT, name);
    // 必须存在
    if (!fs.existsSync(from)) throw new Error(`缺少静态目录：${name}/`);
    // 递归复制
    copyDir(from, path.join(OUT_DIR, name));
  });
  // 部署必需项
  const required = ['late.js', ...STATIC_FILES];
  // 逐一核对
  required.forEach(name => {
    // 缺一个都不算完整
    if (!fs.existsSync(path.join(OUT_DIR, name))) throw new Error(`dist/ 缺少 ${name}`);
  });
}

// 自检：docs/ 下每份 markdown 里的相对 .md 链接必须真实存在，避免 dist/docs 断链
function checkDocRefs() {
  // 没有文档目录就跳过
  if (!fs.existsSync(DOCS_DIR)) return 0;
  // 待检查的 markdown 文件（技术档案都在 docs 顶层）
  const files = fs.readdirSync(DOCS_DIR).filter(n => n.endsWith('.md')).map(n => path.join(DOCS_DIR, n));
  // 累计核对链接数
  let total = 0;
  // 逐份检查
  files.forEach(file => {
    // 文档全文
    const text = fs.readFileSync(file, 'utf8');
    // 匹配 markdown 链接里的 .md 目标，允许带锚点
    const re = /\]\(([^)\s#]+\.md)(?:#[^)\s]*)?\)/g;
    // 逐个取匹配
    let m;
    // 循环匹配
    while ((m = re.exec(text))) {
      // 引用路径
      const ref = m[1];
      // 外链不查
      if (/^[a-z][a-z0-9+.-]*:/i.test(ref)) continue;
      // 相对当前文档所在目录解析
      const target = path.resolve(path.dirname(file), ref);
      // 缺文件直接失败
      if (!fs.existsSync(target)) throw new Error(`文档引用了不存在的文件：${path.relative(ROOT, file)} → ${ref}`);
      // 计数
      total++;
    }
  });
  // 返回核对链接数
  return total;
}

// 写文件、自检并打印体积对照
function emit(output, srcLen, srcLines, srcVer, srcMarks, markVals) {
  // 压缩版补一个末尾换行，方便命令行查看与 git diff
  const finalText = output.endsWith('\n') ? output : output + '\n';
  // 重建输出目录
  prepareOutDir();
  // 写入 dist/late.js
  fs.writeFileSync(OUT, finalText, 'utf8');
  // 计算输出字节数与行数
  const outBytes = Buffer.byteLength(finalText, 'utf8');
  const outLines = countOf(finalText, '\n');
  // 语法检查：必须是合法脚本
  execFileSync(process.execPath, ['--check', OUT], { stdio: 'pipe' });
  // 版本一致性：源码里的 YP_VER 必须与 mod.json 的 version 相同（压缩后变量已改名，只能用源码里的值）
  const modVer = JSON.parse(fs.readFileSync(MOD_JSON, 'utf8')).version;
  // 不一致直接失败，避免发出去的版本号与日志对不上
  if (srcVer !== modVer) {
    throw new Error(`版本不一致：YP_VER=${srcVer || '(未找到)'}，mod.json=${modVer}`);
  }
  // 关键标记：所有 data-yp 取值都是 CSS / 选择器依赖，压缩后必须逐个仍然存在（允许压缩器合并重复字面量导致总数变化）
  const outText = finalText;
  // 缺失的取值
  const missingMarks = markVals ? [...markVals].filter(v => !outText.includes(`data-yp="${v}"`)) : [];
  // 有缺失说明压缩动了字符串，直接失败
  if (missingMarks.length) {
    // 报出具体缺失项，便于定位
    throw new Error(`data-yp 取值缺失：${missingMarks.map(v => JSON.stringify(v)).join('、')}`);
  }
  // 输出版本字符串，方便在游戏日志里确认
  if (!finalText.includes(`'${modVer}'`) && !finalText.includes(`"${modVer}"`)) {
    throw new Error(`输出里找不到版本字符串 ${modVer}`);
  }
  // 文档引用自检：技术档案断链不该等到部署后才发现
  const docRefs = checkDocRefs();
  // 摘要哈希，用于比对两次构建是否一致
  const hash = crypto.createHash('sha256').update(finalText).digest('hex');
  // 写入构建输入哈希，供 check/deploy 识别同版本、同标记数的过期产物
  fs.writeFileSync(path.join(OUT_DIR, 'build-info.json'), JSON.stringify({ sourceHash: sourceHash() }, null, 2) + '\n', 'utf8');
  // 复制静态文件，凑成完整可部署目录
  copyStatic();
  // 体积变化百分比
  const delta = ((1 - outBytes / srcLen) * 100).toFixed(1);
  // 汇报结果
  console.log(`构建完成：dist/late.js ${MINIFY ? '压缩' : '未压缩'}`);
  console.log(`  源码 ${srcLen.toLocaleString()} B / ${srcLines.toLocaleString()} 行`);
  console.log(`  输出 ${outBytes.toLocaleString()} B / ${outLines.toLocaleString()} 行（较源码 ${delta}%）`);
  console.log(`  SHA256 ${hash}`);
  console.log(`  静态文件 ${['mod.json', ...STATIC_FILES.slice(1), ...STATIC_DIRS.map(d => d + '/')].join('、')}`);
  console.log(`  自检通过：node --check、版本 ${modVer}、data-yp= ${countOf(finalText, 'data-yp=')} 处、文档引用 ${docRefs} 条均有效`);
}

// 主流程：读清单 → 拼接 →（可选压缩）→ 落盘自检
function main() {
  // 先递增版本号，后续拼接与自检都用新版本
  bumpVersion();
  // 读片段清单
  const parts = JSON.parse(fs.readFileSync(MANIFEST, 'utf8'));
  // 清单不能为空
  if (!Array.isArray(parts) || !parts.length) throw new Error('src/manifest.json 是空清单');
  // 逐段读取源码
  const texts = parts.map(name => {
    // 只允许 src 内的相对路径，禁止绝对路径与目录穿越
    if (path.isAbsolute(name) || name.split(/[\\/]/).includes('..')) throw new Error(`manifest 里出现非法分片名：${name}`);
    // 片段绝对路径
    const file = path.join(SRC_DIR, name);
    // 片段必须存在
    if (!fs.existsSync(file)) throw new Error(`缺少源码片段：src/${name}`);
    // 读成字符串（源码统一 UTF-8 / LF）
    const text = fs.readFileSync(file, 'utf8');
    // 保证每段以换行结尾，避免行注释吞掉下一段的第一行
    return text.endsWith('\n') ? text : text + '\n';
  });
  // 拼接成完整脚本
  let code = texts.join('');
  // 将独立 .html 分片注入对应视图函数；${...} 仍在原作用域求值
  code = injectTemplates(code, SRC_DIR);
  // 读取独立样式表并转义为 JS 模板字符串内容，构建时注入唯一占位符
  const cssPath = path.join(SRC_DIR, 'ui.css');
  // 样式文件必须存在，避免发布出无样式面板
  if (!fs.existsSync(cssPath)) throw new Error('缺少源码样式：src/ui.css');
  // 反引号与 ${ 必须转义，否则会提前结束 JS 模板或被当成表达式
  const css = fs.readFileSync(cssPath, 'utf8').replace(/\\/g, '\\\\').replace(/`/g, '\\`').replace(/\$\{/g, '\\${');
  // 占位符必须恰好出现一次，防止重复声明或漏注入
  if (code.split("'__YP_UI_CSS__'").length - 1 !== 1) throw new Error('YP_UI_CSS 占位符数量不是 1');
  // 注入样式文本（保留换行，便于未压缩调试）
  code = code.replace("'__YP_UI_CSS__'", '`' + css + '`');
  // 源码体积与行数（含样式），用于体积对照
  const srcLen = Buffer.byteLength(code, 'utf8');
  const srcLines = countOf(code, '\n');
  // 源码版本号：压缩后变量名会被改名，必须在压缩前取值
  const srcVer = (code.match(/const YP_VER = '([^']+)'/) || [])[1];
  // 源码里的 data-yp= 标记数（只用于报告；压缩器会把条件拼接的两个字面量合并，总数可能减一）
  const srcMarks = countOf(code, 'data-yp=');
  // 源码里出现的全部静态 data-yp 取值，压缩后每个取值都必须仍可查到（含 ${...} 的运行时拼接不参与比对）
  const srcMarkVals = new Set([...code.matchAll(/data-yp="([^"]*)"/g)].map(m => m[1]).filter(v => !v.includes('${')));
  // 不压缩：直接落盘（用于逐字节比对与调试）；同样要做 data-yp 取值自检
  if (!MINIFY) return emit(code, srcLen, srcLines, srcVer, srcMarks, srcMarkVals);
  // 压缩：terser 是异步 API，用 then 链式写（不引入 await / try-catch）
  const terser = require('terser');
  // 开始压缩
  return terser.minify(code, {
    // 目标语法：Node 与游戏 WebView 都支持 ES2020
    ecma: 2020,
    // 压缩：两轮，允许裁掉未被引用的顶层代码
    compress: { passes: 2, toplevel: true },
    // 改名：允许顶层改名（整段脚本跑在游戏加载器的函数作用域里，没有外部引用）
    mangle: { toplevel: true },
    // 输出：去掉注释，保留源码里的字符串
    format: { comments: false, ecma: 2020 },
  }).then(result => {
    // terser 没给出代码说明压缩失败
    if (!result.code) throw new Error('terser 没有产出代码');
    // 落盘并自检
    return emit(result.code, srcLen, srcLines, srcVer, srcMarks, srcMarkVals);
  });
}

// 执行主流程（包一层 Promise，兼容未压缩分支的同步返回），失败时打印原因并以非零码退出
Promise.resolve().then(main).catch(err => {
  // 打印错误
  console.error('构建失败：' + err.message);
  // 非零退出码让 CI / 手动构建能感知失败
  process.exitCode = 1;
});
