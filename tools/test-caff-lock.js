'use strict';

// 腐化词条锁回归：全部使用内存装备与函数包装，不读取或修改真实游戏存档
const vm = require('vm');
const { loadSource } = require('./load-source');

// 失败计数
let failures = 0;
// 输出并记录断言
function check(ok, text) {
  // 打印每项结果
  console.log(`${ok ? 'OK' : 'FAIL'} ${text}`);
  // 失败时累计
  if (!ok) failures++;
}

// 测试用词条表，避免依赖游戏实际词条名称与翻译
const CAFF = {
  scorch: { n: '灼烧', d: '测试灼烧' },
  rust: { n: '锈蚀', d: '测试锈蚀' },
  shard: { n: '碎片', d: '测试碎片' },
  hole: { n: '多孔', d: '测试多孔' },
};

// 延迟回调立即执行，便于测试读档恢复
const timers = [];
// 读档事件回调
const loadHooks = [];
// 保存前事件回调
const saveHooks = [];
// 界面区块渲染器
let sectionRender = null;
// 保存调用次数
let saveCount = 0;

// 构造测试上下文；document 使用最小空实现，主面板初始化会提前返回
const ctx = {
  console,
  ABYSS_CAFF: CAFF,
  setTimeout: fn => { timers.push(fn); return timers.length; },
  clearTimeout: () => {},
  setInterval: () => 1,
  clearInterval: () => {},
  // 主面板在没有 window 时直接退出，这里只需要全局函数可测试
  S: { cls: 'test', equip: { weapon: null }, inv: [], stash: [] },
  A: { shared: { tabs: [[], [], [], []] }, myth: { vault: [] } },
  save: () => { saveCount++; },
  refreshStats: () => {},
  markAll: () => {},
  IAP: {
    on: (name, fn) => {
      // 收集读档与保存前回调
      if (name === 'afterLoad') loadHooks.push(fn);
      if (name === 'beforeSave') saveHooks.push(fn);
      return () => {};
    },
    ui: { addSection: (page, fn) => { if (page === 'etch') ctx.__sectionRender = fn; return {}; }, refresh: () => {} },
  },
};
// 创建隔离上下文
vm.createContext(ctx);
// 执行完整源码，确保新增分片与其他模块没有顶层引用错误
vm.runInContext(loadSource(), ctx, { filename: 'src-bundle.js' });

// 在上下文里安装原版与护肝替换包装，并构造可重复场景
vm.runInContext(`
  // 记录最近一次测试掷出的词条
  globalThis.__roll = ['shard', 'rust'];
  // 模拟原版：写入本次结果并返回 res.caff
  globalThis.abyssCorrupt = function (it) {
    const rolled = __roll.slice();
    it.abyss.cor = 1;
    it.abyss.caff = rolled.slice();
    return { out: 'twin', caff: rolled };
  };
  // 保存原版引用，模拟真实模组的闭包调用，避免通过全局名回调到最外层
  const origForHg = globalThis.abyssCorrupt;
  // 模拟护肝合集的替换模式：用本次掷出的两条直接替换，并同步 caffx
  const hg = function (it) {
    const res = origForHg.apply(this, arguments);
    const rolled = res && res.caff ? res.caff : [];
    if (rolled.length) it.abyss.caff = rolled.slice(0, 2);
    it.caffx = it.abyss.caff.slice();
    return res;
  };
  hg.__hgCaff = 1;
  globalThis.abyssCorrupt = hg;
  // 创建一把测试武器
  globalThis.makeItem = function (id, caff, extra) {
    return Object.assign({
      id,
      t: 'weapon',
      aff: [],
      sock: [null, null],
      sockBase: 2,
      holeSock: 0,
      abyss: { lv: 5, n: 5, cor: 1, caff: caff.slice() },
      caffx: caff.slice(),
    }, extra || {});
  };
  // 清空物品池
  globalThis.resetItems = function () {
    S.equip = { weapon: null };
    S.inv = [];
    S.stash = [];
    A.shared.tabs = [[], [], [], []];
    A.myth.vault = [];
  };
  // 注册本模组包装
  ypCaffEnsureWrapped();
  // 单独初始化蚀刻页插槽与读档监听，不触发完整主面板启动
  ypCaffInit();
`, ctx);

