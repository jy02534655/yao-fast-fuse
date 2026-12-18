/* ---------- 腐化词条锁：配置随物品保存，腐化结算后恢复指定词条 ---------- */
// 物品模组数据的结构版本
const YP_CAFF_DATA_V = 1;
// 原版最多保留两条腐化词条
const YP_CAFF_LOCK_MAX = 2;

// 读档后的延迟恢复定时器
let YP_CAFF_LOAD_TIMER = 0;
// 是否已注册读档与保存前事件
let YP_CAFF_LOAD_BOUND = false;
// 最近一次操作提示，只显示在对应物品的区块里
let YP_CAFF_NOTE = { id: '', text: '' };
// 快速洗练的目标词条，最多两条
let YP_CAFF_PICK = [];
// 快速洗练运行状态
let YP_CAFF_WASH = { on: false, n: 0, msg: '', timer: 0, id: '', sig: '', same: 0 };
// 已完成合并的腐化结果；多层包装时同一结果只处理一次
const YP_CAFF_MERGED = new WeakSet();
// 浮按钮定位定时器；重复挂载前先清掉旧定时器
let YP_CAFF_FAB_TIMER = 0;
// 面板刷新定时器；重复挂载前先清掉旧定时器
let YP_CAFF_DRAW_TIMER = 0;

// 判断腐化词条 id 是否为安全字符串；是否允许锁定还会检查它是否当前存在，因此兼容其他模组词条
function ypCaffValidKey(k) {
  // 必须是非空且符合模组 id 习惯的字符串，避免把对象或异常内容写回存档
  return typeof k === 'string' && /^[A-Za-z][A-Za-z0-9_.-]{0,63}$/.test(k);
}

// 清洗词条列表并去重；锁定列表与当前结果使用相同的安全字符串规则
function ypCaffValidList(v, max) {
  // 非数组直接视为空
  if (!Array.isArray(v)) return [];
  // 未指定上限时按原版两条处理
  const limit = Number.isInteger(max) && max > 0 ? max : YP_CAFF_LOCK_MAX;
  // 保存结果
  const out = [];
  // 逐个检查
  for (const k of v) {
    // 非法 id 与重复 id 都跳过
    if (!ypCaffValidKey(k) || out.includes(k)) continue;
    // 加入结果
    out.push(k);
    // 达到上限后停止
    if (out.length >= limit) break;
  }
  // 返回清洗后的副本
  return out;
}

// 读取一件物品的锁配置；优先使用官方物品数据接口
function ypCaffData(it) {
  // 没有物品对象时返回空
  if (!it || typeof it !== 'object') return null;
  // 官方接口返回的数据
  let data = null;
  // 接口可能因物品引用不在当前容器而抛错，此时尝试直接读内存对象
  try {
    // 晚加载环境下 MOD 由游戏注入
    if (typeof MOD !== 'undefined' && MOD.item && typeof MOD.item.get === 'function') data = MOD.item.get(it);
  } catch (e) {}
  // 官方接口没有数据时读取同一命名空间，兼容测试与直接传入内部物品的场景
  if (!data && it.mods && it.mods.yao_fast_fuse) data = it.mods.yao_fast_fuse;
  // 只接受带 lock 数组的对象
  return data && typeof data === 'object' && Array.isArray(data.lock) ? data : null;
}

// 取得物品当前锁定的词条，最多两条
function ypCaffLocks(it) {
  // 读取原始数据
  const data = ypCaffData(it);
  // 没有配置时返回空数组
  return data ? ypCaffValidList(data.lock, YP_CAFF_LOCK_MAX) : [];
}

// 把锁配置写回物品；空列表会清除本模组的命名空间
function ypCaffWrite(it, locks) {
  // 没有物品时不能保存
  if (!it || typeof it !== 'object') return { ok: false, msg: '找不到当前装备' };
  // 空列表写 null，让官方接口清理数据
  const data = locks.length ? { v: YP_CAFF_DATA_V, lock: locks.slice() } : null;
  // 正式游戏优先走官方接口，获得 JSON 与容量校验
  if (typeof MOD !== 'undefined' && MOD.item && typeof MOD.item.set === 'function') {
    // 写入失败需要提示玩家，不能假装已锁定
    try {
      // set(null) 等价于 clear
      MOD.item.set(it, data);
      // 返回成功
      return { ok: true, msg: '' };
    } catch (e) {
      // 显示游戏给出的具体错误
      return { ok: false, msg: '锁定数据保存失败：' + ((e && e.message) || e) };
    }
  }
  // 测试环境或没有官方接口时直接写官方保留的 it.mods 区域
  if (!it.mods || typeof it.mods !== 'object') it.mods = {};
  // 有锁定时写入对象
  if (data) it.mods.yao_fast_fuse = data;
  // 无锁定时删除本模组数据
  else delete it.mods.yao_fast_fuse;
  // 其他模组数据仍存在时保留 mods 外壳
  if (data === null && Object.keys(it.mods).length === 0) delete it.mods;
  // 返回成功
  return { ok: true, msg: '' };
}

// 腐化词条显示名
function ypCaffName(k) {
  // 取游戏词条定义
  const def = typeof ABYSS_CAFF !== 'undefined' && ABYSS_CAFF ? ABYSS_CAFF[k] : null;
  // 名称可能需要走游戏翻译
  const raw = def && def.n ? def.n : k;
  // 有翻译函数时使用
  if (typeof t === 'function') return t(raw);
  // 否则返回原始名称
  return String(raw);
}

// 腐化词条说明
function ypCaffDesc(k) {
  // 取游戏词条定义
  const def = typeof ABYSS_CAFF !== 'undefined' && ABYSS_CAFF ? ABYSS_CAFF[k] : null;
  // 没有说明时返回空串
  if (!def || !def.d) return '';
  // 有翻译函数时使用
  if (typeof t === 'function') return t(def.d);
  // 否则返回原始说明
  return String(def.d);
}

// 把快照或 id 引用解析成存档中的真实物品；神话仓库等官方查找未覆盖的位置也能找到
function ypCaffResolveItem(ref) {
  // 无效引用直接返回空
  if (!ref) return null;
  // 引用可能是物品 id
  const id = typeof ref === 'string' ? ref : ref.id;
  // 先按对象引用查找，再按稳定物品 id 查找
  const items = ypCaffItems();
  // 对象本身就在物品池中时优先使用，避免同 id 副本之间选错
  const exact = items.find(it => it === ref);
  // 没有同一引用时按 id 找；ypCaffItems 只扫描当前 S 与 A，不会跨角色匹配
  const byId = exact || (id != null ? items.find(it => it.id === id) : null);
  // 找到了返回真实对象
  if (byId) return byId;
  // 官方物品接口返回的快照带有 raw，但 raw 是副本，不能用于写入
  if (ref.raw) return null;
  // 不在已扫描池子里的 id 引用不能直接写入，避免命中旧角色或同名副本
  if (typeof ref === 'string' || (ref && typeof ref === 'object' && ref.id && !ref.abyss && !Array.isArray(ref.aff) && ref.mods === undefined)) return null;
  // 不在已扫描池子里的内部对象仍允许直接使用，兼容特殊容器
  if (typeof ref === 'object' && !Array.isArray(ref) && ref.id && ref.mods !== undefined) return ref;
  // 有深渊数据或词条数组的内部对象也允许直接使用
  if (typeof ref === 'object' && !Array.isArray(ref) && (ref.abyss || Array.isArray(ref.aff))) return ref;
  // 无法解析时返回空
  return null;
}

