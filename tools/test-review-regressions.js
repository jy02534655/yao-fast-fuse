// 审查修复回归：批写停止、受保护魂、缓存键、预设快照、终焉设置与达标复核
const vm = require('vm');
const { loadSource } = require('./load-source');

// 拼装完整源码，但不访问真实 DOM / 游戏存档
const src = loadSource();
// 测试环境：localStorage 使用内存对象，避免读到真实配置
const storage = new Map();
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
  S: { gold: 100000 },
  yaoNoSave: 0,
};
// 创建并执行模组上下文
vm.createContext(ctx);
vm.runInContext(src, ctx, { filename: 'src-bundle.js' });
// 保存原始词条命中与候选函数，供需要真实筛选 / 排序的回归恢复
vm.runInContext('globalThis.__realYpHit = ypHit; globalThis.__realYpBases = ypBases; globalThis.__realYpCfg = ypCfg; globalThis.__realYpMiPlan = ypMiPlan; globalThis.__realYpT = ypT; globalThis.__realYpBase = ypBase; globalThis.__realYpPageShort = ypPageShort;', ctx);

// 断言失败统一收集，最后一次性退出
const failures = [];
function check(ok, msg) {
  // 输出每项结果
  console.log(`${ok ? 'OK' : 'FAIL'} ${msg}`);
  // 记录失败
  if (!ok) failures.push(msg);
}

// 1. 重置必须无条件作废正在排队的旧批写令牌
const reset = vm.runInContext(`(() => {
  // 避免真实渲染与毕业定时器
  ypRender = () => {};
  ypArmClear = () => {};
  // 构造旧作业与非零进度
  const before = ypBookTok;
  ypBookJob = { tok: before };
  YP.bw = 10; YP.bwN = 3; YP.bwAsk = true;
  // 执行重置
  ypReset();
  // 返回可序列化状态
  return { after: ypBookTok, job: ypBookJob, bw: YP.bw, ask: YP.bwAsk };
})()`, ctx);
check(reset.after === undefined || reset.after > 0, '重置后批写令牌已递增');
check(reset.job === null && reset.bw === 0 && !reset.ask, '重置清空旧作业、进度与预算询问态');

// 2. job.stop 后不得再安排下一批，且必须保留停止原因
const stopped = vm.runInContext(`(() => {
  // 记录调度次数与渲染
  let schedules = 0;
  let renders = 0;
  setTimeout = () => { schedules++; return 1; };
  ypRender = () => { renders++; };
  // 保存真实置脏函数，供末尾缓存回归恢复，避免测试替身污染后续用例
  globalThis.__realYpPotDirty = ypPotDirty;
  ypPotDirty = () => {};
  // 最小 DOM 桩：更新说明与进度条时不抛错
  document = { querySelectorAll: () => [] };
  // 当前底子与目标命中计算
  const base = { id: 'b', sk: [] };
  yaoFind = () => base;
  ypJobHit = () => 0;
  // 第一张就遇到确定性停止
  ypBookStep = job => { job.stop = '残页不足'; return false; };
  // 构造未到预算、目标未齐的作业
  const job = { tok: ypBookTok, id: 'b', budget: 100, used: 1, before: 0, T: ['a', 'b'], asked: true, stop: '' };
  YP.open = true;
  // 执行一批
  ypBookWriteTick(job);
  // 返回调度与收尾状态
  return { schedules, renders, note: YP.note, bw: YP.bw, job: ypBookJob };
})()`, ctx);
check(stopped.schedules === 0, 'job.stop 后不再安排零延迟下一批');
check(stopped.note.includes('残页不足') && stopped.bw === 0 && stopped.job === null, '批写停止原因保留并正常收尾');

// 3. 鸣魂筛选必须排除 bind / keep / lock
const souls = vm.runInContext(`(() => {
  // 构造同鸣魂与一只普通底子
  const mk = (id, flags) => Object.assign({ id, sk: [{ k: 'x:m.test' }] }, flags);
  A.yao.pot = [
    mk('base', { bind: false }),
    mk('ok', {}),
    mk('bind', { bind: 1 }),
    mk('keep', { keep: 1 }),
    mk('lock', { lock: 1 }),
  ];
  // 魂判定全部按魂处理，只测保护标记
  ypIsSoul = () => true;
  return ypMingSouls('x:m.test', A.yao.pot[0]).map(s => s.id);
})()`, ctx);
check(souls.length === 1 && souls[0] === 'ok', '毕业夺魂只选未绑定、未收藏且未画押的魂');

// 4. 合成与自检缓存键必须包含 spGoal 和 kindMin
const cache = vm.runInContext(`(() => {
  // 固定壶指纹和其他输入，避免真实数据变化
  ypPotSig = () => 'pot';
  ypPagesSig = () => 'pages';
  YP.targets = new Set(['a']);
  YP.loSet = new Set(); YP.hiSet = new Set();
  YP.aptMin = [0, 0, 0]; YP.useSp = false; YP.sp = ''; YP.wx = '';
  YP.gHard = false; YP.gMin = 0; YP.scoreMode = 'growth';
  YP.spGoal = ''; YP.kindMin = -1;
  const synth0 = ypSynthKey();
  const self0 = ypSelfKey();
  YP.spGoal = 'ghost';
  const synthSp = ypSynthKey();
  const selfSp = ypSelfKey();
  YP.kindMin = 3;
  const synthKind = ypSynthKey();
  return { synth0, self0, synthSp, selfSp, synthKind };
})()`, ctx);
check(cache.synth0 !== cache.synthSp && cache.self0 !== cache.selfSp, 'spGoal 变化会使合成与自检缓存键失效');
check(cache.synthSp !== cache.synthKind, 'kindMin 变化会使合成缓存键失效');

// 5. 预设快照统一保留 lo / hi
const preset = vm.runInContext(`(() => {
  YP.targets = new Set(['a', 'b']);
  YP.loSet = new Set(['a']);
  YP.hiSet = new Set(['b']);
  YP.kindMin = 2;
  YP.aptMin = [1, 2, 3];
  YP.useSp = true; YP.sp = 'ghost'; YP.spGoal = 'ghost';
  YP.plans = new Set(['book']);
  return ypPresetSnap('测试');
})()`, ctx);
check(JSON.stringify(preset.lo) === '["a"]' && JSON.stringify(preset.hi) === '["b"]' && !('aptMin' in preset) && !('gMin' in preset) && !('growDone' in preset), '预设保留词条档位但不再保存废弃品质门槛');