// 场景一：只锁 scorch，护肝掷出 shard/rust 后必须保留 scorch，并让另一条使用本次结果
let result = vm.runInContext(`(() => {
  resetItems();
  const it = makeItem('w1', ['scorch', 'rust']);
  S.equip.weapon = it;
  const toggle = ypCaffToggle(it, 'scorch', true);
  __roll = ['shard', 'rust'];
  const res = abyssCorrupt(it, []);
  return {
    ok: toggle.ok,
    caff: it.abyss.caff,
    caffx: it.caffx,
    returned: res.caff,
    mods: JSON.parse(JSON.stringify(it.mods)),
  };
})()`, ctx);
check(result.ok, '锁定操作成功');
check(JSON.stringify(result.caff) === JSON.stringify(['scorch', 'shard']), '替换模式保留锁定项，另一条采用新词：' + result.caff.join(','));
check(JSON.stringify(result.caffx) === JSON.stringify(result.caff), 'caffx 与最终词条同步');
check(JSON.stringify(result.returned) === JSON.stringify(['shard', 'rust']), '返回值仍是本次实际掷出的词条');
check(result.mods.yao_fast_fuse.lock[0] === 'scorch', '锁配置写入 it.mods.yao_fast_fuse');

// 场景二：双锁后两个位置都不能被新结果顶掉
result = vm.runInContext(`(() => {
  resetItems();
  const it = makeItem('w2', ['scorch', 'rust']);
  S.inv.push(it);
  ypCaffToggle(it, 'scorch', true);
  ypCaffToggle(it, 'rust', true);
  __roll = ['shard', 'hole'];
  abyssCorrupt(it, []);
  return { caff: it.abyss.caff, locks: ypCaffLocks(it) };
})()`, ctx);
check(JSON.stringify(result.caff) === JSON.stringify(['scorch', 'rust']), '双锁时两条都不变：' + result.caff.join(','));
check(result.locks.length === 2, '最多保存两条锁');

// 场景三：本次没有掷出词条时，不应把另一条莫名清空
result = vm.runInContext(`(() => {
  resetItems();
  const it = makeItem('w3', ['scorch', 'rust']);
  S.stash.push(it);
  ypCaffToggle(it, 'scorch', true);
  __roll = [];
  abyssCorrupt(it, []);
  return it.abyss.caff;
})()`, ctx);
check(JSON.stringify(result) === JSON.stringify(['scorch', 'rust']), '零词条结果保留锁定项与旧另一条');

// 场景四：解锁后恢复原模组行为，并清理空命名空间
result = vm.runInContext(`(() => {
  resetItems();
  const it = makeItem('w4', ['scorch', 'rust'], { mods: { other_mod: { x: 1 } } });
  S.inv.push(it);
  ypCaffToggle(it, 'scorch', true);
  const off = ypCaffToggle(it, 'scorch', false);
  __roll = ['shard', 'rust'];
  abyssCorrupt(it, []);
  return { ok: off.ok, caff: it.abyss.caff, mods: it.mods };
})()`, ctx);
check(result.ok && JSON.stringify(result.caff) === JSON.stringify(['shard', 'rust']), '解锁后不再干预原腐化结果');
check(!Object.prototype.hasOwnProperty.call(result.mods, 'yao_fast_fuse'), '解锁删除本模组数据');
check(result.mods.other_mod.x === 1, '解锁保留其他模组数据');

// 场景五：传入 IAP 快照时必须解析到真实物品，不能写 raw 副本
result = vm.runInContext(`(() => {
  resetItems();
  const it = makeItem('w5', ['scorch', 'rust']);
  S.equip.weapon = it;
  const snapshot = { id: 'w5', raw: JSON.parse(JSON.stringify(it)) };
  const toggle = ypCaffToggle(snapshot, 'scorch', true);
  return { ok: toggle.ok, realLocked: ypCaffLocks(it), rawLocked: ypCaffLocks(snapshot.raw) };
})()`, ctx);
check(result.ok && result.realLocked.length === 1, '快照操作写入真实装备');
check(result.rawLocked.length === 0, '没有把锁误写进只读 raw 副本');

