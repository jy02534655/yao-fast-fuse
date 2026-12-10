// 底子入口回归：方案页必须存在底子下拉与两个选择入口，目标页的换底指引必须指向方案页
const fs = require('fs');
const path = require('path');
const vm = require('vm');

// 仓库根目录
const ROOT = path.resolve(__dirname, '..');
// 共用源码加载器（包含 ui.css 注入）
const { loadSource } = require('./load-source');
// 拼接后的源码文本
const src = loadSource();
// 沙箱：没有 document，ypInit 会直接早退
const ctx = { console, setTimeout, clearTimeout, setInterval: () => 1, clearInterval: () => {},
  localStorage: { getItem: () => null, setItem: () => {} }, A: { yao: {} }, S: {}, yaoNoSave: 0 };
// 建上下文
vm.createContext(ctx);
// 执行源码
vm.runInContext(src, ctx);
// 覆盖用例需要的依赖，避免扫描真实壶
vm.runInContext(`
  YP.step = 0;
  YP.baseId = 'fav1';
  YP.targets = new Set(['k1']);
  ypResumeBest = () => null;
  yaoFind = id => ({ id, keep: id === 'fav1', sk: [] });
  ypCfg = () => ({ lastRun: null });
  yaoName = () => '鬼火';
  ypHit = () => true;
  ypKn = () => 'k1';
  ypBaseFits = () => true;
  // 收藏列表返回一只测试底子，用于验证逐只选择按钮
  ypFavBases = () => [{ id: 'fav1', keep: true, sp: 'ghost', sk: [] }];
  // 杂词条统计在本用例中固定为 0
  ypBaseJunk = () => ({ ling: 0, mi: 0 });
  // 默认评级可毕业；阻断用例中可替换此函数
  ypBaseGradRating = () => ({ ok: true, hit: 1, reason: '' });
`, ctx);

// 断言：打印并累计失败
function check(ok, msg) {
  // 输出结果
  console.log(`${ok ? 'OK' : 'FAIL'} ${msg}`);
  // 失败时标记退出码
  if (!ok) process.exitCode = 1;
}

// 目标页：换底指引必须指向方案页
const s1 = vm.runInContext('ypResumeBar()', ctx);
check(s1.includes('2 方案'), '目标页换底指引指向「2 方案」');
check(!s1.includes('下方「底子」'), '目标页不再说「下方」底子下拉');

// 方案页：指引仍指向下方
vm.runInContext('YP.step = 2', ctx);
const s2 = vm.runInContext('ypResumeBar()', ctx);
check(s2.includes('下方「底子」'), '方案页仍提示下方底子下拉');

// 当前收藏若有残留灵技 / 容量冲突，不能再显示“继续这只”作为可达推荐
const blockedFav = vm.runInContext(`(() => {
  // 当前仍是收藏底子
  YP.step = 2;
  // 模拟完整毕业评级失败
  ypBaseGradRating = () => ({ ok: false, hit: 8, reason: '有未选灵技：主属性、金币寻获、体能' });
  // 渲染提示条
  return ypResumeBar();
})()`, ctx);
check(blockedFav.includes('不可直接毕业') && !blockedFav.includes('继续这只'), '不可毕业收藏只显示阻断原因，不显示继续推荐');

// 恢复可毕业评级
vm.runInContext("ypBaseGradRating = () => ({ ok: true, hit: 1, reason: '' })", ctx);

// 方案页渲染函数：必须带底子下拉和两个选择入口
const plan = vm.runInContext('ypStepPlan.toString()', ctx);
check(plan.includes('data-yp="base"'), '方案页有底子下拉 data-yp="base"');
check(plan.includes('data-yp="favpick"'), '方案页有「从收藏中选择」按钮');
check(plan.includes('data-yp="basepick"'), '方案页有「换底子」按钮');