// 锁定或解锁当前装备的一条腐化词条
function ypCaffToggle(ref, key, on) {
  // 先解析真实物品，不能把 IAP 快照的 raw 当成存档对象
  const it = ypCaffResolveItem(ref);
  // 校验物品
  if (!it || typeof it !== 'object') return { ok: false, msg: '找不到当前装备' };
  // 校验词条 id
  if (!ypCaffValidKey(key)) return { ok: false, msg: '这条腐化词条已不存在或无法识别' };
  // 旧锁列表
  const locks = ypCaffLocks(it);
  // 锁定前要求该词条仍在装备上，避免凭空添加从未出现的词条
  if (on) {
    // 当前词条允许超过两条，以兼容护肝合集的不封顶模式
    const current = ypCaffValidList(it.abyss && it.abyss.caff, 99);
    // 不在当前列表中则拒绝
    if (!current.includes(key)) return { ok: false, msg: '只能锁定装备上当前存在的腐化词条' };
    // 已经锁定时直接返回成功
    if (locks.includes(key)) return { ok: true, msg: '' };
    // 两个锁位已满时拒绝
    if (locks.length >= YP_CAFF_LOCK_MAX) return { ok: false, msg: '最多锁定两条腐化词条，请先解锁另一条' };
    // 加入新锁
    locks.push(key);
  } else {
    // 解锁时即使该词条已暂时不在当前列表，也允许清除陈旧配置
    const index = locks.indexOf(key);
    // 存在才删除
    if (index >= 0) locks.splice(index, 1);
  }
  // 写入物品模组数据
  const written = ypCaffWrite(it, locks);
  // 写入失败直接返回
  if (!written.ok) return written;
  // 立即调用游戏存档，避免异常退出后丢失锁配置；走统一入口，保留快照还原失败保护
  try {
    // 统一存档入口在保护态下会跳过写入
    ypSaveGame();
  } catch (e) {
    // 内存中的锁仍有效，下一次游戏自动存档会继续尝试
    written.msg = '锁已生效，但立即存档失败；请稍后正常保存游戏';
  }
  // 刷新蚀刻页，让按钮状态及时更新
  ypCaffRefreshUi();
  // 返回最终锁列表
  return { ok: true, msg: written.msg, locks };
}

// 合并锁定项与本次腐化结果；只在确实有锁时由包装器调用
function ypCaffMerge(before, rolled, current, locks) {
  // 清洗锁列表
  const fixed = ypCaffValidList(locks, YP_CAFF_LOCK_MAX);
  // 没有锁时不改变任何原行为
  if (!fixed.length) return ypCaffValidList(current, 99);
  // 腐蚀前的旧词条作为“本次没有新词条”时的兜底
  const oldList = ypCaffValidList(before, 99);
  // 本次实际掷出的新词条，来自 abyssCorrupt 的返回值
  const rollList = ypCaffValidList(rolled, 99);
  // 其他模组写回后的当前词条
  const nowList = ypCaffValidList(current, 99);
  // 护肝合集的不封顶模式会让当前列表超过两条；此时只补锁，不削减数量
  if (nowList.length > YP_CAFF_LOCK_MAX) {
    // 锁排在前面，其余当前词条保持原顺序
    return ypCaffValidList(fixed.concat(nowList), 99);
  }
  // 候选优先级：其他模组结算后的当前词条、本次掷出的新词条、腐化前旧词条
  const candidates = [];
  // 依次合并三个来源并去重；nowList 在前可保留护肝合集的替换 / 合并选择
  for (const k of nowList.concat(rollList, oldList)) if (!candidates.includes(k)) candidates.push(k);
  // 先放入全部锁定项
  const next = fixed.slice();
  // 再用非锁定候选填补剩余锁位
  for (const k of candidates) {
    // 已存在的锁定项不重复加入
    if (next.includes(k)) continue;
    // 达到原版两条上限后停止
    if (next.length >= YP_CAFF_LOCK_MAX) break;
    // 加入候选
    next.push(k);
  }
  // 返回最多两条的最终结果
  return next;
}

// 让孔位与最终“多孔”词条保持一致；只增删尾部空孔，不拆除已有宝石
function ypCaffSyncSockets(it, next, baseBefore) {
  // 没有孔数组且最终没有多孔时无需创建空数组
  if (!Array.isArray(it.sock) && !next.includes('hole')) return;
  // 装备孔数组缺失时先补齐
  if (!Array.isArray(it.sock)) it.sock = [];
  // 计算额外孔数：词条列表去重后 hole 最多一条，额外孔以持久化的 holeSock 为准
  const holes = next.includes('hole')
    // 至少保留一个额外孔；有记录时沿用，最多两个
    ? Math.max(1, Number.isInteger(it.holeSock) ? Math.min(YP_CAFF_LOCK_MAX, it.holeSock) : 1)
    // 没有多孔词条就要收回额外孔
    : 0;
  // 优先使用护肝合集记录的基础孔数，否则使用进入腐化前的推算值
  const base = Number.isInteger(it.sockBase) ? Math.max(0, it.sockBase) : Math.max(0, baseBefore | 0);
  // 基础孔加额外孔就是目标长度
  const target = base + holes;
  // 孔不足时追加空孔
  while (it.sock.length < target) it.sock.push(null);
  // 孔过多时只回收尾部空孔；最后一孔有宝石就停止，避免误删宝石
  while (it.sock.length > target) {
    // 查看尾部孔
    const last = it.sock[it.sock.length - 1];
    // 空格才删除
    if (last === null || last === undefined) it.sock.pop();
    // 有宝石时保留
    else break;
  }
  // 记录实际额外孔数；有宝石卡住时允许大于词条数，由原模组后续继续处理
  it.holeSock = Math.max(0, it.sock.length - base);
}

