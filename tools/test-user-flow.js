'use strict';

// 用户完整流程的轻量状态机回归：不连接游戏、不修改真实存档
const vm = require('vm');
const { loadSource } = require('./load-source');

let failures = 0;
function check(ok, text) {
  console.log(`${ok ? 'OK' : 'FAIL'} ${text}`);
  if (!ok) failures++;
}

const A = {
  yao: {
    pot: [],
    pages: {},
    jade: 999999,
    item: {},
    ultra: {},
  },
};
const S = { gold: 999999, equip: {}, inv: [] };
const document = {
  getElementById: () => null,
  querySelectorAll: () => [],
  addEventListener: () => {},
  removeEventListener: () => {},
  body: { appendChild: () => {}, classList: { add: () => {}, remove: () => {} } },
  createElement: () => ({ style: {}, classList: { add: () => {}, remove: () => {} }, remove: () => {} }),
};
const ctx = {
  console,
  setTimeout: () => 1,
  clearTimeout: () => {},
  setInterval: () => 1,
  clearInterval: () => {},
  queueMicrotask: fn => fn(),
  requestAnimationFrame: fn => fn(),
  localStorage: { getItem: () => null, setItem: () => {}, removeItem: () => {} },
  document,
  window: {},
  A,
  S,
  yaoNoSave: 0,
};
ctx.window = ctx;
ctx.window.addEventListener = () => {};
ctx.window.removeEventListener = () => {};
ctx.innerWidth = 1280;
ctx.innerHeight = 720;
vm.createContext(ctx);
vm.runInContext(loadSource(), ctx, { filename: 'src-bundle.js' });

// 停止 / 完成收尾测试直接构造快照，不调用会执行游戏入器的异步阶段
const afterImbue = vm.runInContext(`(() => {
  // 当前方案选择一只已消耗的底子
  YP.baseId = 'consumed-base';
  YP.basePinnedId = 'consumed-base';
  YP.mateId = 'old-mate';
  // 毕业运行状态
  YP.grad.on = false;
  YP.grad.paused = false;
  YP.grad.phase = 'imbue';
  YP.grad.baseId = 'consumed-base';
  // 快照：产物已入器且不再在壶里
  ypGradSnapshot = () => ({
    baseAlive: false,
    hostId: 'host-1',
    hostSlot: 'offhand',
    imbued: '测试 · 炼妖古壶',
    imbueWhere: 'bag',
  });
  // 避免真实收藏 / 渲染 / 音效
  ypKeep = () => {};
  ypRender = () => {};
  ypGradRender = () => {};
  // 执行真实收尾
  ypGradFinish('');
  return {
    baseId: YP.baseId,
    pinned: YP.basePinnedId,
    mateId: YP.mateId,
    result: YP.grad.result,
  };
})()`, ctx);
check(afterImbue.baseId === null && afterImbue.pinned === '', '入器完成后清除失效的当前底子');
check(afterImbue.mateId === null, '入器完成后清除旧材料选择');
check(afterImbue.result && afterImbue.result.imbueWhere === 'bag', '毕业结果快照仍保留产物位置');

const afterStopAlive = vm.runInContext(`(() => {
  // 产物仍在壶里：停止后必须保留选择
  YP.baseId = 'alive-base';
  YP.basePinnedId = 'alive-base';
  YP.mateId = 'mate-1';
  YP.grad.baseId = 'alive-base';
  ypSoulById = id => ({ id, keep: false });
  ypGradSnapshot = () => ({ baseAlive: true, imbueWhere: '' });
  ypGradFinish('手动停止');
  return { baseId: YP.baseId, pinned: YP.basePinnedId, mateId: YP.mateId };
})()`, ctx);
check(afterStopAlive.baseId === 'alive-base' && afterStopAlive.pinned === 'alive-base', '停止但底子仍在时保留当前选择');
check(afterStopAlive.mateId === 'mate-1', '停止时保留材料选择，便于继续处理');