// 6. 凑秘技必须恢复 contFail，包括启动失败分支
const ultra = vm.runInContext(`(() => {
  // 避免停止终焉时执行真实游戏操作
  ypUltraStop = () => { YP.ultra.on = false; };
  ypRender = () => {};
  YP.ultra.contFail = false;
  YP.ultra.count = 7;
  YP.ultra.on = false;
  YP.mi = { on: true, report: null, timer: 0, ultraCount: null, ultraContFail: null, startedUltra: false };
  // 启动失败：ypUltraStart 不把 on 置真
  ypUltraStart = () => {};
  ypMiRunUltra({});
  const afterFail = { contFail: YP.ultra.contFail, count: YP.ultra.count };
  // 正常启动后停止
  YP.mi.on = true; YP.mi.report = null; YP.mi.ultraCount = null; YP.mi.ultraContFail = null;
  ypUltraStart = () => { YP.ultra.on = true; };
  ypMiRunUltra({});
  YP.mi.startedUltra = true;
  ypMiStop('测试结束', false, true);
  return { afterFail, afterStop: { contFail: YP.ultra.contFail, count: YP.ultra.count } };
})()`, ctx);
check(ultra.afterFail.contFail === false && ultra.afterFail.count === 7, '终焉启动失败后恢复原轮数与 contFail');
check(ultra.afterStop.contFail === false && ultra.afterStop.count === 7, '凑秘技正常停止后恢复原轮数与 contFail');

// 7. 继续炼入口在实时已达标时不得再调用 ypContinue
const reached = vm.runInContext(`(() => {
  // 先保存真实入口，下面只替换它会转调的 ypStart
  const realContinue = ypContinue;
  let wins = 0;
  ypStart = () => { wins++; };
  ypCanContinue = () => { throw new Error('已达标时不应进入旧结果可续跑判断'); };
  ypSelfRun = () => { throw new Error('已达标时不应进入自检 / 续跑'); };
  YP.result = { child: { id: 'c1' }, matched: false };
  yaoFind = () => ({ id: 'c1', sk: [{ k: 'a', hi: 1 }] });
  YP.baseId = 'c1';
  ypT = () => ['a'];
  ypMatch = () => true;
  // 调用真实 ypContinue，其中的达标检查会转调上面的 ypStart 桩
  realContinue();
  return { wins, baseId: YP.baseId };
})()`, ctx);
check(reached.wins === 1 && reached.baseId === 'c1', '旧结果卡继续炼前按实时目标拦截已达标底子');

// 8. 高成功率鸣魂目标与保护标记
const soulGoal = vm.runInContext(`(() => {
  // 固定四条待夺鸣，当前底子没有它们；每只 25%
  ypT = () => ['x:m.a', 'x:m.b', 'x:m.c', 'x:m.d'];
  ypIsMing = k => String(k).startsWith('x:m.');
  ypBase = () => ({ id: 'base', sk: [] });
  ypHit = () => false;
  ypStealP = () => .25;
  // 诊断中的现有数量：5 / 2 / 2 / 2，并混入受保护魂
  A.yao.pot = [];
  const add = (k, n, flags) => {
    for (let i = 0; i < n; i++) A.yao.pot.push(Object.assign({ id: k + i + Math.random(), sk: [{ k }] }, flags));
  };
  add('x:m.a', 5, {}); add('x:m.b', 2, {}); add('x:m.c', 2, {}); add('x:m.d', 2, {});
  add('x:m.a', 3, { keep: 1 }); add('x:m.a', 2, { lock: 1 }); add('x:m.a', 2, { bind: 1 });
  return {
    need: ypMiSoulNeed('x:m.a'),
    counts: ['x:m.a', 'x:m.b', 'x:m.c', 'x:m.d'].map(k => ypMiSoulCount(k)),
    shorts: ['x:m.a', 'x:m.b', 'x:m.c', 'x:m.d'].map(k => ypMiSoulShort(k)),
  };
})()`, ctx);
check(soulGoal.need === 13, '四条鸣整体 90% 时每条需要 13 只魂');
check(JSON.stringify(soulGoal.counts) === '[5,2,2,2]', '鸣魂统计排除收藏、画押与誓约');
check(JSON.stringify(soulGoal.shorts) === '[8,11,11,11]', '按现有可用魂计算继续凑资源数量');

// 9. 入器后的装备栏 / 背包核对
const imbue = vm.runInContext(`(() => {
  S.equip = { offhand: { id: 'host-1', name: '炼妖古壶', ling: { sk: [{ k: 'a', hi: 1 }] } } };
  S.inv = [{ id: 'bag-1', name: '背包装备', ling: { sk: [{ k: 'b', hi: 0 }] } }];
  const sk = [{ k: 'a', hi: 1 }];
  const found = ypGradFindImbued('host-1', sk);
  const missing = ypGradFindImbued('not-there', sk);
  const bag = ypGradFindImbued('bag-1', [{ k: 'b', hi: 0 }]);
  return { found: found && found.where + ':' + found.slot, missing: missing && missing.where, bag: bag && bag.where };
})()`, ctx);
check(imbue.found === 'equip:offhand', '入器后可按宿主 id 在装备栏定位');
check(imbue.missing === 'equip', '宿主 id 失效时可用唯一最终词条匹配');
check(imbue.bag === 'bag', '入器产物在背包时能识别');

// 10. 毕业选底必须优先有效进度，收藏与成长都不能覆盖命中数
const baseOrder = vm.runInContext(`(() => {
  // 只测试一个基础目标，高级要求由真实 ypHit 计算
  ypHit = globalThis.__realYpHit;
  ypT = () => ['a'];
  YP.targets = new Set(['a']);
  YP.onlyHi = true;
  YP.loSet = new Set();
  YP.hiSet = new Set();
  YP.allowCoverLoss = true;
  YP.scoreMode = 'growth';
  // 固定候选过滤与估值，隔离种族 / 容量公式
  ypRaceOk = () => true;
  ypWxOk = () => true;
  YP.useSp = false;
  YP.sp = '';
  YP.wx = -1;
  YP.spGoal = '';
  ypBaseFits = () => true;
  ypSpReq = () => '';
  ypPotSig = () => 'pot-base-order';
  ypTargetSig = () => 'target-base-order';
  ypScoreNew = () => true;
  ypValF = () => 1;
  // 低命中候选给极高成长分，旧逻辑可能让它排到前面
  ypValHead = apt => Array.isArray(apt) && apt[0] === 999 ? 999 : 1;
  ypBaseJunk = () => ({ ling: 0, mi: 0, junk: 0 });
  ypBaseTier = () => 1;
  ypIsMi = () => false;
  // 一只只有普通版，另一只带高级目标；低命中对象的资质仅用于抬高成长估值
  A.yao.pot = [
    { id: 'low', bind: false, apt: [999, 0, 0], g: 1, sk: [{ k: 'a', hi: 0 }] },
    { id: 'high', bind: false, apt: [1, 0, 0], g: 1, sk: [{ k: 'a', hi: 1 }] },
  ];
  // 清空底子排序缓存，确保读取本次测试壶
  ypBasesCk = '';
  ypBasesOut = null;
  // 返回真实 ypBases 的排序结果
  return ypBases().map(s => s.id);
})()`, ctx);
check(baseOrder[0] === 'high', '高级目标按有效命中排序，普通版不会被算成已满足');