// 收藏按钮必须打开明确的候选弹窗，不能直接选第一只或强制滚动
const favEvent = vm.runInContext(`(() => {
  // 记录重画次数
  let renders = 0;
  // 记录滚动调用
  let scrolls = 0;
  // 模拟面板已打开
  YP.open = true;
  // 保存真实渲染函数，供后续滚动用例恢复
  globalThis.__realYpRender = ypRender;
  // 重画只计数
  ypRender = () => { renders++; };
  // 滚动只计数
  ypScrollFix = () => { scrolls++; };
  // 触发收藏按钮事件分支所需的最小元素
  const el = { getAttribute: n => n === 'data-yp' ? 'favpick' : '' };
  // 调用真实点击入口；事件对象只需 target.closest
  ypClick({ target: { closest: () => el } });
  // 返回状态
  return { open: YP.favOpen, renders, scrolls };
})()`, ctx);
check(favEvent.open === true, '点击收藏按钮只展开候选列表');
check(favEvent.renders === 1 && favEvent.scrolls === 0, '展开收藏列表不强制滚动页面');
check(vm.runInContext('ypFavPickerHtml().includes(\'data-yp="favpickone"\')', ctx), '收藏弹窗逐只提供可选按钮');

// 点击具体收藏行：记录手动置顶 id
const pickOne = vm.runInContext(`(() => {
  // 构造 favpickone 点击
  const el = { getAttribute: n => n === 'data-yp' ? 'favpickone' : (n === 'data-v' ? 'fav1' : '') };
  // 触发真实事件分支
  ypClick({ target: { closest: () => el } });
  // 返回置顶状态
  return { id: YP.baseId, pinned: YP.basePinnedId, open: YP.favOpen };
})()`, ctx);
check(pickOne.id === 'fav1' && pickOne.pinned === 'fav1' && !pickOne.open, '点击具体收藏后选中并置顶该底子，同时关闭弹窗');

// 手动指定的普通底子即使容量不足，也不能被 ypBase 悄悄替换
const manualBase = vm.runInContext(`(() => {
  // 明确选择并置顶一只未收藏、容量不足的普通底子
  YP.baseId = 'normal1';
  YP.basePinnedId = 'normal1';
  // 容量检查故意返回 false，模拟“放不下全部目标”
  ypBaseFits = () => false;
  // 若旧逻辑忽略手动选择，会走到自动推荐；这里放一只不同的候选
  ypBases = () => [{ id: 'auto', keep: true, sk: [] }];
  // 读取当前底子
  return ypBase().id;
})()`, ctx);
check(manualBase === 'normal1', '手动置顶的普通底子不会因容量不足被自动替换');

// 没有显式选底也没有正在执行对象时，ypBase 返回 null（新逻辑：先目标后底子，不自动选收藏）
const noAutoBase = vm.runInContext(`(() => {
  // 清掉显式选择和置顶
  YP.baseId = '';
  YP.basePinnedId = '';
  // 没有正在执行的炼妖 / 毕业产物
  YP.result = null;
  // 即使壶里有收藏也不自动选
  const fav = ypFavBases();
  yaoFind = () => null;
  // 读取当前底子
  return ypBase();
})()`, ctx);
check(noAutoBase === null, '没有显式选择时不自动选收藏');

// 手动选底后即使容量不足也不偷偷换掉（手动优先）
const manualKept = vm.runInContext(`(() => {
  YP.baseId = 'fav1';
  YP.basePinnedId = 'fav1';
  yaoFind = id => id === 'fav1' ? { id: 'fav1', keep: true, sk: [] } : null;
  // 即使容量检查返回 false 也不能自动替换
  ypBaseFits = () => false;
  return ypBase() ? ypBase().id : null;
})()`, ctx);
check(manualKept === 'fav1', '手动置顶的底子不因容量不足被自动替换');

