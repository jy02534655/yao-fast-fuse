'use strict';

// 第 1 步批量提质回归：全部使用内存妖灵与假合成接口，不接触游戏存档
const vm = require('vm');
const { loadSource } = require('./load-source');

let failures = 0;
function check(ok, text) {
  console.log(`${ok ? 'OK' : 'FAIL'} ${text}`);
  if (!ok) failures++;
}

const storage = new Map();
const timers = new Map();
let timerSeq = 0;
const ctx = {
  console,
  setTimeout: fn => { const id = ++timerSeq; timers.set(id, fn); return id; },
  clearTimeout: id => timers.delete(id),
  setInterval: () => 1,
  clearInterval: () => {},
  localStorage: {
    getItem: key => storage.has(key) ? storage.get(key) : null,
    setItem: (key, value) => storage.set(key, String(value)),
    removeItem: key => storage.delete(key),
  },
  // ypInput 会读取根节点；事件用例不操作真实 DOM，因此返回空节点
  document: { getElementById: () => null, querySelector: () => null },
  A: { yao: { pot: [], pages: {}, jade: 100000 } },
  S: { gold: 100000, equip: {}, inv: [] },
  yaoNoSave: 0,
};
vm.createContext(ctx);
vm.runInContext(loadSource(), ctx, { filename: 'src-bundle.js' });

const setup = `(() => {
  // 重置批量状态，避免场景间共享候选与令牌
  ypQualityReset(true);
  YP.step = 1;
  YP.open = true;
  YP.tuoMode = false;
  YP.baseId = null;
  YP.basePinnedId = null;
  YP.mateId = null;
  YP.result = null;
  YP.targets = new Set();
  YP.running = false;
  YP.bw = 0;
  YP.expBusy = false;
  YP.grad = { on: false, paused: false, baseId: '' };
  YP.useSp = false;
  YP.wx = '';
  YP.spGoal = '';
  YP.kindMin = 0;
  YP.aptMin = [0, 0, 0];
  YP.gMin = 0;
  YP.growDone = false;
  YP.note = '';
  // 保留真实渲染入口，供最后的整页冒烟测试恢复
  globalThis.__realYpRender = ypRender;
  ypRender = () => {};
  ypArmClear = () => {};
  ypTargetChanged = () => {};
  ypPotDirty = () => {};
  ypKeep = s => { globalThis.__keepCalls = (globalThis.__keepCalls || 0) + 1; s.keep = 1; };
  ypRaceOk = () => true;
  ypBaseRaceOk = () => true;
  ypIsSoul = s => !!s.soul;
  ypSpReq = () => 'ghost';
  yaoName = s => s.name || s.id;
  ypBaseGradRating = () => ({ ok: true, hit: 0, reason: '' });
  ypBaseJunk = () => ({ ling: 0, mi: 0 });
  ypBaseTier = () => 1;
  yaoSynthCost = () => ({ jade: 20, gold: 0 });
  yaoFind = id => A.yao.pot.find(s => s.id === id) || null;
  // 构造普通测试妖灵
  globalThis.makeYao = (id, extra) => Object.assign({
    id, name: id, kind: 1, sp: 'ghost', g: 1 + Number(String(id).replace(/\\D/g, '') || 0) / 100,
    apt: [1000, 1000, 1000], sk: [], keep: 0, bind: 0, lock: 0,
  }, extra || {});
})()`;
vm.runInContext(setup, ctx);

const protection = vm.runInContext(`(() => {
  // 十二只普通材料：一只主灵，其余十一只可分成五轮副灵
  const normal = [];
  for (let i = 1; i <= 12; i++) normal.push(makeYao('n' + i, { g: 1 + i / 100 }));
  // 各类受保护对象
  const kept = makeYao('kept', { keep: 1 });
  const bound = makeYao('bound', { bind: 1 });
  const locked = makeYao('locked', { lock: 1 });
  const soul = makeYao('soul', { soul: true });
  const current = makeYao('current');
  const mate = makeYao('mate');
  const output = makeYao('output', { keep: 1 });
  A.yao.pot = normal.concat([kept, bound, locked, soul, current, mate, output]);
  YP.baseId = 'current';
  YP.basePinnedId = 'current';
  YP.mateId = 'mate';
  YP.quality.outputs = ['output'];
  const plan = ypQualityPlan();
  const ids = plan.materials.map(s => s.id);
  const protectedIds = ['kept', 'bound', 'locked', 'soul', 'current', 'mate', 'output'];
  return {
    count: ids.length,
    leaked: protectedIds.filter(id => ids.includes(id)),
    seed: plan.seed.map(s => s.id),
    groups: Math.floor(ids.length / 2),
  };
})()`, ctx);
check(protection.count === 11 && protection.groups === 5, '主灵之外的副灵按两只一轮计算，十一只可执行五轮');
check(protection.leaked.length === 0, '收藏、绑定、画押、魂、当前底子、材料和历史产物都不会被消耗');
check(protection.seed.length === 1 && protection.seed[0] === 'n12', '主灵按成长评分选择最高的一只，而不是按技能命中选择');