// 场景六：账号共享仓库中的物品也能按 ID 找到并保存
result = vm.runInContext(`(() => {
  resetItems();
  const it = makeItem('w6', ['shard', 'scorch']);
  A.shared.tabs[2].push(it);
  const toggle = ypCaffToggle({ id: 'w6' }, 'shard', true);
  return { ok: toggle.ok, locked: ypCaffLocks(it) };
})()`, ctx);
check(result.ok && result.locked[0] === 'shard', '共享仓库物品按 ID 正确解析');

// 场景七：JSON 存档往返后锁仍在；缺失词条可在延迟读档回调后恢复
result = vm.runInContext(`(() => {
  resetItems();
  const it = makeItem('w7', ['scorch', 'rust']);
  S.inv.push(it);
  ypCaffToggle(it, 'scorch', true);
  const copy = JSON.parse(JSON.stringify(it));
  S.inv[0] = copy;
  copy.abyss.caff = ['shard', 'rust'];
  copy.caffx = ['shard', 'rust'];
  const before = ypCaffLocks(copy);
  const changed = ypCaffRestoreAll();
  return { before, changed, caff: copy.abyss.caff, caffx: copy.caffx };
})()`, ctx);
check(result.before[0] === 'scorch', 'JSON 往返后锁配置仍可读取');
check(result.changed === 1 && result.caff[0] === 'scorch', '读档恢复缺失的锁定词条');
check(JSON.stringify(result.caffx) === JSON.stringify(result.caff), '恢复后同步 caffx，防止旧备份再次覆盖');

// 场景七之二：当前 caff 没丢锁，但 caffx 是旧值时，保存前也必须修正备份
result = vm.runInContext(`(() => {
  resetItems();
  const it = makeItem('w7b', ['scorch', 'shard']);
  S.inv.push(it);
  ypCaffToggle(it, 'scorch', true);
  it.caffx = ['shard', 'rust'];
  const changed = ypCaffRestoreAll(false);
  return { changed, caff: it.abyss.caff, caffx: it.caffx };
})()`, ctx);
check(result.changed === 1 && JSON.stringify(result.caff) === JSON.stringify(['scorch', 'shard']), '词条齐全时不重排当前结果');
check(JSON.stringify(result.caffx) === JSON.stringify(result.caff), '保存前修复不一致的旧 caffx 备份');

// 场景八：多孔被顶掉时补孔；未掷出的孔被追加时回收尾部空孔且保留宝石
result = vm.runInContext(`(() => {
  resetItems();
  const it = makeItem('w8', ['hole', 'scorch'], { sock: [null, null, null], holeSock: 1 });
  S.equip.weapon = it;
  ypCaffToggle(it, 'hole', true);
  __roll = ['shard', 'rust'];
  abyssCorrupt(it, []);
  const keptHole = { caff: it.abyss.caff, len: it.sock.length, holeSock: it.holeSock };
  ypCaffToggle(it, 'hole', false);
  it.abyss.caff = ['scorch', 'rust'];
  it.sock = [{ g: 'gem', q: 1 }, null, null, null];
  it.holeSock = 1;
  const noHole = ypCaffMerge(['hole', 'scorch'], ['hole'], ['shard', 'rust'], ['scorch']);
  ypCaffSyncSockets(it, noHole, 2);
  const afterNoHole = { caff: noHole.slice(), len: it.sock.length, firstGem: it.sock[0] };
  it.sock = [{ g: 'gem', q: 1 }, null, null];
  ypCaffSyncSockets(it, ['hole', 'scorch'], 2);
  return { keptHole, noHole: afterNoHole.caff, len: afterNoHole.len, firstGem: afterNoHole.firstGem, gemLen: it.sock.length };
})()`, ctx);
check(result.keptHole.caff.includes('hole') && result.keptHole.len === 3, '锁定多孔时恢复对应空孔');
check(!result.noHole.includes('hole') && result.len === 2, '多孔未保留时回收多余尾部空孔');
check(result.firstGem && result.firstGem.g === 'gem', '孔位同步不删除已有宝石');

