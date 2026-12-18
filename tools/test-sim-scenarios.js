'use strict';

// 模拟数据拟真测试：覆盖官方 MOD 接口、洗练异常路径、锁位冲突与重复包装等边界场景
// 全部使用内存装备与函数包装，不读取或修改真实游戏存档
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

// 测试用词条表
const CAFF = {
  scorch: { n: '焦灼', d: '' },
  rust: { n: '锈蚀', d: '' },
  shard: { n: '碎裂', d: '' },
  hole: { n: '多孔', d: '' },
};

// 构造测试上下文；document 使用最小空实现，主面板初始化会提前返回
const ctx = {
  console,
  setTimeout: () => 1,
  clearTimeout: () => {},
  setInterval: () => 1,
  clearInterval: () => {},
  S: { cls: 'test', equip: { weapon: null }, inv: [], stash: [] },
  A: { shared: { tabs: [[], [], [], []] }, myth: { vault: [] } },
  save: () => {},
  refreshStats: () => {},
  markAll: () => {},
  IAP: { on: () => () => {}, ui: { addSection: () => ({}), refresh: () => {} } },
  // 词条表需要在上下文里可见，供脚本内的 globalThis.ABYSS_CAFF 赋值
  CAFF_DATA: CAFF,
};
// 创建隔离上下文
vm.createContext(ctx);
// 执行完整源码，确保与其他模块没有顶层引用错误
vm.runInContext(loadSource(), ctx, { filename: 'src-bundle.js' });

// 安装模拟游戏环境与通用工具
vm.runInContext(`
  // 模拟原版 abyssCorrupt：按 __roll 写入结果
  globalThis.__roll = [];
  globalThis.abyssCorrupt = function (it) {
    const rolled = __roll.slice();
    it.abyss.cor = 1;
    it.abyss.caff = rolled.slice();
    return { out: 'twin', caff: rolled };
  };
  // 模拟 abyssCanon
  globalThis.abyssCanon = function (a) {
    const src = a || { lv: 0, n: 0 };
    const out = { lv: Number(src.lv) || 0, n: Number(src.n) || 0, cor: Number(src.cor) || 0 };
    if (Array.isArray(src.caff)) out.caff = src.caff.slice(0, 2);
    return out;
  };
  // 模拟 abyssEtchable：装备类物品才可蚀刻
  globalThis.abyssEtchable = function (it) {
    return !!it && (it.t === 'weapon' || it.t === 'armor' || it.t === 'ring' || it.t === 'amulet');
  };
  // 模拟词条表与洗练权重表
  globalThis.ABYSS_CAFF = CAFF_DATA;
  globalThis.ABYSS_ETCH = { fail: [['taint', 100]] };
  // 记录官方物品接口的调用情况
  globalThis.__modCalls = { get: 0, set: 0, setThrow: null };
  // 模拟官方物品数据接口；数据存到独立字典，验证不走 it.mods
  globalThis.__modStore = new Map();
  globalThis.MOD = {
    item: {
      get(it) {
        __modCalls.get++;
        // 接口抛错模拟物品不在容器
        if (__modCalls.setThrow === 'get') throw new Error('item not in container');
        return __modStore.get(it) || null;
      },
      set(it, data) {
        __modCalls.set++;
        // 抛错模拟容量或权限问题
        if (__modCalls.setThrow === 'set') throw new Error('storage full');
        if (data === null || data === undefined) __modStore.delete(it);
        else __modStore.set(it, data);
      },
    },
  };
  // 构造测试装备
  globalThis.makeItem = function (id, caff, extra) {
    return Object.assign({
      id,
      t: 'weapon',
      aff: [],
      sock: [null, null],
      sockBase: 2,
      holeSock: 0,
      abyss: { lv: 5, n: 5, cor: 1, caff: caff.slice() },
    }, extra || {});
  };
  // 清空全部物品池与官方存储
  globalThis.resetAll = function () {
    S.equip = { weapon: null };
    S.inv = [];
    S.stash = [];
    A.shared.tabs = [[], [], [], []];
    A.myth.vault = [];
    __modStore = new Map();
    __modCalls = { get: 0, set: 0, setThrow: null };
  };
  // 注册本模组包装
  ypCaffEnsureWrapped();
`, ctx);