const noMiFirst = vm.runInContext(`(() => {
  // 主灵只看成长：mi-high 应当选；副灵才优先无秘技、干净的对象
  A.yao.pot = [
    makeYao('mi-high', { g: 1.4, sk: [{ k: 'x:m.jersey', hi: false }] }),
    makeYao('clean-low', { g: 1.05, sk: [] }),
    makeYao('clean-high', { g: 1.2, sk: [] }),
    makeYao('mi-two', { g: 1.35, sk: ['x:m.jersey', 'x:m.u_lamp'] }),
  ];
  ypQualityReset(true);
  YP.quality.goal = 3;
  // 本用例只验证无目标时主灵与副灵使用不同排序
  YP.targets = new Set();
  YP.quality.targetSig = '';
  const plan = ypQualityPlan();
  return {
    seed: plan.seed.map(s => s.id),
    materials: plan.materials.map(s => s.id),
    countMi: ypQualityMiCount({ sk: ['x:m.jersey', { k: 'x:m.u_lamp' }] }),
  };
})()`, ctx);
check(noMiFirst.seed.join(',') === 'mi-high', '高成长对象即使带杂秘技也优先成为主灵');
check(noMiFirst.materials[0] === 'clean-high' && noMiFirst.materials.indexOf('clean-low') < noMiFirst.materials.indexOf('mi-two'), '副灵先按干净程度、再按成长排序');
check(noMiFirst.countMi === 2, '秘技计数兼容字符串与 {k} 词条结构');

const targetTrio = vm.runInContext(`(() => {
  // 主灵固定为高成长的 seed-high；两只副灵优先选择目标来源合适的对象
  ypQualityReset(true);
  YP.targets = new Set(['a', 'b', 'c', 'd']);
  YP.onlyHi = false;
  YP.loSet = new Set();
  YP.hiSet = new Set();
  YP.quality.goal = 1;
  YP.quality.mode = 'growth';
  A.yao.pot = [
    makeYao('seed-high', { g: 1.49, sk: [] }),
    makeYao('target-a', { g: 1.01, sk: [{ k: 'a' }, { k: 'b' }] }),
    makeYao('target-c', { g: 1.02, sk: [{ k: 'c' }] }),
    makeYao('target-d', { g: 1.03, sk: [{ k: 'd' }] }),
    makeYao('clean-high-1', { g: 1.45, sk: [] }),
    makeYao('clean-high-2', { g: 1.44, sk: [] }),
  ];
  YP.quality.targetSig = ypTargetSig(YP.targets, YP.onlyHi, YP.loSet, YP.hiSet);
  YP.quality.seedIds = ['seed-high'];
  let plan = ypQualityPlan();
  const ids = plan.trio.map(s => s.id);
  const preview = {
    ids,
    core: plan.seed.map(s => s.id),
    manual: plan.next.manual.slice(),
    ensured: plan.next.ensuredN,
    overflow: plan.next.overflow,
  };
  // 执行一组并截取真实合成接口的参数；测试环境模拟主灵 + 副灵被新产物替换
  let callManual = null;
  let callIds = null;
  let callSp = null;
  yaoSynth = (idsArg, spArg, manualArg) => {
    callIds = idsArg.slice();
    callSp = spArg;
    callManual = manualArg.slice();
    return { child: makeYao('target-child', { g: 1.49, sk: manualArg.map(k => ({ k })) }) };
  };
  // 首领成品种族不能作为炼妖目标
  YP.spGoal = '首领·骸骨君王';
  ypQualityStart();
  ypQualityTick(YP.quality.tok);
  // 恢复默认，避免影响后续用例
  YP.spGoal = '';
  const childCore = YP.quality.seedIds.slice();
  // 目标变化不应清除已经锁定的高数值主灵
  YP.targets = new Set(['d']);
  YP.quality.targetSig = 'old-targets';
  ypQualityPlan();
  // 当前主灵被玩家设为其他流程底子后，计划必须停止且不能自动换核心
  YP.baseId = 'target-child';
  YP.basePinnedId = 'target-child';
  // 测试里的 ypTargetChanged 是空桩；真实事件会停止任务，这里同时模拟已停止状态
  YP.quality.on = false;
  const protectedCorePlan = ypQualityPlan();
  return {
    preview,
    callIds,
    callSp,
    callManual,
    childCore,
    seedKept: YP.quality.seedIds.join(',') === 'target-child',
    protectedCoreOk: protectedCorePlan.ok,
    protectedCoreSeed: protectedCorePlan.seed.length,
    protectedCoreReason: protectedCorePlan.reason,
    protectedCoreId: YP.quality.seedIds[0],
    autoNotManual: (() => {
      const common = makeYao('common', { sk: [{ k: 'a' }] });
      const evaluated = ypQualityTrio([common, common, common], ['a', 'b']);
      const ming = ypQualityTrio([common, common, common], ['x:m.test']);
      // 普通 a 不能满足高级目标，必须进入高级来源缺口
      YP.hiSet = new Set(['a']);
      const high = ypQualityTrio([common, common, common], ['a']);
      YP.hiSet = new Set();
      return { auto: evaluated.auto, manual: evaluated.manual, mingN: ming.mingN, mingManual: ming.manual, hiMiss: high.hiMiss };
    })(),
  };
})()`, ctx);
check(targetTrio.preview.ids[0] === 'seed-high' && targetTrio.preview.core.join(',') === 'seed-high', '高成长主灵固定在合成 ids 第一位');
check(targetTrio.preview.ids.slice(1).includes('target-a') || targetTrio.preview.ids.slice(1).includes('target-c') || targetTrio.preview.ids.slice(1).includes('target-d'), '两只副灵优先使用目标来源，而不是无目标高成长材料');
check(targetTrio.preview.manual.length <= 3 && targetTrio.preview.ensured >= 2, '主灵 + 两副灵仍明确最多手选三条并统计目标来源');
check(targetTrio.callIds && targetTrio.callIds[0] === 'seed-high' && targetTrio.callManual.length <= 3, '真实合成调用保持主灵第一位，且只传本组已有来源的手选目标');
check(targetTrio.callSp === 'ghost', `首领成品种族不会传给炼妖，退回材料种族（sp=${targetTrio.callSp}）`);
check(targetTrio.childCore.join(',') === 'target-child', '成功后新产物立即成为下一轮主灵');
check(targetTrio.protectedCoreSeed === 1 && targetTrio.protectedCoreId !== 'target-child' && !targetTrio.protectedCoreReason.includes('当前主灵'), `过期主灵不再卡住计划，自动补选可用主灵（seed=${targetTrio.protectedCoreSeed}, id=${targetTrio.protectedCoreId}, reason=${targetTrio.protectedCoreReason}）`);
check(targetTrio.autoNotManual.auto.join(',') === 'a' && !targetTrio.autoNotManual.manual.includes('a'), '共同目标自动继承且不会重复手选');
check(targetTrio.autoNotManual.mingN === 1 && targetTrio.autoNotManual.mingManual.length === 0, '鸣不计入普通合成手选');
check(targetTrio.autoNotManual.hiMiss.join(',') === 'a', '普通词条不会被当作高级目标来源');