// 场景八之二：没有 sockBase / holeSock 时，按旧多孔词条推算基础孔，不重复追加
result = vm.runInContext(`(() => {
  resetItems();
  const it = makeItem('w8b', ['hole', 'scorch'], { sock: [null, null, null] });
  delete it.sockBase;
  delete it.holeSock;
  S.equip.weapon = it;
  ypCaffToggle(it, 'hole', true);
  __roll = ['shard', 'rust'];
  abyssCorrupt(it, []);
  return { len: it.sock.length, holeSock: it.holeSock, base: it.sockBase };
})()`, ctx);
check(result.len === 3 && result.holeSock === 1, '缺少孔位元数据时不把旧额外孔重复计入基础孔');

// 场景八之三：其他模组的未知格式安全词条不能被本模组清除
result = vm.runInContext(`(() => {
  resetItems();
  const it = makeItem('w8c', ['scorch', 'modded_extra'], { abyss: { lv: 5, n: 5, cor: 1, caff: ['scorch', 'modded_extra'] } });
  S.inv.push(it);
  ypCaffToggle(it, 'scorch', true);
  const lockedUnknown = ypCaffToggle(it, 'modded_extra', true);
  it.abyss.caff = ['scorch'];
  it.caffx = ['scorch'];
  ypCaffRestoreAll(false);
  return { ok: lockedUnknown.ok, caff: it.abyss.caff };
})()`, ctx);
check(result.ok && result.caff.includes('modded_extra') && result.caff.includes('scorch'), '其他模组的当前词条也能锁定并恢复：' + result.caff.join(','));

// 场景九：两个锁位已满时拒绝第三条，非法词条不能写入
result = vm.runInContext(`(() => {
  resetItems();
  const it = makeItem('w9', ['scorch', 'rust', 'shard']);
  S.inv.push(it);
  ypCaffToggle(it, 'scorch', true);
  ypCaffToggle(it, 'rust', true);
  const third = ypCaffToggle(it, 'shard', true);
  const bad = ypCaffToggle(it, 'unknown_key', true);
  return { third: third.ok, thirdMsg: third.msg, bad: bad.ok, count: ypCaffLocks(it).length };
})()`, ctx);
check(!result.third && /最多锁定两条/.test(result.thirdMsg), '超过两个锁位时拒绝');
check(!result.bad && result.count === 2, '非法词条不能写入锁定配置');

// 场景十：重复初始化不重复包装，无锁物品完全不改变护肝结果
result = vm.runInContext(`(() => {
  resetItems();
  const it = makeItem('w10', ['scorch', 'rust']);
  S.inv.push(it);
  const beforeFn = abyssCorrupt;
  ypCaffEnsureWrapped();
  const same = abyssCorrupt === beforeFn;
  __roll = ['shard'];
  abyssCorrupt(it, []);
  return { same, caff: it.abyss.caff };
})()`, ctx);
check(result.same, '重复确认不会叠加多层本模组包装');
check(JSON.stringify(result.caff) === JSON.stringify(['shard']), '无锁时保持原模组单次掷出结果');

// 场景十一：浮动面板模板能渲染锁定行和洗练目标，且只显示词条名不显示详情
result = vm.runInContext(`(() => {
  resetItems();
  const it = makeItem('w11', ['scorch', 'rust']);
  S.equip.weapon = it;
  // 模拟游戏蚀刻页当前选中装备
  globalThis.smithItem = () => S.equip.weapon;
  ypCaffToggle(it, 'scorch', true);
  const html = ypCaffPanelHtml('');
  return { html, hasButton: html.includes('data-caff-pick="scorch"'), hasLock: html.includes('data-caff-lock="scorch"'), hasTitle: html.includes('腐化词条'), hasDesc: html.includes('测试灼烧') };
})()`, ctx);
check(result.hasTitle && result.hasButton && result.hasLock, '浮动面板显示洗练标题、词条选择按钮和当前词条锁定按钮');
check(!result.hasDesc, '浮动面板不显示词条详情');

// 汇总结果
if (failures) {
  // 输出失败数量并以非零码退出
  console.error(`腐化词条锁测试失败：${failures} 项`);
  process.exit(1);
}
// 全部通过
console.log('腐化词条锁测试全部通过');
