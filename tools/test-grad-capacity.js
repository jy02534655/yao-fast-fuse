// 回归用例：一键毕业只做已选词条，且夺魂前排不下时必须在消耗资源前拦下
const fs = require('fs');
const path = require('path');
const vm = require('vm');

// 仓库根目录
const ROOT = path.resolve(__dirname, '..');
// 共用源码加载器（包含 ui.css 注入）
const { loadSource } = require('./load-source');
// 按构建顺序拼装源码
const src = loadSource();
// 最小运行环境：不访问 DOM，ypInit 会早退
const ctx = {
  console,
  setTimeout,
  clearTimeout,
  setInterval: () => 1,
  clearInterval: () => {},
  localStorage: { getItem: () => null, setItem: () => {} },
  A: { yao: { pot: [], pages: {}, jade: 999999 } },
  S: { gold: 999999, inv: [] },
  yaoNoSave: 0,
};
// 创建虚拟机上下文
vm.createContext(ctx);
// 执行模组源码
vm.runInContext(src, ctx, { filename: 'src-bundle.js' });

// 在虚拟机里安装确定性测试数据与游戏函数桩
vm.runInContext(`
  // 四条鸣：熄灯已在底子上，另外三条需要夺魂
  const MING = ['x:m.jersey', 'x:m.u_lamp', 'x:m.itsumade', 'x:m.u_core'];
  // 诊断截图里的十二条真实灵技 key
  const LING = ['dmgPct', 'coldDmg', 'holyDmg', 'physDmg', 'fireDmg', 'critDmg', 'skill', 'eliteDmg', 'area', 'lightDmg', 'poisonDmg', 'dex'];
  // 当前底子：12 灵技 + 孤注 + 熄灯，共 14 条
  const base = {
    id: 'ghost', keep: true, lock: null, sp: 'ghost', kind: 1, g: 1,
    sk: [
      ...LING.map(k => ({ k, hi: 1 })),
      { k: 'x:q.guzhu', hi: 0 },
      { k: 'x:m.u_lamp', hi: 0 },
    ],
  };
  // 目标与截图一致：12 灵技 + 4 鸣，没有选孤注
  YP.targets = new Set([...LING, ...MING]);
  // 当前底子
  YP.baseId = base.id;
  // 游戏分类桩：x:q 是契，x:m 是鸣，其余 x: 是普通秘技，a 开头是灵技
  ypIsMi = k => String(k).indexOf('x:') === 0;
  ypIsMing = k => String(k).indexOf('x:m.') === 0;
  ypIsQiKey = k => String(k).indexOf('x:q.') === 0;
  ypIsJue = k => String(k).indexOf('x:j.') === 0;
  ypTargetKind = k => ypIsMing(k) ? 'ming' : (ypIsQiKey(k) ? 'qi' : (ypIsMi(k) ? 'mi' : 'basic'));
  // 名称直接返回 key，便于断言
  ypKn = k => ({ main: '体力', gf: '攻击%', vit: '生命' })[k] || k;
  // 容量固定为游戏常见的 16 格 / 4 秘技
  ypCapN = () => 16;
  ypMiCap = () => 4;
  ypMiN = s => s.sk.filter(x => ypIsMi(x.k)).length;
  // 只返回当前底子，避免扫壶
  yaoFind = id => id === base.id ? base : null;
  ypSoulById = yaoFind;
  ypBase = () => base;
  // 页面与资源：当前用例只关心容量，不触发缺页卡点
  ypPages = () => ({});
  ypHiReq = () => false;
  ypHit = (s, k) => s.sk.some(x => x.k === k);
  // 没有宿主与魂，后续若错误启动也会被其它卡点拦住
  ypHosts = () => [{ id: 'host', t: 'weapon' }];
  ypMingSouls = () => [];
  ypMingSoulN = () => 0;
  ypStealP = () => .25;
  ypMingSrc = () => null;
  yaoSilentName = k => k;
  ypBaseCleanAdvice = () => null;
  ypBaseValAdvice = () => null;
`, ctx);