const batch = vm.runInContext(`(() => {
  // 九只初始妖灵：首轮主灵 + 两副灵，后续只消耗两只新副灵，可连续四轮
  A.yao.pot = [];
  for (let i = 1; i <= 9; i++) A.yao.pot.push(makeYao('b' + i, { g: 1 + i / 100 }));
  YP.baseId = null;
  YP.basePinnedId = null;
  YP.mateId = null;
  ypQualityReset(true);
  YP.quality.goal = 5;
  YP.quality.mode = 'growth';
  const calls = [];
  let childSeq = 0;
  yaoSynth = ids => {
    calls.push(ids.slice());
    // 测试接口不删除旧对象，用来验证 usedIds 防止旧主灵 / 副灵被数据滞后重用
    const child = makeYao('child' + (++childSeq), { g: 1.3 + childSeq / 1000, apt: [1200, 1200, 1200] });
    A.yao.pot.push(child);
    return { child };
  };
  ypQualityStart();
  const firstTok = YP.quality.tok;
  ypQualityTick(firstTok);
  const firstCore = calls[0][0];
  const firstChild = YP.quality.seedIds[0];
  const afterFirst = { calls: calls.length, outputs: YP.quality.outputs.slice(), used: YP.quality.usedIds.slice(), on: YP.quality.on };
  ypQualityTick(firstTok);
  const secondIds = calls[1] || [];
  const oldCoreReused = secondIds.includes(firstCore);
  const wrongCore = secondIds[0] !== firstChild;
  const oldMatesReused = secondIds.slice(1).some(id => calls[0].slice(1).includes(id));
  // 继续跑到副灵耗尽，确认每轮主灵衔接且不会重复使用旧材料
  ypQualityTick(firstTok);
  ypQualityTick(firstTok);
  const beforeFifth = { calls: calls.length, done: YP.quality.done, on: YP.quality.on, stop: YP.quality.stop };
  ypQualityTick(firstTok);
  return {
    afterFirst,
    firstCore,
    firstChild,
    secondIds,
    oldCoreReused,
    wrongCore,
    oldMatesReused,
    beforeFifth,
    finalCalls: calls.length,
    finalDone: YP.quality.done,
    finalOn: YP.quality.on,
    outputs: YP.quality.outputs.slice(),
    keepCalls: globalThis.__keepCalls || 0,
  };
})()`, ctx);
check(batch.afterFirst.calls === 1 && batch.afterFirst.outputs.length === 1 && batch.afterFirst.on, '成功一轮后记录产物并继续排队');
check(!batch.oldCoreReused && !batch.wrongCore && !batch.oldMatesReused, '第二轮以新产物为主灵，旧主灵和旧副灵都不会重复使用');
check(batch.beforeFifth.calls === 4 && batch.beforeFifth.done === 4, '九只初始妖灵按主灵继承可连续执行四轮');
check(batch.finalCalls === 4 && batch.finalDone === 4 && !batch.finalOn, '副灵不足时停止且不再调用第五轮');
check(batch.outputs.length === 4 && batch.afterFirst.outputs.every(id => batch.outputs.includes(id)), '全部历史产物保留在本批列表并受保护');
check(batch.keepCalls === 0, '批量合成成功不调用 ypKeep，不自动收藏任何产物');

