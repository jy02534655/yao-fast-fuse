// 秘境层数回归：逢十判断、输入夹取、建议取整、旧配置保留、界面提示
// 用法：node tools/test-rift-floor.js
const fs = require('fs');
const path = require('path');
const vm = require('vm');

// 仓库根目录
const ROOT = path.resolve(__dirname, '..');
// 共用源码加载器（包含 ui.css 注入）
const { loadSource } = require('./load-source');
// 按清单拼装源码
const src = loadSource();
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

// 4) 配置：非逢十层原样保留，不取整；上限缺省为 0，非法值同样夹取
[
  [{ riftFloor: 646 }, 646, 0],
  [{ riftFloor: '137', riftMaxFloor: '120' }, 137, 120],
  [{ riftFloor: -3, riftMaxFloor: -8 }, 0, 0],
  [{ riftFloor: 1000, riftMaxFloor: 1000 }, 999, 999],
  [{ riftMaxFloor: 'abc' }, 0, 0],
].forEach(([cfg, wantFloor, wantMax]) => {
  // 旧配置原始 JSON
  const raw = JSON.stringify(cfg);
  // 让读配置拿到这份配置
  vm.runInContext(`localStorage.getItem = () => ${JSON.stringify(raw)}`, ctx);
  // 实际读到的默认层与上限
  const got = ev('[ypCfg().riftFloor, ypCfg().riftMaxFloor]');
  // 比对默认层
  check(got[0] === wantFloor, `配置 riftFloor=${cfg.riftFloor} 读成 ${got[0]}（期望 ${wantFloor}）`);
  // 比对上限
  check(got[1] === wantMax, `配置 riftMaxFloor=${cfg.riftMaxFloor} 读成 ${got[1]}（期望 ${wantMax}）`);
});

// 4.1) 保存：上限必须与默认层一起写回，不能只更新内存
let savedCfg = {};
ctx.localStorage.setItem = (key, raw) => { savedCfg = JSON.parse(raw); };
vm.runInContext('YP.riftFloor = 137; YP.riftMaxFloor = 120; ypExecSave();', ctx);
check(savedCfg.riftFloor === 137 && savedCfg.riftMaxFloor === 120, `ypExecSave 持久化默认层与上限（实际 ${savedCfg.riftFloor}/${savedCfg.riftMaxFloor}）`);

// 5) 界面：非逢十层必须给可见提示，并且保留输入值
// 本节尚未配置目标和 riftBest，固定可挑战层避免无目标分支退回 1 层干扰断言
vm.runInContext('riftBest = () => 646; riftPickMax = () => 647; YP.riftFloor = 646; YP.riftMaxFloor = 0;', ctx);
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
check(!box640.includes('不是逢十层'), `640 层不显示非逢十提示（片段：${box640.match(/.{0,50}不是逢十层.{0,80}/)?.[0] || '无'}）`);
// 逢十层显示对应说明
check(box640.includes('是逢十层'), '640 层显示逢十说明');

// 6) 自动推荐：低界心愿就绪也停在起始层，不再默认冲 640 层
vm.runInContext(`
  MYTH = { k1: { n: '测试兽', realm: 0 }, k4: { n: '四象兽', realm: 4 } };
  ypMythReadyFor = () => true;
  riftBest = () => 646;
  riftPickMax = () => 647;
`, ctx);
// 低界实际推荐层
const recLow = ev("ypOptimalRiftFloor('k1')");
// 比对
check(recLow === 100, `低界心愿就绪推荐 ${recLow} 层（期望 100）`);
// 四象仍保留最高稳定层策略
const rec4 = ev("ypOptimalRiftFloor('k4')");
// 比对
check(rec4 === 640, `四象深层推荐 ${rec4} 层（期望 640）`);

// 7) 安全下限：低界推荐始终不低于目标界起始层
vm.runInContext('riftBest = () => 102; riftPickMax = () => 103;', ctx);
// 实际推荐层
const rec102 = ev("ypOptimalRiftFloor('k1')");
// 比对
check(rec102 === 100, `低界 102 层进度时推荐 ${rec102} 层（期望 100）`);

// 8) 手动前往：低界自动值进起始层；手填非倍数原样生效
vm.runInContext(`
  YP.riftFloor = 0;
  YP.riftMaxFloor = 0;
  S.rift = {};
  ypClose = () => {};
  ypSaveGame = () => {};
  openRift = () => {};
  mythSetWish = () => true;
  riftBest = () => 646;
  riftPickMax = () => 647;
`, ctx);
// 走「设心愿并开秘境」自动分支
ev("ypFarm('myth:k1')");
// 实际选择层
check(ctx.S.rift.pick === 100, `低界自动分支进入 ${ctx.S.rift.pick} 层（期望 100）`);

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

// 9) 有目标神兽时，面板分别显示策略推荐和实际生效层
vm.runInContext(`
  YP.riftFloor = 0;
  mythWish = () => ({ k: 'k1', n: 10 });
  riftBest = () => 646;
  riftPickMax = () => 647;
`, ctx);
// 带心愿目标的面板
const boxRec = ev('ypRiftBox()');
// 低界策略推荐与实际层都应为 100
check(boxRec.includes('策略推荐 <b>100</b> 层｜本次实际选 <b>100</b> 层'), '面板显示低界推荐与实际 100 层');
// 取整规则仍要可见
check(boxRec.includes('建议层取整规则'), '目标面板仍显示取整规则');
// 上限输入保留
check(boxRec.includes('data-yp="riftmaxfloor"') && boxRec.includes('value="0"'), '面板显示选层上限输入');

