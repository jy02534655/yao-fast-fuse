// 本轮评审修复回归：主灵链槽位对齐、腐化洗练词条回滚、夺魂安全阀、宿主锁定、换残页止损
const vm = require('vm');
// 共用源码加载器：按 manifest 顺序拼接全部分片
const { loadSource } = require('./load-source');
// 拼装完整源码，但不访问真实 DOM / 游戏存档
const src = loadSource();
// 内存版 localStorage，避免读到真实配置
const storage = new Map();
// 测试运行上下文：只提供模组运行所需的最小全局
const ctx = {
  console,
  setTimeout,
  clearTimeout,
  setInterval: () => 1,
  clearInterval: () => {},
  localStorage: {
    getItem: key => storage.has(key) ? storage.get(key) : null,
    setItem: (key, value) => storage.set(key, String(value)),
  },
  A: { yao: { pot: [], pages: {}, jade: 100000 } },
  S: { gold: 100000, inv: [] },
  yaoNoSave: 0,
};
// 创建虚拟机上下文
vm.createContext(ctx);
// 执行模组源码，得到完整闭包
vm.runInContext(src, ctx, { filename: 'src-bundle.js' });

// 断言失败统一收集，最后一次性退出
const failures = [];
function check(ok, msg) {
  // 逐项输出结果
  console.log(`${ok ? 'OK' : 'FAIL'} ${msg}`);
  // 记录失败项
  if (!ok) failures.push(msg);
}

/* ---------- 用例 1：主灵链部分失效时槽位编号保持稳定 ---------- */
const case1 = vm.runInContext(`(() => {
  // 构造壶内容：p1 / p3 可用，p2 因收藏被排除，另有 6 只副灵
  A.yao.pot = [
    { id: 'p1', name: '甲灵', sp: '甲', g: 1, apt: [100, 100, 100], sk: [] },
    { id: 'p2', name: '乙灵', sp: '乙', g: 1, apt: [100, 100, 100], sk: [], keep: 1 },
    { id: 'p3', name: '丙灵', sp: '丙', g: 1, apt: [100, 100, 100], sk: [] },
    ...[1, 2, 3, 4, 5, 6].map(i => ({ id: 'm' + i, name: '副' + i, sp: '丁', g: 1, apt: [50, 50, 50], sk: [] })),
  ];
  // 三个主灵槽位全部锁定，中间那个受保护
  YP.quality.seedIds = ['p1', 'p2', 'p3'];
  YP.quality.invalidSeeds = [];
  YP.quality.on = false;
  YP.quality.done = 0;
  YP.quality.goal = 3;
  YP.quality.parallel = 3;
  YP.quality.excluded = [];
  YP.quality.outputs = [];
  YP.quality.usedIds = [];
  YP.baseId = null;
  YP.basePinnedId = '';
  YP.mateId = null;
  YP.grad.baseId = '';
  // 真实执行方案计算，不桩任何提质函数
  const plan = ypQualityPlan();
  // 收集断言所需数据
  return {
    ok: plan.ok,
    reason: plan.reason,
    seedIds: YP.quality.seedIds.slice(),
    invalid: (YP.quality.invalidSeeds || []).map(v => ({ idx: v.idx, id: v.id, code: v.code })),
    trios: plan.trios.length,
    seedLen: plan.seed.length,
  };
})()`, ctx);
// 计划可执行，说明失效槽位没有拖垮整体可用性
check(case1.ok, '用例1：主灵链部分失效时方案仍可执行');
// 槽位数量必须与锁定数量一致，不因失效而压缩
check(case1.seedIds.length === 3, `用例1：主灵槽位数量保持 3（实际 ${case1.seedIds.length}）`);
// 失效槽位必须留在原位，不能被有效主灵挤走
check(case1.seedIds[1] === 'p2', `用例1：失效槽位留在原位（实际 ${case1.seedIds[1]}）`);
// 失效记录必须指向第二个槽位，且原因是受保护
check(case1.invalid.length === 1 && case1.invalid[0].idx === 2 && case1.invalid[0].code === 'core_protected', '用例1：失效记录标记到第 2 槽位且原因为 core_protected');
// 有效主灵应落到未失效的槽位上
check(case1.seedIds[0] === 'p1' && case1.seedIds[2] === 'p3', '用例1：有效主灵回填到未失效槽位');
// 组合数必须等于有效主灵数，才能判为可执行
check(case1.trios === case1.seedLen, `用例1：组合数与有效主灵数一致（${case1.trios}/${case1.seedLen}）`);