const parallelBatch = vm.runInContext(`(() => {
  // 十二只材料，并行 2 只主灵每轮需要 6 只
  A.yao.pot = [];
  for (let i = 1; i <= 12; i++) A.yao.pot.push(makeYao('q' + i, { g: 1 + i / 100 }));
  // 重置本批状态
  ypQualityReset(true);
  // 开启两只并行主灵
  YP.quality.parallel = 2;
  // 每只只跑一轮，便于一次调用完成计划
  YP.quality.goal = 1;
  // 先看计划分配
  const plan = ypQualityPlan();
  // 记录每次合成实际传入的 id
  const calls = [];
  // 产物序号
  let seq = 0;
  // 假合成：返回新产物并放入壶，模拟真实游戏
  yaoSynth = ids => { calls.push(ids.slice()); const child = makeYao('pc' + (++seq)); A.yao.pot.push(child); return { child }; };
  // 启动后立即执行一轮
  ypQualityStart();
  // 执行一轮
  ypQualityTick(YP.quality.tok);
  // 汇总并行结果
  const out = {
    seedN: plan.seed.length,
    trioN: plan.trios.length,
    totalGoal: plan.totalGoal,
    calls: calls.length,
    done: YP.quality.done,
    on: YP.quality.on,
    seedIds: YP.quality.seedIds.slice(),
    distinct: new Set(calls.flat()).size === calls.flat().length,
  };
  // 恢复单主灵，避免影响后续场景
  YP.quality.parallel = 1;
  // 返回断言数据
  return out;
})()`, ctx);
check(parallelBatch.seedN === 2 && parallelBatch.trioN === 2 && parallelBatch.totalGoal === 2, '并行 2 只主灵各规划一组');
check(parallelBatch.calls === 2 && parallelBatch.done === 2 && !parallelBatch.on, '一轮内两只主灵各合成一次并完成计划');
check(parallelBatch.seedIds.length === 2 && parallelBatch.seedIds.every(id => id.startsWith('pc')), '并行各行的产物分别成为新主灵');
check(parallelBatch.distinct, '并行两行不会重复消耗同一只材料');

const failure = vm.runInContext(`(() => {
  // 六只材料，足够两组；第一组返回真实错误
  A.yao.pot = [];
  for (let i = 1; i <= 6; i++) A.yao.pot.push(makeYao('f' + i));
  ypQualityReset(true);
  YP.quality.goal = 3;
  YP.quality.seedIds = [];
  YP.quality.mode = 'overall';
  let calls = 0;
  yaoSynth = () => { calls++; return { err: '测试合成失败' }; };
  ypQualityStart();
  ypQualityTick(YP.quality.tok);
  return { calls, done: YP.quality.done, on: YP.quality.on, stop: YP.quality.stop, note: YP.note };
})()`, ctx);
check(failure.calls === 1 && failure.done === 1 && !failure.on, '接口失败后立即停止，不开下一组');
check(failure.stop.includes('测试合成失败') && failure.note.includes('已停止'), '失败原因显示在面板和底栏');

const poor = vm.runInContext(`(() => {
  // 材料足够但魂玉为 0
  A.yao.pot = [];
  for (let i = 1; i <= 6; i++) A.yao.pot.push(makeYao('j' + i));
  A.yao.jade = 0;
  ypQualityReset(true);
  YP.quality.goal = 3;
  let calls = 0;
  yaoSynth = () => { calls++; return { child: makeYao('should-not') }; };
  const plan = ypQualityPlan();
  const started = ypQualityStart();
  return { calls, started, ok: plan.ok, affordable: plan.affordable, reason: plan.reason };
})()`, ctx);
check(poor.calls === 0 && poor.started === false && !poor.ok && !poor.affordable, '魂玉不足时不启动也不调用合成');
check(poor.reason.includes('魂玉') && poor.reason.includes('当前不足'), '资源不足给出明确原因');

const stopping = vm.runInContext(`(() => {
  // 足够多的材料，手动停止后旧令牌回调不能继续合成
  A.yao.jade = 100000;
  A.yao.pot = [];
  for (let i = 1; i <= 15; i++) A.yao.pot.push(makeYao('s' + i));
  ypQualityReset(true);
  YP.quality.goal = 5;
  let calls = 0;
  yaoSynth = ids => { calls++; return { child: makeYao('stop-child-' + calls) }; };
  ypQualityStart();
  const oldTok = YP.quality.tok;
  ypQualityTick(oldTok);
  ypQualityStop('测试停止', false);
  ypQualityTick(oldTok);
  return { calls, on: YP.quality.on, timer: YP.quality.timer, outputs: YP.quality.outputs.length };
})()`, ctx);
check(stopping.calls === 1 && !stopping.on && stopping.timer === 0, '停止后作废排队回调，不再调用合成');
check(stopping.outputs === 1, '停止时保留已产出的候选');

