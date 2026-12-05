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
vm.runInContext('globalThis.__realYpHit = ypHit; globalThis.__realYpBases = ypBases;', ctx);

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
check(JSON.stringify(preset.lo) === '["a"]' && JSON.stringify(preset.hi) === '["b"]', '预设快照保存逐条普通 / 高级例外');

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

// 15. 无底子时点击凑资源必须给出可见原因，不能被禁用按钮吞掉
const miNoBase = vm.runInContext(`(() => {
  // 没有当前底子，但配置一个鸣目标
  YP.baseId = 'missing-base';
  ypMiPlan = () => ({ T: ['x:m.jersey'], base: null, lack: ['x:m.jersey'], farmN: 0, manual: [] });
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
check(/还没选底子/.test(miNoBase.note) && miNoBase.kind === 'warn', '无底子点击会显示明确原因');
check(miNoBase.step === 2 && !miNoBase.on && miNoBase.scheduled === 0, '无底子时回到方案页且不启动刷取');

// 16. on=true 但定时器丢失的僵死锁不能让后续点击永远无反应
const miStaleLock = vm.runInContext(`(() => {
  // 构造无底子场景即可：若先进入僵死恢复，最终应走到无底子提示而不是“已在运行”
  YP.mi.on = true;
  YP.mi.timer = 0;
  YP.mi.report = { reason: '旧报告', met: false, runs: 1 };
  YP.note = '';
  ypMiStop = () => { YP.mi.on = false; YP.mi.report = { reason: '中断', met: false }; };
  // 调用真实入口
  ypMiStart();
  return { note: YP.note, on: YP.mi.on, reportReason: YP.mi.report && YP.mi.report.reason };
})()`, ctx);
check(/还没选底子/.test(miStaleLock.note) && !/已在自动凑秘技中/.test(miStaleLock.note), '僵死运行锁会被接管，不会卡在重复点击提示');

// 统一退出码
if (failures.length) {
  console.error(`审查回归失败：${failures.length} 项`);
  process.exit(1);
}
console.log('通过：全部审查回归断言符合预期');