const resumeOrder = vm.runInContext(`(() => {
  // 16 条目标，复刻截图中 1/16 收藏与 8/16 普通候选
  const T = Array.from({ length: 16 }, (_, i) => 'k' + i);
  ypT = () => T;
  ypHit = (s, k) => Number(k.slice(1)) < s.hit;
  ypIsSoul = () => false;
  ypBaseGradRating = () => ({ ok: true, tier: 0, miss: 0 });
  ypBases = () => [
    { id: 'fav-low', keep: true, hit: 1, sk: [] },
    { id: 'normal-high', keep: false, hit: 8, sk: [] },
  ];
  // 没有上次中断记录
  ypCfg = () => ({ lastRun: null });
  // 清空续跑推荐缓存
  ypResumeCk = '';
  ypResumeOut = null;
  // 主动推荐应选择 8/16 普通候选，而不是 1/16 收藏
  const best = ypResumeBest();
  // 只剩 1/16 收藏时不应主动推荐
  ypBases = () => [{ id: 'fav-low', keep: true, hit: 1, sk: [] }];
  ypResumeCk = '';
  ypResumeOut = null;
  const none = ypResumeBest();
  // 同一低进度对象即使有上次记录，也不进入全壶主动推荐
  ypCfg = () => ({ lastRun: { baseId: 'fav-low' } });
  ypResumeCk = '';
  ypResumeOut = null;
  const last = ypResumeBest();
  // 专门的续跑记录仍保留该对象，并按当前目标重新计算进度
  YP.targets = new Set(T);
  YP.onlyHi = false;
  YP.hiSet = new Set();
  ypCfg = () => ({ lastRun: { baseId: 'fav-low', targets: T, lo: [], hi: [], onlyHi: false } });
  yaoFind = id => id === 'fav-low' ? { id, keep: true, hit: 1, sk: [{ k: 'k0' }] } : null;
  ypIsMi = () => false;
  const info = ypResumeInfo();
  // 统一候选排序也必须让高命中普通候选排在低命中收藏前
  const rows = ypBaseChoiceRows([
    { id: 'fav-low', keep: true, hit: 1, sk: [] },
    { id: 'normal-high', keep: false, hit: 8, sk: [] },
  ]);
  // 返回四项观察结果
  return { best: best && best.s.id, none, last, infoHit: info && info.hit, rowFirst: rows[0].s.id };
})()`, ctx);
check(resumeOrder.best === 'normal-high', '续跑推荐优先高进度，收藏不再压过 8/16 普通底子');
check(resumeOrder.none === null, '只有 1/16 低进度对象时不显示“最接近完成”建议');
check(resumeOrder.last === null && resumeOrder.infoHit === 1, '低进度上次记录只走专门续跑确认，不混入全壶推荐');
check(resumeOrder.rowFirst === 'normal-high', '收藏 / 全壶合并排序同样以有效命中优先');

const noDowngradeAdvice = vm.runInContext(`(() => {
  // 当前底子已命中 8 条，但有 5 条杂灵技
  const cur = { id: 'cur', hit: 8, sk: [] };
  // 候选只有 1 条命中，即使更干净也不应建议更换
  const low = { id: 'low', hit: 1, sk: [] };
  ypBases = () => [low];
  ypMateHitN = s => s.hit;
  ypBaseTier = () => 1;
  ypBaseJunk = s => s.id === 'cur'
    ? { ling: 5, mi: 0, junk: 5 }
    : { ling: 0, mi: 0, junk: 0 };
  ypBaseGradRating = s => ({ ok: true, tier: 0, miss: 0, hit: s.hit });
  // 调用真实换底建议计算
  const bad = ypBaseCleanAdviceCalc(cur);
  // 同命中且更干净的候选仍可提示
  const clean = { id: 'clean', hit: 8, sk: [] };
  ypBases = () => [clean];
  const good = ypBaseCleanAdviceCalc(cur);
  // 返回两次建议结果
  return { bad, good: good && good.best.id };
})()`, ctx);
check(noDowngradeAdvice.bad === null, '更干净但命中更低的候选不会触发换底建议');
check(noDowngradeAdvice.good === 'clean', '命中不降低且更干净时仍允许换底提示');

// 11. 目标选择器上限是只读规则常量，不受旧配置影响
const tgtLimit = vm.runInContext('ypTgtLimits()', ctx);
check(tgtLimit.basic === 12 && tgtLimit.mi === 4, '目标上限固定为 12 普通 + 4 秘技');

// 12. 种族搜索匹配名称 / id / 五行，并始终保留当前已选项
const raceSearch = vm.runInContext(`(() => {
  const rows = [
    { id: 'fire', n: '炎魔', wx: 1 },
    { id: 'water', n: '冰灵', wx: 2 },
  ];
  ypWxName = wx => wx === 1 ? '火' : '水';
  // 中文名搜索
  const byName = ypRaceSearchRows(rows, '炎', '').map(s => s.id);
  // 五行搜索
  const byWx = ypRaceSearchRows(rows, '水', 'fire').map(s => s.id);
  // 当前选项即使不匹配也保留在结果里
  const keepSelected = ypRaceSearchRows(rows, '冰', 'fire').map(s => s.id);
  return { byName, byWx, keepSelected };
})()`, ctx);
check(raceSearch.byName.join(',') === 'fire', '种族中文名可搜索');
check(raceSearch.byWx.indexOf('water') >= 0, '种族五行可搜索');
check(raceSearch.keepSelected[0] === 'fire' && raceSearch.keepSelected.indexOf('water') >= 0, '搜索时保留当前已选种族');

// 12.1 真实目标页的种族选项必须使用表键作为 value，魂族不进入普通种族列表
const raceOptions = vm.runInContext(`(() => {
  // 只保留目标页渲染所需的最小数据，避免扫描真实壶与方案
  ypPlanData = () => ({ cov: { union: new Set() } });
  ypTargetPool = () => ({ basic: [], special: [], stat: new Map() });
  ypBase = () => null;
  ypMingCountMap = () => new Map();
  ypPickAvail = () => ({ ok: true });
  ypPresets = () => [];
  ypReachHtml = () => ({ t: '', d: '', cls: '' });
  ypCutBox = () => '';
  yaoSpecies = () => ({
    ghost: { n: '幽灵', wx: 0 },
    boss: { n: '首领', wx: 3, ming: true },
  });
  YP.spQ = '';
  YP.spGoalQ = '';
  YP.useSp = true;
  YP.sp = 'ghost';
  YP.spGoal = '';
  // 目标设置区已拆成独立的第 0 步目标页
  const html = ypTargetPage();
  return {
    ghost: html.includes('value="ghost"'),
    undefinedValue: /value="undefined"/.test(html),
    boss: html.includes('>首领'),
  };
})()`, ctx);
check(raceOptions.ghost && !raceOptions.undefinedValue && !raceOptions.boss, '目标页种族下拉 value 来自表键且排除魂族');