// 10) 上限：四象推荐 640 被压到 140；手动 646 被压到 120；0 不限制
vm.runInContext('YP.riftFloor = 0; YP.riftMaxFloor = 140;', ctx);
// 四象推荐计划
const cap4 = ev("ypRiftFloorPlan('k4')");
check(cap4.rec === 640 && cap4.floor === 140 && cap4.customCapped, `四象推荐 640、上限 140 时最终 ${cap4.floor} 层且标记截取`);

vm.runInContext('YP.riftFloor = 646; YP.riftMaxFloor = 120;', ctx);
// 低界手动计划
const capManual = ev("ypRiftFloorPlan('k1')");
check(capManual.floor === 120 && capManual.customCapped, `手动 646、上限 120 时最终 ${capManual.floor} 层`);

vm.runInContext('YP.riftFloor = 646; YP.riftMaxFloor = 0;', ctx);
// 不限制计划
const noCap = ev("ypRiftFloorPlan('k1')");
check(noCap.floor === 646 && !noCap.blocked, `上限 0 时保留手动 646 层（实际 ${noCap.floor}）`);

// 11) 上限低于目标起始层：阻断，且手动前往不改心愿、不打开秘境
vm.runInContext(`
  __wishCalls = 0;
  __openCalls = 0;
  YP.riftFloor = 100;
  YP.riftMaxFloor = 90;
  S.rift = {};
  ypRender = () => {};
  mythSetWish = () => { __wishCalls++; return true; };
  openRift = () => { __openCalls++; };
`, ctx);
ev("ypFarm('myth:k1')");
check(ev('YP.note').includes('选层上限 90 层低于目标起始层 100'), `手动前往明确提示上限低于起始层（实际：${ev('YP.note')}）`);
check(ev('__wishCalls') === 0 && ev('__openCalls') === 0, '上限不足时不设心愿、不打开秘境');

// 12) 自动凑魂：必须读取手动默认层和上限，并在过低上限时停止且不进本
vm.runInContext(`
  __riftStarted = 0;
  YP.riftFloor = 646;
  YP.riftMaxFloor = 120;
  YP.mi.on = true;
  YP.mi.timer = 0;
  YP.mi.runs = 0;
  YP.mi.buyKeys = 0;
  YP.mi.buySouls = 0;
  S.rift = { keys: 1 };
  riftStart = (lv) => { __riftStarted = lv; return true; };
  mythSetWish = () => true;
  ypMiLockAuto = () => {};
  ypMiSchedule = () => {};
  ypMiStop = (reason) => { YP.mi.stopReason = reason; YP.mi.on = false; };
  ypKn = (k) => k;
`, ctx);
ev("ypMiRunMyth({ myth: [{ k: 'ming.test', key: 'k1' }] })");
check(ev('__riftStarted') === 120 && ctx.S.rift.pick === 120, `自动凑魂手动 646、上限 120 时实际 riftStart(${ev('__riftStarted')})`);
check(ev('YP.mi.status').includes('第 120 层') && ev('YP.mi.status').includes('手动默认层'), '自动进度显示实际层数与手动层来源');

// 12.1) 自动凑魂的四象推荐 640 也必须受上限约束
vm.runInContext(`
  __riftStarted = 0;
  YP.riftFloor = 0;
  YP.riftMaxFloor = 140;
  YP.mi.on = true;
  YP.mi.runs = 0;
  S.rift = { keys: 1 };
`, ctx);
ev("ypMiRunMyth({ myth: [{ k: 'ming.test', key: 'k4' }] })");
check(ev('__riftStarted') === 140, `自动凑魂四象推荐 640、上限 140 时实际 riftStart(${ev('__riftStarted')})`);

vm.runInContext(`
  __riftStarted = 0;
  YP.riftMaxFloor = 90;
  YP.mi.on = true;
  YP.mi.runs = 0;
  YP.mi.stopReason = '';
  S.rift = { keys: 1 };
`, ctx);
ev("ypMiRunMyth({ myth: [{ k: 'ming.test', key: 'k1' }] })");
check(ev('__riftStarted') === 0 && ev('YP.mi.stopReason').includes('上限 90 层'), '自动凑魂上限低于 100 层时停止且不调用 riftStart');

// 12.2) 多个待刷神兽时按最高起始层进本，低界目标也能顺带刷到
vm.runInContext(`
  __riftStarted = 0;
  YP.riftFloor = 0;
  YP.riftMaxFloor = 0;
  YP.mi.on = true;
  YP.mi.runs = 0;
  S.rift = { keys: 1 };
`, ctx);
// 低界 k1 与四象 k4 同时缺魂时，应按 k4 的起始层 140 进本
ev("ypMiRunMyth({ myth: [{ k: 'ming.a', key: 'k1' }, { k: 'ming.b', key: 'k4' }] }, { data: { k: 'ming.a', key: 'k1' }, key: 'ming.a' })");
// 实际进本层必须是最高起始层
check(ev('__riftStarted') === 140 && ev('YP.mi.status').includes('140 层'), `多目标按最高起始层进本 riftStart(${ev('__riftStarted')}，期望 140)`);

// 汇总
if (process.exitCode) console.log('失败：秘境层数口径、上限、持久化或自动入口不符合预期');
else console.log('通过：低界起始层、四象深层、上限截取、配置持久化、界面提示和自动凑魂均符合预期');