const nextRound = vm.runInContext(`(() => {
  // 目标与方案应跨轮保留
  YP.targets = new Set(['dmgPct', 'x:m.jersey']);
  const before = [...YP.targets];
  YP.step = 4;
  let calc = 0;
  ypCalcThenRender = () => { calc++; };
  // 构造真实点击目标，走 ypClick 事件分发
  const el = {
    getAttribute: name => name === 'data-yp' ? 'gradnextbase' : '',
  };
  const event = { target: { closest: () => el }, preventDefault: () => {}, stopPropagation: () => {} };
  ypClick(event);
  const handled = true;
  return {
    handled,
    before,
    after: [...YP.targets],
    step: YP.step,
    on: YP.grad.on,
    paused: YP.grad.paused,
    phase: YP.grad.phase,
    calc,
  };
})()`, ctx);
check(nextRound.handled && nextRound.step === 2, '选择下一只底子回到方案页');
check(nextRound.after.join(',') === nextRound.before.join(','), '下一轮保留目标配置');
check(!nextRound.on && !nextRound.paused && nextRound.phase === '' && nextRound.calc === 1, '下一轮退出毕业运行态并重新计算方案');

const leaveProcess = vm.runInContext(`(() => {
  // 构造毕业运行态与真实暂停函数桩，只验证 go 分支立即调用暂停
  YP.targets = new Set(['dmgPct']);
  YP.step = 3;
  YP.tuoMode = false;
  YP.grad.on = true;
  YP.grad.paused = false;
  let pauseWhy = '';
  ypGradPause = why => { pauseWhy = why; YP.grad.on = false; YP.grad.paused = true; };
  ypRender = () => {};
  ypCalcThenRender = () => {};
  // 点击顶部「2 方案」
  const el = { getAttribute: name => name === 'data-yp' ? 'go' : (name === 'data-v' ? '2' : '') };
  ypClick({ target: { closest: () => el }, preventDefault: () => {}, stopPropagation: () => {} });
  return { pauseWhy, paused: YP.grad.paused, step: YP.step };
})()`, ctx);
check(leaveProcess.paused && leaveProcess.pauseWhy === '离开过程页', '毕业运行中切到方案页立即暂停');
check(leaveProcess.step === 2, '暂停后仍允许查看方案与资源清单');

const resultOwnership = vm.runInContext(`(() => {
  // 构造一份仍属于当前结果页的毕业汇总
  YP.step = 4;
  YP.result = null;
  YP.grad.phase = 'done';
  YP.grad.stop = '';
  YP.grad.result = { baseAlive: false, imbued: '测试装备' };
  // 用唯一标记代替完整汇总模板，只验证结果页归属
  ypGradResultBox = () => 'GRAD_SUMMARY_MARKER';
  // 底部只计算合成可用性，避免依赖真实游戏数据
  ypSynthPlan = () => ({ ok: false, reason: '测试不可用' });
  ypCanContinue = () => false;
  // 当前毕业结果应显示汇总与下一只底子入口
  const currentHtml = ypStepResult(null);
  const currentFoot = ypFoot(null);
  // 模拟进入新一轮普通流程：只解除结果归属，不删除诊断快照
  ypGradInvalidateResult();
  // 失效后不应再混入毕业汇总或毕业专用按钮
  const staleHtml = ypStepResult(null);
  const staleFoot = ypFoot(null);
  return {
    currentSummary: currentHtml.includes('GRAD_SUMMARY_MARKER'),
    currentNext: currentFoot.includes('data-yp="gradnextbase"'),
    staleSummary: staleHtml.includes('GRAD_SUMMARY_MARKER'),
    staleNext: staleFoot.includes('data-yp="gradnextbase"'),
    normalRedo: staleFoot.includes('data-yp="redo"'),
    keptSnapshot: !!YP.grad.result,
  };
})()`, ctx);
check(resultOwnership.currentSummary && resultOwnership.currentNext, '当前毕业结果显示汇总与选择下一只底子');
check(!resultOwnership.staleSummary && !resultOwnership.staleNext && resultOwnership.normalRedo, '旧毕业结果不串入后续普通结果页');
check(resultOwnership.keptSnapshot, '旧毕业快照保留供诊断，不随页面归属一起删除');

