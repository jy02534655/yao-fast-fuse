/* ---------- 第 1 步：批量定向合成提质 ---------- */
// 读取一只妖灵的三维资质，缺失时按 0 处理
function ypQualityApt(s) {
  // 资质数组有效时直接返回
  if (s && Array.isArray(s.apt)) return s.apt;
  // 缺失数据使用三个 0，避免排序出现 NaN
  return [0, 0, 0];
}
// 统计妖灵自带的秘技数量；秘技会占用合成后的词条池，未选秘技越多越不适合作为提质材料
function ypQualityMiCount(s) {
  // 没有词条数组时按 0 处理
  if (!s || !Array.isArray(s.sk)) return 0;
  // 兼容 {k,hi} 与字符串两种结构，只统计秘技 / 鸣
  return s.sk.reduce((n, x) => {
    // 当前词条 key
    const k = x && typeof x === 'object' ? x.k : x;
    // 仅统计有效秘技
    return n + (k && ypIsMi(k) ? 1 : 0);
  }, 0);
}
// 提质模块读取词条 key：兼容游戏对象与旧测试字符串，不改变全局 ypHit 的结构约定
function ypQualityEntryKey(x) {
  // 对象取 k，字符串本身就是 key
  return x && typeof x === 'object' ? x.k : x;
}
// 当前材料是否有指定目标的可用档位；高级目标必须带 hi
function ypQualityHas(s, k) {
  // 需要的档位由目标逐条配置决定
  const needHi = ypHiReq(k);
  // 扫描材料词条
  return (s && s.sk || []).some(x => {
    // key 不匹配直接跳过
    if (ypQualityEntryKey(x) !== k) return false;
    // 高级目标检查对象上的 hi；字符串词条不可能是高级
    return !needHi || !!(x && typeof x === 'object' && x.hi);
  });
}
// 单只材料的有效目标命中；高级目标不能被普通版本冒充
function ypQualityHitN(s, T) {
  // 逐条目标使用提质自己的兼容读取
  return T.reduce((n, k) => n + (ypQualityHas(s, k) ? 1 : 0), 0);
}
// 非目标秘技与杂灵技数量：目标命中相同时，优先更干净、少占格的材料
function ypQualityJunk(s, T) {
  // 目标 key 集合只用于排除已选目标
  const set = new Set(T);
  // 分类计数
  let mi = 0, ling = 0;
  // 扫描现有词条
  for (const x of (s && s.sk) || []) {
    // 读取兼容 key
    const k = ypQualityEntryKey(x);
    // 空词条跳过
    if (!k) continue;
    // 目标词条不算杂质
    if (set.has(k)) continue;
    // 秘技单独计数，因为会占用夺魂 / 秘技格
    if (ypIsMi(k)) mi++;
    // 其余按普通杂灵技计数
    else ling++;
  }
  // 返回两类杂质与总词条数
  return { mi, ling, all: mi + ling, skN: (s && s.sk || []).length };
}
// 主灵排序：只看玩家选择的成长 / 资质方向，确保数值最好的一只作为连续培养核心
function ypQualityCoreCompare(a, b, q) {
  // 成长 / 资质评分高者优先
  const diff = ypQualityScore(b, q.mode) - ypQualityScore(a, q.mode);
  // 评分不同直接决定顺序
  if (diff) return diff;
  // id 保证顺序稳定
  return String(a.id).localeCompare(String(b.id));
}
// 副灵排序：先看能否提供有效目标，再减少范围外秘技和杂词条，最后比较成长 / 资质
function ypQualityCompare(a, b, q, T) {
  // 两只的目标命中只计算一次，避免排序中反复扫描
  const ha = ypQualityHitN(a, T), hb = ypQualityHitN(b, T);
  // 有效命中高的副灵优先，不能让大量无目标材料挤掉稀有技能来源
  if (ha !== hb) return hb - ha;
  // 计算非目标秘技与普通杂词条
  const ja = ypQualityJunk(a, T), jb = ypQualityJunk(b, T);
  // 同命中时，范围外秘技最少优先，降低杂秘技占格和继续顶技能的压力
  if (ja.mi !== jb.mi) return ja.mi - jb.mi;
  // 再比较普通杂灵技
  if (ja.ling !== jb.ling) return ja.ling - jb.ling;
  // 技能合适程度相同时，才按成长 / 资质挑选副灵
  const diff = ypQualityScore(b, q.mode) - ypQualityScore(a, q.mode);
  // 评分不同直接决定顺序
  if (diff) return diff;
  // id 保证顺序稳定
  return String(a.id).localeCompare(String(b.id));
}
// 提质候选排序分：成长与总资质并重，具体口径由玩家切换
function ypQualityScore(s, mode) {
  // 三维资质
  const apt = ypQualityApt(s);
  // 成长值
  const g = Number(s && s.g) || 0;
  // 资质总和
  const aptSum = (Number(apt[0]) || 0) + (Number(apt[1]) || 0) + (Number(apt[2]) || 0);
  // 单项最高值，辅助保留各维上限
  const aptPeak = Math.max(Number(apt[0]) || 0, Number(apt[1]) || 0, Number(apt[2]) || 0);
  // 成长优先：成长占绝对主导，同成长再比资质
  if (mode === 'growth') return g * 1000000 + aptSum * 10 + aptPeak;
  // 资质优先：三维总和主导，成长只做平手项
  if (mode === 'apt') return aptSum * 100 + g * 10;
  // 综合：高成长与高总资质共同决定，避免只盯单项
  return g * 10000 + aptSum * 5 + aptPeak * 0.2;
}
// 当前流程中不能被批量合成消耗的固定对象；exceptIds 只放行允许继续培养的当前主灵
function ypQualityFixedIds(exceptIds) {
  // 保护 id 集合
  const ids = new Set();
  // 当前选中的底子与手动置顶底子始终受保护，不能因为它是主灵就被放行
  [YP.baseId, YP.basePinnedId].forEach(id => { if (id) ids.add(id); });
  // 当前手动材料
  if (YP.mateId) ids.add(YP.mateId);
  // 普通炼妖当前结果
  if (YP.result && YP.result.child && YP.result.child.id) ids.add(YP.result.child.id);
  // 一键毕业正在使用或暂停时的底子
  if (YP.grad && YP.grad.baseId) ids.add(YP.grad.baseId);
  // 本轮历史产物默认全部保护，只有显式指定的当前主灵可以继续参与
  (YP.quality.outputs || []).forEach(o => { if (o && o.id && !(exceptIds && exceptIds.has(o.id))) ids.add(o.id); });
  // 已提交的副灵和旧主灵默认防重用，只有本轮即将执行的 id 快照可以例外
  (YP.quality.usedIds || []).forEach(id => { if (id && !(exceptIds && exceptIds.has(id))) ids.add(id); });
  // 返回集合
  return ids;
}
// 判断一只妖灵能否作为批量提质材料
function ypQualityEligible(s, fixedIds) {
  // 无效对象直接排除
  if (!s || !s.id) return false;
  // 收藏、誓约绑定、画押对象都不自动消耗
  if (s.keep || s.bind || s.lock) return false;
  // 魂不作为普通合成材料
  if (ypIsSoul(s)) return false;
  // 当前流程对象与已产出候选不消耗
  if (fixedIds && fixedIds.has(s.id)) return false;
  // 副灵沿用底子筛选口径：只认手动「限制材料种族」或手动五行；目标成品种族是炼妖期望，不筛提质材料
  if (!ypBaseRaceOk(s)) return false;
  // 通过全部保护条件
  return true;
}
// 评估一组三只：共同目标自动继承，其余已有目标来源最多手选 3 条；鸣只能后续夺魂
function ypQualityTrio(trio, T) {
  // 鸣不进入普通合成的自动 / 手选承诺，避免向游戏传入无效词条
  const synthT = T.filter(k => !ypIsMing(k));
  // 三只共同拥有的 key 按游戏规则自动继承，不能再次作为手选参数
  const auto = synthT.filter(k => trio.length && trio.every(s => (s.sk || []).some(x => ypQualityEntryKey(x) === k)));
  // 自动继承集合，避免重复计算手选
  const autoSet = new Set(auto);
  // 非共同目标才允许手选；这里只表示有 key 来源，高级档位另由 hiMiss 提示
  const source = synthT.filter(k => !autoSet.has(k) && trio.some(s => (s.sk || []).some(x => ypQualityEntryKey(x) === k)));
  // 手选最多 3 条，按当前目标顺序选择，保证预览与实际传参一致
  const manual = source.slice(0, 3);
  // 本次可确保继承 key 的目标总数，不包含只能夺魂的鸣，也不等于最终档位全部达标
  const ensuredN = auto.length + manual.length;
  // 三只完全没有 key 来源的目标，后续只能靠批命等其他路径
  const missing = synthT.filter(k => !autoSet.has(k) && !source.includes(k));
  // 有 key 但缺少所需高级来源的目标：合成后必须复核高级档位
  const hiMiss = synthT.filter(k => ypHiReq(k) && !trio.some(s => ypQualityHas(s, k)));
  // 有来源但超出 3 条手选上限的目标
  const overflow = source.filter(k => !manual.includes(k));
  // 已选鸣单独计数，提示仍需夺魂，不误报为普通合成缺失
  const mingN = T.filter(k => ypIsMing(k)).length;
  // 期望资质与成长只用于展示和平手比较
  const exApt = ypSynthApt(trio);
  // 成长取三只最高
  const exG = ypSynthG(trio);
  // 非目标秘技比普通杂灵技更影响容量，排序时给予更高惩罚
  const junk = trio.reduce((n, s) => { const j = ypQualityJunk(s, T); return n + j.mi * 30 + j.ling; }, 0);
  // 组内有效命中总和包含鸣，优先把已有目标进度集中到产物
  const hitN = trio.reduce((n, s) => n + ypQualityHitN(s, T), 0);
  // 返回计划与预览所需的全部指标
  return { trio, auto, manual, ensuredN, missing, hiMiss, overflow, mingN, exApt, exG, junk, hitN };
}
// 严格按业务优先级比较两个组合，避免加权分数让次要属性反转目标覆盖
function ypQualityTrioBetter(a, b, qualityA, qualityB) {
  // 比较项：正数表示 A 更好，负数表示 B 更好
  const pairs = [
    [a.ensuredN, b.ensuredN],
    [a.auto.length, b.auto.length],
    [b.missing.length, a.missing.length],
    [b.hiMiss.length, a.hiMiss.length],
    [b.overflow.length, a.overflow.length],
    [a.hitN, b.hitN],
    [b.junk, a.junk],
    [qualityA, qualityB],
  ];
  // 找到第一个不同的指标并决定胜负
  for (const pair of pairs) if (pair[0] !== pair[1]) return pair[0] > pair[1];
  // 全部相同时保留先枚举的稳定组合
  return false;
}
// 固定高数值主灵，枚举两只技能合适的副灵；副灵池限制 30 只，避免全壶立方枚举
function ypQualityBestTrio(coreAndMates, T, q, core) {
  // 主灵必须存在，至少还要两只副灵
  if (!core || coreAndMates.length < 3) return null;
  // 副灵已经按目标来源和干净程度排序，最多取前 30 只，组合数 435
  const pool = coreAndMates.slice(1, 31);
  // 最佳组合
  let best = null;
  // 枚举所有两只副灵的不重复组合
  for (let j = 0; j < pool.length - 1; j++) {
    for (let k = j + 1; k < pool.length; k++) {
      // 主灵始终放在第一位，副灵只负责补技能和减少杂质
      const trio = [core, pool[j], pool[k]];
      // 评估当前组合的目标继承与杂质
      const cand = ypQualityTrio(trio, T);
      // 主灵品质固定，只比较两只副灵的品质分作为最后的平手项
      const quality = ypQualityScore(pool[j], q.mode) + ypQualityScore(pool[k], q.mode);
      // 记录更优组合
      if (!best || ypQualityTrioBetter(cand, best, quality, best.quality)) best = Object.assign({ quality }, cand);
    }
  }
  // 返回最佳组合，trio 第一位保持为主灵
  return best;
}
// 判断该妖灵是否被用户手动移出主灵，自动补足时需要跳过
function ypQualityExcluded(q, id) {
  // 排除表不存在时视为未排除
  if (!q || !Array.isArray(q.excluded)) return false;
  // 命中排除表则不自动选为主灵
  return q.excluded.includes(id);
}
// 计算当前主灵、剩余副灵、可执行次数、预计费用与下一组期望
function ypQualityPlan() {
  // 批量状态
  const q = YP.quality;
  // 壶列表未就绪时使用空数组，保证面板骨架仍可渲染
  const pot = typeof A !== 'undefined' && A && A.yao && Array.isArray(A.yao.pot) ? A.yao.pot : [];
  // 只放行 q.seedIds 指定的当前主灵；当前底子等外部流程保护仍然有效
  const coreExcept = new Set(q.seedIds || []);
  const fixedIds = ypQualityFixedIds(coreExcept);
  // 当前目标与逐条档位决定材料价值；没有目标时退化为按干净程度和品质排序
  const T = ypT();
  // 目标签名变化只影响副灵技能排序，不应无缘无故丢弃已经培养的高数值主灵
  const targetSig = ypTargetSig(YP.targets, YP.onlyHi, YP.loSet, YP.hiSet);
  q.targetSig = targetSig;
  // 所有未受固定保护的对象；上一轮产物受 outputs 保护，不会出现在候选池里
  const pool = pot.filter(s => ypQualityEligible(s, fixedIds));
  // 主灵单独按成长 / 资质排序，不让技能命中把低数值对象推成核心
  const coreRanked = pool.slice().sort((a, b) => ypQualityCoreCompare(a, b, q));
  // 并行主灵数：界面 1–4，未运行时按该数量从高到低补足
  const parallel = Math.max(1, Math.min(4, Math.floor(Number(q.parallel) || 1)));
  // 保存本轮之前锁定的主灵 id；运行中必须保持这批核心不变
  const lockedCoreIds = (q.seedIds || []).slice();
  // 已锁定且仍可用的主灵优先；失效的记录到 invalidSeeds，不自动补，保留槽位等玩家替换
  let seed = [];
  // 清空失效链，逐个判定锁定主灵
  q.invalidSeeds = [];
  lockedCoreIds.forEach((id, i) => {
    // 壶中查找原对象
    const raw = pot.find(s => s.id === id);
    // 不在壶中：消失
    if (!raw) { q.invalidSeeds.push({ idx: i + 1, id, code: 'core_gone' }); return; }
    // 在壶中但不满足提质材料条件：被收藏 / 画押 / 绑定 / 毕业占用
    if (!pool.some(s => s.id === id)) { q.invalidSeeds.push({ idx: i + 1, id, code: 'core_protected' }); return; }
    // 仍可用，进入主灵
    seed.push(raw);
  });
  // 可用主灵按并行数截取
  seed = seed.slice(0, parallel);
  // 无失效链时，旧主灵全部失效且未运行才清空种子；有失效链时保留槽位等玩家显式替换
  if (!seed.length && lockedCoreIds.length && !q.on && !q.invalidSeeds.length) q.seedIds = [];
  // 未运行且无失效链时按并行数补足主灵：仍按成长 / 资质从高到低，不打断运行中的核心
  if (!q.on && !q.invalidSeeds.length && seed.length < parallel) {
    // 已有主灵 id，避免重复
    const have = new Set(seed.map(s => s.id));
    // 逐只补充，直到达到并行数或候选耗尽
    for (const s of coreRanked) {
      // 数量够了就停
      if (seed.length >= parallel) break;
      // 已选过则跳过
      if (have.has(s.id)) continue;
      // 用户手动移出的主灵不再自动补回
      if (ypQualityExcluded(q, s.id)) continue;
      // 加入并行主灵
      seed.push(s); have.add(s.id);
    }
  }
  // 未运行时若剩余材料不够每只主灵 1 + 2 只，自动缩减并行数，避免直接判为不可用
  if (!q.on && seed.length > 1 && Math.floor(pool.length / 3) < seed.length) seed = seed.slice(0, Math.max(1, Math.floor(pool.length / 3)));
  // 存在失效槽位时保持槽位编号稳定：失效 id 继续留在原位置，由 invalidSeeds 单独标记，避免下标压缩后替换入口错位
  if (q.invalidSeeds.length) {
    // 有效主灵游标；seed 按锁定顺序生成，逐个回填未失效槽位
    let sIdx = 0;
    // 按原槽位顺序重建主灵链
    q.seedIds = lockedCoreIds.map((id, i) => {
      // 该槽位是否已失效
      const isInv = q.invalidSeeds.some(v => v.idx === i + 1);
      // 失效槽位保留原 id，等玩家显式替换
      if (isInv) return id;
      // 有效槽位取对应有效主灵；主灵不足时保留原 id
      const core = seed[sIdx];
      // 占用一个有效主灵
      if (core) sIdx++;
      // 回填该槽位
      return core ? core.id : id;
    });
  }
  // 无失效主灵时同步给候选卡片；运行中不可用则保留旧 id，让执行前校验明确停止而不是悄悄换核心
  else if (seed.length) q.seedIds = seed.map(s => s.id);
  // 全部失效时保留原链，槽位编号不变
  else q.seedIds = lockedCoreIds;
  // 主灵 id 集合；其余对象只作为本轮副灵
  const seedIds = new Set(q.seedIds);
  // 副灵按目标来源、干净程度、成长资质排序
  const materials = pool.filter(s => !seedIds.has(s.id)).sort((a, b) => ypQualityCompare(a, b, q, T));
  // 每轮每只主灵各消耗 2 只副灵
  const mateNeed = seed.length * 2;
  // 每只主灵可连续执行的轮数
  const available = mateNeed > 0 ? Math.floor(materials.length / mateNeed) : 0;
  // 每只主灵计划轮数
  const goalRounds = Math.max(0, Math.floor(q.goal || 0));
  // 本次计划总合成次数：并行主灵各跑 goal 轮
  const totalGoal = goalRounds * seed.length;
  // 还差多少次合成
  const goalLeft = Math.max(0, totalGoal - q.done);
  // 考虑剩余目标与材料后还能执行多少轮
  const runN = Math.min(Math.ceil(goalLeft / Math.max(1, seed.length)), available);
  // 每只主灵下一轮的组合
  const trios = [];
  // 有可执行轮次才分配副灵
  if (runN > 0) {
    // 剩余副灵池，逐行移除已占用材料
    let remain = materials.slice();
    // 逐只主灵评估组合
    for (const core of seed) {
      // 剩余不足两只副灵时结束
      if (remain.length < 2) break;
      // 固定主灵，枚举两只副灵，优先确保技能来源和干净程度
      const best = ypQualityBestTrio([core].concat(remain.slice(0, 30)), T, q, core);
      // 无可用组合时结束
      if (!best) break;
      // 记录本行组合
      trios.push(best);
      // 移除本行已占用的材料，避免下一行重复使用
      const used = new Set(best.trio.map(s => s.id));
      remain = remain.filter(s => !used.has(s.id));
    }
  }
  // 下一组预览取第一只主灵的组合
  const next = trios[0] || null;
  // 组合中的三只对象，第一位始终是主灵
  const trio = next ? next.trio : null;
  // 游戏合成费用接口；旧环境使用与普通合成一致的兜底值
  const cost = typeof yaoSynthCost === 'function' ? yaoSynthCost() : { jade: 20, gold: 0 };
  // 魂玉单价
  const jade = Number(cost && cost.jade) || 0;
  // 金币单价
  const gold = Number(cost && cost.gold) || 0;
  // 当前魂玉
  const jadeNow = typeof A !== 'undefined' && A && A.yao ? (Number(A.yao.jade) || 0) : 0;
  // 当前金币
  const goldNow = typeof S !== 'undefined' && S ? (Number(S.gold) || 0) : 0;
  // 每轮全部并行主灵的合计魂玉
  const roundJade = jade * seed.length;
  // 每轮合计金币
  const roundGold = gold * seed.length;
  // 资源是否够下一轮全部并行合成
  const affordable = jadeNow >= roundJade && goldNow >= roundGold;
  // 剩余可承担轮数：某一项费用为 0 时不限制该项
  const jadeGroups = roundJade > 0 ? Math.floor(jadeNow / roundJade) : Infinity;
  // 金币可承担轮数
  const goldGroups = roundGold > 0 ? Math.floor(goldNow / roundGold) : Infinity;
  // 实际可承担轮数
  const affordableN = Math.min(available, jadeGroups, goldGroups);
  // 下一组期望资质来自最佳组合
  const exApt = next ? next.exApt : null;
  // 下一组期望成长来自最佳组合
  const exG = next ? next.exG : 0;
  // 不可执行原因
  let reason = '';
  // 当前主灵失效优先于“计划已完成”提示，避免玩家点继续时才发现核心不可用
  if (!seed.length) reason = lockedCoreIds.length ? '当前主灵已被收藏、选为其他流程底子或不在壶中，已停止；请取消保护、重置计数后重选主灵' : '未受保护的可用妖灵不足 3 只（主灵 1 + 副灵 2）；收藏、画押、魂、当前底子和已产出候选都会排除';
  // 已达到本次计划组数
  else if (goalLeft <= 0) reason = '本次计划组数已完成，可继续选择底子或重新开始一批';
  // 主灵存在但副灵不足
  else if (available <= 0) reason = `每轮需要 ${mateNeed} 只副灵（每只主灵 2 只），当前不足；可补充未保护妖灵或减少并行主灵`;
  // 组合没有覆盖全部并行主灵
  else if (trios.length < seed.length) reason = `有 ${seed.length} 只并行主灵，但只凑出 ${trios.length} 组材料；可补充未保护妖灵或减少并行主灵`;
  // 资源不足
  else if (!affordable) reason = `每轮需要魂玉 ${roundJade} / 金币 ${roundGold}（${seed.length} 只主灵合计），当前不足，不会开始下一轮`;
  // 返回视图与执行共用的计划
  return { ok: trios.length === seed.length && affordable && goalLeft > 0, reason, pot, pool, T, seed, materials, available, runN, trio, next, trios, parallel, goalRounds, totalGoal, mateNeed, roundJade, roundGold, cost: { jade, gold }, jadeNow, goldNow, affordable, affordableN, exApt, exG, goalLeft };
}
// 停止批量提质并作废所有已排队回调；code 为结构化停止码，与 stop 文案同时写入
function ypQualityStop(reason, needRender, code) {
  // 批量状态
  const q = YP.quality;
  // 作废旧令牌
  q.tok++;
  // 标记不在运行
  q.on = false;
  // 有定时器就取消
  if (q.timer) clearTimeout(q.timer);
  // 清空定时器编号
  q.timer = 0;
  // 记录停止原因与结构化停止码；空字符串表示静默停止，不清 stopCode
  if (reason) { q.stop = reason; q.stopCode = code || ''; }
  // 需要时重画当前页面
  if (needRender && YP.open) ypRender();
}
// 清空批量作业与候选；读档 / 重置时调用，不能把旧 id 带到新存档
function ypQualityReset(clearOutputs) {
  // 先停止旧作业，不触发重绘
  ypQualityStop('', false);
  // 清执行计数
  YP.quality.done = 0;
  // 清成功计数
  YP.quality.ok = 0;
  // 清失败计数
  YP.quality.fail = 0;
  // 清停止原因与结构化停止码
  YP.quality.stop = '';
  YP.quality.stopCode = '';
  // 清当前主灵；下次按成长 / 资质重新选择；失效链一并清掉（重置主灵链不属于失效处理）
  YP.quality.seedIds = [];
  // 清失效主灵链状态
  YP.quality.invalidSeeds = [];
  // 退出主灵替换态
  YP.quality.replaceSeedIdx = 0;
  // 已提交副灵记录
  YP.quality.usedIds = [];
  // 明确要求时才清候选；清之前把旧产物迁移到「上一批」供找回，不再受保护；读档 / 总重置不能带走旧档 id
  if (clearOutputs) {
    // 保存上一批产物
    YP.quality.lastBatchOutputs = (YP.quality.outputs || []).slice();
    // 清空当前批产物
    YP.quality.outputs = [];
  }
}
// 开始一批定向合成；调用前由点击事件完成二次确认
function ypQualityStart() {
  // 批量状态
  const q = YP.quality;
  // 防止重复启动
  if (q.on) return false;
  // 普通炼妖运行中不能同时消耗壶
  if (YP.running) { YP.note = '请先暂停普通炼妖，再开始批量提质'; YP.noteKind = 'bad'; ypRender(); return false; }
  // 一键毕业或暂停会话都不能与批量合成混用同一批底子
  if (YP.grad.on || YP.grad.paused) { YP.note = '请先结束或继续完成当前毕业流程，再开始批量提质'; YP.noteKind = 'bad'; ypRender(); return false; }
  // 批命直写进行中不能启动
  if (YP.bw > 0) { YP.note = '批命写入进行中，请先停止写入'; YP.noteKind = 'bad'; ypRender(); return false; }
  // 概率实验会回滚壶，不能并发
  if (YP.expBusy) { YP.note = '概率对照实验运行中，请等待实验结束'; YP.noteKind = 'bad'; ypRender(); return false; }
  // 一键凑秘技正在运行：两条自动流程不能同时消耗壶，提示先停止对方
  if (YP.mi.on) { YP.note = '自动凑秘技正在运行，请先停止再开始提质'; YP.noteKind = 'bad'; ypRender(); return false; }
  // 中途停止或失败后继续时保留已执行 / 成功计数，确保总次数不超过并行计划；完成后重启才归零
  if (q.done >= Math.max(1, Math.floor(q.goal) || 1) * Math.max(1, (q.seedIds || []).length || Math.floor(q.parallel) || 1)) { q.done = 0; q.ok = 0; }
  // usedIds 不在续跑时清空：即使壶数据暂时滞后，也不能重复提交已用过的 id
  // 本次点击后的连续失败计数清零，历史成功数在续跑时保留
  q.fail = 0;
  // 停止原因与结构化停止码清空
  q.stop = '';
  q.stopCode = '';
  // 取实时计划
  const plan = ypQualityPlan();
  // 有失效主灵链时不自动恢复：保留失效行等玩家显式替换后再启动
  if ((q.invalidSeeds || []).length) { YP.note = '当前主灵链存在失效行，请先替换主灵或启用空链后再启动'; YP.noteKind = 'bad'; ypRender(); return false; }
  // 材料或费用不足时不进入运行态
  if (!plan.ok) { YP.note = plan.reason || '当前无法批量合成'; YP.noteKind = 'bad'; ypRender(); return false; }
  // 启动时再次锁定 plan 中仍然可用的高数值主灵
  q.seedIds = plan.seed.map(s => s.id);
  // 标记运行
  q.on = true;
  // 新作业令牌
  const tok = ++q.tok;
  // 清掉通用二次确认状态
  YP.arm = '';
  // 清确认倒计时
  ypArmClear();
  // 开始提示：并行主灵各自连续培养，互不串联
  YP.note = `连续提质开始：${q.seedIds.length} 只并行主灵，各 ${q.goal} 轮（每轮主灵 + 2 只副灵）；产物仅本批保护，不会自动收藏`;
  // 提示颜色
  YP.noteKind = 'good';
  // 先显示运行状态
  ypRender();
  // 延迟执行第一轮，让按钮状态先更新并避免同步重入
  q.timer = setTimeout(() => ypQualityTick(tok), 120);
  // 返回已启动
  return true;
}
// 执行一轮（每只主灵各合成一次）并安排下一轮；每次都会重新读取妖灵和资源
function ypQualityTick(tok) {
  // 批量状态
  const q = YP.quality;
  // 清掉已触发的定时器编号
  q.timer = 0;
  // 过期回调直接作废
  if (!q.on || tok !== q.tok) return;
  // 关闭面板、切模式或离开提质页后立即停止
  if (!YP.open || YP.tuoMode || YP.step !== 1) { ypQualityStop('已离开提质页，批量合成停止', true, 'left_page'); return; }
  // 启动时的并行主灵数；计划缩容说明材料已不够，直接停止
  const expectN = (q.seedIds || []).length;
  // 实时计划会重新排除已消耗材料、已产出候选并核算剩余轮数
  const plan = ypQualityPlan();
  // 主灵校验优先于“计划已完成”：先按 invalidSeeds 区分失效类型，再兼容运行中数量 / ID 变化
  const inv = q.invalidSeeds || [];
  // 有失效链时按核心问题停止，避免被总次数或材料不足抢先覆盖
  if (inv.length) {
    // 全部消失归为 core_gone，被占用归为 core_protected，混合时取更具体的 protected
    const allGone = inv.every(v => v.code === 'core_gone');
    q.on = false;
    q.stop = allGone ? '当前主灵已不在壶中，已停止；请替换主灵后继续' : '当前主灵已被收藏、画押、绑定或毕业占用，已停止；请解除占用或替换主灵';
    q.stopCode = allGone ? 'core_gone' : 'core_protected';
    YP.note = q.stop;
    YP.noteKind = 'bad';
    ypRender();
    return;
  }
  // 运行中主灵数量或 ID 变化也按核心问题停止
  if (!plan.seed.length || plan.seed.length !== expectN || plan.seed.some(s => !(q.seedIds || []).includes(s.id))) {
    // 核心不在壶中或数量 / ID 变化，统一按核心问题停止
    const coreGone = !plan.seed.length;
    q.on = false;
    q.stop = coreGone ? '当前主灵已不在壶中或全部失效，已停止；请替换主灵后继续' : '当前主灵数量或 ID 已变化，已停止以避免误消耗';
    q.stopCode = coreGone ? 'core_gone' : 'core_changed';
    YP.note = q.stop;
    YP.noteKind = 'bad';
    ypRender();
    return;
  }
  // 主灵正常跑完后才显示计划完成
  if (plan.goalLeft <= 0) { q.on = false; q.stop = '本次计划已完成'; q.stopCode = 'plan_done'; YP.note = `已完成 ${q.ok} 次提质，请到候选列表选择底子`; YP.noteKind = 'good'; ypRender(); return; }
  // 每只主灵都要有组合且资源够本轮，否则按材料 / 费用停止
  if (plan.trios.length < expectN || !plan.affordable) {
    // 费用不足单独归类，其余归为副灵 / 组合不足
    const costLack = !plan.affordable;
    q.on = false;
    q.stop = plan.reason || '没有可继续合成的组合';
    q.stopCode = costLack ? (!plan.jadeNow || plan.roundJade > plan.jadeNow ? 'no_jade' : 'no_gold') : 'no_mate';
    YP.note = q.stop;
    YP.noteKind = 'warn';
    ypRender();
    return;
  }
  // 执行前按最新目标重新评估每行组合，避免提示或手选列表使用过期档位
  const T = ypT();
  // 每行合成后的新主灵；未成功执行的行保留原主灵
  const nextSeeds = plan.seed.map(s => s.id);
  // 失败原因；任意一行失败就整批停止
  let failMsg = '';
  // 逐只主灵执行一次合成
  for (let i = 0; i < plan.trios.length; i++) {
    // 已失败则不再消耗剩余行
    if (failMsg) break;
    // 用最新目标重算手选条目
    const next = ypQualityTrio(plan.trios[i].trio, T);
    // 本行三只 id 快照
    const ids = next.trio.map(s => s.id);
    // 执行前重新查找三只，防止界面停留期间对象已被外部消耗
    const fresh = ids.map(id => typeof yaoFind === 'function' ? yaoFind(id) : null);
    // 本行 ids 只对它们放行历史产物 / 已提交记录；外部流程保护仍保留
    const currentIds = new Set(ids);
    const fixedIds = ypQualityFixedIds(currentIds);
    // 任一材料失效、被玩家收藏 / 画押或不再满足保护条件就停止
    if (fresh.some(s => !ypQualityEligible(s, fixedIds))) { failMsg = '材料状态已变化，已在执行前停止'; break; }
    // 目标成品种族可用时优先，首领成品种族不能炼妖，退回该行主灵种族
    const spId = ypSynthSp(next.trio);
    // 三只 id 都记录为已提交；下一轮只显式放行新主灵，旧主灵即使数据滞后也不会被重复使用
    ids.forEach(id => { if (!q.usedIds.includes(id)) q.usedIds.push(id); });
    // 调用游戏真实定向合成：只手选这三只中存在来源的最多 3 条目标，共同目标由游戏自动继承
    const r = typeof yaoSynth === 'function' ? yaoSynth(ids, spId, next.manual) : { err: '游戏没有 yaoSynth 接口' };
    // 无论成功失败，这次真实调用都计入已执行次数
    q.done++;
    // 接口报错或没有孩子都视为失败，并立即停止
    if (!r || r.err || !r.child || !r.child.id) {
      // 失败计数加一
      q.fail++;
      // 失败原因统一转成字符串，避免游戏返回非字符串错误对象
      failMsg = `第 ${q.done} 次失败，已停止：${String((r && r.err) || '合成未返回有效产物')}`;
      // 不再执行剩余行
      break;
    }
    // 成功组数加一
    q.ok++;
    // 产物 id 进入本批候选列表并受到保护，但不自动写入游戏收藏；记录产出时该轮主灵 id 作为归属
    if (!q.outputs.some(o => o.id === r.child.id)) q.outputs.push({ id: r.child.id, parentMainId: plan.seed[i].id });
    // 该行新产物成为下一轮主灵；它在 outputs 中的历史保护会因 seedIds 放行
    nextSeeds[i] = r.child.id;
  }
  // 用每行最新主灵继续下一轮
  q.seedIds = nextSeeds;
  // 壶内容已改变
  ypPotDirty();
  // 底子、收藏、合成与毕业评级缓存全部失效
  ypBasesCk = ''; ypFavCk = ''; ypSynthCk = ''; ypSynthVal = null; ypResumeCk = '';
  // 失败停止：保留已成功产物，并说明真实错误
  if (failMsg) { q.on = false; q.stop = failMsg; q.stopCode = 'synth_fail'; YP.note = failMsg; YP.noteKind = 'bad'; ypRender(); return; }
  // 本轮结束给出实际进度，并明确收藏只能由玩家手动操作
  YP.note = `连续提质 ${q.done}/${plan.totalGoal}：并行 ${q.seedIds.length} 只主灵，产物仅在本批候选中保护，未自动收藏`;
  // 成功颜色
  YP.noteKind = 'good';
  // 达到计划次数后收尾
  if (q.done >= plan.totalGoal) { q.on = false; q.stop = '本次计划已完成'; q.stopCode = 'plan_done'; ypRender(); return; }
  // 先刷新进度与候选
  ypRender();
  // 让出事件循环后再执行下一轮，确保停止按钮可以响应
  q.timer = setTimeout(() => ypQualityTick(tok), 260);
}
// 第 1 步可选的全壶底子：保留收藏 / 画押对象供选择，但排除魂与绑定
function ypQualityPickerBases(limit) {
  // 壶列表
  const pot = typeof A !== 'undefined' && A && A.yao && Array.isArray(A.yao.pot) ? A.yao.pot : [];
  // 按当前手动种族 / 五行范围筛选；目标种族只影响排序，不禁止选择异族毕业底子
  const list = pot.filter(s => s && s.id && !s.bind && !ypIsSoul(s) && ypBaseRaceOk(s));
  // 有搜索词时传 0 扫描全壶；普通浏览只取高品质前 300，避免一次计算数千条毕业评级
  if (limit === 0) return list;
  // 按综合品质排序，数值高的先进入有限列表
  list.sort((a, b) => ypQualityScore(b, 'overall') - ypQualityScore(a, 'overall'));
  // 默认最多装饰 300 只
  return list.slice(0, Number(limit) > 0 ? limit : 300);
}
// 选定一只底子并复用原选底事件的清理逻辑
function ypChooseBase(id) {
  // 按真实 id 重新查找，不信任过期 DOM
  const base = typeof yaoFind === 'function' ? yaoFind(id) : null;
  // 找不到时保留弹窗并提示
  if (!base) { YP.note = '这只底子已不在壶里，请重新选择'; YP.noteKind = 'bad'; YP.favOpen = false; ypRender(); return true; }
  // 记录当前底子与手动置顶状态
  YP.baseId = base.id;
  // 后续自动推荐不得替换玩家明确选择
  YP.basePinnedId = base.id;
  // 旧材料与二次确认作废
  YP.mateId = null;
  // 清空确认态
  YP.arm = '';
  // 目标 / 底子变化会清理方案缓存、毕业会话并停止仍在运行的提质
  ypTargetChanged();
  // 关闭候选弹窗；第 1 步点卡片只选中，不自动跳页，由底部下一步明确继续
  YP.favOpen = false;
  // 目标尚未选择时，不做容量评价，直接提示勾选目标词条
  if (!YP.targets.size) {
    // 提示已选底子
    YP.note = `已选底子「${yaoName(base)}」，下一步勾选目标词条`;
    // 提示颜色
    YP.noteKind = 'good';
  } else {
    // 已有目标时沿用原容量反馈
    const fits = ypBaseFits(base, ypT());
    // 根据容量给出明确说明
    YP.note = fits ? `已选底子「${yaoName(base)}」，成长 ${(Number(base.g) || 0).toFixed(3)}，已按它重算方案` : `已选底子「${yaoName(base)}」，但它放不下全部目标：请看上方槽位预算，减少目标或换一只底子`;
    // 提示颜色
    YP.noteKind = fits ? 'good' : 'warn';
  }
  // 面板开着才重画
  if (YP.open) ypRender();
  // 事件已处理
  return true;
}
// 打开全壶选底弹窗，为失效主灵槽位选择替换者；槽位编号不变，只换该行 id
function ypQualityReplaceSeed(idx) {
  // 批量状态
  const q = YP.quality;
  // 运行中不允许替换主灵，避免替换已提交组合
  if (q.on) { YP.note = '批量合成运行中，请先停止再替换主灵'; YP.noteKind = 'bad'; ypRender(); return true; }
  // 该槽位必须确实存在失效记录
  const inv = (q.invalidSeeds || []).find(v => v.idx === idx);
  // 没有对应失效行时直接提示，不进入替换态
  if (!inv) { YP.note = '该槽位当前没有失效主灵，无需替换'; YP.noteKind = ''; ypRender(); return true; }
  // 记录正在替换的槽位号，弹窗标题与选择行为据此区分
  q.replaceSeedIdx = idx;
  // 打开全壶选底弹窗；不自动替玩家选
  YP.favOpen = true;
  // 清空上一轮搜索，避免列表被旧关键词过滤
  YP.basePicker.q = '';
  // 面板开着才重画
  if (YP.open) ypRender();
  // 事件已处理
  return true;
}
// 把选中的妖灵写入指定主灵槽位：只换 currentId，槽位顺序与既有产物归属不变
function ypQualityApplySeed(idx, id) {
  // 批量状态
  const q = YP.quality;
  // 按真实 id 查找
  const raw = typeof yaoFind === 'function' ? yaoFind(id) : null;
  // 找不到时不做任何改动，保留失效行等玩家再选
  if (!raw) { YP.note = '这只妖灵已不在壶里，请重新选择'; YP.noteKind = 'bad'; ypRender(); return true; }
  // 槽位号换算成 seedIds 下标
  const i = idx - 1;
  // 旧 id，用于清理 invalidSeeds 与 excluded
  const oldId = (q.seedIds || [])[i];
  // 槽位必须在 seedIds 范围内；失效行来自既有主灵，槽位越界属于状态异常
  if (i < 0 || (q.seedIds || []).length <= i) { YP.note = '槽位状态异常，未做替换；建议重置主灵链'; YP.noteKind = 'bad'; q.replaceSeedIdx = 0; YP.favOpen = false; ypRender(); return true; }
  // 该槽位仍然可用时不允许覆盖运行配置；只允许替换失效槽位
  const cur = q.seedIds[i];
  // 失效行必须仍然记录着这个槽位，防止误覆盖健康槽位
  const inv = (q.invalidSeeds || []).find(v => v.idx === idx);
  // 无失效行或失效行 id 与当前槽位不一致：拒绝写入
  if (!inv || (cur && cur !== inv.id)) { YP.note = '该槽位已不是失效状态，未做替换'; YP.noteKind = 'warn'; q.replaceSeedIdx = 0; YP.favOpen = false; ypRender(); return true; }
  // 目标签名决定该妖灵能否作为主灵参与合成
  const fixedIds = ypQualityFixedIds(new Set(q.seedIds || []));
  // 检查保护条件；被收藏 / 画押 / 绑定的对象不能当主灵
  if (!ypQualityEligible(raw, fixedIds)) { YP.note = `「${yaoName(raw)}」被收藏、画押、绑定或已受其他流程保护，不能作为主灵`; YP.noteKind = 'bad'; ypRender(); return true; }
  // 写入该槽位：槽位编号不变，只换 currentId
  q.seedIds[i] = raw.id;
  // 清掉该槽位的失效记录
  q.invalidSeeds = (q.invalidSeeds || []).filter(v => v.idx !== idx);
  // 旧 id 从排除表中移除，避免影响后续自动补足
  if (oldId) q.excluded = (q.excluded || []).filter(x => x !== oldId);
  // 退出替换态并关闭弹窗
  q.replaceSeedIdx = 0;
  YP.favOpen = false;
  // 提示替换结果；产物归属保持原链不变
  YP.note = `主灵 #${idx} 已替换为「${yaoName(raw)}」；槽位编号不变，名下产物归属保持原链`;
  // 提示颜色
  YP.noteKind = 'good';
  // 面板开着才重画
  if (YP.open) ypRender();
  // 事件已处理
  return true;
}