/* ---------- 用例 2：失效槽位替换后失效记录被清除 ---------- */
const case2 = vm.runInContext(`(() => {
  // 准备一把可被真实查找到的新主灵
  A.yao.pot = [
    { id: 'p1', sp: '甲', g: 1, apt: [100, 100, 100], sk: [] },
    { id: 'p9', sp: '壬', g: 1, apt: [90, 90, 90], sk: [] },
  ];
  // 复用用例 1 的状态：第二个槽位处于失效态
  YP.quality.seedIds = ['p1', 'p2', 'p3'];
  YP.quality.invalidSeeds = [{ idx: 2, id: 'p2', code: 'core_protected' }];
  YP.quality.on = false;
  YP.quality.replaceSeedIdx = 2;
  YP.open = false;
  // 让真实查找走壶内数据
  yaoFind = id => A.yao.pot.find(s => s.id === id) || null;
  // 名称取游戏全局，测试里退化为 id
  yaoName = s => (s && s.id) || '';
  // 执行替换：只换该行 id，槽位编号不变
  ypQualityApplySeed(2, 'p9');
  // 收集结果
  return {
    seedIds: YP.quality.seedIds.slice(),
    invalidLen: (YP.quality.invalidSeeds || []).length,
    note: YP.note || '',
    replaceIdx: YP.quality.replaceSeedIdx,
    favOpen: YP.favOpen,
  };
})()`, ctx);
// 新主灵写进第二个槽位，其余槽位不动
check(case2.seedIds[1] === 'p9', `用例2：替换写进第 2 槽位（实际 ${case2.seedIds[1]}）`);
// 槽位编号不变，第一、第三槽位仍是原 id
check(case2.seedIds[0] === 'p1' && case2.seedIds[2] === 'p3', '用例2：替换不影响相邻槽位编号');
// 失效记录必须被清掉，避免同一槽位重复提示替换
check(case2.invalidLen === 0, `用例2：替换后失效记录清空（剩余 ${case2.invalidLen}）`);
// 替换态与弹窗必须复位
check(case2.replaceIdx === 0 && case2.favOpen === false, '用例2：替换态与选底弹窗正确复位');

/* ---------- 用例 3：腐化抛错时恢复原有词条 ---------- */
const case3 = vm.runInContext(`(() => {
  // 一件已有两条腐化词条的蚀刻装备
  const it = { id: 'e1', name: '蚀刻武器', abyss: { caff: ['a', 'b'], cor: 1 } };
  // 进入洗练态，目标词条不参与（空数组直接跳过锁定分支）
  YP_CAFF_WASH.on = true;
  YP_CAFF_WASH.id = it.id;
  YP_CAFF_WASH.n = 0;
  YP_CAFF_WASH.sig = '';
  YP_CAFF_WASH.same = 0;
  YP_CAFF_PICK.length = 0;
  // 固定取到这件装备，避免读到别的对象
  ypCaffSmithItem = () => it;
  // 界面与存档相关依赖在测试中不落地
  ypCaffFloatDraw = () => {};
  refreshStats = () => {};
  ypSaveGame = () => {};
  // 必须有词条权重表，否则会在调用腐化前就停止
  globalThis.ABYSS_ETCH = { fail: { w: 1 } };
  // 让游戏腐化函数抛错，验证异常分支的快照回滚
  globalThis.abyssCorrupt = () => { throw new Error('模拟失败'); };
  // 执行一次洗练
  ypCaffWashTick();
  // 收集结果
  return {
    caff: it.abyss.caff,
    cor: it.abyss.cor,
    on: YP_CAFF_WASH.on,
    msg: YP_CAFF_WASH.msg || '',
  };
})()`, ctx);
// 词条必须原样恢复，不能被先删后写清空
check(Array.isArray(case3.caff) && case3.caff.length === 2 && case3.caff[0] === 'a' && case3.caff[1] === 'b', '用例3：腐化抛错后原有词条完整恢复');
// 腐化完成标记也要一并还原
check(case3.cor === 1, `用例3：腐化标记还原（实际 ${case3.cor}）`);
// 出错后必须停止洗练，避免继续消耗材料
check(case3.on === false, '用例3：腐化抛错后停止洗练');
// 提示里要说明失败原因
check(/腐化失败/.test(case3.msg), `用例3：提示包含腐化失败（实际 ${case3.msg}）`);