const resumeCount = vm.runInContext(`(() => {
  // 已执行 1/3 后停止，继续时不能把进度清零并多跑一组
  const q = YP.quality;
  q.done = 1;
  q.ok = 1;
  q.goal = 3;
  ypQualityStart();
  const doneAfterResume = q.done;
  const goalLeft = ypQualityPlan().goalLeft;
  ypQualityStop('', false);
  return { doneAfterResume, goalLeft, ok: q.ok };
})()`, ctx);
check(resumeCount.doneAfterResume === 1 && resumeCount.goalLeft === 2 && resumeCount.ok === 1, '中途继续保留已执行计数，总组数不超过计划');

const choose = vm.runInContext(`(() => {
  // 从质检页（第 1 步）选用本批产物，只设置置顶底子，不自动跳页
  const child = makeYao('chosen', { keep: 1, g: 1.4, apt: [1500, 1400, 1300] });
  A.yao.pot.push(child);
  YP.step = 1;
  YP.targets = new Set();
  ypBaseFits = () => true;
  const ok = ypChooseBase('chosen');
  const foot = ypFoot();
  return { ok, id: YP.baseId, pinned: YP.basePinnedId, step: YP.step, open: YP.favOpen, foot };
})()`, ctx);
check(choose.ok && choose.id === 'chosen' && choose.pinned === 'chosen' && choose.step === 1 && !choose.open, '选用候选后停留在第 1 步（提质）并手动置顶，不自动跳页');
check(choose.foot.includes('下一步：方案') && !choose.foot.includes('disabled'), '选底后底部显示已选好和可用的下一步按钮');

const pickerView = vm.runInContext(`(() => {
  // 弹窗必须显示真实成长与三维资质，并提供搜索 / 排序
  YP.baseId = 'chosen';
  YP.basePinnedId = 'chosen';
  YP.step = 1;
  YP.targets = new Set();
  YP.showUnfitBases = true;
  YP.aptMin = [1400, 0, 0];
  YP.growDone = false;
  YP.basePicker = { q: '', sort: 'grad', qualityOnly: false };
  ypFavBases = () => [A.yao.pot[0]];
  ypRecommendBases = () => [];
  ypQualityPickerBases = () => [childForView()];
  function childForView() { return makeYao('view-child', { g: 1.234, apt: [1432, 1255, 1188], keep: 1 }); }
  const html = ypFavPickerHtml();
  const qualityHtml = ypQualityPage();
  return {
    html,
    qualityHtml,
    vertical: html.includes('favpicklist') && html.includes('basecard-stats'),
    numbers: html.includes('1.234') && html.includes('1432') && html.includes('1255') && html.includes('1188'),
    controls: ['data-yp="baseq"', 'data-yp="basesort"'].every(x => html.includes(x)) && !html.includes('data-yp="basequality"'),
    step: qualityHtml.includes('data-yp="qualitystart"') && qualityHtml.includes('data-yp="favpick"'),
  };
})()`, ctx);
check(pickerView.vertical && pickerView.numbers, '选底卡片显示成长与攻 / 御 / 灵资质');
check(pickerView.controls, '选底弹窗提供搜索和排序，不再显示品质门槛筛选');
check(pickerView.step, '第 1 步（提质）可开始批量合成并打开全壶选底');

const manualKeep = vm.runInContext(`(() => {
  // 只有玩家点击本批产物的收藏按钮才调用 ypKeep；直接调用事件并验证 id 白名单
  ypQualityReset(true);
  YP.step = 1;
  YP.open = true;
  YP.quality.outputs = ['manual-child'];
  const child = makeYao('manual-child', { keep: 0 });
  A.yao.pot = [child];
  const before = globalThis.__keepCalls || 0;
  const el = { getAttribute: n => n === 'data-yp' ? 'qualitykeep' : (n === 'data-v' ? 'manual-child' : '') };
  ypClick({ target: { closest: () => el } });
  const kept = child.keep === 1 && (globalThis.__keepCalls || 0) === before + 1;
  // 非本批 id 不能借这个动作被收藏
  const outsider = makeYao('outsider', { keep: 0 });
  A.yao.pot.push(outsider);
  const evil = { getAttribute: n => n === 'data-yp' ? 'qualitykeep' : (n === 'data-v' ? 'outsider' : '') };
  ypClick({ target: { closest: () => evil } });
  return { kept, outsiderKept: outsider.keep === 0 };
})()`, ctx);
check(manualKeep.kept && manualKeep.outsiderKept, '点击收藏按钮才收藏本批产物，且不能收藏白名单之外的对象');