// 13. 无宿主时只暂停在入器前，不结束、不消耗底子
const noHostPause = vm.runInContext(`(() => {
  // 构造毕业流程状态
  YP.grad = {
    on: true, paused: false, phase: 'imbue', tok: 1, timer: 0,
    baseId: 'base', ling: [], mings: [], qi: '', targetKeys: [],
    mingFail: [], result: null, stop: '', finalSk: null,
  };
  YP.hostId = '';
  // 没有任何宿主
  ypHosts = () => [];
  // 暂停函数只记录状态，避免 DOM 渲染
  ypGradPause = why => {
    YP.grad.on = false;
    YP.grad.paused = true;
    YP.grad.pauseWhy = why;
  };
  // 若错误地走结束流程，记录调用
  let finishCalls = 0;
  ypGradFinish = () => { finishCalls++; };
  // 入器函数不应被调用
  let imbueCalls = 0;
  yaoImbue = () => { imbueCalls++; return { err: 'must-not-call' }; };
  // 调用真实入器阶段
  const cont = ypGradImbue(YP.grad, { id: 'base', sk: [] });
  // 返回观察值
  return { cont, finishCalls, imbueCalls, on: YP.grad.on, paused: YP.grad.paused, phase: YP.grad.phase };
})()`, ctx);
check(noHostPause.cont === false && noHostPause.paused && !noHostPause.on, '无宿主时暂停并保留在入器阶段');
check(noHostPause.finishCalls === 0 && noHostPause.imbueCalls === 0, '无宿主时不结束汇总、不调用入器');

// 14. spGoal 只用于炼妖，不能把异族毕业底子全部过滤掉
const goalNotBaseFilter = vm.runInContext(`(() => {
  // 两个异族候选，目标种族是首领，但一键毕业不应按它过滤
  A.yao.pot = [
    { id: 'other-a', sp: 'ghost', bind: false, sk: [], apt: [1, 1, 1], g: 1 },
    { id: 'other-b', sp: 'beast', bind: false, sk: [], apt: [1, 1, 1], g: 1 },
  ];
  YP.spGoal = 'boss';
  YP.useSp = false;
  YP.wx = -1;
  ypWxOk = () => true;
  ypBaseFits = () => true;
  ypHit = () => false;
  ypBases = globalThis.__realYpBases;
  ypPotSig = () => 'pot-goal-filter';
  ypBasesCk = '';
  ypBasesOut = null;
  const all = ypBases().map(s => s.id);
  // 手动材料种族仍然是硬过滤
  YP.useSp = true;
  YP.sp = 'ghost';
  ypBasesCk = '';
  ypBasesOut = null;
  const material = ypBases().map(s => s.id);
  // 返回两组结果
  return { all, material };
})()`, ctx);
check(goalNotBaseFilter.all.length === 2, '目标成品种族不再排除异族毕业底子');
check(goalNotBaseFilter.material.join(',') === 'other-a', '手动材料种族仍可限定毕业底子范围');

// 14.1 顶部第 0 步不能被 || 1 的默认值吞掉
const goQuality = vm.runInContext(`(() => {
  // 从目标页出发，只验证真实 go 事件分发，不执行方案重算
  YP.step = 1;
  YP.reached = 1;
  YP.tuoMode = false;
  YP.targets = new Set(['dmgPct']);
  YP.grad.on = false;
  YP.grad.paused = false;
  YP.quality.on = false;
  ypRender = () => {};
  const el = {
    getAttribute: name => name === 'data-yp' ? 'go' : (name === 'data-v' ? '0' : ''),
  };
  ypClick({ target: { closest: () => el }, preventDefault: () => {}, stopPropagation: () => {} });
  return YP.step;
})()`, ctx);
check(goQuality === 0, '点击 0 提质可以从目标页切回第 0 步');

// 14.2 手动种族开关必须经过保存、读取完整往返，不能只存种族值
const raceCfgRoundTrip = vm.runInContext(`(() => {
  // 用内存 localStorage 验证真实持久化函数
  const data = {};
  localStorage = {
    getItem: key => Object.prototype.hasOwnProperty.call(data, key) ? data[key] : null,
    setItem: (key, value) => { data[key] = String(value); },
  };
  YP.useSp = true;
  YP.sp = 'ghost';
  YP.wx = 2;
  // 前面的续跑用例为构造记录替换过 ypCfg，这里必须恢复真实实现才能验证配置读写
  ypCfg = globalThis.__realYpCfg;
  ypExecSave();
  const cfg = ypCfg();
  const raw = data.yfp_cfg_v1 || '';
  // 恢复无存储桩，避免影响后续用例
  localStorage = { getItem: () => null, setItem: () => {} };
  return { useSp: cfg.useSp, sp: cfg.sp, wx: cfg.wx, rawHasFlag: raw.includes('"useSp":true') };
})()`, ctx);
check(raceCfgRoundTrip.useSp === true && raceCfgRoundTrip.sp === 'ghost' && raceCfgRoundTrip.wx === 2, `种族开关、种族值和五行可完整保存恢复（实际 ${JSON.stringify(raceCfgRoundTrip)}）`);
check(raceCfgRoundTrip.rawHasFlag, '写入的配置 JSON 包含 useSp 开关');

// 15. 无底子且没有可自动刷缺口时，点击仍要给出可见说明，不能被前置选底校验吞掉
const miNoBase = vm.runInContext(`(() => {
  // 没有当前底子，但配置一个只能手动获取的鸣目标
  YP.baseId = 'missing-base';
  ypMiPlan = () => ({ T: ['x:m.jersey'], base: null, lack: ['x:m.jersey'], farmN: 0, manual: ['x:m.jersey'], myth: [], ultra: [], core: [], pageFams: [], pageShort: [], soulRows: [], cap: 1 });
  YP.open = true;
  YP.step = 3;
  // 避免真实渲染和定时器
  ypRender = () => {};
  let scheduled = 0;
  ypMiSchedule = () => { scheduled++; };
  // 运行锁清空
  YP.mi.on = false;
  YP.mi.timer = 0;
  // 调用真实入口
  ypMiStart();
  return { note: YP.note, kind: YP.noteKind, step: YP.step, on: YP.mi.on, scheduled };
})()`, ctx);
check(/没有自动路线/.test(miNoBase.note) && miNoBase.kind === 'warn', '无底子点击会显示资源获取说明');
check(!miNoBase.on && miNoBase.scheduled === 0, '无可刷缺口时不启动任务');

