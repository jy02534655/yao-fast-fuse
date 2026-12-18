// 源码门禁：从 src/ 拼装后检查语法、版本、未声明标识符与回归用例；dist 存在时额外核对产物
// 用法：npm run check（干净 clone 没有 dist 也能跑）
const fs = require('fs');
const os = require('os');
const path = require('path');
// acorn 由 terser 的依赖带进来（package.json 已显式声明），这里直接复用，避免再引一套解析器
const acorn = require('acorn');
const { execFileSync } = require('child_process');
const { injectTemplates } = require('./template-store');
const { sourceHash } = require('./load-source');

// 仓库根目录
const ROOT = path.resolve(__dirname, '..');
// 源码目录
const SRC_DIR = path.join(ROOT, 'src');
// 片段清单
const MANIFEST = path.join(SRC_DIR, 'manifest.json');
// 游戏模组清单
const MOD_JSON = path.join(ROOT, 'mod.json');
// 构建产物目录
const DIST_DIR = path.join(ROOT, 'dist');
// 构建产物文件
const DIST_LATE = path.join(DIST_DIR, 'late.js');
// 产物里的模组清单
const DIST_MOD_JSON = path.join(DIST_DIR, 'mod.json');
// 炼妖循环回归用例
const FUSE_TEST = path.join(ROOT, 'tools', 'test-fuse-loop.js');
// 底子入口回归用例
const BASE_TEST = path.join(ROOT, 'tools', 'test-base-entry.js');
// 秘境层数口径回归用例
const RIFT_TEST = path.join(ROOT, 'tools', 'test-rift-floor.js');
// 毕业容量与收藏交互回归用例
const GRAD_TEST = path.join(ROOT, 'tools', 'test-grad-capacity.js');
// 词条悬停数值预览回归用例
const PREVIEW_TEST = path.join(ROOT, 'tools', 'test-entry-preview.js');
// HTML 模板分层与渲染契约回归用例
const TEMPLATE_TEST = path.join(ROOT, 'tools', 'test-template-contract.js');
// 审查修复回归：批写停止、保护标记、缓存、预设与实验互斥
const REVIEW_TEST = path.join(ROOT, 'tools', 'test-review-regressions.js');
// 跨页面用户流程：毕业完成 / 停止 / 下一轮衔接
const FLOW_TEST = path.join(ROOT, 'tools', 'test-user-flow.js');
// 成长 / 资质成品门槛与毕业拦截
const QUALITY_TEST = path.join(ROOT, 'tools', 'test-quality-gate.js');
// 第 1 步批量提质、产物保护与竖向选底交互
const WORKSHOP_TEST = path.join(ROOT, 'tools', 'test-quality-workshop.js');
// 深渊腐化词条锁、护肝替换兼容与读档恢复
const CAFF_TEST = path.join(ROOT, 'tools', 'test-caff-lock.js');
// 腐化词条锁模拟数据拟真场景（官方接口、异常路径、锁位冲突）
const CAFF_SIM_TEST = path.join(ROOT, 'tools', 'test-sim-scenarios.js');
// 本轮评审修复回归：主灵槽位、腐化回滚、夺魂配额、宿主锁定、换残页止损
const FIX_TEST = path.join(ROOT, 'tools', 'test-fix-regressions.js');

// 运行环境 / 游戏侧提供的全局名：源码里不声明，但运行时一定存在
const RUNTIME_GLOBALS = new Set([
  // 游戏数据与接口
  'A', 'S', 'YAO_BAL', 'ULTRA', 'yaoFuse', 'yaoFuseCost', 'yaoKeep', 'yaoFind',
  'yaoBook', 'yaoLock', 'yaoSynth', 'yaoRender', 'yaoNoSave', 'yaoEssenceBuy',
  'yaoBuyPage', 'yaoSpecies', 'yaoCap', 'yaoJuePage', 'yaoName', 'save',
  // 浏览器 / JS 内置
  'document', 'window', 'localStorage', 'console', 'setTimeout', 'clearTimeout',
  'setInterval', 'clearInterval', 'requestAnimationFrame', 'navigator', 'location',
  'getComputedStyle',
  'Date', 'Math', 'JSON', 'Object', 'Array', 'String', 'Number', 'Boolean',
  'RegExp', 'Error', 'Map', 'Set', 'WeakSet', 'Promise', 'parseInt', 'parseFloat', 'isNaN',
  'isFinite', 'encodeURIComponent', 'decodeURIComponent', 'globalThis', 'undefined', 'Infinity',
  'Blob', 'URL',
  // 深渊蚀刻与物品模组接口：由游戏原版脚本和 MOD 注入
  'ABYSS_CAFF', 'MOD', 'IAP', 'S', 'A', 't', 'smithItem', 'markAll', 'refreshStats',
]);