// 场景 A：官方 MOD.item.set 抛错时，锁定必须返回失败而不是假装成功
let r = vm.runInContext(`(() => {
  resetAll();
  const it = makeItem('a1', ['scorch', 'rust']);
  S.equip.weapon = it;
  __modCalls.setThrow = 'set';
  const res = ypCaffToggle(it, 'scorch', true);
  __modCalls.setThrow = null;
  return { ok: res.ok, msg: res.msg, locked: ypCaffLocks(it) };
})()`, ctx);
check(!r.ok && /storage full/.test(r.msg) && r.locked.length === 0, 'A. 官方接口写锁失败时返回具体错误且不落地锁配置');

// 场景 B：官方接口可用时，锁写入官方存储且 it.mods 不被使用
r = vm.runInContext(`(() => {
  resetAll();
  const it = makeItem('b1', ['scorch', 'rust']);
  S.inv.push(it);
  const res = ypCaffToggle(it, 'scorch', true);
  return {
    ok: res.ok,
    stored: __modStore.get(it),
    mods: it.mods,
    readBack: ypCaffLocks(it),
  };
})()`, ctx);
check(r.ok && r.stored && r.stored.v === 1 && r.stored.lock[0] === 'scorch', 'B. 锁配置按 {v,lock} 结构写入官方物品接口');
check(r.readBack[0] === 'scorch' && !r.mods, 'B. 读锁走官方接口且不污染 it.mods');

// 场景 B2：官方接口的 set(null) 清除锁配置
r = vm.runInContext(`(() => {
  resetAll();
  const it = makeItem('b2', ['scorch', 'rust']);
  S.inv.push(it);
  ypCaffToggle(it, 'scorch', true);
  const had = __modStore.has(it);
  const off = ypCaffToggle(it, 'scorch', false);
  return { had, ok: off.ok, still: __modStore.has(it), locks: ypCaffLocks(it) };
})()`, ctx);
check(r.had && r.ok && !r.still && r.locks.length === 0, 'B2. 解锁通过官方接口清除数据');

// 场景 C：官方 MOD.item.get 抛错时回退读 it.mods（兼容直接传入内部对象）
r = vm.runInContext(`(() => {
  resetAll();
  const it = makeItem('c1', ['scorch', 'rust']);
  S.inv.push(it);
  // 先写入 mods 区域
  it.mods = { yao_fast_fuse: { v: 1, lock: ['rust'] } };
  __modCalls.setThrow = 'get';
  const locks = ypCaffLocks(it);
  __modCalls.setThrow = null;
  return { locks };
})()`, ctx);
check(r.locks[0] === 'rust', 'C. 官方读取抛错时回退到 it.mods 命名空间');

// 场景 D：锁位被无关词条占满时，洗练启动即被拒绝，不会空耗材料
r = vm.runInContext(`(() => {
  resetAll();
  const it = makeItem('d1', ['shard', 'rust']);
  S.equip.weapon = it;
  globalThis.smithItem = () => S.equip.weapon;
  // 预先占满两个锁位（不含目标 scorch）
  ypCaffWrite(it, ['shard', 'rust']);
  // 目标是 scorch
  YP_CAFF_PICK = ['scorch'];
  __roll = ['scorch', 'rust'];
  // 通过启动入口尝试，让启动前置检查生效
  ypCaffWashStart();
  return { on: YP_CAFF_WASH.on, n: YP_CAFF_WASH.n, msg: YP_CAFF_WASH.msg, caff: it.abyss.caff, locks: ypCaffLocks(it) };
})()`, ctx);
check(!r.on && r.n === 0 && /锁位已满/.test(r.msg), 'D. 锁位已满且目标未锁时启动即拒绝，不空耗材料');
check(r.locks.join(',') === 'shard,rust', 'D. 无关锁位不被洗练误改');

// 场景 D2：目标已锁 + 另一条目标未锁时，单目标命中即停；第二条目标命中后自动补锁
r = vm.runInContext(`(() => {
  resetAll();
  const it = makeItem('d2', []);
  it.abyss.cor = 0;
  S.equip.weapon = it;
  globalThis.smithItem = () => S.equip.weapon;
  ypCaffEnsureWrapped();
  // 预锁 rust；目标 scorch + rust
  ypCaffWrite(it, ['rust']);
  YP_CAFF_PICK = ['scorch', 'rust'];
  YP_CAFF_WASH = { on: true, n: 0, msg: '', timer: 0, id: it.id, sig: '', same: 0 };
  __roll = ['scorch'];
  ypCaffWashTick();
  const mid = { on: YP_CAFF_WASH.on, locks: ypCaffLocks(it).slice(), caff: it.abyss.caff.slice() };
  return { mid };
})()`, ctx);
check(r.mid.on && r.mid.locks.join(',') === 'rust' && r.mid.caff.includes('scorch'), 'D2. 已锁目标命中后继续洗另一条，不重复写入锁');