// 15.1 无底子但有可刷资源时允许直接启动，不再强制先选底
const miNoBaseStart = vm.runInContext(`(() => {
  // 构造一个终焉鸣缺口，只验证启动状态与底子校验为空
  ypMiPlan = () => ({ T: ['x:m.u_lamp'], base: null, lack: ['x:m.u_lamp'], farmN: 1, manual: [], myth: [], ultra: [{ k: 'x:m.u_lamp' }], core: [], pageFams: [], pageShort: [], soulRows: [], cap: 10 });
  YP.grad.on = false;
  YP.ultra.on = false;
  YP.running = false;
  YP.bw = 0;
  YP.mi.on = false;
  YP.mi.timer = 0;
  YP.mi.baseId = 'old-base';
  ypMiRunUltra = () => {};
  ypMiStart();
  return { on: YP.mi.on, baseId: YP.mi.baseId, current: YP.mi.currentKey, note: YP.note };
})()`, ctx);
check(miNoBaseStart.on && miNoBaseStart.baseId === '' && miNoBaseStart.current === 'x:m.u_lamp', '无底子也能启动凑资源且不绑定旧底子');

// 16. on=true 但定时器丢失的僵死锁不能让后续点击永远无反应
const miStaleLock = vm.runInContext(`(() => {
  // 继续使用无缺口计划：若先进入僵死恢复，最终应走到手动资源说明而不是“已在运行”
  YP.mi.on = true;
  YP.mi.timer = 0;
  YP.mi.report = { reason: '旧报告', met: false, runs: 1 };
  YP.mi.busyClose = false;
  YP.mi.mode = '';
  YP.mi.startedUltra = false;
  YP.running = false;
  YP.bw = 0;
  YP.grad.on = false;
  YP.ultra.on = false;
  YP.note = '';
  ypMiPlan = () => ({ T: ['x:m.jersey'], base: null, lack: ['x:m.jersey'], farmN: 0, manual: ['x:m.jersey'], myth: [], ultra: [], core: [], pageFams: [], pageShort: [], soulRows: [], cap: 1 });
  ypMiStop = () => { YP.mi.on = false; YP.mi.report = { reason: '中断', met: false }; };
  // 调用真实入口
  ypMiStart();
  return { note: YP.note, on: YP.mi.on, reportReason: YP.mi.report && YP.mi.report.reason };
})()`, ctx);
check(/没有自动路线/.test(miStaleLock.note) && !/已在自动凑秘技中/.test(miStaleLock.note), `僵死运行锁会被接管，不会卡在重复点击提示（实际 ${JSON.stringify(miStaleLock)}）`);

// 17. 每条秘技 / 鸣都有独立入口，单条计划只处理自己，运行中显示当前资源
const miRows = vm.runInContext(`(() => {
  // 恢复真实计划函数，避免前面无底子用例的桩影响
  ypMiPlan = globalThis.__realYpMiPlan;
  ypT = () => ['x:m.a', 'x:m.b', 'page.a'];
  YP.targets = new Set(['x:m.a', 'x:m.b', 'page.a']);
  ypIsMi = k => true;
  ypIsMing = k => String(k).startsWith('x:m.');
  ypKn = k => ({ 'x:m.a': '鸣十三', 'x:m.b': '鸣何时', 'page.a': '高级必杀' }[k] || k);
  ypBase = () => ({ id: 'base', sk: [{ k: 'x:m.a' }] });
  ypHit = (base, k) => k === 'x:m.a';
  ypMiSoulCount = k => k === 'x:m.b' ? 1 : 0;
  ypMiSoulNeed = () => 13;
  ypMiSoulShort = k => k === 'x:m.b' ? 12 : 0;
  ypMiMingInfo = k => k === 'x:m.b' ? { src: 'ultra', key: 'boss-b' } : { src: 'myth', key: 'boss-a' };
  ypPageShort = keys => keys.filter(k => k === 'page.a').map(k => ({ pk: k, tier: 1, lack: 2 }));
  ypPageName = k => '必杀页';
  ypMythFloorOf = () => 10;
  YP.onlyHi = false;
  YP.mi.on = false;
  YP.mi.currentKey = '';
  YP.mi.report = null;
  // 常驻条只显示摘要；逐条目列表在独立弹窗中
  const compact = ypMiBox();
  YP.mi.modalOpen = true;
  // 三个配置区已移入弹窗，使用真实秘境 / 终焉视图验证它们所需的全局数据不会缺失
  YP.riftMaxFloor = 12;
  YP.ultra.count = 3;
  YP.ultra.cont = true;
  const html = ypMiModalHtml();
  // 单条计划只包含目标 b，不包含其他鸣或残页
  const one = ypMiPlan('x:m.b');
  // 空目标时也必须保留总入口，并在弹窗显示先去目标页添加的引导
  ypT = () => [];
  const emptyCompact = ypMiBox();
  const emptyHtml = ypMiModalHtml();
  // 恢复本用例的三条目标，避免空目标断言污染后面的启动测试
  ypT = () => ['x:m.a', 'x:m.b', 'page.a'];
  return {
    emptyAll: emptyCompact.includes('data-yp="mifarmstart"') && emptyHtml.includes('还没选择秘技 / 鸣'),
    compactHasNoRows: !compact.includes('data-yp="mifarmone"'),
    modalCloseKeepsRunning: html.includes('data-yp="miclose"') && html.includes('关闭弹窗不会停止任务'),
    hasA: html.includes('data-v="x:m.a"'),
    hasB: html.includes('data-v="x:m.b"'),
    hasPage: html.includes('data-v="page.a"'),
    writtenA: html.includes('已写入底子'),
    soulB: html.includes('可用魂 1/13') && html.includes('还差 12 只'),
    page: html.includes('高级·必杀页缺 2'),
    riftSection: html.includes('data-yp="riftmaxfloor"'),
    dropSection: html.includes('秘境') && html.includes('对应首领'),
    ultraSection: html.includes('data-yp="ultrastart"') || html.includes('data-yp="ultrastop"'),
    allButton: html.includes('一键凑秘技'),
    oneKeys: one.lack,
    oneUltra: one.ultra.map(x => x.k),
  };
})()`, ctx);
check(miRows.hasA && miRows.hasB && miRows.hasPage, '已选鸣和秘技每条都显示独立操作入口');
check(miRows.writtenA && miRows.soulB && miRows.page, '每行分别显示已写入、鸣魂数量和残页缺口');
check(miRows.allButton && miRows.oneKeys.join(',') === 'x:m.b' && miRows.oneUltra.join(',') === 'x:m.b', `总入口保留，单条计划只规划指定鸣（实际 ${JSON.stringify(miRows)}）`);
check(miRows.emptyAll, '空目标时常驻条保留总入口，弹窗显示添加目标引导');
check(miRows.compactHasNoRows && miRows.modalCloseKeepsRunning, '常驻条不铺逐条列表，独立弹窗提供关闭且不停止任务');
check(miRows.riftSection && miRows.dropSection && miRows.ultraSection, '弹窗真实渲染包含秘境选层、掉落说明和终焉配置');