const coreCheck = vm.runInContext(`(() => {
  // 本批产物勾选「下批次继续」加入主灵；再次点击取消勾选则移出
  ypQualityReset(true);
  YP.step = 1; YP.open = true;
  const a = makeYao('qa', { g: 1.4, sk: [] });
  const b = makeYao('qb', { g: 1.3, sk: [] });
  A.yao.pot = [a, b];
  // 当前底子设为主灵 qa，避免勾选操作顺带解除底子占用
  YP.baseId = 'qa';
  YP.basePinnedId = 'qa';
  YP.result = { child: { id: 'qa' } };
  YP.grad.on = false;
  YP.grad.paused = false;
  YP.grad.baseId = 'qa';
  YP.quality.outputs = ['qa', 'qb'];
  YP.quality.seedIds = ['qa'];
  // 并行 2 只：勾选加入时不挤掉原主灵
  YP.quality.parallel = 2;
  YP.quality.done = 2;
  YP.quality.goal = 5;
  YP.quality.on = true;
  ypQualityStop = () => { YP.quality.on = false; };
  // 勾选前先取样：只有原主灵 qa 带勾选态，文案已是「下批次继续」
  const qaBefore = ypBaseCardHtml(ypBaseChoiceRows([a])[0]);
  const qbBefore = ypBaseCardHtml(ypBaseChoiceRows([b])[0]);
  const beforeChecked = qaBefore.includes('checked') && !qbBefore.includes('checked');
  const coreLabel = qbBefore.includes('下批次继续');
  // 勾选未入选的本批产物加入并行主灵：停止任务、加入集合、解除排除、重置计数
  let el = { getAttribute: n => n === 'data-yp' ? 'qualitycore' : (n === 'data-v' ? 'qb' : '') };
  ypClick({ target: { closest: () => el } });
  const joinAdded = YP.quality.seedIds.includes('qb') && YP.quality.seedIds.includes('qa');
  const joinStopped = !YP.quality.on;
  const joinDone = YP.quality.done === 0;
  const joinExcluded = !YP.quality.excluded.includes('qb');
  // 勾选后渲染：两只都带 checked
  const afterQa = ypBaseCardHtml(ypBaseChoiceRows([a])[0]);
  const qbChecked = ypBaseCardHtml(ypBaseChoiceRows([b])[0]).includes('checked') && afterQa.includes('checked');
  // 再次点击即取消勾选：移出主灵、记入排除表、停止任务、重置计数
  el = { getAttribute: n => n === 'data-yp' ? 'qualitycore' : (n === 'data-v' ? 'qb' : '') };
  ypClick({ target: { closest: () => el } });
  const quitRemoved = !YP.quality.seedIds.includes('qb');
  const quitExcluded = YP.quality.excluded.includes('qb');
  const quitStopped = !YP.quality.on;
  const quitDone = YP.quality.done === 0;
  // 当前主灵取消勾选同样生效：qa 移出并记入排除表
  el = { getAttribute: n => n === 'data-yp' ? 'qualitycore' : (n === 'data-v' ? 'qa' : '') };
  ypClick({ target: { closest: () => el } });
  const seedRemoved = !YP.quality.seedIds.includes('qa');
  const seedExcluded = YP.quality.excluded.includes('qa');
  // 取消勾选后妖灵仍留在候选列表
  const pageHtml = ypQualityPage();
  const stillListed = pageHtml.includes('data-v="qa"');
  return {
    joinAdded, joinStopped, joinDone, joinExcluded,
    beforeChecked, qbChecked, coreLabel,
    quitRemoved, quitExcluded, quitStopped, quitDone,
    seedRemoved, seedExcluded, stillListed,
  };
})()`, ctx);
check(coreCheck.joinAdded && coreCheck.joinStopped && coreCheck.joinDone && coreCheck.joinExcluded, '勾选下批次继续会停止旧任务、加入并行主灵、解除排除并重置计数');
check(coreCheck.beforeChecked && coreCheck.qbChecked && coreCheck.coreLabel, '卡片勾选框只对当前主灵勾选，勾选后都带勾选态，文案为下批次继续');
check(coreCheck.quitRemoved && coreCheck.quitExcluded && coreCheck.quitStopped && coreCheck.quitDone, '取消勾选会移出主灵、记入排除表、停止任务并重置计数');
check(coreCheck.seedRemoved && coreCheck.seedExcluded && coreCheck.stillListed, '取消勾选后主灵移出集合并排除，妖灵仍留在候选列表');

const curSort = vm.runInContext(`(() => {
  // 选中底子只带选中态样式，列表顺序完全按排序规则，不强制置顶
  ypQualityReset(true);
  YP.step = 1;
  YP.open = true;
  // 成长低的一只作为当前底子，另一只成长高，growth 排序下成长高的排前面
  const low = makeYao('clow', { g: 1.01, sk: [] });
  const high = makeYao('chigh', { g: 1.49, sk: [] });
  A.yao.pot = [low, high];
  YP.result = null;
  YP.quality.outputs = ['clow', 'chigh'];
  YP.quality.seedIds = [];
  YP.quality.goal = 5;
  YP.quality.mode = 'growth';
  YP.quality.sort = 'growth';
  YP.baseId = 'clow';
  YP.basePinnedId = 'clow';
  YP.grad.on = false;
  YP.grad.paused = false;
  YP.grad.baseId = 'clow';
  // 取页面渲染结果中两张卡片的顺序
  const html = ypQualityPage();
  const lowPos = html.indexOf('data-v="clow"');
  const highPos = html.indexOf('data-v="chigh"');
  // 选中卡片应带有 on 选中态
  const lowOn = lowPos >= 0 && html.slice(Math.max(0, lowPos - 400), lowPos).includes('basecard on');
  return { lowPos, highPos, lowOn };
})()`, ctx);
check(curSort.highPos < curSort.lowPos, '候选列表顺序完全按排序规则排列，选中底子不强制置顶');
check(curSort.lowOn, '当前选中的底子卡片带独立选中态样式');