// 包装当前 abyssCorrupt；每次只在最外层保留一个本模组包装
function ypCaffEnsureWrapped() {
  // 读取当前全局函数，避免直接依赖可能尚未存在的标识符
  const fn = globalThis.abyssCorrupt;
  // 游戏函数尚未加载时稍后由界面或读档事件重试
  if (typeof fn !== 'function') return false;
  // 当前最外层已经是本版本包装时无需重复套娃
  if (fn.__ypCaffLock === YP_VER) return true;
  // 创建包装函数
  const wrapped = function (it, table) {
    // 显式传递两个原版参数，同时避免依赖静态扫描器不认识的 arguments
    // 进入原版前保存旧词条，供“本次没有新词条”时恢复另一条
    const before = it && it.abyss ? it.abyss.caff : null;
    // 进入原版前读取锁配置，避免其他模组意外改写数据后丢失
    const locks = ypCaffLocks(it);
    // 记录腐化前孔数，供没有 sockBase 时推算基础孔
    const sockLenBefore = it && Array.isArray(it.sock) ? it.sock.length : 0;
    // 记录腐化前额外孔数；缺失时按旧“多孔”词条数推算，避免把额外孔算成基础孔
    const holeGrantedBefore = it && Number.isInteger(it.holeSock)
      ? it.holeSock
      : (it && it.abyss && Array.isArray(it.abyss.caff) ? it.abyss.caff.filter(k => k === 'hole').length : 0);
    // 推算基础孔数
    const baseBefore = Math.max(0, sockLenBefore - holeGrantedBefore);
    // 调用当前链条里的原函数；异常继续抛出，避免误吞扣费或存档错误
    const res = fn.call(this, it, table);
    // 内层包装处理过同一结果时直接返回，避免重复合并词条与孔位
    if (res && typeof res === 'object' && YP_CAFF_MERGED.has(res)) return res;
    // 没有锁、物品无效或深渊数据不存在时完全保持原结果
    if (!locks.length || !it || !it.abyss) return res;
    // 后处理异常不能阻止游戏原来的腐化流程继续存档和刷新
    try {
      // res.caff 是本次掷出的词条，不能直接把最终列表当成新掷出结果
      const rolled = res && res.caff;
      // 其他模组结算后的当前词条
      const current = it.abyss.caff;
      // 计算最终应保留的词条
      const next = ypCaffMerge(before, rolled, current, locks);
      // 有有效结果时写回
      if (next.length) {
        // 写回深渊词条
        it.abyss.caff = next;
        // 有词条就必须保留腐化标记，否则读档规范化会删除 caff
        it.abyss.cor = 1;
      }
      // 护肝合集使用 caffx 作为读档备份；只有该字段已存在时才同步，避免给原版物品额外造字段
      if (Array.isArray(it.caffx)) it.caffx = next.slice();
      // 恢复被替换掉的多孔词条时同步补孔
      ypCaffSyncSockets(it, next, baseBefore);
      // 记录已合并，外层包装不再重复处理
      if (res && typeof res === 'object') YP_CAFF_MERGED.add(res);
    } catch (e) {}
    // 返回原始结果，日志仍显示本次实际掷出的词条，装备面板显示锁定后的最终列表
    return res;
  };
  // 标记包装版本
  wrapped.__ypCaffLock = YP_VER;
  // 挂回全局；游戏的 abyssEtch / abyssTear 会调用这个绑定
  globalThis.abyssCorrupt = wrapped;
  // 包装成功
  return true;
}

// 浮动面板内容容器；未挂载时返回空
function ypCaffFloatBody() {
  // 非浏览器环境没有文档
  return typeof document !== 'undefined' && document.getElementById ? document.getElementById('yp-caff-float-body') : null;
}

// 读取本地保存的洗练目标
function ypCaffPickLoad() {
  // 没有本地存储时保持空目标
  if (typeof localStorage === 'undefined') return;
  // 解析失败按空目标处理
  try {
    // 读取保存内容
    const raw = localStorage.getItem('ypCaffWashPick');
    // 清洗并限制两条
    YP_CAFF_PICK = ypCaffValidList(raw ? JSON.parse(raw) : [], 2);
  } catch (e) {}
}

// 保存洗练目标到本地
function ypCaffPickSave() {
  // 没有本地存储时跳过
  if (typeof localStorage === 'undefined') return;
  // 存储失败不影响当前选择
  try {
    // 写入目标 id 列表
    localStorage.setItem('ypCaffWashPick', JSON.stringify(YP_CAFF_PICK));
  } catch (e) {}
}

// 选择或取消一条目标词条；最多两条
function ypCaffPickToggle(k, on) {
  // 非法 id 直接忽略
  if (!ypCaffValidKey(k)) return;
  // 先移除同 id，避免重复
  const picks = YP_CAFF_PICK.filter(x => x !== k);
  // 选入时最多两条；已满时挤掉最早的一条，保证每行都能点
  if (on) {
    // 超过两条时移除最早的
    if (picks.length >= 2) picks.shift();
    // 加入本次选择
    picks.push(k);
  }
  // 更新内存
  YP_CAFF_PICK = picks;
  // 写入本地设置
  ypCaffPickSave();
  // 清掉上一次的失败提示
  YP_CAFF_WASH.msg = '';
}

// 停止洗练并记录原因
function ypCaffWashStop(msg) {
  // 清空定时器
  if (YP_CAFF_WASH.timer) clearTimeout(YP_CAFF_WASH.timer);
  // 标记停止
  YP_CAFF_WASH.on = false;
  // 记录停止原因
  YP_CAFF_WASH.msg = msg || '';
  // 实际洗练过就补一次存档与属性刷新
  if (YP_CAFF_WASH.n > 0) {
    // 重新计算装备属性
    if (typeof refreshStats === 'function') refreshStats();
    // 保存最后一次词条
    try {
      // 统一存档入口会处理保护态
      ypSaveGame();
    } catch (e) {}
  }
  // 立即更新面板
  ypCaffFloatDraw();
}