/* ---------- 用例 4：腐化没有产出词条时同样回滚 ---------- */
const case4 = vm.runInContext(`(() => {
  // 同样是一件带两条词条的装备
  const it = { id: 'e2', name: '蚀刻戒指', abyss: { caff: ['c', 'd'], cor: 1 } };
  // 进入洗练态
  YP_CAFF_WASH.on = true;
  YP_CAFF_WASH.id = it.id;
  YP_CAFF_WASH.n = 0;
  YP_CAFF_WASH.sig = '';
  YP_CAFF_WASH.same = 0;
  YP_CAFF_PICK.length = 0;
  // 固定取到这件装备
  ypCaffSmithItem = () => it;
  // 界面与存档相关依赖在测试中不落地
  ypCaffFloatDraw = () => {};
  refreshStats = () => {};
  ypSaveGame = () => {};
  // 词条表必须存在
  globalThis.ABYSS_ETCH = { fail: { w: 1 } };
  // 腐化函数正常返回但完全不写词条，模拟材料不足
  globalThis.abyssCorrupt = () => {};
  // 执行一次洗练
  ypCaffWashTick();
  // 收集结果
  return {
    caff: it.abyss.caff,
    cor: it.abyss.cor,
    on: YP_CAFF_WASH.on,
    msg: YP_CAFF_WASH.msg || '',
  };
})()`, ctx);
// 没有产出也必须恢复旧词条
check(Array.isArray(case4.caff) && case4.caff.length === 2 && case4.caff[0] === 'c' && case4.caff[1] === 'd', '用例4：腐化无产出时原有词条完整恢复');
// 腐化标记同样还原
check(case4.cor === 1, `用例4：腐化标记还原（实际 ${case4.cor}）`);
// 空产出必须停止，不能继续空跑烧材料
check(case4.on === false, '用例4：腐化无产出时停止洗练');
// 提示说明是空产出导致的停止
check(/没有产出词条/.test(case4.msg), `用例4：提示说明空产出（实际 ${case4.msg}）`);

/* ---------- 用例 5：单条鸣的夺魂配额按概率计算 ---------- */
const case5 = vm.runInContext(`(() => {
  // 三条鸣全部未拿到，底子不带任何鸣
  const G = { mings: ['m1', 'm2', 'm3'], mingDone: [], soulByMing: {} };
  const base = { sk: [] };
  // 夺魂概率固定 25%，与游戏平衡表缺失时的兜底一致
  ypStealP = () => 0.25;
  // 三条鸣时：整体成功率 ≥ 90% 需要 12 次，再多给 1 只余量
  const first = ypGradSoulCap(G, base, 'm1');
  // 已为这条鸣消耗 12 只时，配额应只剩余量那一只
  G.soulByMing.m1 = 12;
  const second = ypGradSoulCap(G, base, 'm1');
  // 消耗超过配额时至少保留 1 只的下限
  G.soulByMing.m1 = 20;
  const third = ypGradSoulCap(G, base, 'm1');
  return { first, second, third };
})()`, ctx);
// 三条鸣的首次配额必须等于 12 + 1 只余量
check(case5.first === 13, `用例5：三条鸣首次配额为 13（实际 ${case5.first}）`);
// 已消耗 12 只后只剩余量
check(case5.second === 1, `用例5：消耗 12 只后配额只剩 1（实际 ${case5.second}）`);
// 配额至少为 1，不会返回 0 或负数
check(case5.third === 1, `用例5：超耗时配额下限为 1（实际 ${case5.third}）`);