const coreJunk = vm.runInContext(`(() => {
  // 带杂灵技的本批产物不显示在候选列表；勾选框只作用于本批产物
  ypQualityReset(true);
  YP.step = 1;
  YP.open = true;
  YP.baseId = null;
  YP.basePinnedId = '';
  YP.result = null;
  YP.mateId = null;
  YP.grad.on = false;
  YP.grad.paused = false;
  YP.grad.baseId = '';
  A.yao.pot = [makeYao('ra'), makeYao('rb')];
  YP.quality.outputs = ['ra', 'rb'];
  YP.quality.seedIds = ['ra'];
  YP.quality.goal = 5;
  YP.quality.mode = 'growth';
  YP.quality.on = true;
  ypQualityStop = () => { YP.quality.on = false; };
  // rb 带杂灵技，ra 干净
  ypBaseJunk = s => ({ ling: s.id === 'rb' ? 2 : 0, mi: 0 });
  // 取消勾选主灵：移出主灵、停止任务、记入排除表
  let el = { getAttribute: n => n === 'data-yp' ? 'qualitycore' : (n === 'data-v' ? 'ra' : '') };
  ypClick({ target: { closest: () => el } });
  const seedRemoved = !YP.quality.seedIds.includes('ra');
  const inExcluded = YP.quality.excluded.includes('ra');
  const stopped = !YP.quality.on;
  // 取消勾选后妖灵仍留在候选列表
  const pageHtml = ypQualityPage();
  const stillListed = pageHtml.includes('data-v="ra"');
  // rb 带杂灵技，不应出现在候选列表
  const junkListed = pageHtml.includes('data-v="rb"');
  // 非本批对象不能通过勾选框被操作
  const outsider = makeYao('outsider');
  A.yao.pot.push(outsider);
  el = { getAttribute: n => n === 'data-yp' ? 'qualitycore' : (n === 'data-v' ? 'outsider' : '') };
  ypClick({ target: { closest: () => el } });
  const outsiderNotSeed = !YP.quality.seedIds.includes('outsider');
  // 再次勾选可重新加入并解除排除
  el = { getAttribute: n => n === 'data-yp' ? 'qualitycore' : (n === 'data-v' ? 'ra' : '') };
  ypClick({ target: { closest: () => el } });
  return {
    seedRemoved, inExcluded, stopped, stillListed, junkListed,
    outsiderNotSeed,
    seedBack: YP.quality.seedIds.includes('ra'),
    excludedCleared: !YP.quality.excluded.includes('ra'),
  };
})()`, ctx);
check(coreJunk.seedRemoved && coreJunk.inExcluded && coreJunk.stopped, '取消勾选主灵会移出主灵、停止任务并记入排除表');
check(coreJunk.stillListed && !coreJunk.junkListed, '取消勾选后妖灵仍在候选列表；带杂灵技的本批产物不显示');
check(coreJunk.outsiderNotSeed && coreJunk.seedBack && coreJunk.excludedCleared, '非本批对象不能被勾选操作；再次勾选会重新加入并解除排除');

const events = vm.runInContext(`(() => {
  // 离开质检页必须通过真实 go 事件停止批量任务
  ypQualityReset(true);
  YP.step = 1;
  YP.open = true;
  YP.targets = new Set();
  YP.quality.on = true;
  YP.quality.tok++;
  const goEl = { getAttribute: n => n === 'data-yp' ? 'go' : (n === 'data-v' ? '2' : '') };
  ypClick({ target: { closest: () => goEl } });
  const leftStopped = !YP.quality.on && YP.step === 2;
  // 搜索输入走真实 input 分支；测试中只验证状态，不等待防抖
  const inputEl = { value: 'abc', getAttribute: n => n === 'data-yp' ? 'baseq' : '' };
  ypInput({ target: inputEl });
  const searchStored = YP.basePicker.q === 'abc';
  // 排序 change 事件只接受白名单值
  const sortEl = { value: 'growth', getAttribute: n => n === 'data-yp' ? 'basesort' : '' };
  ypChange({ target: sortEl });
  const sortStored = YP.basePicker.sort === 'growth';
  // 第 1 步候选排序 change 事件使用独立状态
  const qualitySortEl = { value: 'apt', getAttribute: n => n === 'data-yp' ? 'qualitysort' : '' };
  ypChange({ target: qualitySortEl });
  const qualitySortStored = YP.quality.sort === 'apt';
  return { leftStopped, searchStored, sortStored, qualitySortStored };
})()`, ctx);
check(events.leftStopped, '通过顶部导航离开第 1 步（提质）时停止批量合成');
check(events.searchStored && events.sortStored && events.qualitySortStored, '弹窗搜索、排序和本批候选排序均接入真实事件分发');