// 一次洗练：调用游戏腐化函数，命中目标后停止
function ypCaffWashTick() {
  // 已停止时不再继续
  if (!YP_CAFF_WASH.on) return;
  // 每次重新取当前蚀刻装备
  const it = ypCaffSmithItem(null);
  // 装备消失或切换时停止，避免把别的装备洗掉
  if (!it || it.id !== YP_CAFF_WASH.id) return ypCaffWashStop('装备已切换，洗练停止');
  // 当前腐化词条
  const caff = it.abyss && Array.isArray(it.abyss.caff) ? it.abyss.caff : [];
  // 洗出的目标词条（不管是一条还是多条）
  const hitOnly = YP_CAFF_PICK.filter(k => caff.includes(k));
  // 有目标词条命中时先补锁，保证下次重掷不会被顶掉；单条与多条目标都适用
  if (hitOnly.length) {
    // 还没锁上的目标词条
    const lockNow = hitOnly.filter(k => !ypCaffLocks(it).includes(k));
    // 锁位还够时把本次命中的目标词条补锁
    if (lockNow.length && ypCaffLocks(it).length < YP_CAFF_LOCK_MAX) {
      // 合并旧锁与本次补锁，超出锁位由清洗函数截断
      const locks = ypCaffLocks(it).concat(lockNow).slice(0, YP_CAFF_LOCK_MAX);
      // 写入锁配置
      const written = ypCaffWrite(it, locks);
      // 写入失败时停止并说明，避免把保存失败说成已锁定
      if (!written.ok) return ypCaffWashStop('已洗到目标词条，但锁定保存失败：' + written.msg);
    }
    // 目标全部命中即完成，停止洗练
    if (hitOnly.length === YP_CAFF_PICK.length) {
      // 有未锁上的目标说明锁位已满或写入被跳过，如实提示而不是谎称已自动锁定
      return ypCaffWashStop(lockNow.length ? '已洗到目标词条，但锁位已满，未能自动锁定，请手动处理' : '已洗到目标词条，已自动锁定');
    }
    // 只命中部分目标：本轮已锁好，继续洗剩下的目标
  }
  // 次数上限，避免材料异常时无限循环
  if (YP_CAFF_WASH.n >= 500) return ypCaffWashStop('已尝试 500 次仍未命中，洗练停止');
  // 游戏腐化函数必须带词条权重表，缺失时无法生成词条
  const table = typeof ABYSS_ETCH !== 'undefined' && ABYSS_ETCH && ABYSS_ETCH.fail ? ABYSS_ETCH.fail : null;
  // 没有词条表时直接停止，避免反复空跑
  if (!table) return ypCaffWashStop('当前游戏版本缺少腐化词条表，洗练停止');
  // 洗练是重掷而不是追加：先清掉旧词条，否则原版只会固定已有两条
  // 先快照旧词条与腐化标记；腐化失败或没有产出新词条时恢复，避免玩家词条被永久清空
  const prevCaff = it.abyss ? it.abyss.caff : null;
  const prevCor = it.abyss ? it.abyss.cor : 0;
  if (it.abyss) {
    // 取消腐化完成标记，让原版按新词条重新结算
    it.abyss.cor = 0;
    // 删除旧词条，保留其他腐化字段
    delete it.abyss.caff;
  }
  // 调用游戏腐化函数；异常说明资源或状态不满足
  try {
    // 使用最外层包装，保持其他模组的结算逻辑；权重表只在缺失时为空
    globalThis.abyssCorrupt(it, table);
  } catch (e) {
    // 腐化失败时恢复旧词条，避免先删后写导致词条丢失
    if (it.abyss) {
      // 还原旧词条
      it.abyss.caff = prevCaff;
      // 还原腐化完成标记
      it.abyss.cor = prevCor;
    }
    // 显示具体错误并停止
    return ypCaffWashStop('腐化失败：' + ((e && e.message) || e));
  }
  // 腐化后没有产出任何词条：同样属于失败，恢复旧词条
  const rolled = it.abyss && Array.isArray(it.abyss.caff) ? it.abyss.caff : null;
  if (!rolled || !rolled.length) {
    // 恢复旧词条
    if (it.abyss) {
      // 还原旧词条
      it.abyss.caff = prevCaff;
      // 还原腐化完成标记
      it.abyss.cor = prevCor;
    }
    // 说明原因并停止，避免继续空跑消耗材料
    return ypCaffWashStop('本次腐化没有产出词条（可能材料不足），已停止并保留原有词条');
  }
  // 记录尝试次数
  YP_CAFF_WASH.n++;
  // 本次词条签名
  const sig = (it.abyss && Array.isArray(it.abyss.caff) ? it.abyss.caff : []).join(',');
  // 连续多次没有变化，多半是材料不足
  YP_CAFF_WASH.same = sig === YP_CAFF_WASH.sig ? YP_CAFF_WASH.same + 1 : 0;
  // 更新签名
  YP_CAFF_WASH.sig = sig;
  // 连续十次原样时停止
  if (YP_CAFF_WASH.same >= 10) return ypCaffWashStop('连续 10 次词条没有变化，可能材料不足，洗练停止');
  // 每五次完整刷新一次游戏页面并落盘，其余只更新面板
  if (YP_CAFF_WASH.n % 5 === 0) {
    // 重新计算装备属性，保证界面数值与词条一致
    if (typeof refreshStats === 'function') refreshStats();
    // 立即存档，避免意外退出丢失本次词条
    try {
      // 统一存档入口会处理保护态
      ypSaveGame();
    } catch (e) {}
    // 刷新游戏内蚀刻页
    ypCaffRefreshUi();
  }
  // 只更新浮窗状态
  else ypCaffFloatDraw();
  // 下一次洗练
  YP_CAFF_WASH.timer = setTimeout(ypCaffWashTick, 350);
}

// 开始快速洗练
function ypCaffWashStart() {
  // 需要至少一条目标
  if (!YP_CAFF_PICK.length) {
    // 提示先选目标
    YP_CAFF_WASH.msg = '先选择目标词条';
    // 刷新面板
    return ypCaffFloatDraw();
  }
  // 运行中不重复启动
  if (YP_CAFF_WASH.on) return;
  // 当前蚀刻装备
  const it = ypCaffSmithItem(null);
  // 没有装备时不能洗练
  if (!it) {
    // 提示先选择装备；面板里的目标选择仍在，用户补选后即可重试
    YP_CAFF_WASH.msg = '先在蚀刻页选中装备，再点开始洗练';
    // 刷新面板
    return ypCaffFloatDraw();
  }
  // 背包装备尚未蚀刻时还没有深渊数据；按游戏 abyssTear 的做法先补一个初始深渊数据
  if (!it.abyss && typeof abyssCanon === 'function') {
    // 初始化失败说明物品类型不支持蚀刻
    try {
      // 与游戏 abyssTear 一致：0 级、0 次、未腐化
      it.abyss = abyssCanon({ lv: 0, n: 0, cor: 0 }, it);
    } catch (e) {
      // 保留原始物品，让下面的提示生效
    }
  }
  // 初始化后仍然没有深渊数据，说明该装备不支持蚀刻
  if (!it.abyss) {
    // 提示该装备无法洗练
    YP_CAFF_WASH.msg = '这件装备不支持蚀刻，换一件试试';
    // 刷新面板
    return ypCaffFloatDraw();
  }
  // 目标词条必须能被锁保留；锁位已满且存在未锁目标时永远洗不出来，直接拒绝启动
  const locks = ypCaffLocks(it);
  // 目标中未被锁定的部分
  const unlocked = YP_CAFF_PICK.filter(k => !locks.includes(k));
  // 锁位满且有未锁目标时合并逻辑每次都会恢复旧锁，目标无法保留
  if (unlocked.length && locks.length >= YP_CAFF_LOCK_MAX) {
    // 提示先解锁一条腾出锁位
    YP_CAFF_WASH.msg = '锁位已满，目标词条 ' + unlocked.map(ypCaffName).join('、') + ' 无法保留；请先解锁一条再洗练';
    // 刷新面板
    return ypCaffFloatDraw();
  }
  // 确保腐化包装已生效，保留其他模组链
  ypCaffEnsureWrapped();
  // 初始化运行状态
  YP_CAFF_WASH = {
    on: true,
    n: 0,
    msg: '',
    timer: 0,
    id: it.id,
    sig: (Array.isArray(it.abyss.caff) ? it.abyss.caff : []).join(','),
    same: 0,
  };
  // 立即刷新面板显示运行态
  ypCaffFloatDraw();
  // 开始第一轮，留出一帧给界面
  YP_CAFF_WASH.timer = setTimeout(ypCaffWashTick, 0);
}