/* ---------- 用例 6：单条鸣超配额后换下一条，不再烧魂 ---------- */
const case6 = vm.runInContext(`(() => {
  // 毕业流程状态：只有一条鸣待抢，已消耗 9 只魂仍未成功
  const G = {
    mings: ['m1'],
    mingDone: [],
    mingFail: [],
    soulByMing: { m1: 9 },
    soulTry: 0,
    used: { soul: 0, jade: 0, gold: 0 },
    targetKeys: [],
    hostPick: '',
  };
  // 底子为空词条，容量与秘技都不构成阻断
  const base = { id: 'b1', sk: [] };
  // 容量上限给足，避免在配额判断前就收尾
  ypMiCap = () => 4;
  ypMiN = () => 0;
  ypCapN = () => 16;
  // 壶里存在带该鸣的魂，保证能走到配额判断
  ypMingSouls = () => [{ id: 's1', sk: [{ k: 'm1' }] }];
  // 资源安全阀放行
  ypGradGuard = () => false;
  // 记录收尾调用，确认没有走到收尾
  let finishCalls = 0;
  ypGradFinish = () => { finishCalls++; };
  // 记录炼妖调用，确认超配额时一次都没炼
  let fuseCalls = 0;
  yaoFuse = () => { fuseCalls++; return { child: { id: 'c1', sk: [] } }; };
  // 执行一次夺魂
  const ret = ypGradSoul(G, base);
  return {
    ret,
    done: G.mingDone.slice(),
    fail: G.mingFail.slice(),
    soulTry: G.soulTry,
    fuseCalls,
    finishCalls,
    note: YP.note || '',
  };
})()`, ctx);
// 超配额必须换下一条鸣，而不是继续尝试
check(case6.ret === true, '用例6：超配额时换下一条鸣继续流程');
// 该鸣标记为完成，后续不再重复尝试
check(case6.done.includes('m1'), '用例6：超配额的鸣被标记为已完成');
// 失败原因必须说明消耗与上限
check(case6.fail.length === 1 && /上限 1 只/.test(case6.fail[0].why), `用例6：失败原因记录消耗与上限（实际 ${case6.fail[0] && case6.fail[0].why}）`);
// 关键：超过配额后不能再消耗魂
check(case6.soulTry === 0 && case6.fuseCalls === 0, '用例6：超配额时零消耗魂玉');
// 属于换鸣而非整体收尾
check(case6.finishCalls === 0, '用例6：换鸣不触发流程收尾');
// 提示中要告知换下一条鸣
check(/换下一条鸣/.test(case6.note), `用例6：提示告知换下一条鸣（实际 ${case6.note}）`);

/* ---------- 用例 7：夺魂成功前先记入该鸣的消耗计数 ---------- */
const case7 = vm.runInContext(`(() => {
  // 一条鸣待抢，尚无消耗
  const G = {
    mings: ['m1'],
    mingDone: [],
    mingFail: [],
    soulByMing: {},
    soulTry: 0,
    soulOk: 0,
    soulFail: 0,
    used: { soul: 0, jade: 0, gold: 0 },
    targetKeys: [],
  };
  const base = { id: 'b1', sk: [] };
  // 容量给足
  ypMiCap = () => 4;
  ypMiN = () => 0;
  ypCapN = () => 16;
  // 壶里一直有同鸣的魂，失败后仍可重试
  ypMingSouls = () => [{ id: 's1', sk: [{ k: 'm1' }] }];
  // 资源安全阀放行
  ypGradGuard = () => false;
  // 总消耗上限给足，避免提前收尾
  ypMiSoulNeed = () => 2;
  // 炼妖返回成功但不给鸣，走失败重试分支
  yaoFuse = () => ({ child: { id: 'c1', sk: [] } });
  // 壶指纹失效在测试中不落地
  ypPotDirty = () => {};
  // 执行一次夺魂
  const ret = ypGradSoul(G, base);
  return {
    ret,
    byMing: G.soulByMing.m1,
    soulTry: G.soulTry,
    usedSoul: G.used.soul,
    mingDone: G.mingDone.slice(),
  };
})()`, ctx);
// 消耗计数必须先记入该鸣，再判断结果
check(case7.byMing === 1, `用例7：消耗按鸣归类为 1（实际 ${case7.byMing}）`);
// 总消耗与魂消耗同步累加
check(case7.soulTry === 1 && case7.usedSoul === 1, '用例7：总消耗与魂消耗同步累加');
// 没抢到鸣时不标记完成，保留重试机会
check(case7.mingDone.length === 0, '用例7：未抢到鸣时不标记完成');