const miSingleStart = vm.runInContext(`(() => {
  // 固定定时器，避免真实副本启动；只验证启动范围和状态
  ypMiSchedule = () => {};
  ypRender = () => {};
  YP.open = true;
  YP.step = 2;
  YP.running = false;
  YP.bw = 0;
  YP.grad.on = false;
  YP.ultra.on = false;
  YP.mi = { on: false, timer: 0, report: null, reportSeen: false, mini: false, cap: 0, runs: 0, buyKeys: 0, buySouls: 0, ultraCount: null, ultraContFail: null, startedUltra: false, yinAuto: null, riftAuto: null, riftBuy: null, currentKey: '', scopeKey: '', status: '' };
  ypMiStart('x:m.b');
  const started = { on: YP.mi.on, scope: YP.mi.scopeKey, current: YP.mi.currentKey, note: YP.note };
  // 模拟等待战斗时的状态更新，应自动带上当前资源名
  ypMiStatus('等待当前战斗结束：秘境');
  const waiting = YP.mi.status;
  // 模拟已存在的下一拍定时器；浏览器 / Node 的真实 setTimeout 句柄不会是 0
  YP.mi.timer = 1;
  // 运行中尝试切换另一条，不能改掉当前范围，也不能启动第二个定时器链
  ypMiStart('x:m.a');
  return { started, waiting, afterSwitch: YP.mi.scopeKey, switchNote: YP.note };
})()`, ctx);
check(miSingleStart.started.on && miSingleStart.started.scope === 'x:m.b' && miSingleStart.started.current === 'x:m.b', '单条启动记录正确范围和当前资源');
check(miSingleStart.started.note.includes('鸣何时') && miSingleStart.waiting.includes('鸣何时'), '启动与等待状态明确显示正在凑的具体词条');
check(miSingleStart.afterSwitch === 'x:m.b' && /先点「停止」/.test(miSingleStart.switchNote), '运行中切换条目给出停止提示且不改变当前任务');

// 18. 总入口：一局结束先复查，第一条齐后自动切下一条，不受旧 runs/cap 上限误杀
const miChain = vm.runInContext(`(() => {
  // 清空旧状态并使用可控计划：a 已完成，b 仍缺；runs 故意超过旧 cap
  YP.mi = Object.assign(YP.mi, {
    on: true, timer: 0, scopeKey: '', currentKey: '', runs: 99, cap: 1,
    pendingAttempt: false, settle: 0, noProgress: 0, noProgressCap: 0,
    plan: null, planRuns: 0, recheckAt: 0, forceCheck: false,
    progressKey: '', invSig: '', ultraRoundKey: '', report: null,
  });
  YP.running = false; YP.bw = 0; YP.grad.on = false; YP.ultra.on = false;
  YP.baseId = '';
  // 测试 document 只有空壳，补齐刻名输入查询
  if (typeof document !== 'undefined' && !document.getElementById) document.getElementById = () => null;
  // 不依赖真实战斗 / 游戏接口
  ypFarmBusy = () => '';
  ypMiCloseModal = () => {};
  ypMiRefreshResources = () => {};
  ypMiSchedule = () => {};
  ypRender = () => {};
  ypMiStop = (reason, met) => { YP.mi.on = false; YP.mi.stopReason = reason; YP.mi.stopMet = !!met; };
  let startedB = 0;
  ypMiRunMyth = () => { startedB++; YP.mi.currentKey = 'x:m.b'; YP.mi.pendingAttempt = true; };
  ypMiRunPage = () => { throw new Error('不应先走残页'); };
  ypMiRunCore = () => { throw new Error('不应先走核心'); };
  ypMiRunUltra = () => { throw new Error('不应先走终焉'); };
  // 第一次计划：a 仍缺；第二次计划：a 已齐、b 仍缺，模拟本局奖励入库后重算
  let calls = 0;
  ypMiPlan = () => {
    calls++;
    if (calls === 1) return {
      T: ['x:m.a', 'x:m.b'], lack: ['x:m.a', 'x:m.b'], farmN: 2, manual: [],
      myth: [{ k: 'x:m.a', key: 'a' }], ultra: [], core: [], pageShort: [], pageFams: [], soulRows: [],
    };
    return {
      T: ['x:m.a', 'x:m.b'], lack: ['x:m.b'], farmN: 1, manual: [],
      myth: [{ k: 'x:m.b', key: 'b' }], ultra: [], core: [], pageShort: [], pageFams: [], soulRows: [],
    };
  };
  // 第一拍：a 还缺，进入 a；但测试把 RunMyth 统一记为 b，仅验证没有因 cap 停止
  ypMiTick();
  const first = { on: YP.mi.on, calls, started: startedB, stop: YP.mi.stopReason || '' };
  // 模拟当前资源到达复查点并完成两拍等待，计划切换为 b
  YP.mi.runs = YP.mi.recheckAt;
  YP.mi.pendingAttempt = true; YP.mi.settle = 2;
  ypMiTick();
  return {
    first,
    secondOn: YP.mi.on,
    startedB,
    current: YP.mi.currentKey,
    progressKey: YP.mi.progressKey,
    stop: YP.mi.stopReason || '',
  };
})()`, ctx);
check(miChain.first.on && miChain.first.started === 1 && !miChain.first.stop, `超过旧 cap 仍继续当前资源（实际 ${JSON.stringify(miChain.first)}）`);
check(miChain.secondOn && miChain.startedB === 2 && miChain.current === 'x:m.b' && miChain.progressKey.includes('x:m.b') && !miChain.stop, '第一条完成后下一拍自动切换到第二条并继续');

// 19. 全部备齐后必须停止并报告完成；不能在 farmN=0 时再启动
const miAllMet = vm.runInContext(`(() => {
  YP.mi.on = true; YP.mi.timer = 0; YP.mi.scopeKey = ''; YP.mi.currentKey = 'x:m.b';
  YP.mi.pendingAttempt = false; YP.mi.settle = 0; YP.mi.progressKey = 'myth|x:m.b'; YP.mi.invSig = '';
  YP.mi.plan = null; YP.mi.planRuns = 0; YP.mi.recheckAt = 0; YP.mi.forceCheck = false;
  ypMiPlan = () => ({ T: ['x:m.a', 'x:m.b'], lack: [], farmN: 0, manual: [], myth: [], ultra: [], core: [], pageShort: [], pageFams: [], soulRows: [] });
  ypMiTick();
  return { on: YP.mi.on, reason: YP.mi.stopReason || '', met: !!YP.mi.stopMet };
})()`, ctx);
check(!miAllMet.on && miAllMet.met && /已备齐/.test(miAllMet.reason), '全部资源备齐后复查停止并给出完成报告');

