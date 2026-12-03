// 秘境层数回归：逢十判断、输入夹取、旧配置非逢十值保留、界面提示
// 用法：node tools/test-rift-floor.js
const fs = require('fs');
const path = require('path');
const vm = require('vm');

// 仓库根目录
const ROOT = path.resolve(__dirname, '..');
// 片段清单
const MANIFEST = path.join(ROOT, 'src', 'manifest.json');
// 按清单拼装源码
const src = JSON.parse(fs.readFileSync(MANIFEST, 'utf8')).map(n => fs.readFileSync(path.join(ROOT, 'src', n), 'utf8')).join('\n');
// 沙箱：没有 document，ypInit 会直接早退
const ctx = { console, setTimeout, clearTimeout, setInterval: () => 1, clearInterval: () => {}, localStorage: { getItem: () => null, setItem: () => {} }, A: { yao: {} }, S: {} };
// 建上下文
vm.createContext(ctx);
// 执行源码
vm.runInContext(src, ctx, { filename: 'src-bundle.js' });

// 断言：打印并累计失败
function check(ok, msg) {
  // 输出结果
  console.log(`${ok ? 'OK' : 'FAIL'} ${msg}`);
  // 失败时标记退出码
  if (!ok) process.exitCode = 1;
}
// 在沙箱里求值
const ev = expr => vm.runInContext(expr, ctx);

// 1) 逢十判断：合法值 / 非法值 / 边界值
[
  [10, true], [100, true], [140, true], [640, true],
  [9, false], [11, false], [101, false], [646, false], [0, false], [-10, false], [10.9, false],
].forEach(([v, want]) => {
  // 实际结果
  const got = ev(`ypRiftGate(${JSON.stringify(v)})`);
  // 比对
  check(got === want, `ypRiftGate(${v}) = ${got}（期望 ${want}）`);
});

// 2) 输入夹取：0 / 合法 / 越界 / 小数 / 非数字
[
  [0, 0], [646, 646], [-5, 0], [999, 999], [1000, 999], [10.9, 10], ['646', 646], ['abc', 0], [null, 0],
].forEach(([v, want]) => {
  // 实际结果
  const got = ev(`ypRiftFloorClamp(${JSON.stringify(v)})`);
  // 比对
  check(got === want, `ypRiftFloorClamp(${JSON.stringify(v)}) = ${got}（期望 ${want}）`);
});

// 3) 旧配置：非逢十层原样保留，不取整；越界仍夹取
[
  [{ riftFloor: 646 }, 646],
  [{ riftFloor: '137' }, 137],
  [{ riftFloor: -3 }, 0],
  [{ riftFloor: 1000 }, 999],
].forEach(([cfg, want]) => {
  // 旧配置原始 JSON
  const raw = JSON.stringify(cfg);
  // 让读配置拿到这份旧配置
  vm.runInContext(`localStorage.getItem = () => ${JSON.stringify(raw)}`, ctx);
  // 实际读到的层数
  const got = ev('ypCfg().riftFloor');
  // 比对
  check(got === want, `旧配置 riftFloor=${cfg.riftFloor} 读成 ${got}（期望 ${want}）`);
});

// 4) 界面：非逢十层必须给可见提示，并且保留输入值
vm.runInContext('YP.riftFloor = 646', ctx);
// 646 层面板
const box646 = ev('ypRiftBox()');
// 必须说明不是逢十层
check(box646.includes('不是逢十层'), '646 层显示「不是逢十层」提示');
// 不能静默改成别的值
check(box646.includes('value="646"'), '646 层输入框保留原值');
// 输入框用 step=10 引导
check(box646.includes('step="10"'), '层数输入框带 step="10"');

vm.runInContext('YP.riftFloor = 640', ctx);
// 640 层面板
const box640 = ev('ypRiftBox()');
// 逢十层不显示非逢十提示
check(!box640.includes('不是逢十层'), '640 层不显示非逢十提示');
// 逢十层显示对应说明
check(box640.includes('是逢十层'), '640 层显示逢十说明');

// 汇总
if (process.exitCode) console.log('失败：秘境层数口径或提示不符合预期');
else console.log('通过：逢十判断、输入夹取、旧配置保留与提示均符合预期');