// 场景 E：腐化函数抛错（材料不足等）时洗练立即停止并显示具体错误
r = vm.runInContext(`(() => {
  resetAll();
  const it = makeItem('e1', []);
  it.abyss.cor = 0;
  S.equip.weapon = it;
  globalThis.smithItem = () => S.equip.weapon;
  YP_CAFF_PICK = ['scorch'];
  YP_CAFF_WASH = { on: true, n: 0, msg: '', timer: 0, id: it.id, sig: '', same: 0 };
  // 模拟材料不足
  const realCorrupt = abyssCorrupt;
  abyssCorrupt = () => { throw new Error('材料不足'); };
  ypCaffWashTick();
  abyssCorrupt = realCorrupt;
  return { on: YP_CAFF_WASH.on, msg: YP_CAFF_WASH.msg };
})()`, ctx);
check(!r.on && /材料不足/.test(r.msg), 'E. 腐化抛错时停止并显示原始错误信息');

// 场景 E2：连续掷出相同签名时按 10 次阈值停止
r = vm.runInContext(`(() => {
  resetAll();
  const it = makeItem('e2', []);
  it.abyss.cor = 0;
  S.equip.weapon = it;
  globalThis.smithItem = () => S.equip.weapon;
  YP_CAFF_PICK = ['scorch'];
  YP_CAFF_WASH = { on: true, n: 0, msg: '', timer: 0, id: it.id, sig: '', same: 0 };
  __roll = ['shard', 'rust'];
  for (let i = 0; i < 20 && YP_CAFF_WASH.on; i++) ypCaffWashTick();
  return { on: YP_CAFF_WASH.on, n: YP_CAFF_WASH.n, msg: YP_CAFF_WASH.msg };
})()`, ctx);
check(!r.on && r.n === 11 && /词条没有变化/.test(r.msg), 'E2. 连续 10 次相同词条按阈值停止，不空转');

// 场景 E3：洗练中装备被换成同 id 另一件（存档读回）时，引用变化但 id 相同不会误停
r = vm.runInContext(`(() => {
  resetAll();
  const it = makeItem('e3', []);
  it.abyss.cor = 0;
  S.equip.weapon = it;
  globalThis.smithItem = () => S.equip.weapon;
  YP_CAFF_PICK = ['scorch'];
  YP_CAFF_WASH = { on: true, n: 0, msg: '', timer: 0, id: it.id, sig: '', same: 0 };
  __roll = ['scorch'];
  ypCaffWashTick();
  const first = { on: YP_CAFF_WASH.on, caff: it.abyss.caff.slice() };
  // 模拟读档替换：同 id 新对象
  const copy = JSON.parse(JSON.stringify(it));
  S.equip.weapon = copy;
  globalThis.smithItem = () => S.equip.weapon;
  ypCaffWashTick();
  return { first, after: { on: YP_CAFF_WASH.on, newId: S.equip.weapon.id, locks: ypCaffLocks(S.equip.weapon) } };
})()`, ctx);
check(r.first.on && r.first.caff.includes('scorch'), 'E3. 首次 tick 正常腐蚀');
check(!r.after.on && r.after.locks.includes('scorch'), 'E3. 同 id 新对象能继续命中并锁定，不误判装备切换');

// 场景 E4：洗练中装备 id 变化时立即停止
r = vm.runInContext(`(() => {
  resetAll();
  const it = makeItem('e4', []);
  it.abyss.cor = 0;
  S.equip.weapon = it;
  globalThis.smithItem = () => S.equip.weapon;
  YP_CAFF_PICK = ['scorch'];
  YP_CAFF_WASH = { on: true, n: 0, msg: '', timer: 0, id: it.id, sig: '', same: 0 };
  const other = makeItem('e4-other', ['shard']);
  S.equip.weapon = other;
  ypCaffWashTick();
  return { on: YP_CAFF_WASH.on, msg: YP_CAFF_WASH.msg, touched: other.abyss.caff.join(',') };
})()`, ctx);
check(!r.on && /装备已切换/.test(r.msg) && r.touched === 'shard', 'E4. 装备切换后立即停止且不腐蚀新装备');