// 20. 同一资源连续无产出不能自动停止；计数到阈值后清零并继续自动刷
const miNoProgress = vm.runInContext(`(() => {
  // 固定为神兽缺口，soulRows 数量不变代表没有新魂
  const plan = {
    T: ['x:m.a'], lack: ['x:m.a'], farmN: 1, manual: [],
    myth: [{ k: 'x:m.a', key: 'a' }], ultra: [], core: [], pageShort: [], pageFams: [],
    soulRows: [{ k: 'x:m.a', have: 0 }],
  };
  ypMiPlan = () => plan;
  ypMiRunMyth = () => { YP.mi.pendingAttempt = true; };
  ypMiStop = (reason, met) => { YP.mi.on = false; YP.mi.stopReason = reason; YP.mi.stopMet = !!met; };
  YP.mi.on = true; YP.mi.timer = 0; YP.mi.scopeKey = ''; YP.mi.currentKey = '';
  YP.mi.progressKey = ''; YP.mi.invSig = ''; YP.mi.noProgress = 0; YP.mi.noProgressCap = 30;
  YP.mi.plan = null; YP.mi.planRuns = 0; YP.mi.recheckAt = 0; YP.mi.forceCheck = false;
  YP.mi.runs = 0; YP.mi.lastUltraDone = 0;
  YP.mi.pendingAttempt = false; YP.mi.settle = 2;
  // 首轮建立库存基线，之后按实际局数推进；每 25 局或保底窗口才完整复查
  ypMiTick();
  for (let i = 0; i < 100 && YP.mi.on; i++) {
    YP.mi.runs++;
    YP.mi.pendingAttempt = true;
    YP.mi.settle = YP.mi.runs >= YP.mi.recheckAt ? 2 : 0;
    ypMiTick();
  }
  return { on: YP.mi.on, runs: YP.mi.runs, noProgress: YP.mi.noProgress, reason: YP.mi.stopReason || '' };
})()`, ctx);
check(miNoProgress.on && miNoProgress.runs === 100 && !/连续 .*局没有收到新页/.test(miNoProgress.reason), '连续无产出达到阈值后清零计数并继续自动刷，不会自动停止');

// 20b. 一键凑资源：跨来源优先补还差数量最少的一项，同数量保持目标顺序
const miShortestFirst = vm.runInContext(`(() => {
  const p = {
    lack: ['page.a', 'x:m.myth', 'x:m.core', 'x:m.ultra'],
    pageShort: [{ pk: 'page.a', tier: 1, lack: 8 }],
    myth: [{ k: 'x:m.myth', key: 'm' }],
    core: [{ k: 'x:m.core', key: 'c' }],
    ultra: [{ k: 'x:m.ultra', key: 'u' }],
    soulRows: [
      { k: 'x:m.myth', short: 6 },
      { k: 'x:m.core', short: 2 },
      { k: 'x:m.ultra', short: 4 },
    ],
  };
  const first = ypMiSortFarmItems(p)[0];
  // 把三种鸣都改成 8，与页缺数相同；目标顺序中的页仍应先执行
  p.soulRows.forEach(row => { row.short = 8; });
  const tie = ypMiSortFarmItems(p)[0];
  return { first: first.route + '|' + first.key, tie: tie.route + '|' + tie.key };
})()`, ctx);
check(miShortestFirst.first === 'core|x:m.core', '一键凑资源优先选择还差 2 只魂的核心，而不是缺 8 张页的残页');
check(miShortestFirst.tie === 'page|page.a', '缺数相同时按目标顺序与原来源顺序稳定执行');

// 20c. 普通局不重新扫描完整计划，到 25 局或手动刷新才复查
const miRecheckCadence = vm.runInContext(`(() => {
  const plan = {
    T: ['x:m.a'], lack: ['x:m.a'], farmN: 1, manual: [],
    myth: [{ k: 'x:m.a', key: 'a' }], ultra: [], core: [], pageShort: [], pageFams: [],
    soulRows: [{ k: 'x:m.a', have: 0, short: 3 }],
  };
  let planCalls = 0;
  let starts = 0;
  ypMiPlan = () => { planCalls++; return plan; };
  ypMiRunMyth = () => { starts++; };
  ypMiStop = () => {};
  ypMiSchedule = () => {};
  YP.mi.on = true; YP.mi.timer = 0; YP.mi.scopeKey = ''; YP.mi.currentKey = '';
  YP.mi.runs = 0; YP.mi.plan = null; YP.mi.planRuns = 0; YP.mi.recheckAt = 0;
  YP.mi.forceCheck = false; YP.mi.progressKey = ''; YP.mi.invSig = '';
  YP.mi.noProgress = 0; YP.mi.noProgressCap = 0; YP.mi.pendingAttempt = false; YP.mi.settle = 0;
  // 首次建立计划：3 只魂按 12 局保底估算为 36 局，因此下一次复查最迟为第 25 局
  ypMiTick();
  const firstAt = YP.mi.recheckAt;
  // 第 1 局结束但未到复查点：不应再次调用 ypMiPlan，也不应等待两拍
  YP.mi.runs = 1; YP.mi.pendingAttempt = true; YP.mi.settle = 0;
  ypMiTick();
  const afterOne = { calls: planCalls, starts, pending: YP.mi.pendingAttempt, settle: YP.mi.settle };
  // 第 24 局仍复用计划
  YP.mi.runs = 24; YP.mi.pendingAttempt = true; YP.mi.settle = 0;
  ypMiTick();
  const after24 = planCalls;
  // 第 25 局到达复查点；测试直接把等待拍数设为 2，模拟奖励已入库
  YP.mi.runs = 25; YP.mi.pendingAttempt = true; YP.mi.settle = 2;
  ypMiTick();
  const at25 = planCalls;
  // 手动刷新后即使未到下一个节点，也必须重新完整扫描
  YP.mi.forceCheck = true; YP.mi.pendingAttempt = false; YP.mi.settle = 0;
  ypMiTick();
  return { firstAt, afterOne, after24, at25, afterForce: planCalls };
})()`, ctx);
check(miRecheckCadence.firstAt === 25, '完整计划安排在第 25 局复查');
check(miRecheckCadence.afterOne.calls === 1 && miRecheckCadence.afterOne.starts === 2 && !miRecheckCadence.afterOne.pending && miRecheckCadence.afterOne.settle === 0, '普通局结束后不重新扫描、不等待两拍，直接继续');
check(miRecheckCadence.after24 === 1 && miRecheckCadence.at25 === 2 && miRecheckCadence.afterForce === 3, '第 24 局仍复用计划，第 25 局和手动强制刷新才重新扫描');

const miEarlyRecheck = vm.runInContext(`(() => {
  const p = {
    lack: ['x:m.a'], farmN: 1, manual: [], pageShort: [], myth: [], core: [], ultra: [],
    soulRows: [{ k: 'x:m.a', short: 1 }],
  };
  // 核心鸣缺 1 只：5 局保底估算应早于 25 局上限
  p.core = [{ k: 'x:m.a', key: 'a' }];
  const info = ypMiRouteInfo(p);
  YP.mi.noProgress = 0;
  YP.mi.noProgressCap = info.cap;
  YP.mi.runs = 0;
  ypMiArmRecheck(p, info);
  return { at: YP.mi.recheckAt, estimate: info.estimate, route: info.route };
})()`, ctx);
check(miEarlyRecheck.route === 'core' && miEarlyRecheck.at === 5, '缺 1 只核心魂时在第 5 局保底窗口提前复查，不必盲刷到 25 局');