// 按当前蚀刻装备重绘浮动面板
function ypCaffFloatDraw() {
  // 没有容器时不处理
  const box = ypCaffFloatBody();
  // 未挂载直接返回
  if (!box) return;
  // 当前蚀刻装备
  const it = ypCaffSmithItem(null);
  // 只显示当前装备的操作提示
  const note = YP_CAFF_NOTE.id && it && YP_CAFF_NOTE.id === it.id ? YP_CAFF_NOTE.text : '';
  // 生成区块内容；词条池缺失时给出占位提示
  box.innerHTML = ypCaffPanelHtml(note) || ypCaffEmptyHtml();
  // 绑定本次渲染出的目标选择按钮
  for (const btn of box.querySelectorAll('[data-caff-pick]')) {
    // 每个按钮独立处理，不经过 #yfp 的事件委托
    btn.addEventListener('click', ev => {
      // 阻止冒泡到游戏页面
      ev.preventDefault();
      // 阻止游戏自身的点击处理
      ev.stopPropagation();
      // 按钮上的词条 id
      const key = btn.getAttribute('data-caff-pick');
      // data-caff-on=1 表示本次点击选为目标
      const on = btn.getAttribute('data-caff-on') === '1';
      // 切换目标选择
      ypCaffPickToggle(key, on);
      // 重绘面板
      ypCaffFloatDraw();
    });
  }
  // 绑定当前词条的锁定 / 解锁按钮
  for (const btn of box.querySelectorAll('[data-caff-lock]')) {
    // 每个按钮独立处理，不经过 #yfp 的事件委托
    btn.addEventListener('click', ev => {
      // 阻止冒泡到游戏页面
      ev.preventDefault();
      // 阻止游戏自身的点击处理
      ev.stopPropagation();
      // 按钮上的词条 id
      const key = btn.getAttribute('data-caff-lock');
      // data-caff-on=1 表示本次点击要锁定
      const on = btn.getAttribute('data-caff-on') === '1';
      // 当前蚀刻装备；切换后必须实时取，不能沿用渲染时的旧引用
      const it = ypCaffSmithItem(null);
      // 执行锁定或解锁并写入存档
      const res = ypCaffToggle(it, key, on);
      // 把结果提示挂到当前装备，失败原因直接显示在弹窗里
      YP_CAFF_NOTE = { id: it && it.id ? it.id : '', text: res.ok ? '' : res.msg };
      // 重绘面板，及时反映锁定状态与提示
      ypCaffFloatDraw();
    });
  }
  // 绑定开始 / 停止按钮
  for (const btn of box.querySelectorAll('[data-caff-wash]')) {
    // 开始与停止共用一套监听
    btn.addEventListener('click', ev => {
      // 阻止冒泡
      ev.preventDefault();
      // 阻止游戏处理
      ev.stopPropagation();
      // start 开始洗练，stop 停止洗练
      if (btn.getAttribute('data-caff-wash') === 'start') ypCaffWashStart();
      // 手动停止
      else ypCaffWashStop('已手动停止');
    });
  }
  // 绑定右上角关闭按钮
  for (const btn of box.querySelectorAll('[data-caff-close]')) {
    // 点击只关闭弹窗，不触发游戏页面
    btn.addEventListener('click', ev => {
      // 阻止冒泡
      ev.preventDefault();
      // 阻止游戏处理
      ev.stopPropagation();
      // 关闭居中弹窗
      ypCaffFloatToggle(false);
    });
  }
}

// 找到游戏左侧竖排的「时」按钮，作为锁定按钮的定位与样式参照
function ypCaffFindTimeAnchor() {
  // 左侧按钮列依次是护/附/铭/时；四个字同时在页面上才说明进了灵器页
  const labels = ['护', '附', '铭', '时'];
  // 按文字找最贴屏幕侧边的那个可见元素
  const pick = label => {
    // 当前最优候选
    let best = null;
    // 当前候选到侧边的最小距离
    let bestEdge = Infinity;
    // 遍历常见可点击元素
    for (const el of document.querySelectorAll('button,a,div,span')) {
      // 文本必须恰好是指定字，避免命中长文案容器
      if (String(el.textContent).trim() !== label) continue;
      // 有多个子元素时多半是外层容器
      if (el.children.length > 1) continue;
      // 位置与尺寸
      const r = el.getBoundingClientRect();
      // 跳过不可见或已离开视口的元素
      if (r.width < 8 || r.height < 8 || r.bottom < 0 || r.top > window.innerHeight) continue;
      // 到左右两侧的最近距离
      const edge = Math.min(r.left, window.innerWidth - r.right);
      // 越靠近侧边越像悬浮按钮
      if (edge < bestEdge) {
        // 记录最优
        bestEdge = edge;
        // 记录元素
        best = el;
      }
    }
    // 返回候选
    return best;
  };
  // 四个字分别找一次；稀有查询，只在锚点失效时执行
  const found = labels.map(pick);
  // 「时」按钮
  const time = found[3];
  // 没有「时」就不是这一页
  if (!time || !time.parentElement) return null;
  // 锚点所在容器
  const root = time.parentElement;
  // 其余三个字必须与「时」在同一列（允许外面再包一层）
  // 至少命中两个，避免个别按钮文案变化导致整列识别失败
  const sameColumn = found.slice(0, 3).filter(el => el
    && el.parentElement
    && (root.contains(el) || (root.parentElement && root.parentElement.contains(el)))).length >= 2;
  // 不是完整的护/附/铭/时 按钮列时返回空，避免在炼妖壶等页面误定位
  return sameColumn ? time : null;
}

// 展开或收起居中弹窗；展开时同步刷新内容
function ypCaffFloatToggle(on) {
  // 弹窗容器
  const panel = document.getElementById('yp-caff-float');
  // 没有挂载时跳过
  if (!panel) return;
  // 切换显示状态
  panel.classList.toggle('on', on);
  // 用金色描边表示按钮当前已展开，与模组内按钮的选中态一致
  const fab = document.getElementById('yp-caff-fab');
  // 按钮存在时更新描边
  if (fab) fab.style.outline = on ? '1px solid #c9a227' : '';
  // 展开时拉取当前装备与最新状态
  if (on) ypCaffFloatDraw();
  // 收起弹窗时同步停止自动洗练，避免关掉界面后仍在消耗材料
  else if (YP_CAFF_WASH.on) ypCaffWashStop('面板已关闭，洗练停止');
}

