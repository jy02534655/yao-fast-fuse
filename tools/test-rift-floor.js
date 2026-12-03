// 秘境层数回归：逢十判断、输入夹取、建议取整、旧配置保留、界面提示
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

// 3) 建议层向下取整：646→640、650→650、9→10，以及安全下限
[
  [646, undefined, 640],
  [650, undefined, 650],
  [9, undefined, 10],
  [0, undefined, 10],
  [105, 110, 110],
  [100, 110, 110],
  [640, 100, 640],
  [999, 0, 990],
  [10.9, undefined, 10],
].forEach(([v, low, want]) => {
  // 实际结果
  const got = ev(`ypRiftSnapFloor(${JSON.stringify(v)}, ${JSON.stringify(low)})`);
  // 比对
  check(got === want, `ypRiftSnapFloor(${v}, ${low}) = ${got}（期望 ${want}）`);
});

// 4) 旧配置：非逢十层原样保留，不取整；越界仍夹取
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

// 5) 界面：非逢十层必须给可见提示，并且保留输入值
vm.runInContext('YP.riftFloor = 646', ctx);
// 646 层面板
const box646 = ev('ypRiftBox()');
// 必须说明不是逢十层
check(box646.includes('不是逢十层'), '646 层显示「不是逢十层」提示');
// 不能静默改成别的值
check(box646.includes('value="646"'), '646 层输入框保留原值');
// 输入框用 step=10 引导
check(box646.includes('step="10"'), '层数输入框带 step="10"');
// 面板必须讲清建议取整与手填差异
check(box646.includes('建议层取整规则'), '面板显示建议层取整规则');
check(box646.includes('手填其他层按普通层 8% 生效'), '面板说明手填非逢十层按 8% 生效');

vm.runInContext('YP.riftFloor = 640', ctx);
// 640 层面板
const box640 = ev('ypRiftBox()');
// 逢十层不显示非逢十提示
check(!box640.includes('不是逢十层'), '640 层不显示非逢十提示');
// 逢十层显示对应说明
check(box640.includes('是逢十层'), '640 层显示逢十说明');

// 6) 自动推荐：心愿就绪取最高稳定层后向下取整（646 → 640）
vm.runInContext(`
  MYTH = { k1: { n: '测试兽', realm: 0 } };
  ypMythReadyFor = () => true;
  riftBest = () => 646;
  riftPickMax = () => 647;
`, ctx);
// 实际推荐层
const rec646 = ev("ypOptimalRiftFloor('k1')");
// 比对
check(rec646 === 640, `自动推荐 646 层取整为 ${rec646}（期望 640）`);

// 7) 安全下限：102 层向下取整到 100，不低于目标界起始层 100
vm.runInContext('riftBest = () => 102; riftPickMax = () => 103;', ctx);
// 实际推荐层
const rec102 = ev("ypOptimalRiftFloor('k1')");
// 比对
check(rec102 === 100, `自动推荐 102 层取整为 ${rec102}（期望 100）`);

// 8) 一键流程：自动值进取整层；手填非倍数仍原样生效
vm.runInContext(`
  YP.riftFloor = 0;
  S.rift = {};
  ypClose = () => {};
  openRift = () => {};
  mythSetWish = () => true;
  riftBest = () => 646;
  riftPickMax = () => 647;
`, ctx);
// 走「设心愿并开秘境」自动分支
ev("ypFarm('myth:k1')");
// 实际进入层
check(ctx.S.rift.pick === 640, `自动分支进入 ${ctx.S.rift.pick} 层（期望 640）`);

vm.runInContext(`
  YP.riftFloor = 646;
  S.rift = {};
  riftBest = () => 699;
  riftPickMax = () => 700;
`, ctx);
// 走「设心愿并开秘境」手填分支
ev("ypFarm('myth:k1')");
// 手填值必须原样生效
check(ctx.S.rift.pick === 646, `手填分支进入 ${ctx.S.rift.pick} 层（期望 646）`);
// 提示必须说明手填的是普通层
check(ev('YP.note').includes('646 层是普通层'), '手填 646 层提示普通层 8%');

// 9) 有目标神兽时，面板推荐层显示取整后的值
vm.runInContext(`
  YP.riftFloor = 0;
  mythWish = () => ({ k: 'k1', n: 10 });
  riftBest = () => 646;
  riftPickMax = () => 647;
`, ctx);
// 带心愿目标的面板
const boxRec = ev('ypRiftBox()');
// 推荐层应为 640
check(boxRec.includes('推荐层 <b>640</b>'), '面板推荐层显示取整后的 640');
// 取整规则仍要可见
check(boxRec.includes('建议层取整规则'), '目标面板仍显示取整规则');

// 汇总
if (process.exitCode) console.log('失败：秘境层数口径、取整或提示不符合预期');
else console.log('通过：逢十判断、输入夹取、建议取整、旧配置保留与提示均符合预期');