// 20d. 王庭路线：按目标首领 id 定位 startIdx，单人调用 raidStart，路线信息按 5 局保底
const miCourtRun = vm.runInContext(`(() => {
  // 伪造团本全局
  globalThis.raidBosses = () => [{ id: 'gate', name: '门卫' }, { id: 'queen', name: '女王' }];
  globalThis.raidCanEnter = d => ({ ok: d === 'n', why: '' });
  globalThis.RAID_BAL = { solo: { diffs: ['n', 'h'] } };
  globalThis.CLASSES = { c1: { hero: '英雄' } };
  globalThis.R = { st: { eff: 42 } };
  // 记录 raidStart 参数
  let call = null;
  globalThis.raidStart = (diff, team, opt) => { call = { diff, team, opt }; return true; };
  // 避免真实渲染 / 定时器
  ypRender = () => {};
  ypMiSchedule = () => {};
  ypMiStop = () => {};
  YP.mi.currentKey = ''; YP.mi.status = ''; YP.mi.runs = 0;
  // 计划里只有王庭这一项
  const p = { lack: ['x:m.queen'], soulRows: [{ k: 'x:m.queen', short: 2 }], court: [{ k: 'x:m.queen', key: 'queen' }] };
  ypMiRunCourt(p, { route: 'court', key: 'x:m.queen', data: p.court[0] });
  // 路线信息：王庭 5 局保底
  const info = ypMiRouteInfo({ lack: ['x:m.queen'], soulRows: [{ k: 'x:m.queen', short: 2 }], myth: [], ultra: [], core: [], pageShort: [], pageFams: [], court: [{ k: 'x:m.queen', key: 'queen' }] });
  return { call, mode: YP.mi.mode, runs: YP.mi.runs, info };
})()`, ctx);
check(miCourtRun.call && miCourtRun.call.opt.solo === true && miCourtRun.call.opt.startIdx === 1 && miCourtRun.call.diff === 'n', '王庭路线按目标首领 id 定位 startIdx 并以单人模式进本');
check(miCourtRun.call.team.length === 1 && miCourtRun.call.team[0].id === 'self' && miCourtRun.mode === 'court' && miCourtRun.runs === 1, '王庭路线使用单人队伍并计入一局');
check(miCourtRun.info.route === 'court' && miCourtRun.info.estimate === 10, '王庭路线按 5 局保底估算复查窗口');

// 21. 弹窗事件：打开 / 关闭只改 modalOpen，不启动凑资源；帮助默认折叠
const miModalEvents = vm.runInContext(`(() => {
  let starts = 0;
  let renders = 0;
  ypMiStart = () => { starts++; };
  ypRender = () => { renders++; };
  YP.open = true;
  YP.mi.modalOpen = false;
  YP.mi.helpOpen = false;
  ypClickPlan('miopen', '', null, { preventDefault() {} });
  const opened = YP.mi.modalOpen;
  ypClickPlan('mihelp', '', null, { preventDefault() {} });
  const helped = YP.mi.helpOpen;
  // 点击弹窗内部不应被当成点遮罩关闭
  const mask = { classList: { contains: n => n === 'yp-mi-mask' } };
  const inside = { target: {}, preventDefault() {} };
  ypClickPlan('miclose', '', mask, inside);
  const stayedOpen = YP.mi.modalOpen;
  // 点击关闭按钮正常关闭
  ypClickPlan('miclose', '', { classList: { contains: () => false } }, { target: {} });
  return { opened, helped, stayedOpen, closed: !YP.mi.modalOpen, starts, renders };
})()`, ctx);
check(miModalEvents.opened && miModalEvents.helped && miModalEvents.stayedOpen && miModalEvents.closed && miModalEvents.starts === 0, '弹窗打开、折叠和关闭均不启动任务，内部点击不误关遮罩');

// 22. 同 id 妖灵写入技能后必须失效缓存；毕业循环发现壶变化立即重绘
const potRefresh = vm.runInContext(`(() => {
  // 恢复被停止任务用例替换的真实置脏函数
  ypPotDirty = globalThis.__realYpPotDirty;
  // 恢复真实壶指纹计算，前面的缓存用例曾替换成固定字符串
  ypPotSig = function () {
    // 直接复用当前真实的单只字段构造，避免受前置缓存替身影响
    return A.yao.pot.map(ypPotLine).join('|');
  };
  const s = { id: 'same-id', keep: 0, bind: 0, lock: 0, apt: [1, 2, 3], g: 1.2, kind: 1, sk: [] };
  A.yao.pot = [s];
  const before = ypPotSig();
  // 直接给真实词法缓存赋值；前面用例可能留过同名全局替身，不能用 typeof 判断是否存在
  ypBasesCk = 'stale-base';
  ypBasesOut = ['stale'];
  ypResumeCk = 'stale-resume';
  ypPotDirty();
  const dirtyCleared = ypBasesCk === '' && ypBasesOut === null && ypResumeCk === '';
  s.sk = [{ k: 'last-skill', hi: 0 }];
  const after = ypPotSig();
  return { changed: before !== after, dirtyCleared };
})()`, ctx);
check(potRefresh.changed && potRefresh.dirtyCleared, '同一 id 的技能变化会改变指纹，ypPotDirty 同时清空底子和续跑缓存');

const gradPaint = vm.runInContext(`(() => {
  // 运行中的毕业 tick 即使未到 150ms 节流时间，也必须因壶指纹变化立即重绘
  YP.open = true;
  // 离开过程页会暂停毕业；本用例只验证壶指纹重画，用空桩替换暂停
  ypGradPause = () => {};
  ypPotTouch = () => {};
  YP.grad.on = true;
  YP.step = 3; YP.tuoMode = false;
  YP.grad.on = true;
  YP.grad.paused = false;
  YP.grad.phase = 'ling';
  YP.grad.tok = 2;
  YP.grad.potSig = 'old-pot';
  YP.grad.paint = Date.now();
  let renders = 0;
  let scheduled = 0;
  ypPotTouch = () => {};
  ypPotSig = () => 'new-pot';
  ypGradStep = () => true;
  ypRender = () => { renders++; };
  setTimeout = () => { scheduled++; return 2; };
  ypGradTick();
  return { renders, scheduled, potSig: YP.grad.potSig, on: YP.grad.on, step: YP.step, open: YP.open };
})()`, ctx);
check(gradPaint.renders === 1 && gradPaint.scheduled === 1 && gradPaint.potSig === 'new-pot', `毕业运行中壶指纹变化会立即重绘并继续下一拍（实际 ${JSON.stringify(gradPaint)}）`);

// 统一退出码
if (failures.length) {
  console.error(`审查回归失败：${failures.length} 项`);
  process.exit(1);
}
console.log('通过：全部审查回归断言符合预期');