const startInvalidates = vm.runInContext(`(() => {
  // 目标变化也必须让旧毕业汇总退出当前结果页
  YP.grad.phase = 'done';
  YP.grad.result = { baseAlive: true };
  YP.mi.on = false;
  ypTargetChanged();
  const targetChanged = YP.grad.phase === '' && !!YP.grad.result;
  // 被实验状态拦截时不应误清旧毕业结果，因为并没有启动新流程
  YP.grad.phase = 'done';
  YP.expBusy = true;
  ypStart();
  const blockedKept = YP.grad.phase === 'done' && !!YP.grad.result;
  YP.expBusy = false;
  return { targetChanged, blockedKept };
})()`, ctx);
check(startInvalidates.targetChanged, '修改目标或底子后旧毕业汇总不再占用结果页');
check(startInvalidates.blockedKept, '普通流程被拦截时保留仍有效的毕业结果');

const cancelPaused = vm.runInContext(`(() => {
  // 模拟缺少宿主时暂停在入器前
  YP.step = 3;
  YP.grad.on = false;
  YP.grad.paused = true;
  YP.grad.phase = 'imbue';
  YP.grad.baseId = 'alive-base';
  YP.grad.tok = 7;
  YP.grad.timer = 99;
  // 更换底子会走真实目标变更入口
  ypTargetChanged();
  const cancelled = !YP.grad.on && !YP.grad.paused && YP.grad.phase === '' && YP.grad.tok === 8;
  // 作废后不能再从“继续毕业”复活旧计划
  ypGradResume();
  return { cancelled, stillOff: !YP.grad.on && !YP.grad.paused, note: YP.note };
})()`, ctx);
check(cancelPaused.cancelled && cancelPaused.stillOff, '暂停中换底会作废旧毕业计划且不能直接续跑');
check(cancelPaused.note.includes('重新点'), '作废后明确提示重新确认并启动');

const blockedResultNav = vm.runInContext(`(() => {
  // 毕业暂停时顶部结果没有对应汇总，应回到过程页
  YP.step = 2;
  YP.grad.on = false;
  YP.grad.paused = true;
  YP.grad.phase = 'imbue';
  ypRender = () => {};
  const el = { getAttribute: name => name === 'data-yp' ? 'go' : (name === 'data-v' ? '4' : '') };
  ypClick({ target: { closest: () => el }, preventDefault: () => {}, stopPropagation: () => {} });
  return { step: YP.step, paused: YP.grad.paused };
})()`, ctx);
check(blockedResultNav.step === 3 && blockedResultNav.paused, '毕业未结束时顶部结果回到过程页，不显示普通结果操作');

const miReport = vm.runInContext(`(() => {
  // 准备一个可展开的最小根节点，隔离真实 DOM
  const root = {
    style: {},
    classList: { add: () => {}, remove: () => {}, toggle: () => {}, contains: () => false },
  };
  document.getElementById = id => id === 'yfp' ? root : null;
  yaoActive = () => true;
  ypStyle = () => {};
  ypRender = () => {};
  ypScroll = () => {};
  ypUltraFloatZ = () => {};
  ypArmClear = () => {};
  // 隔离上一个毕业导航用例的暂停状态，避免影响面板落点断言
  YP.grad.paused = false;
  YP.grad.on = false;
  // 构造一次刚结束、尚未读的凑资源报告
  YP.open = false;
  YP.mi.on = true;
  YP.mi.mini = true;
  YP.mi.timer = 0;
  YP.mi.startAt = Date.now() - 1000;
  YP.mi.runs = 2;
  YP.mi.yinAuto = null;
  YP.mi.riftAuto = null;
  YP.mi.riftBuy = null;
  YP.mi.ultraCount = null;
  YP.mi.ultraContFail = null;
  YP.mi.startedUltra = false;
  ypMiStop('测试失败原因');
  const reportBeforeOpen = YP.mi.report && YP.mi.report.reason;
  // 点“查看结果”：报告必须保留，只标记已读
  ypOpen();
  const keptAfterOpen = YP.mi.report && YP.mi.report.reason === '测试失败原因';
  const seen = YP.mi.reportSeen;
  // 已读后关闭，不应再被旧报告强制拉回方案页
  YP.step = 2;
  ypClose();
  const stepAfterReadClose = YP.step;
  // 新的未读报告仍应在重开时引导到方案页
  YP.open = false;
  YP.mi.reportSeen = false;
  YP.step = 2;
  ypClose();
  const stepAfterUnreadClose = YP.step;
  return { reportBeforeOpen, keptAfterOpen, seen, stepAfterReadClose, stepAfterUnreadClose };
})()`, ctx);
check(miReport.reportBeforeOpen === '测试失败原因' && miReport.keptAfterOpen && miReport.seen, '浮层查看结果后仍保留失败报告并标记已读');
check(miReport.stepAfterReadClose === 0, '已读报告不再强制下次打开回方案页，默认进入第 0 步目标');
check(miReport.stepAfterUnreadClose === 2, '未读结束报告仍引导到方案页查看');