// 场景 F：词条表缺失时洗练立即停止，不空跑
r = vm.runInContext(`(() => {
  resetAll();
  const it = makeItem('f1', []);
  S.equip.weapon = it;
  globalThis.smithItem = () => S.equip.weapon;
  YP_CAFF_PICK = ['scorch'];
  YP_CAFF_WASH = { on: true, n: 0, msg: '', timer: 0, id: it.id, sig: '', same: 0 };
  const saved = ABYSS_ETCH;
  ABYSS_ETCH = null;
  ypCaffWashTick();
  ABYSS_ETCH = saved;
  return { on: YP_CAFF_WASH.on, msg: YP_CAFF_WASH.msg, n: YP_CAFF_WASH.n };
})()`, ctx);
check(!r.on && /词条表/.test(r.msg) && r.n === 0, 'F. 缺少腐化权重表时提示并停止');

// 场景 G：多孔锁定 + 带宝石孔位的同步安全
r = vm.runInContext(`(() => {
  resetAll();
  const it = makeItem('g1', ['hole', 'scorch'], { sock: [{ g: 'gem', q: 2 }, null, null], sockBase: 2, holeSock: 1 });
  S.equip.weapon = it;
  ypCaffToggle(it, 'hole', true);
  __roll = ['shard', 'rust'];
  abyssCorrupt(it, []);
  return { caff: it.abyss.caff, len: it.sock.length, gem: it.sock[0] && it.sock[0].g, holeSock: it.holeSock };
})()`, ctx);
check(r.caff.join(',') === 'hole,shard', 'G. 锁定多孔被恢复进最终词条');
check(r.len === 3 && r.gem === 'gem' && r.holeSock === 1, 'G. 孔位同步保留宝石且不重复追加');

// 场景 G2：holeSock 超过 2 时按上限截断
r = vm.runInContext(`(() => {
  resetAll();
  const it = makeItem('g2', ['hole', 'scorch'], { sock: [null, null, null, null, null], sockBase: 2, holeSock: 3 });
  S.equip.weapon = it;
  ypCaffToggle(it, 'hole', true);
  __roll = ['rust'];
  abyssCorrupt(it, []);
  return { len: it.sock.length, holeSock: it.holeSock };
})()`, ctx);
check(r.len === 4 && r.holeSock === 2, 'G2. 额外孔数按上限 2 截断，不无限膨胀');

// 场景 H：读档恢复不重建未腐化装备
r = vm.runInContext(`(() => {
  resetAll();
  const it = makeItem('h1', ['scorch', 'rust']);
  it.abyss.cor = 0;
  it.abyss.caff = [];
  S.inv.push(it);
  ypCaffWrite(it, ['scorch']);
  const changed = ypCaffRestoreItem(it);
  return { changed, cor: it.abyss.cor, caff: it.abyss.caff };
})()`, ctx);
check(!r.changed && r.cor === 0 && r.caff.length === 0, 'H. 未腐化（cor=0）的装备不会被凭空重建词条');

// 场景 H2：锁指向的词条被其他模组移除时，读档恢复按锁配置补回（锁随物品持久化，即获得证据）
r = vm.runInContext(`(() => {
  resetAll();
  const it = makeItem('h2', ['scorch']);
  S.inv.push(it);
  ypCaffWrite(it, ['scorch', 'rust']);
  // 腐化结果只剩 shard 一条，两个锁都丢了
  it.abyss.caff = ['shard'];
  const changed = ypCaffRestoreItem(it);
  return { changed, caff: it.abyss.caff };
})()`, ctx);
check(r.changed && r.caff.join(',') === 'scorch,rust', 'H2. 被外部顶掉的锁词条按锁配置恢复');

// 场景 I：resolve 对不在池子中的纯 id 引用拒绝写入，对带 abyss 的内部对象放行
r = vm.runInContext(`(() => {
  resetAll();
  const ghost = ypCaffResolveItem('not-in-pool');
  const fake = ypCaffResolveItem({ id: 'fake' });
  const internal = makeItem('i1', ['scorch']);
  const ok = ypCaffResolveItem(internal);
  return { ghost: ghost === null, fake: fake === null, ok: ok === internal };
})()`, ctx);
check(r.ghost && r.fake && r.ok, 'I. 引用解析拒绝未知 id 与裸对象，放行带 abyss 的内部对象');