// 失败项：全部检查完再统一退出，方便一次看到所有问题
const fails = [];
// 记录一项失败
function fail(msg) {
  // 收进失败列表
  fails.push(msg);
  // 立即打印，避免后续输出把问题淹没
  console.error(`  × ${msg}`);
}

// 统计字符串出现次数：空串直接返回 0
function countOf(text, needle) {
  // 空串会被 split 成每个字符
  if (!needle) return 0;
  // 用 split 计数，避免正则转义
  return text.split(needle).length - 1;
}

// 读 manifest 并核对 src 里的分片与清单严格一致
function readParts() {
  // 读清单
  const parts = JSON.parse(fs.readFileSync(MANIFEST, 'utf8'));
  // 必须是数组且非空
  if (!Array.isArray(parts) || !parts.length) throw new Error('src/manifest.json 是空清单');
  // 清单里每个分片必须存在
  parts.forEach(name => {
    // 只允许 src 内的相对路径，禁止绝对路径与跳出 src
    if (path.isAbsolute(name) || name.split(/[\\/]/).includes('..')) throw new Error(`manifest 里出现非法分片名：${name}`);
    // 缺文件直接失败
    if (!fs.existsSync(path.join(SRC_DIR, name))) throw new Error(`缺少源码片段：src/${name}`);
  });
  // 递归列出实际存在的 JS 分片（含 views/）
  const actual = [];
  (function listJs(dir, prefix) {
    fs.readdirSync(dir, { withFileTypes: true }).forEach(ent => {
      const rel = prefix ? `${prefix}/${ent.name}` : ent.name;
      if (ent.isDirectory()) return listJs(path.join(dir, ent.name), rel);
      if (ent.isFile() && ent.name.endsWith('.js')) actual.push(rel);
    });
  })(SRC_DIR, '');
  // 漏登记的分片会让源码静默不参与构建
  const missing = actual.filter(n => !parts.includes(n));
  // 有漏登记就失败
  if (missing.length) throw new Error(`src 里未登记到 manifest 的分片：${missing.join('、')}`);
  // 清单里重复的分片会导致重复拼接
  const dup = parts.filter((n, i) => parts.indexOf(n) !== i);
  // 有重复就失败
  if (dup.length) throw new Error(`manifest 里有重复分片：${[...new Set(dup)].join('、')}`);
  // 返回清单
  return parts;
}