const mutualGuards = vm.runInContext(`(() => {
  // 凑资源运行中，毕业暂停态不能恢复
  YP.mi.on = true;
  YP.grad.paused = true;
  YP.grad.on = false;
  YP.grad.phase = 'imbue';
  ypGradResume();
  const gradBlocked = YP.grad.paused && !YP.grad.on;
  // 同一状态下普通炼妖也不能启动
  YP.running = false;
  YP.expBusy = false;
  ypStart();
  const fuseBlocked = !YP.running;
  // 毕业仅暂停但没有凑资源时，普通炼妖仍不能直接接管旧底子
  YP.mi.on = false;
  ypStart();
  const pausedGradBlocksFuse = !YP.running;
  // 普通流程运行中，凑资源不能新增
  YP.running = true;
  YP.bw = 0;
  YP.open = false;
  ypMiStart();
  const miBlocked = !YP.mi.on;
  YP.running = false;
  return { gradBlocked, fuseBlocked, pausedGradBlocksFuse, miBlocked };
})()`, ctx);
check(mutualGuards.gradBlocked && mutualGuards.fuseBlocked && mutualGuards.pausedGradBlocksFuse && mutualGuards.miBlocked, '凑资源、毕业与普通炼妖的并发入口互相拦截');

// 五步拆分：go 上限 4，且无目标时不能跳入过程 / 结果页
const fiveSteps = vm.runInContext(`(() => {
  // 停止批量合成，避免干扰步骤落点
  ypQualityStop = () => {};
  // 目标为空：切到第 3 步（过程）应被拦回第 0 步目标
  YP.targets = new Set();
  YP.grad.on = false;
  YP.grad.paused = false;
  const el = { getAttribute: name => name === 'data-yp' ? 'go' : (name === 'data-v' ? '3' : '') };
  ypClick({ target: { closest: () => el }, preventDefault: () => {}, stopPropagation: () => {} });
  const noTargetBlocked = YP.step === 0;
  // 有目标：可直接切到第 4 步结果页，验证 go 上限已扩到 4
  YP.targets = new Set(['dmgPct']);
  const el4 = { getAttribute: name => name === 'data-yp' ? 'go' : (name === 'data-v' ? '4' : '') };
  ypClick({ target: { closest: () => el4 }, preventDefault: () => {}, stopPropagation: () => {} });
  const goFourOk = YP.step === 4;
  return { noTargetBlocked, goFourOk };
})()`, ctx);
check(fiveSteps.noTargetBlocked, '无目标时切到过程页被拦回第 0 步目标');
check(fiveSteps.goFourOk, '步骤切换 go 上限已扩到第 4 步结果页');

if (failures) {
  console.error(`用户流程回归失败：${failures} 项`);
  process.exitCode = 1;
} else {
  console.log('通过：毕业完成、停止保留与下一轮衔接状态一致');
}