// 收集断言失败
const failures = [];
// 断言函数
function check(ok, msg) {
  // 输出每项结果
  console.log(`${ok ? 'OK' : 'FAIL'} ${msg}`);
  // 失败时记录
  if (!ok) failures.push(msg);
}

// 第一个场景：当前鬼火应保留全部已选鸣进入计划，但明确少 1 个鸣位
const ghost = vm.runInContext(`(() => {
  // 生成计划
  const p = ypGradPlan(base);
  // 完整体检
  const r = ypGradReady(base);
  // 找容量卡点
  const capItem = r.items.find(x => x.id === 'mingcap');
  // 找未选孤注硬卡点
  const edge = r.items.find(x => x.id === 'foreignlock');
  // 返回可序列化结果
  return {
    qi: p.qi,
    mings: p.mings.slice(),
    foreignMi: p.foreignMi.slice(),
    miTotal: p.miTotal,
    mingShort: p.mingShort,
    hard: r.hard,
    capTitle: capItem ? capItem.title : '',
    edgeTitle: edge ? edge.title : '',
    edgeHard: edge ? edge.hard : false,
  };
})()`, ctx);

// 未选孤注绝不能被自动加入计划
check(ghost.qi === '', '未勾选契时 plan.qi 为空，不自动补孤注');
// 四条鸣都应保留在目标计划里，不能先砍成三条
check(ghost.mings.length === 4 && ghost.mings[0] === 'x:m.jersey', '已选 4 条鸣全部保留在计划中');
// 孤注应识别为未选旧秘技
check(ghost.foreignMi.length === 1 && ghost.foreignMi[0] === 'x:q.guzhu', '孤注被识别为未选旧秘技');
// 12 灵技 + 孤注 + 4 鸣 = 17，超过 16 格，至少少 1 个位置
check(ghost.mingShort === 1 && ghost.miTotal === 5, `容量计算为 5 秘技且少 1 鸣位（实际 miTotal=${ghost.miTotal}, short=${ghost.mingShort}）`);
// 必须出现硬卡点
check(ghost.hard && ghost.capTitle.includes('少 1 个鸣位'), '体检把鸣位不足列为开跑前硬卡点');
// 硬卡点应点名孤注，而不是只给可忽略提醒
check(ghost.edgeHard && ghost.edgeTitle.includes('x:q.guzhu'), '未选旧秘技以硬卡点列出具体词条');

// 第二个场景：没有孤注、只有熄灯时，12 灵技 + 4 鸣正好 16 格，不应被旧“3 鸣”限制误拦
const clean = vm.runInContext(`(() => {
  // 移除孤注，模拟一只无未选秘技但已有熄灯的底子
  base.sk = base.sk.filter(x => x.k !== 'x:q.guzhu');
  // 重新生成计划与体检
  const p = ypGradPlan(base);
  const r = ypGradReady(base);
  // 返回容量相关结果
  return { qi: p.qi, mings: p.mings.length, foreign: p.foreignMi.length, short: p.mingShort, miTotal: p.miTotal, hard: r.hard, cap: !!r.items.find(x => x.id === 'mingcap') };
})()`, ctx);

// 不自动补契
check(clean.qi === '', '干净底子也不会自动补契');
// 四条鸣都应可执行
check(clean.mings === 4 && clean.short === 0 && !clean.cap, '无孤注时第 4 条鸣不再被“最多 3 鸣”误判');
// 没有旧秘技
check(clean.foreign === 0 && clean.miTotal === 4, '最终 4 条秘技、无未选旧秘技');