// 让腐按钮贴在「时」按钮正下方，尺寸与原生按钮一致
function ypCaffAlignFab(fab) {
  // 必须先找到游戏内的「时」按钮；登录 / 标题界面没有它，用它判断是否真正进了游戏
  // 上一轮仍挂在页面上的锚点直接复用，避免每 800ms 全量扫描 DOM
  const cached = fab.__ypAnchor;
  // 锚点被移除或隐藏时才重新查找
  const anchor = cached && cached.isConnected && cached.getClientRects().length ? cached : ypCaffFindTimeAnchor();
  // 游戏顶栏的炼妖壶按钮；标题界面即使残留节点也会被隐藏
  const host = document.getElementById('btnYao');
  // 标题 / 角色选择遮罩可见时表示还没真正进游戏
  const overlay = document.querySelector('#title.on, #pick.on');
  // 未进入存档、标题遮罩可见、顶栏不可见或找不到锚点时都不显示腐按钮
  const inGame = !overlay && typeof S !== 'undefined' && !!S && !!host && !host.hidden && host.getClientRects().length > 0 && !!anchor;
  // 锚点可视矩形；下面的遮挡判断与定位共用
  const r = inGame ? anchor.getBoundingClientRect() : null;
  // 用锚点中心点的最上层元素判断是否被其他窗口（炼妖壶、设置、弹窗等）盖住
  // 被盖住时腐按钮不能浮在上面挡住游戏界面
  const topEl = r ? document.elementFromPoint(Math.round(r.left + r.width / 2), Math.round(r.top + r.height / 2)) : null;
  // 最上层不是锚点自身或其子节点时视为被遮挡
  const covered = !topEl || !(topEl === anchor || anchor.contains(topEl) || topEl.contains(anchor));
  // 不在游戏内时隐藏按钮并收起弹窗
  if (!inGame) {
    // 隐藏悬浮按钮
    fab.style.display = 'none';
    // 弹窗存在时一并收起，防止遮罩残留
    const panel = document.getElementById('yp-caff-float');
    // 有弹窗就关闭
    if (panel) panel.classList.remove('on');
    // 清掉选中描边
    fab.style.outline = '';
    // 不再计算位置
    return;
  }
  // 被游戏其他窗口盖住时只隐藏按钮；此时可能是本模组弹窗打开，不能关掉它
  if (covered) {
    // 隐藏悬浮按钮
    fab.style.display = 'none';
    // 清掉选中描边
    fab.style.outline = '';
    // 保持弹窗原状
    return;
  }
  // 始终挂在 body 下，避免被游戏重绘或按钮列裁掉后消失
  if (fab.parentElement !== document.body) document.body.appendChild(fab);
  // 首次对齐时写基础定位与交互样式；后续轮询只更新位置和尺寸
  if (!fab.__ypStyled) {
    // 记录已初始化
    fab.__ypStyled = true;
    // 固定定位，层级高于游戏界面
    fab.style.position = 'fixed';
    // 保证盖在游戏 UI 之上
    fab.style.zIndex = '2147482999';
    // 用 flex 让单字居中
    fab.style.alignItems = 'center';
    // 水平居中
    fab.style.justifyContent = 'center';
    // 鼠标手型
    fab.style.cursor = 'pointer';
    // 禁止选中文字
    fab.style.userSelect = 'none';
    // 尺寸按内容盒计算，方便精确写成锚点尺寸
    fab.style.boxSizing = 'border-box';
    // 轻微透明，和原版按钮一致
    fab.style.opacity = '.92';
  }
  // 显示按钮
  fab.style.display = 'inline-flex';
  // 锚点计算样式，用于复制配色、字体与描边
  const cs = window.getComputedStyle(anchor);
  // 近似缩放比：可视高度 / 布局高度，用来把字号换算成可视像素
  const zoom = anchor.offsetHeight > 0 ? r.height / anchor.offsetHeight : 1;
  // 宽度与「时」按钮一致
  fab.style.width = Math.round(r.width) + 'px';
  // 高度与「时」按钮一致
  fab.style.height = Math.round(r.height) + 'px';
  // 字号跟随锚点并乘上缩放比；拿不到时按高度一半兜底
  const fs = parseFloat(cs.fontSize) || 0;
  // 写回字号
  fab.style.fontSize = Math.round(fs > 0 ? fs * zoom : r.height / 2) + 'px';
  // 行高压成 1，避免单字被挤偏
  fab.style.lineHeight = '1';
  // 去掉内边距，尺寸完全由宽高决定
  fab.style.padding = '0';
  // 去掉外边距
  fab.style.margin = '0';
  // 字体与原生按钮一致
  fab.style.fontFamily = cs.fontFamily;
  // 字重一致
  fab.style.fontWeight = cs.fontWeight;
  // 文字颜色一致
  fab.style.color = cs.color;
  // 描边复制锚点的上边框颜色与宽度
  fab.style.border = (cs.borderTopWidth || '1px') + ' ' + (cs.borderTopStyle || 'solid') + ' ' + (cs.borderTopColor || '#5a5058');
  // 圆角一致
  fab.style.borderRadius = cs.borderRadius;
  // 背景优先用锚点的贴图，否则用底色
  fab.style.background = cs.backgroundImage !== 'none' ? cs.backgroundImage : cs.backgroundColor;
  // 内阴影与外发光一并复制
  fab.style.boxShadow = cs.boxShadow;
  // 背景不越出圆角
  fab.style.backgroundClip = 'padding-box';
  // 与「时」按钮的间距，取按钮高度的一成
  const gap = Math.max(2, Math.round(r.height * 0.1));
  // 默认放在「时」正下方
  let top = r.bottom + gap;
  // 下方放不下时改放到「时」上方，避免出屏
  if (top + r.height > window.innerHeight - 4) top = r.top - r.height - gap;
  // 左边界与「时」按钮对齐，同时兜底不出屏
  const left = Math.max(2, Math.min(r.left, window.innerWidth - r.width - 2));
  // 应用纵向位置，兜底不小于 2px
  fab.style.top = Math.round(Math.max(2, top)) + 'px';
  // 应用横向位置
  fab.style.left = Math.round(left) + 'px';
  // 记录当前锚点，供下一轮判断是否还需要重新查找
  fab.__ypAnchor = anchor;
}