// 拼装源码：顺序与 tools/build.js 完全一致；测试环境把 CSS 占位替换为空样式
function bundle(parts) {
  // 逐片读取
  const texts = parts.map(name => fs.readFileSync(path.join(SRC_DIR, name), 'utf8'));
  // 用换行拼接，保留分片边界；先注入 HTML，再注入 CSS
  const code = injectTemplates(texts.join('\n'), SRC_DIR);
  return code.replace("'__YP_UI_CSS__'", '`' + fs.readFileSync(path.join(SRC_DIR, 'ui.css'), 'utf8').replace(/\\/g, '\\\\').replace(/`/g, '\\`').replace(/\$\{/g, '\\${') + '`');
}

// 语法检查：把拼装结果写到临时文件后交给 node --check
function checkSyntax(src) {
  // 建临时目录
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'yp-check-'));
  // 临时文件路径
  const file = path.join(dir, 'bundle.js');
  // 写源码
  fs.writeFileSync(file, src, 'utf8');
  // 交给 Node 原生语法检查
  try {
    // stdio 只取错误输出，成功时不刷屏
    execFileSync(process.execPath, ['--check', file], { stdio: 'pipe' });
  } finally {
    // 无论成败都清掉临时目录
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

// 关键自检：版本号、data-yp 标记、未声明标识符
function checkSelf(src) {
  // 源码里的版本号
  const m = src.match(/const YP_VER = '([^']+)'/);
  // 没找到版本号直接失败
  if (!m) return fail('源码里找不到 YP_VER');
  // 源码版本
  const ver = m[1];
  // mod.json 版本
  const modVer = JSON.parse(fs.readFileSync(MOD_JSON, 'utf8')).version;
  // 版本必须一致，否则发布日志会对不上
  if (ver !== modVer) return fail(`版本不一致：YP_VER=${ver}，mod.json=${modVer}`);
  // data-yp= 是 CSS / 选择器的依赖，数量不能为 0
  const marks = countOf(src, 'data-yp=');
  // 为 0 说明模板被破坏
  if (!marks) return fail('源码里没有 data-yp= 标记');
  // 输出通过项
  console.log(`  版本 ${ver} 与 mod.json 一致`);
  // 输出标记数
  console.log(`  data-yp= ${marks} 处`);
  // 跑未声明标识符扫描
  checkUndefined(src);
}

// 收集解构 / 参数模式里的绑定名
function addPattern(node, declared) {
  // 空节点直接返回
  if (!node) return;
  // 按节点类型处理
  switch (node.type) {
    // 普通标识符
    case 'Identifier':
      // 记成已声明
      declared.add(node.name);
      // 结束
      break;
    // 对象解构
    case 'ObjectPattern':
      // 逐个属性取 value；RestElement 本身带 argument
      node.properties.forEach(p => addPattern(p.type === 'RestElement' ? p : p.value, declared));
      // 结束
      break;
    // 数组解构
    case 'ArrayPattern':
      // 逐项处理（允许空位）
      node.elements.forEach(el => addPattern(el, declared));
      // 结束
      break;
    // 默认值
    case 'AssignmentPattern':
      // 只绑定左边
      addPattern(node.left, declared);
      // 结束
      break;
    // 剩余项
    case 'RestElement':
      // 绑定 argument
      addPattern(node.argument, declared);
      // 结束
      break;
    // 其余不是绑定
    default:
      // 忽略
      break;
  }
}

// 判断 Identifier 是否处于「引用」位置（不是声明、属性名、标签）
function isRef(parent, key) {
  // 顶层没有父节点，按引用处理
  if (!parent) return true;
  // 变量声明的绑定名
  if (parent.type === 'VariableDeclarator' && key === 'id') return false;
  // 函数 / 类的名字
  if ((parent.type === 'FunctionDeclaration' || parent.type === 'FunctionExpression' || parent.type === 'ArrowFunctionExpression' || parent.type === 'ClassDeclaration' || parent.type === 'ClassExpression') && key === 'id') return false;
  // 函数参数由 addPattern 负责收集，不从引用路径走
  if ((parent.type === 'FunctionDeclaration' || parent.type === 'FunctionExpression' || parent.type === 'ArrowFunctionExpression') && key === 'params') return false;
  // 成员访问 .name 里的 name
  if (parent.type === 'MemberExpression' && key === 'property' && !parent.computed) return false;
  // 对象 / 类成员的非计算键（简写时 value 仍会走引用）
  if ((parent.type === 'Property' || parent.type === 'PropertyDefinition' || parent.type === 'MethodDefinition') && key === 'key' && !parent.computed) return false;
  // 标签
  if ((parent.type === 'LabeledStatement' || parent.type === 'BreakStatement' || parent.type === 'ContinueStatement') && key === 'label') return false;
  // 解构模式内部
  if (parent.type === 'ObjectPattern' || parent.type === 'ArrayPattern' || parent.type === 'RestElement' || parent.type === 'AssignmentPattern') return false;
  // catch 参数
  if (parent.type === 'CatchClause' && key === 'param') return false;
  // 其余都是引用
  return true;
}

// 扫描「读了但当前作用域未声明、也不是运行时全局」的标识符，避免块级声明被误当成全文件可见
function checkUndefined(src) {
  // 解析成 AST
  const ast = acorn.parse(src, { ecmaVersion: 'latest', sourceType: 'script', locations: true });
  // 按行切开源码，报错时好定位出处
  const srcRows = src.split('\n');
  // 全局作用域：所有分片共享这一层，保留跨文件顶层声明与提升语义
  const globalScope = { parent: null, kind: 'global', names: new Set() };
  // 引用先记录、遍历结束后统一解析，这样同作用域后声明的 var/function 也按提升处理
  const refs = [];
  // 被 typeof 守卫过的名字：记录守卫所在作用域，只有在该作用域及其内层引用才算安全
  const guarded = [];
  // 找到最近的函数或全局作用域，供 var 与函数声明提升使用
  const hoistScope = scope => {
    // 从当前作用域向上找
    let cur = scope;
    // 块和循环不能承接 var 声明
    while (cur.parent && cur.kind !== 'function') cur = cur.parent;
    // 返回函数或全局作用域
    return cur;
  };
  // 在指定作用域登记一个解构模式里的全部名字
  const declare = (pattern, scope) => addPattern(pattern, scope.names);
  // 递归访问节点，并把当前词法作用域向下传递
  const walk = (node, scope, parent, key) => {
    // 空节点 / 非节点直接跳过
    if (!node || typeof node.type !== 'string') return;
    // 当前节点对应的作用域，默认沿用父级
    let cur = scope;
    // 函数会建立独立作用域
    if (node.type === 'FunctionDeclaration' || node.type === 'FunctionExpression' || node.type === 'ArrowFunctionExpression') {
      // 函数声明名提升到外层函数或全局；函数表达式名只属于函数自身
      if (node.id && node.type === 'FunctionDeclaration') declare(node.id, hoistScope(cur));
      // 建立函数作用域
      cur = { parent: scope, kind: 'function', names: new Set() };
      // 具名函数在自身内部也可递归引用
      if (node.id) declare(node.id, cur);
      // 参数绑定在函数作用域
      node.params.forEach(p => declare(p, cur));
    // 普通语句块和 switch 建立块级作用域
    } else if (node.type === 'BlockStatement' || node.type === 'SwitchStatement') {
      cur = { parent: scope, kind: 'block', names: new Set() };
    // for / for-in / for-of 的 let、const 属于整个循环，循环体是其子作用域
    } else if (node.type === 'ForStatement' || node.type === 'ForInStatement' || node.type === 'ForOfStatement') {
      cur = { parent: scope, kind: 'loop', names: new Set() };
    // catch 参数只在 catch 块可见
    } else if (node.type === 'CatchClause') {
      cur = { parent: scope, kind: 'catch', names: new Set() };
      if (node.param) declare(node.param, cur);
    // 类声明名属于当前块级作用域
    } else if (node.type === 'ClassDeclaration' && node.id) {
      declare(node.id, cur);
    // 变量声明按 var 提升、let/const 留当前词法作用域
    } else if (node.type === 'VariableDeclarator' && parent && parent.type === 'VariableDeclaration') {
      const target = parent.kind === 'var' ? hoistScope(cur) : cur;
      declare(node.id, target);
    }
    // typeof 守卫：记下名字与作用域，不把它的参数当普通引用
    if (node.type === 'UnaryExpression' && node.operator === 'typeof' && node.argument && node.argument.type === 'Identifier') guarded.push({ name: node.argument.name, scope: cur });
    // 遍历子节点
    Object.keys(node).forEach(k => {
      // 跳过位置信息
      if (k === 'type' || k === 'start' || k === 'end') return;
      // 子值
      const v = node[k];
      // 数组逐个
      if (Array.isArray(v)) v.forEach(ch => child(ch, node, k, cur));
      // 单个节点
      else if (v && typeof v.type === 'string') child(v, node, k, cur);
    });
  };
  // 处理子节点：记录引用或继续递归
  const child = (node, parent, key, scope) => {
    // 非 Identifier 继续递归
    if (node.type !== 'Identifier') return walk(node, scope, parent, key);
    // 不是引用位置就跳过
    if (!isRef(parent, key)) return;
    // typeof 守卫的参数不计为未声明引用
    if (parent.type === 'UnaryExpression' && parent.operator === 'typeof') return;
    // 保存引用所在作用域与行号，稍后沿作用域链解析
    refs.push({ name: node.name, scope, line: node.loc ? node.loc.start.line : 0 });
  };
  // 开始遍历
  walk(ast, globalScope, null, '');
  // 未声明名字及次数
  const unknown = new Map();
  // 逐个引用沿父作用域查找
  for (const ref of refs) {
    // 游戏运行时提供的全局直接放行
    if (RUNTIME_GLOBALS.has(ref.name)) continue;
    // typeof 守卫只在守卫所在作用域及其内层有效：守卫作用域必须是引用作用域的祖先
    const guardScope = guarded.filter(g => g.name === ref.name).some(g => {
      // 从引用作用域向上找
      let c = ref.scope;
      // 命中守卫作用域说明这个引用被守卫覆盖
      while (c) {
        if (c === g.scope) return true;
        c = c.parent;
      }
      return false;
    });
    // 被同作用域的 typeof 守卫覆盖就放行
    if (guardScope) continue;
    // 从内层向外层查找绑定
    let cur = ref.scope;
    let found = false;
    while (cur) {
      if (cur.names.has(ref.name)) { found = true; break; }
      cur = cur.parent;
    }
    // 找到声明就不是未声明标识符
    if (found) continue;
    // 累计未声明次数，最多记 3 处出处，避免输出过长
    const hit = unknown.get(ref.name) || { n: 0, where: [] };
    // 次数加一
    hit.n++;
    // 记录源码行内容，便于定位
    if (hit.where.length < 3 && ref.line) hit.where.push(`L${ref.line}: ${(srcRows[ref.line - 1] || '').trim().slice(0, 60)}`);
    // 写回
    unknown.set(ref.name, hit);
  }
  // 转成输出列表
  const list = [...unknown.entries()].map(([name, info]) => `${name}×${info.n}（${info.where.join(' | ')}）`);
  // 有未声明标识符就失败，并给出名字与次数
  if (list.length) return fail(`源码里有未声明标识符：${list.join('、')}`);
  // 输出通过项
  console.log('  未声明标识符 0 个（词法作用域检查）');
}

// 跑回归用例：炼妖批量循环 + 底子入口 + 秘境层数 + 毕业容量
function checkRegressionTests() {
  // 逐个用例执行
  [FUSE_TEST, BASE_TEST, RIFT_TEST, GRAD_TEST, PREVIEW_TEST, TEMPLATE_TEST, REVIEW_TEST, FLOW_TEST, QUALITY_TEST, WORKSHOP_TEST, CAFF_TEST, CAFF_SIM_TEST, FIX_TEST].forEach(test => {
    // 用例缺失说明门禁不完整
    if (!fs.existsSync(test)) return fail(`缺少回归用例 ${path.relative(ROOT, test)}`);
    // 用子进程跑，失败时把输出带出来
    try {
      // 捕获输出
      const out = execFileSync(process.execPath, [test], { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
      // 通过时只打印最后一行
      console.log(`  回归用例通过：${out.trim().split(/\r?\n/).pop()}`);
    } catch (e) {
      // 失败时把用例输出原样带出来
      const out = `${(e.stdout || '').trim()}\n${(e.stderr || '').trim()}`.trim();
      // 记录失败
      fail(`回归用例失败（${path.relative(ROOT, test)}）：${out || (e && e.message) || '未知原因'}`);
    }
  });
}

// dist 存在时核对产物：语法、版本、data-yp 取值与完整源码输入哈希
function checkDist(src, expectedSourceHash) {
  // 干净 clone 没有 dist 属于正常情况
  if (!fs.existsSync(DIST_LATE)) {
    // 明确提示已跳过
    console.log('  dist/late.js 不存在，跳过产物核对（干净 clone 正常）');
    // 结束
    return;
  }
  // 产物语法
  try {
    // 语法检查
    execFileSync(process.execPath, ['--check', DIST_LATE], { stdio: 'pipe' });
  } catch (e) {
    // 失败
    fail(`dist/late.js 语法检查失败：${(e.stderr || '').toString().trim() || (e && e.message)}`);
    // 语法都错了，后面的核对没有意义
    return;
  }
  // 产物文本
  const out = fs.readFileSync(DIST_LATE, 'utf8');
  // 源码与根 mod.json 的当前版本
  const expectedVer = JSON.parse(fs.readFileSync(MOD_JSON, 'utf8')).version;
  // dist/mod.json 必须存在且与当前版本一致，不能回退用根版本掩盖过期产物
  if (!fs.existsSync(DIST_MOD_JSON)) {
    // 缺少清单直接判为产物不完整
    fail('dist/mod.json 不存在，产物不完整');
  } else {
    // 读取产物清单版本
    const distModVer = JSON.parse(fs.readFileSync(DIST_MOD_JSON, 'utf8')).version;
    // 与当前源码版本比较
    if (distModVer !== expectedVer) fail(`dist/mod.json 版本 ${distModVer} 与源码 ${expectedVer} 不一致，请重新构建`);
  }
  // 压缩后的 late.js 也必须包含当前版本，防止只复制了新 mod.json
  if (!out.includes(`"${expectedVer}"`) && !out.includes(`'${expectedVer}'`)) fail(`dist/late.js 里找不到当前版本 ${expectedVer}，产物过期`);
  // 源码里的全部静态 data-yp 取值；压缩器会合并重复字面量，所以不能按出现次数比对
  const wantMarks = new Set([...src.matchAll(/data-yp="([^"]*)"/g)].map(m => m[1]).filter(v => !v.includes('${')));
  // 逐个取值都必须在产物里仍可查到
  const lostMarks = [...wantMarks].filter(v => !out.includes(`data-yp="${v}"`));
  // 有缺失说明产物不是由当前源码构建
  if (lostMarks.length) fail(`dist/late.js 缺少 data-yp 取值 ${lostMarks.join('、')}，产物过期`);
  // 产物里的标记数，仅用于日志展示
  const outMarks = countOf(out, 'data-yp=');
  // 构建信息缺失时不能再凭弱标记认定产物新鲜
  const infoPath = path.join(DIST_DIR, 'build-info.json');
  // 旧版构建没有该文件：明确要求重建一次以建立哈希基线
  if (!fs.existsSync(infoPath)) {
    fail('dist/build-info.json 不存在，无法核对源码内容哈希，请重新构建');
  } else {
    // 读取并解析构建信息
    let info = null;
    // 损坏的 JSON 与过期产物同样处理
    try { info = JSON.parse(fs.readFileSync(infoPath, 'utf8')); } catch (e) { fail('dist/build-info.json 不是有效 JSON，请重新构建'); }
    // 哈希不一致说明任意 JS / HTML / CSS / mod.json 输入发生了变化
    if (info && info.sourceHash !== expectedSourceHash) fail('dist/late.js 的源码内容哈希与当前输入不一致，请重新构建（同版本、同 data-yp 数量也不能跳过）');
  }
  // 全部通过
  console.log(`  dist/late.js 核对通过：语法、当前版本 ${expectedVer}、data-yp= ${outMarks} 处、源码哈希一致`);
}

// 主流程：拼装 → 语法 → 自检 → 回归 →（有 dist 时）产物核对
function main() {
  // 读清单
  const parts = readParts();
  // 拼装
  const src = bundle(parts);
  // 行数
  const lines = countOf(src, '\n') + 1;
  // 打印范围
  console.log(`源码门禁：${parts.length} 个分片 / ${lines.toLocaleString()} 行`);
  // 语法
  checkSyntax(src);
  // 语法通过才继续
  console.log('  语法 node --check 通过');
  // 关键自检
  checkSelf(src);
  // 回归用例
  checkRegressionTests();
  // 产物核对：源码哈希覆盖模板、样式和清单
  checkDist(src, sourceHash());
  // 有失败就非零退出
  if (fails.length) {
    // 汇总失败数
    console.error(`门禁失败：${fails.length} 项`);
    // 非零退出码让 npm run check 变红
    process.exit(1);
  }
  // 全部通过
  console.log('门禁通过');
}

// 顶层错误（清单损坏、AST 解析失败等）也要让门禁变红
try {
  // 执行主流程
  main();
} catch (e) {
  // 打印错误
  console.error(`门禁失败：${(e && e.message) || e}`);
  // 非零退出
  process.exit(1);
}