const arm = vm.runInContext(`(() => {
  // 准备六只材料并拦截真正的启动，只验证二次确认状态机
  A.yao.pot = [];
  for (let i = 1; i <= 6; i++) A.yao.pot.push(makeYao('arm' + i));
  A.yao.jade = 100000;
  ypQualityReset(true);
  YP.step = 1;
  YP.targets = new Set();
  ypQualityStart = () => { YP.quality.on = true; return true; };
  let arms = 0;
  ypArmSet = () => { arms++; YP.confirm = { act: 'quality', at: Date.now() }; };
  ypArmLeft = () => 0;
  const el = { getAttribute: n => n === 'data-yp' ? 'qualitystart' : '' };
  ypClick({ target: { closest: () => el } });
  const firstArmed = YP.arm === 'quality' && arms === 1 && !YP.quality.on;
  ypClick({ target: { closest: () => el } });
  return { firstArmed, started: YP.quality.on, arm: YP.arm };
})()`, ctx);
check(arm.firstArmed && arm.started && arm.arm === '', '批量启动先上膛，确认后才执行并清理确认态');

// 移出主灵端到端：取消勾选「下批次继续」作用于主灵后该妖灵进入排除表，ypQualityPlan 不再自动把它补回
const removeCore = vm.runInContext(`(() => {
  // 重建一块干净候选池：八只成长递增的普通妖灵，保证两只主灵各有两只副灵
  A.yao.pot = [];
  for (let i = 1; i <= 8; i++) A.yao.pot.push(makeYao('rc' + i, { g: 1 + i / 100 }));  ypQualityReset(true);
  YP.step = 1;
  YP.targets = new Set();
  // 并行两只，让方案自动选出两只主灵
  YP.quality.parallel = 2;
  // 不设 outputs，避免被当作受保护产物排除出候选池；直接指定两只已选主灵
  YP.quality.outputs = [];
  YP.quality.seedIds = ['rc3', 'rc4'];
  // 先跑一次方案，确认当前主灵就是这两只
  const before = ypQualityPlan().seed.map(s => s.id).sort();
  // 模拟取消勾选「下批次继续」，作用在主灵 rc4 上
  const el = { getAttribute: n => n === 'data-yp' ? 'qualitycore' : (n === 'data-v' ? 'rc4' : '') };
  ypClick({ target: { closest: () => el } });
  // 记录移出后的状态
  const seedsAfter = (YP.quality.seedIds || []).slice().sort();
  const excluded = (YP.quality.excluded || []).slice();
  // 再跑一次方案：被移出的 rc4 不应被自动补回
  const planAfter = ypQualityPlan().seed.map(s => s.id).sort();
  return { before, seedsAfter, excluded, planAfter };
})()`, ctx);
check(removeCore.before.length === 2 && removeCore.before.includes('rc4'), '初始并行两只主灵中应包含 rc4');
check(removeCore.excluded.includes('rc4'), '移出主灵后该妖灵被记入排除表');
check(!removeCore.planAfter.includes('rc4'), '移出后重新计算方案不会自动把 rc4 补回主灵');

const fullRender = vm.runInContext(`(() => {
  // 最小 DOM 根节点：足够真实 ypRender 写入 HTML、恢复正文滚动和切换 class
  const body = { scrollTop: 0 };
  const root = {
    innerHTML: '',
    classList: { add: () => {}, remove: () => {} },
    querySelector: selector => selector === '.body' ? body : null,
  };
  document = {
    getElementById: id => id === 'yfp' ? root : null,
    contains: () => true,
    querySelectorAll: () => [],
  };
  ypRender = __realYpRender;
  YP.mini = false;
  YP.mi.mini = false;
  YP.running = false;
  YP.mi.on = false;
  YP.step = 1;
  YP.open = true;
  YP.favOpen = false;
  YP.tipPin = null;
  A.yao.pot = [makeYao('render-base', { g: 1.234, apt: [1432, 1255, 1188], keep: 1 })];
  YP.baseId = 'render-base';
  YP.quality.seedIds = ['render-base'];
  ypRender();
  const pageOk = root.innerHTML.includes('quality-page') && root.innerHTML.includes('data-yp="qualitystart"');
  YP.favOpen = true;
  ypRender();
  const modalOk = root.innerHTML.includes('favpickmodal') && root.innerHTML.includes('data-yp="baseq"') && root.innerHTML.includes('1.234');
  return { pageOk, modalOk };
})()`, ctx);
check(fullRender.pageOk && fullRender.modalOk, '真实整页渲染可生成第 1 步（提质）和竖向选底弹窗，无未定义模板变量');

if (failures) {
  console.error(`批量提质回归失败：${failures} 项`);
  process.exitCode = 1;
} else {
  console.log('通过：批量提质逐组保护、失败即停，选底展示成长资质并可衔接目标步骤');
}