/* ---------- 用例 8：入器使用开跑时锁定的宿主，不被面板污染 ---------- */
const case8 = vm.runInContext(`(() => {
  // 两件可用宿主：开跑锁定 h1，面板当前选中 h2
  const h1 = { id: 'h1', name: '白武器甲', t: 'weapon', ilvl: 100 };
  const h2 = { id: 'h2', name: '白武器乙', t: 'weapon', ilvl: 100 };
  // 宿主候选按背包过滤
  ypHosts = () => [h1, h2];
  // 开跑时锁定的宿主
  const G = {
    hostPick: 'h1',
    ling: [],
    mings: [],
    qi: '',
    targetKeys: [],
    on: true,
  };
  const base = { id: 'b1', sk: [] };
  // 面板选中的是另一件，用来验证不会被误用
  YP.hostId = 'h2';
  // 复核不拦截：无缺口、品质达标
  ypQualityText = () => '';
  // 记录实际入器的目标宿主
  let imbueHost = '';
  yaoImbue = (bid, hid) => { imbueHost = hid; return { it: { name: '成品' } }; };
  // 入器后核对在测试中不落地
  ypGradFindImbued = () => null;
  // 收尾在测试中只记录
  ypGradFinish = () => {};
  // 执行入器
  const ret = ypGradImbue(G, base);
  return { ret, imbueHost, hostId: G.hostId, imbued: G.imbued || '' };
})()`, ctx);
// 必须入到开跑时锁定的宿主，而不是面板当前选中的那件
check(case8.imbueHost === 'h1', `用例8：入器使用开跑锁定的宿主（实际 ${case8.imbueHost}）`);
// 成品记录的宿主也应是锁定那件
check(case8.hostId === 'h1', `用例8：记录的宿主与锁定一致（实际 ${case8.hostId}）`);
// 入器完成属于收尾，返回 false 表示流程已结束
check(case8.ret === false, '用例8：入器完成后流程收尾');

/* ---------- 用例 9：锁定的宿主消失时暂停，不猜另一件 ---------- */
const case9 = vm.runInContext(`(() => {
  // 背包里只剩另一件宿主，开跑锁定的那件已不在
  const h2 = { id: 'h2', name: '白武器乙', t: 'weapon', ilvl: 100 };
  // 宿主候选里没有开跑锁定的 h1
  ypHosts = () => [h2];
  const G = {
    hostPick: 'h1',
    ling: [],
    mings: [],
    qi: '',
    targetKeys: [],
    on: true,
  };
  const base = { id: 'b1', sk: [] };
  // 面板选中的是仍存在的那件，用来验证不会被顺手拿来入器
  YP.hostId = 'h2';
  // 记录暂停说明
  let pausedWhy = '';
  ypGradPause = why => { pausedWhy = why; };
  // 收尾在测试中只记录
  ypGradFinish = () => {};
  // 执行入器
  const ret = ypGradImbue(G, base);
  return { ret, pausedWhy };
})()`, ctx);
// 宿主失效必须拒绝入器
check(case9.ret === false, '用例9：锁定宿主失效时拒绝入器');
// 必须走暂停分支并给出可操作提示
check(/宿主/.test(case9.pausedWhy), `用例9：暂停提示说明宿主问题（实际 ${case9.pausedWhy}）`);
// 不能把原因说成复核不通过或收尾
check(/复核未通过/.test(case9.pausedWhy) === false, '用例9：暂停原因不是入器复核失败');

/* ---------- 用例 10：自动换残页连续不命中时止损 ---------- */
const case10 = vm.runInContext(`(() => {
  // 打开自动换残页，保留线设为 0，确保不会因魂玉不足提前退出
  YP.autoPageBuy = true;
  YP.guard.jade = 0;
  YP.pageBuy = { n: 0, jade: 0 };
  // 魂玉充足，保证循环能一直跑
  A.yao.jade = 100000;
  // 批命结果：缺一条普通残页，且始终补不上
  const rat = { ok: false, lackPages: ['a'] };
  // 买到的残页始终不是缺口所需的，用来触发连续空转
  let buyCount = 0;
  yaoBuyPage = () => { buyCount++; return { ok: 1 }; };
  // 缺口残页数量始终为 0，模拟随机换页不命中
  ypPageN = () => 0;
  // 缺口不是诀，也不要求高级
  ypIsJue = () => false;
  ypHiReq = () => false;
  // 执行自动换残页
  const bought = ypAutoPageBuy({ id: 'b1' }, rat);
  return { bought, buyCount, counted: YP.pageBuy.n, note: YP.note || '' };
})()`, ctx);
// 连续 8 次空转后必须止损，而不是换满上限
check(case10.bought === 8, `用例10：连续空转 8 次后止损（实际换 ${case10.bought} 张）`);
// 计数与累计消耗必须一致
check(case10.buyCount === 8 && case10.counted === 8, `用例10：换页计数与累计一致（${case10.buyCount}/${case10.counted}）`);
// 提示必须说明是连续空转导致的停止
check(/连续 8 次/.test(case10.note), `用例10：提示说明连续空转止损（实际 ${case10.note}）`);

// 有失败项时统一以非零码退出
if (failures.length) {
  console.error(`修复回归失败 ${failures.length} 项`);
  failures.forEach(f => console.error(' - ' + f));
  process.exit(1);
}
// 全部通过
console.log('通过：全部修复回归断言符合预期');
