// 构建脚本：按 src/manifest.json 的顺序拼接源码片段，生成根目录的 late.js
// 用法一：node tools/build.js             压缩版（发布用，体积约缩减一半）
// 用法二：node tools/build.js --no-minify 未压缩版（调试用，行号可直接对应源码）
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { execFileSync } = require('child_process');

// 仓库根目录
const ROOT = path.resolve(__dirname, '..');
// 源码目录
const SRC_DIR = path.join(ROOT, 'src');
// 片段清单（数组顺序就是拼接顺序）
const MANIFEST = path.join(SRC_DIR, 'manifest.json');
// 构建输出：游戏实际加载的文件，路径不能改
const OUT = path.join(ROOT, 'late.js');
// 游戏模组清单，用来核对版本号
const MOD_JSON = path.join(ROOT, 'mod.json');
// 是否压缩：默认压缩，带 --no-minify 时输出可读代码
const MINIFY = !process.argv.includes('--no-minify');

// 统计字符串出现次数，用于构建后的关键标记自检
function countOf(text, needle) {
  // 空串会被 split 成每个字符，直接返回 0 兜底
  if (!needle) return 0;
  // 用 split 计数，避免正则转义问题
  return text.split(needle).length - 1;
}

// 写文件、自检并打印体积对照
function emit(output, srcLen, srcLines, srcVer, srcMarks) {
  // 压缩版补一个末尾换行，方便命令行查看与 git diff
  const finalText = output.endsWith('\n') ? output : output + '\n';
  // 覆盖根目录的 late.js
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
  // 关键标记：所有 data-yp= 属性都是 CSS / 选择器依赖，压缩前后数量必须一致
  const outMarks = countOf(finalText, 'data-yp=');
  // 数量对不上说明压缩动了字符串，直接失败
  if (outMarks !== srcMarks) {
    throw new Error(`data-yp= 标记数量变化：${srcMarks} → ${outMarks}`);
  }
  // 输出版本字符串，方便在游戏日志里确认
  if (!finalText.includes(`'${modVer}'`) && !finalText.includes(`"${modVer}"`)) {
    throw new Error(`输出里找不到版本字符串 ${modVer}`);
  }
  // 摘要哈希，用于比对两次构建是否一致
  const hash = crypto.createHash('sha256').update(finalText).digest('hex');
  // 体积变化百分比
  const delta = ((1 - outBytes / srcLen) * 100).toFixed(1);
  // 汇报结果
  console.log(`构建完成：late.js ${MINIFY ? '压缩' : '未压缩'}`);
  console.log(`  源码 ${srcLen.toLocaleString()} B / ${srcLines.toLocaleString()} 行`);
  console.log(`  输出 ${outBytes.toLocaleString()} B / ${outLines.toLocaleString()} 行（较源码 ${delta}%）`);
  console.log(`  SHA256 ${hash}`);
  console.log(`  自检通过：node --check、版本 ${modVer}、data-yp= ${outMarks} 处`);
}

// 主流程：读清单 → 拼接 →（可选压缩）→ 落盘自检
function main() {
  // 读片段清单
  const parts = JSON.parse(fs.readFileSync(MANIFEST, 'utf8'));
  // 清单不能为空
  if (!Array.isArray(parts) || !parts.length) throw new Error('src/manifest.json 是空清单');
  // 逐段读取源码
  const texts = parts.map(name => {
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
  const code = texts.join('');
  // 源码体积与行数，用于体积对照
  const srcLen = Buffer.byteLength(code, 'utf8');
  const srcLines = countOf(code, '\n');
  // 源码版本号：压缩后变量名会被改名，必须在压缩前取值
  const srcVer = (code.match(/const YP_VER = '([^']+)'/) || [])[1];
  // 源码里的 data-yp= 标记数，压缩后必须保持不变
  const srcMarks = countOf(code, 'data-yp=');
  // 不压缩：直接落盘（用于逐字节比对与调试）
  if (!MINIFY) return emit(code, srcLen, srcLines, srcVer, srcMarks);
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
    return emit(result.code, srcLen, srcLines, srcVer, srcMarks);
  });
}

// 执行主流程（包一层 Promise，兼容未压缩分支的同步返回），失败时打印原因并以非零码退出
Promise.resolve().then(main).catch(err => {
  // 打印错误
  console.error('构建失败：' + err.message);
  // 非零退出码让 CI / 手动构建能感知失败
  process.exitCode = 1;
});