// 在页面左侧挂载悬浮按钮与面板；只执行一次
function ypCaffMountFloat() {
  // 非浏览器环境或已挂载时跳过
  if (typeof document === 'undefined' || !document.body || document.getElementById('yp-caff-fab')) return;
  // 清掉可能残留的旧定时器，避免重复挂载后多份轮询
  if (YP_CAFF_FAB_TIMER) clearInterval(YP_CAFF_FAB_TIMER);
  // 面板轮询同样先清理
  if (YP_CAFF_DRAW_TIMER) clearInterval(YP_CAFF_DRAW_TIMER);
  // 左侧悬浮按钮
  const fab = document.createElement('button');
  // 按钮类型
  fab.type = 'button';
  // 固定 id 供重复检查
  fab.id = 'yp-caff-fab';
  // 模组样式类，具体外观由脚本按「时」按钮复制
  fab.className = 'yp-caff-fab';
  // 悬停说明
  fab.title = '腐化词条保护';
  // 只显示一个腐字
  fab.textContent = '腐';
  // 浮动面板
  const panel = document.createElement('div');
  // 固定 id
  panel.id = 'yp-caff-float';
  // 样式类：作为居中弹窗的遮罩
  panel.className = 'yp-caff-float';
  // 面板内是弹窗外壳与内容容器
  panel.innerHTML = ypCaffFloatHtml();
  // 先挂面板再挂按钮，保证按钮始终可点
  document.body.appendChild(panel);
  // 挂按钮
  document.body.appendChild(fab);
  // 点击按钮展开或收起
  fab.addEventListener('click', ev => {
    // 阻止冒泡
    ev.preventDefault();
    // 阻止游戏处理
    ev.stopPropagation();
    // 当前是否已展开
    const on = !panel.classList.contains('on');
    // 应用开关
    ypCaffFloatToggle(on);
  });
  // 点击遮罩空白处关闭弹窗，点击弹窗内容不穿透到游戏页面
  panel.addEventListener('click', ev => {
    // 阻止游戏页面接收点击
    ev.stopPropagation();
    // 只有点在遮罩本身而不是弹窗内部时才关闭
    if (ev.target === panel) ypCaffFloatToggle(false);
  });
  // 读取上次保存的洗练目标
  ypCaffPickLoad();
  // 初始对齐「时」按钮，然后渲染一次内容
  ypCaffAlignFab(fab);
  // 按钮状态随时可用
  ypCaffFloatDraw();
  // 页面布局变化时持续校正按钮位置
  YP_CAFF_FAB_TIMER = setInterval(() => ypCaffAlignFab(fab), 800);
  // 面板展开时轮询当前装备，切换装备后同步刷新词条列表
  YP_CAFF_DRAW_TIMER = setInterval(() => {
    // 收起状态不需要检查
    if (!panel.classList.contains('on')) return;
    // 当前蚀刻装备
    const it = ypCaffSmithItem(null);
    // 装备 id、当前腐化词条、已锁词条与提示文案共同构成签名；否则新提示会被 400ms 轮询重绘冲掉
    const sig = it
      ? [it.id, (it.abyss && Array.isArray(it.abyss.caff) ? it.abyss.caff : []).join(','), ypCaffLocks(it).join(','), YP_CAFF_WASH.msg].join('|')
      : 'none|' + YP_CAFF_WASH.msg;
    // 签名变化时重绘面板
    if (sig !== panel.__ypCaffSig) {
      // 记录本次签名，避免重复重绘
      panel.__ypCaffSig = sig;
      // 重新生成词条行
      ypCaffFloatDraw();
    }
  }, 400);
}

// 收集角色与账号仓库里的装备，用于读档后恢复
function ypCaffItems() {  // 用对象引用去重
  const seen = new Set();
  // 保存结果
  const out = [];
  // 添加一个物品池
  const addPool = pool => {
    // 只处理数组或对象值集合
    if (!pool) return;
    // 数组直接遍历，对象则取所有值
    const list = Array.isArray(pool) ? pool : Object.values(pool);
    // 逐个加入
    for (const it of list) {
      // 只接受尚未处理的物品对象
      if (!it || typeof it !== 'object' || seen.has(it)) continue;
      // 标记并加入
      seen.add(it);
      out.push(it);
    }
  };
  // 当前角色装备、背包和个人仓库
  if (typeof S !== 'undefined' && S) {
    // 身上装备按槽位对象保存
    addPool(S.equip);
    // 背包数组
    addPool(S.inv);
    // 个人仓库数组
    addPool(S.stash);
  }
  // 账号共享仓库与神话仓库
  if (typeof A !== 'undefined' && A) {
    // 共享仓库按页签二维数组保存
    if (A.shared && Array.isArray(A.shared.tabs)) for (const tab of A.shared.tabs) addPool(tab);
    // 神话仓库也是物品数组
    if (A.myth && Array.isArray(A.myth.vault)) addPool(A.myth.vault);
  }
  // 返回物品列表
  return out;
}

// 读档后恢复单件装备缺失的锁定词条
function ypCaffRestoreItem(it) {
  // 读取锁列表
  const locks = ypCaffLocks(it);
  // 没有锁时无需处理
  if (!locks.length) return false;
  // 深渊数据或腐化标记不存在时不凭空重建
  const a = it.abyss;
  // 只处理已腐化且仍有词条数组的装备
  if (!a || a.cor !== 1 || !Array.isArray(a.caff)) return false;
  // 当前词条允许超过两条，以兼容不封顶模式
  const current = ypCaffValidList(a.caff, 99);
  // 已有的 caffx 备份也参与一致性检查
  const backup = Array.isArray(it.caffx) ? ypCaffValidList(it.caffx, 99) : null;
  // 备份是否与当前列表逐字一致
  const backupSame = !backup || (backup.length === current.length && backup.every((k, i) => k === current[i]));
  // 所有锁定项都还在时不调整词条顺序，但仍需修复过期的 caffx
  if (locks.every(k => current.includes(k))) {
    // 备份一致才真正无需修改
    if (backupSame) return false;
    // 把旧备份同步为当前最终结果
    it.caffx = current.slice();
    // 表示有修改
    return true;
  }
  // 缺失锁定项时按锁配置恢复；锁配置随物品持久化，本身就是玩家获得过该词条的证据
  const next = ypCaffMerge(current, [], current, locks);
  // 恢复结果与当前完全一致时无需改写
  const sameNow = next.length === current.length && next.every((k, i) => k === current[i]);
  // 完全无需恢复时不改写词条与孔位
  if (sameNow) return false;
  // 写回最终列表
  a.caff = next;
  // 已存在 caffx 时同步，防止护肝合集之后用旧备份覆盖
  if (Array.isArray(it.caffx)) it.caffx = next.slice();
  // 只有持久化字段能确定基础孔数时才同步孔位
  if (Number.isInteger(it.sockBase) || Number.isInteger(it.holeSock)) {
    // 当前孔数组长度
    const sockLen = Array.isArray(it.sock) ? it.sock.length : 0;
    // 优先用 sockBase，其次用已记录的额外孔数反推基础孔
    const base = Number.isInteger(it.sockBase) ? Math.max(0, it.sockBase) : Math.max(0, sockLen - it.holeSock);
    // 同步缺失孔位；字段都缺失时宁可不改，避免把当前孔数当基础孔而多补空孔
    ypCaffSyncSockets(it, next, base);
  }
  // 表示有修改
  return true;
}