// 场景 J：重复包装链中其他模组再包一层，同一结果只处理一次
r = vm.runInContext(`(() => {
  resetAll();
  const it = makeItem('j1', ['scorch', 'rust']);
  S.inv.push(it);
  ypCaffToggle(it, 'scorch', true);
  // 其他模组在我们的包装外面再包一层
  const inner = abyssCorrupt;
  const outer = function (x, table) {
    const res = inner.call(this, x, table);
    // 模拟外层模组也做一次合并尝试：不应二次处理
    return res;
  };
  abyssCorrupt = outer;
  __roll = ['shard', 'hole'];
  abyssCorrupt(it, []);
  abyssCorrupt = inner;
  return { caff: it.abyss.caff };
})()`, ctx);
check(r.caff.join(',') === 'scorch,shard', 'J. 多层包装下同一结果只合并一次，词条正确');

// 场景 K：清洗函数拒绝非法输入；重复与超限被截断
r = vm.runInContext(`(() => {
  return {
    nonArray: ypCaffValidList('bad'),
    mixed: ypCaffValidList(['scorch', 'scorch', 'rust', 123, 'shard'], 99),
    badKeys: ypCaffValidList(['1bad', '-bad', 'bad key', 'ok_key', 'a'.repeat(65)]),
    long64: ypCaffValidList(['a'.repeat(64)]),
  };
})()`, ctx);
check(JSON.stringify(r.nonArray) === '[]', 'K. 非数组输入返回空列表');
check(r.mixed.join(',') === 'scorch,rust,shard', 'K. 去重、跳过非字符串并按上限截断');
check(r.badKeys.join(',') === 'ok_key', 'K. 非法 id（数字开头 / 空格 / 超长）被拒绝');
check(r.long64.join(',') === 'a'.repeat(64), 'K. 64 字符以内的合法 id 放行');

// 场景 L：面板 HTML 对特殊字符正确转义且状态齐全
r = vm.runInContext(`(() => {
  resetAll();
  const it = makeItem('l1<script>', ['scorch']);
  S.equip.weapon = it;
  globalThis.smithItem = () => S.equip.weapon;
  ypCaffToggle(it, 'scorch', true);
  YP_CAFF_PICK = ['rust'];
  YP_CAFF_WASH = { on: true, n: 7, msg: '', timer: 0, id: it.id, sig: '', same: 0 };
  const html = ypCaffPanelHtml('');
  YP_CAFF_WASH.on = false;
  const idle = ypCaffPanelHtml('自定义提示');
  return {
    esc: !html.includes('l1<script>'),
    running: html.includes('第 7 次'),
    idleNote: idle.includes('自定义提示'),
    lockBtn: html.includes('data-caff-lock'),
    pickBtn: html.includes('data-caff-pick="rust"'),
    stopEnabled: html.includes('data-caff-wash="stop"'),
  };
})()`, ctx);
check(r.esc, 'L. 装备 id 含 HTML 特殊字符时被转义');
check(r.running && r.stopEnabled, 'L. 运行中显示进度且停止按钮可用');
check(r.idleNote && r.lockBtn && r.pickBtn, 'L. 空闲时显示提示、锁定与目标按钮');

// 场景 M：无锁物品上 ypCaffMerge 不改变任何内容
r = vm.runInContext(`(() => {
  const merged = ypCaffMerge(['scorch', 'rust'], ['shard'], ['shard'], []);
  return { merged };
})()`, ctx);
check(r.merged.join(',') === 'shard', 'M. 无锁时合并函数透传当前结果');

// 场景 N：护肝不封顶模式（当前超过两条）只补锁不削减
r = vm.runInContext(`(() => {
  const merged = ypCaffMerge(['scorch'], ['shard', 'rust', 'hole'], ['shard', 'rust', 'hole', 'extra'], ['scorch']);
  return { merged };
})()`, ctx);
check(r.merged.join(',') === 'scorch,shard,rust,hole,extra', 'N. 不封顶模式下锁排前且不削减其他模组词条');

// 汇总结果
if (failures) {
  console.error(`模拟场景测试失败：${failures} 项`);
  process.exit(1);
}
console.log('通过：全部模拟场景断言符合预期');
