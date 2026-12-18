// 部署脚本：把 dist/ 整体复制到游戏的 mod 目录，覆盖前核对版本、复制后核对哈希
// 用法：npm run deploy（先 npm run build 生成 dist/）
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

// 仓库根目录
const ROOT = path.resolve(__dirname, '..');
// 构建产物目录
const DIST = path.join(ROOT, 'dist');
// 游戏 mod 根目录（必须把 late.js 放在这一层，游戏从 mod 目录根加载）
const APP_DATA = process.env.APPDATA;
// 缺少 APPDATA 无法定位部署目录
if (!APP_DATA) throw new Error('没有 APPDATA 环境变量，无法定位游戏 mod 目录');
// 部署目标
const DEST = path.join(APP_DATA, 'IdleAbyssPrincesses', 'mods', 'yao_fast_fuse');
// 部署必需项：发布包不再包含 docs
const REQUIRED = ['late.js', 'mod.json', 'README.md', 'preview.png'];

// 计算文件 SHA256
function sha256(file) {
  // 一次性读入；mod 文件只有几百 KB
  return crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
}

// 递归列出目录下的文件（相对路径，统一用 /）
function listFiles(dir, base = dir, out = []) {
  // 目录必须存在
  if (!fs.existsSync(dir)) return out;
  // 逐项判断文件 / 目录
  fs.readdirSync(dir, { withFileTypes: true }).forEach(ent => {
    // 绝对路径
    const abs = path.join(dir, ent.name);
    // 子目录继续递归
    if (ent.isDirectory()) return listFiles(abs, base, out);
    // 文件记相对路径
    out.push(path.relative(base, abs).split(path.sep).join('/'));
  });
  // 返回清单
  return out;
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

// 主流程：校验 dist → 备份旧版本号 → 复制 → 核对哈希
function main() {
  // dist 必须已构建
  if (!fs.existsSync(DIST)) throw new Error('dist/ 不存在，先运行 npm run build');
  // 必需项齐全
  REQUIRED.forEach(name => {
    // 缺文件直接失败
    if (!fs.existsSync(path.join(DIST, name))) throw new Error(`dist/ 缺少 ${name}，先运行 npm run build`);
  });
  // dist 版本号
  const distVer = JSON.parse(fs.readFileSync(path.join(DIST, 'mod.json'), 'utf8')).version;
  // dist 脚本内容
  const lateText = fs.readFileSync(path.join(DIST, 'late.js'), 'utf8');
  // 覆盖前校验：mod.json 与 late.js 必须是同一版本
  if (!lateText.includes(distVer)) throw new Error(`dist 版本不一致：mod.json=${distVer}，late.js 里找不到该版本号`);
  // 部署目录旧版本（首次部署可能没有）
  let oldVer = '(未安装)';
  // 旧 mod.json 路径
  const oldMod = path.join(DEST, 'mod.json');
  // 存在就读取
  if (fs.existsSync(oldMod)) {
    // 读取失败时给出可读提示
    try { oldVer = JSON.parse(fs.readFileSync(oldMod, 'utf8')).version || '(未知)'; }
    // 旧清单损坏不阻止覆盖，只标记
    catch (e) { oldVer = '(清单损坏)'; }
  }
  // 覆盖前打印将发生的变化
  console.log(`部署：${oldVer} → ${distVer}`);
  console.log(`  从 ${DIST}`);
  console.log(`  到 ${DEST}`);
  // 确保目标目录存在
  fs.mkdirSync(DEST, { recursive: true });
  // 清理旧版本随包复制的开发文档；只删除已知的文档产物，不碰存档、配置或其他文件
  for (const oldDoc of ['docs', '使用说明.md', '功能差异说明_2.8.60至今.md']) {
    // 旧文档绝对路径
    const oldPath = path.join(DEST, oldDoc);
    // 存在才删除；目录递归、文件直接删除
    if (fs.existsSync(oldPath)) fs.rmSync(oldPath, { recursive: true, force: true });
  }
  // 整体覆盖复制（保留目标目录里 dist 没有的其他文件，避免误删本地配置）
  copyDir(DIST, DEST);
  // 复制后逐文件核对哈希
  const files = listFiles(DIST);
  // 至少要有 late.js
  if (!files.includes('late.js')) throw new Error('dist/ 里没有 late.js');
  // 逐个比对
  files.forEach(rel => {
    // 源 / 目标绝对路径
    const a = path.join(DIST, rel);
    // 目标
    const b = path.join(DEST, rel);
    // 目标必须存在
    if (!fs.existsSync(b)) throw new Error(`部署后缺少文件：${rel}`);
    // 哈希必须一致
    if (sha256(a) !== sha256(b)) throw new Error(`部署后哈希不一致：${rel}`);
  });
  // 列出目标目录里 dist 没有的多余文件：这些是旧版本残留，需要提示但不自动删除，避免误删本地配置
  const extras = listFiles(DEST).filter(rel => !files.includes(rel));
  // 有多余文件就明确提示，避免误以为目录已完全同步
  if (extras.length) {
    console.log(`  注意：部署目录里还有 ${extras.length} 个 dist 没有的文件（旧版本残留，未自动删除）：`);
    // 逐个列出，最多 20 条
    extras.slice(0, 20).forEach(rel => console.log(`    - ${rel}`));
    // 超过 20 条时说明还有更多
    if (extras.length > 20) console.log(`    ... 另有 ${extras.length - 20} 个`);
  }
  // 部署后的 late.js 摘要，方便和面板 / 日志核对
  console.log(`  已复制 ${files.length} 个文件，哈希全部一致`);
  console.log(`  late.js SHA256 ${sha256(path.join(DEST, 'late.js'))}`);
  console.log('部署完成：完全退出游戏后重新启动');
}

// 执行并统一处理错误
try { main(); }
// 失败时打印原因并以非零码退出
catch (err) {
  // 错误信息
  console.error('部署失败：' + err.message);
  // 让 npm 能感知失败
  process.exitCode = 1;
}