// 恢复全部仓库物品；persist 为 false 时只修内存，供 beforeSave 在序列化前调用
function ypCaffRestoreAll(persist) {
  // 修改计数
  let changed = 0;
  // 逐件处理
  for (const it of ypCaffItems()) if (ypCaffRestoreItem(it)) changed++;
  // 没有变化时不刷新、不存档
  if (!changed) return 0;
  // 词条影响属性，恢复后重算面板
  try {
    // 游戏属性刷新函数存在时调用
    if (typeof refreshStats === 'function') refreshStats();
  } catch (e) {}
  // 保存前事件里不能再次调用 save，避免递归；正常读档恢复才立即保存
  // 正常读档恢复才立即保存
  if (persist !== false) {
    // 立即保存恢复结果；走统一入口，保护态下不写档
    try {
      // 统一存档入口会处理 expRestoreFail 与 save 缺失
      ypSaveGame();
    } catch (e) {}
    // 刷新铁匠与背包显示
    try {
      // 游戏界面重绘函数存在时调用
      if (typeof markAll === 'function') markAll();
    } catch (e) {}
  }
  // 返回修改件数
  return changed;
}

// 读档事件：等护肝合集的 afterLoad 同步回调和 caffx 恢复结束后再执行
function ypCaffAfterLoad() {
  // 取消尚未执行的旧定时器
  if (YP_CAFF_LOAD_TIMER) clearTimeout(YP_CAFF_LOAD_TIMER);
  // 延迟到本轮读档事件全部结束
  YP_CAFF_LOAD_TIMER = setTimeout(() => {
    // 清空定时器编号
    YP_CAFF_LOAD_TIMER = 0;
    // 读档后其他模组可能重新包装函数，重新确认自己位于最外层
    ypCaffEnsureWrapped();
    // 恢复缺失的锁定项
    ypCaffRestoreAll();
  }, 0);
}

// 刷新游戏蚀刻页；优先整页重绘以重建插槽内容
function ypCaffRefreshUi() {
  // markAll 会重画游戏页面并刷新装备显示
  if (typeof markAll === 'function') {
    try {
      markAll();
    } catch (e) {}
  }
  // 没有 markAll 时使用官方界面刷新接口
  else {
    try {
      if (typeof IAP !== 'undefined' && IAP.ui && typeof IAP.ui.refresh === 'function') IAP.ui.refresh('etch');
    } catch (e) {}
  }
  // 浮动面板没挂在游戏插槽里，重绘游戏页面后需要自行更新
  ypCaffFloatDraw();
}

// 注入蚀刻页区块样式；ypStyle 在主面板未打开时也可独立调用
function ypCaffStyle() {
  // 浏览器环境才可操作文档
  if (typeof document === 'undefined' || !document.getElementById || !document.head) return;
  // 复用项目统一的 #yfp-style，样式表内已包含 yp-caff 规则
  ypStyle();
  // 面板自带滚动会和外层容器形成双滚动条，区块内部只允许原生页面滚动
  if (!document.getElementById('yp-caff-style')) {
    // 建样式节点
    const st = document.createElement('style');
    // id
    st.id = 'yp-caff-style';
    // 区块本身不产生第二层滚动，弹窗内部列表保留自己的滚动
    st.textContent = '[data-caff-panel]{overflow:visible!important;max-height:none!important}';
    // 挂到 head
    document.head.appendChild(st);
  }
}

// 取得蚀刻页当前真实物品；ctx.item 可能只是 IAP 快照
function ypCaffSmithItem(ctx) {
  // 优先调用游戏当前选中物品函数
  try {
    // 蚀刻页选中的真实物品
    if (typeof smithItem === 'function') {
      // 拿到就返回
      const it = smithItem();
      // 有物品直接使用
      if (it) return it;
    }
  } catch (e) {}
  // 没有选中真实物品时，自动挑一件可蚀刻的装备兜底
  return ypCaffAutoBagItem();
}

// 从背包、个人仓库、共享仓库里挑第一件可被游戏蚀刻的装备
function ypCaffAutoBagItem() {
  // 游戏可蚀刻判定缺失时无法筛选
  if (typeof abyssEtchable !== 'function') return null;
  // 遍历所有物品池
  for (const it of ypCaffItems()) {
    // 只保留游戏认可的蚀刻目标
    if (!it || !abyssEtchable(it)) continue;
    // 已腐化完成的没有可洗练词条，跳过
    if (it.abyss && it.abyss.cor === 1) continue;
    // 返回第一件可用于洗练的物品
    return it;
  }
  // 没有可用物品
  return null;
}

// 点击按钮时解析可写入的真实物品引用
function ypCaffWriteTarget(ctx, displayItem) {
  // 先取当前选中的真实物品
  const current = ypCaffSmithItem(null);
  // 上下文记录的物品 id
  const expectedId = ctx && ctx.item && ctx.item.id;
  // 当前物品匹配时直接使用
  if (current && (!expectedId || current.id === expectedId)) return current;
  // 官方物品接口可以按 id 找到背包或仓库里的实际物品
  if (expectedId && typeof MOD !== 'undefined' && MOD.item) return { id: expectedId };
  // 没有其他办法时返回展示对象；若它是快照，官方接口仍可按自身 id 定位
  return displayItem;
}

// 注册蚀刻页区块和读档恢复
function ypCaffInit() {
  // 等其他晚加载脚本完成同步包装后再包一层，确保本模组最终位于外层
  setTimeout(() => ypCaffEnsureWrapped(), 0);
  // 左侧悬浮按钮与面板；不依赖游戏插槽，避免页面层级差异导致找不到区块
  try {
    // 浏览器环境才挂载
    if (typeof document !== 'undefined') ypCaffMountFloat();
  } catch (e) {}
  // 注册读档后的延迟恢复
  if (typeof IAP !== 'undefined' && IAP.on && !YP_CAFF_LOAD_BOUND) {
    // 先监听读档完成
    IAP.on('afterLoad', ypCaffAfterLoad);
    // 序列化前再核对一次 caffx，避免把与当前锁定结果不一致的旧备份落盘
    IAP.on('beforeSave', () => ypCaffRestoreAll(false));
    // 两条都注册成功后才置位；中途失败保留重试机会（afterLoad 本身幂等）
    YP_CAFF_LOAD_BOUND = true;
  }
}