// 第三个场景：yg9y 型底子——12 目标灵技全齐，但额外有 main/gf/vit 三条非目标灵技
const extraLing = vm.runInContext(`(() => {
  // 复制干净底子后加入三条额外灵技，达到 15 条
  base.sk = [
    ...LING.map(k => ({ k, hi: 1 })),
    { k: 'main', hi: 0 },
    { k: 'gf', hi: 1 },
    { k: 'vit', hi: 1 },
  ];
  // 生成计划与评级
  const p = ypGradPlan(base);
  const rating = ypBaseGradRating(base);
  // 返回结果
  return { residual: p.foreignLingResidual.map(x => x.k), short: p.mingShort, capOver: p.capOver, ok: rating.ok, reason: rating.reason };
})()`, ctx);
// 三条 extras 都应识别为“只升级不会消失”
check(extraLing.residual.length === 3, '目标灵技已齐时，3 条额外灵技被识别为必然残留');
// 12 目标灵技 + 3 额外灵技 + 4 鸣 = 19 格，应判容量不足
check(extraLing.short === 3 && extraLing.capOver && !extraLing.ok, `yg9y 型底子不进入可毕业推荐（short=${extraLing.short}）`);
// 原因应包含具体 extras
check(extraLing.reason.includes('体力') && extraLing.reason.includes('攻击%') && extraLing.reason.includes('生命'), `候选评级直接列出残留灵技名称：${extraLing.reason}`);

// 第四个场景：即使 extras 不占爆容量，也不能静默带进精确目标成品
const fitWithExtra = vm.runInContext(`(() => {
  // 只选 3 条鸣，让 12 目标灵技 + main + 3 鸣恰好 16 格
  YP.targets = new Set([...LING, 'x:m.u_lamp', 'x:m.jersey', 'x:m.itsumade']);
  // 12 目标灵技 + main + 已有熄灯
  base.sk = [...LING.map(k => ({ k, hi: 1 })), { k: 'main', hi: 0 }, { k: 'x:m.u_lamp', hi: 0 }];
  // 评级与体检
  const p = ypGradPlan(base);
  const rating = ypBaseGradRating(base);
  const ready = ypGradReady(base);
  // 返回
  return { foreign: p.foreignLing, short: p.mingShort, ok: rating.ok, hard: ready.hard, blocked: !!ready.items.find(x => x.id === 'foreignling'), reason: rating.reason };
})()`, ctx);
// 容量够但 main 未选：仍应硬拦截
check(fitWithExtra.foreign.length === 1 && fitWithExtra.short === 0 && !fitWithExtra.ok && fitWithExtra.blocked, '未选灵技即使不超格也会在开跑前拦截');

// 第五个场景：四条鸣都已夺魂到位时，不应再显示凑资源按钮或把它们列入剩余成功率
const allMingsDone = vm.runInContext(`(() => {
  // 恢复四个鸣目标
  YP.targets = new Set([...LING, ...MING]);
  // 底子：12 灵技 + 4 鸣，与用户诊断一致
  base.sk = [...LING.map(k => ({ k, hi: 1 })), ...MING.map(k => ({ k, hi: 0 }))];
  // 毕业未运行，允许 ypGradBox 渲染
  YP.grad.on = false;
  YP.grad.paused = false;
  YP.grad.phase = 'imbue';
  // 视图需要游戏名称函数；测试只关心按钮与鸣文案
  yaoName = () => '测试底子';
  // 本用例只验证鸣状态：所有普通 / 高级残页都设为充足，避免进入缺页硬卡点分支
  const pages = ypPages();
  for (const k of LING) pages[k] = [999, 999];
  // 体检与视图
  const ready = ypGradReady(base);
  const html = ypGradBox();
  // 返回剩余鸣成功率行数与按钮情况
  return {
    oddsRows: ready.odds.rows.length,
    hardSoul: ready.items.filter(x => x.phase === 'soul' && x.hard).length,
    hasFarmButton: html.includes('data-yp="miresource"'),
    hasDoneText: html.includes('已夺魂 / 已拥有'),
  };
})()`, ctx);
check(allMingsDone.oddsRows === 0 && allMingsDone.hardSoul === 0, '已拥有的四条鸣不再计入剩余夺魂需求');
check(!allMingsDone.hasFarmButton && allMingsDone.hasDoneText, '鸣全部到位后不再显示继续凑资源，并标记已拥有');

// 有失败时设置退出码
if (failures.length) {
  // 输出失败数量
  console.error(`失败：${failures.length} 项`);
  // 非零退出
  process.exitCode = 1;
} else {
  // 全部通过
  console.log('通过：毕业不自动补契/鸣，鸣位不足在开跑前硬拦截，4 鸣上限按实际秘技格计算');
}