// 最小 DOM：只保留 .body 节点，验证滚动记忆跨过 busy 占位页
const scrollResult = vm.runInContext(`(() => {
  // 记录每次重绘后的正文容器
  const bodies = [];
  // 当前旧正文：初始位于 640
  let body = { scrollTop: 640, scrollHeight: 5000, clientHeight: 700 };
  // 根节点查询始终返回当前正文
  const root = {
    classList: { remove() {}, add() {} },
    querySelector(sel) { return sel === '.body' ? body : null; },
  };
  // innerHTML 赋值时才替换正文，模拟真实整页重绘时序
  Object.defineProperty(root, 'innerHTML', {
    get() { return ''; },
    set() {
      // 新节点初始 scrollTop 为 0
      body = { scrollTop: 0, scrollHeight: 5000, clientHeight: 700 };
      bodies.push(body);
    },
  });
  document = {
    getElementById: id => id === 'yfp' ? root : null,
    contains: () => true,
  };
  // 恢复收藏事件测试前的真实渲染函数
  ypRender = globalThis.__realYpRender;
  // 避免其它渲染依赖
  ypPotTouch = () => {};
  ypArmClear = () => {};
  ypPlanData = () => null;
  ypResumeBar = () => '';
  ypSelfLine = () => '';
  ypSelfList = () => '';
  ypStepTarget = () => '';
  ypStepPlan = () => '';
  ypStepRun = () => '';
  ypStepResult = () => '';
  ypTuoPage = () => '';
  ypFoot = () => '';
  ypPickerHtml = () => '';
  ypFavPickerHtml = () => '';
  ypProgress = () => {};
  YP.mini = false; YP.running = false; YP.confirm = null; YP.mi.on = false;
  YP.tuoMode = false; YP.step = 2; YP.calcBusy = false; YP.open = true;
  // 首次进入方案页：按切页规则从顶部开始，并初始化页面记忆
  ypRender();
  // 模拟玩家已滚到 640，再发生一次普通重绘
  body.scrollTop = 640;
  ypRender();
  // 进入 busy：旧正文位置仍为 640，新占位页生成后被设回记忆位置
  YP.calcBusy = true;
  ypRender();
  // 模拟短占位页被浏览器夹回 0；下一帧不能把它当成用户主动回顶
  body.scrollTop = 0;
  ypRender();
  // 结果页恢复，读取应恢复到 640
  YP.calcBusy = false;
  body.scrollTop = 0;
  ypRender();
  const restored = body.scrollTop;
  // 切到第 4 步（结果页）：应显式回到顶部
  YP.step = 4;
  ypRender();
  const stepTop = body.scrollTop;
  // 返回结果
  return { restored, stepTop };
})()`, ctx);
check(scrollResult.restored === 640, `重算占位页不会把滚动位置清零（实际 ${scrollResult.restored}）`);
check(scrollResult.stepTop === 0, '切换步骤后正文回到顶部');

// 凑资源运行中关闭面板：不得停止任务，应保留浮层并重开在方案页
const miClose = vm.runInContext(`(() => {
  // 模拟根节点 classList 与显示状态
  const classes = new Set(['on']);
  const root = {
    classList: {
      add: name => classes.add(name),
      remove: name => classes.delete(name),
      toggle: (name, force) => { if (force) classes.add(name); else classes.delete(name); },
      contains: name => classes.has(name),
    },
  };
  document.getElementById = id => id === 'yfp' ? root : null;
  // 凑资源运行态
  YP.mi.on = true;
  YP.mi.mini = false;
  YP.mi.busyClose = false;
  YP.mi.report = null;
  // 若错误停止，记录调用
  let stops = 0;
  ypMiStop = () => { stops++; };
  // 屏蔽关闭时的资源清理与重绘
  ypTipHide = () => {};
  ypRender = () => {};
  ypArmClear = () => {};
  ypRenderSoonClear = () => {};
  ypUltraFloatZ = () => {};
  // 执行真实关闭函数
  ypClose();
  // 返回状态
  return {
    stops,
    on: YP.mi.on,
    mini: YP.mi.mini,
    open: YP.open,
    step: YP.step,
    rootOn: classes.has('on'),
    rootMini: classes.has('mini'),
  };
})()`, ctx);
check(miClose.stops === 0 && miClose.on && miClose.mini, '关闭面板不停止凑资源并保留浮层状态');
check(!miClose.open && miClose.step === 2 && miClose.rootOn && miClose.rootMini, '关闭后浮层仍显示，重开定位方案页');

// 汇总
if (process.exitCode) console.log('失败：底子入口或指引不符合预期');
else console.log('通过：底子入口存在，目标页指引指向方案页');
