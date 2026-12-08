/* ---------- 概率 ---------- */
// 超几何结果缓存：同一 (N,s,R) 在选材循环里会重复出现，最多存 500 组
const YP_ALLIN = new Map();
// 超几何：从 N 个里等概率抽 s 个，指定 R 个都被抽到
function ypAllIn(N, s, R) {
  // 缓存键
  const ck = `${N}|${s}|${R}`;
  // 命中
  if (YP_ALLIN.has(ck)) return YP_ALLIN.get(ck);
  // 结果
  const val = ypAllInRaw(N, s, R);
  // 写缓存并限量
  YP_ALLIN.set(ck, val);
  if (YP_ALLIN.size > 500) YP_ALLIN.delete(YP_ALLIN.keys().next().value);
  // 返回
  return val;
}
// 实际计算
function ypAllInRaw(N, s, R) {
  // 没有要求
  if (R <= 0) return 1;
  // 抽不满
  if (s < R || N < R) return 0;
  // 逐个相乘
  let p = 1;
  // 第 i 个
  for (let i = 0; i < R; i++) p *= (s - i) / (N - i);
  // 返回
  return p;
}
// 两只的词条池：key -> hi
function ypPool(a, b) {
  // 池
  const m = new Map();
  // 加一只
  const add = s => {
    // 没这只
    if (!s) return;
    // 逐条
    for (const x of s.sk) {
      // 旧值
      const h = m.get(x.k);
      // 高级取最大
      if (h === undefined || (x.hi || 0) > h) m.set(x.k, x.hi || 0);
    }
  };
  // 主灵
  add(a);
  // 副灵
  add(b);
  // 返回
  return m;
}
// 组合数：n 很小（≤62），直接乘除，结果在 double 范围内
function ypComb(n, k) {
  // 越界
  if (k < 0 || k > n) return 0;
  // 对称取小
  const k2 = Math.min(k, n - k);
  // 累乘
  let r = 1;
  // 逐项
  for (let i = 0; i < k2; i++) r = r * (n - i) / (i + 1);
  // 返回
  return r;
}
// 超几何分布：N 个里 K 个目标，抽 n 个，命中 k 个的概率
function ypHypPmf(N, K, n, k) {
  // 越界
  if (k < 0 || k > K || n - k < 0 || n - k > N - K) return 0;
  // 公式
  return ypComb(K, k) * ypComb(N - K, n - k) / ypComb(N, n);
}
// 杂交：目标诀被替换 / 被其它诀换出来的净保留系数（池里只有一种术时恒 1）
function ypHybFactor(pool, must, u, cap, rows, t) {
  // 只看非画押的诀
  if (ypFam(t) !== 'jue' || must.has(t)) return 1;
  // 池里的诀
  const jue = [...pool.keys()].filter(k => ypFam(k) === 'jue');
  // 术集合
  const spells = new Set();
  // 逐个取术
  for (const k of jue) {
    // 拆分
    const q = ypJueParts(k);
    // 有术就记
    if (q && q.sp) spells.add(q.sp);
  }
  // 只有一种术：游戏没有可换目标
  if (spells.size < 2) return 1;
  // 目标自己的术
  const me = (ypJueParts(t) || {}).sp;
  // 平均保留条数
  const tot = rows.reduce((a, r) => a + r[1], 0);
  // 加权 n
  let navg = 0;
  // 逐档
  for (const [w, wt] of rows) navg += wt * Math.max(1, Math.min(cap, Math.round(u * w)));
  // 平均抽中率
  const p = tot ? Math.min(1, navg / tot / u) : 0;
  // 目标被抽中的前提下，一个能换的诀都不在抽中集合里的概率
  let noAlt = 1;
  // 逐个其它术
  for (const k of jue) {
    // 自己不算
    if (k === t) continue;
    // 同术不算
    const q = ypJueParts(k);
    // 跳过
    if (!q || q.sp === me) continue;
    // 乘不中概率
    noAlt *= (1 - p);
  }
  // 损失：20% 概率换掉，且没有别的术在结果里
  const loss = .2 * (1 - noAlt);
  // 收益：目标没被抽中，但别的诀被换成目标术
  let gain = 0;
  // 逐个其它诀
  for (const k of jue) {
    // 跳过自己
    if (k === t) continue;
    // 术
    const q = ypJueParts(k);
    // 同术跳过
    if (!q || q.sp === me) continue;
    // 抽中它 + 选中目标术
    gain += p / (spells.size - 1);
  }
  // 乘上没抽中目标的概率与 20%
  gain *= .2 * (1 - p);
  // 没有抽中率就无法归一
  if (p <= 0) return 1;
  // 净保留 / 原抽中率
  return Math.max(0, Math.min(1, (p * (1 - loss) + gain) / p));
}
// 精确单档：必带 m 条 + 从池里抽 n 条后，所有非必带目标都在、且秘技截断后仍全在的概率
function ypFuseExactP(pool, must, u, cap, T, n) {
  // 必带条数
  const m = must.size;
  // 必带之外的池
  const U = u - m;
  // 这一档实际还能抽几条
  const draw = Math.max(0, Math.min(U, n - m));
  // 非画押目标
  const Q = T.filter(k => !must.has(k));
  // 目标条数
  const q = Q.length;
  // 抽不满
  if (draw < q) return 0;
  // 联合抽中概率
  const pDraw = ypComb(U - q, draw - q) / ypComb(U, draw);
  // 目标里的秘技数
  const qMi = Q.filter(k => ypIsMi(k)).length;
  // 没有秘技目标：不触发截断
  if (!qMi) return pDraw;
  // 必带秘技
  let lockedMi = 0;
  // 统计
  for (const k of must) if (ypIsMi(k)) lockedMi++;
  // 名额不够
  if (qMi > 4 - lockedMi) return 0;
  // 必带之外的秘技总数
  const restMi = [...pool.keys()].filter(k => ypIsMi(k) && !must.has(k)).length;
  // 目标以外的秘技
  const otherMi = restMi - qMi;
  // 目标之外的抽数
  const extra = draw - q;
  // 条件保留概率
  let avg = 0;
  // x = 其它秘技抽中数
  const mx = Math.min(otherMi, extra);
  // 逐个 x
  for (let x = 0; x <= mx; x++) {
    // 概率
    const pmf = ypHypPmf(U - q, otherMi, extra, x);
    // 秘技总数
    const S = lockedMi + qMi + x;
    // 保留概率
    const keep = S <= 4 ? 1 : ypComb(4 - lockedMi, qMi) / ypComb(S - lockedMi, qMi);
    // 加权
    avg += pmf * keep;
  }
  // 抽中 × 保留
  return pDraw * avg;
}
// 单次炼妖命中概率（解析值；传配置时目标 / 档位读配置）
function ypFuseP(base, mate, onlyHi, spReq, c) {
  // 没底子或没材料
  if (!base || !mate) return 0;
  // 魂不能当主灵炼妖（yao.js:280 直接拒绝）
  if (ypIsSoul(base)) return 0;
  // 参与判定的目标
  const T = ypT(c);
  // 目标为空
  if (!T.length) return 0;
  // 词条池
  const pool = ypPool(base, mate);
  // 乘数：种族
  let spF = 1;
  // 有种族要求
  if (spReq) {
    // 父母各一半
    const a = base.sp === spReq, b = mate.sp === spReq;
    // 两个都不是
    if (!a && !b) return 0;
    // 只有一个就是一半
    spF = a && b ? 1 : .5;
  }
  // 逐条检查目标是否在池里
  for (const k of T) {
    // 池里没有
    if (!pool.has(k)) return 0;
    // 只认高级但只有普通（逐条判断）
    if (ypHiReq(k, c) && !pool.get(k)) return 0;
  }
  // 画押项
  const must = new Set();
  // 主灵画押
  if (base.lock && pool.has(base.lock)) must.add(base.lock);
  // 副灵画押
  if (mate.lock && pool.has(mate.lock)) must.add(mate.lock);
  // 池大小
  const u = pool.size;
  // 上限：带骊龙 18
  const cap = pool.has('x:m.lilong') ? 18 : 16;
  // 还需要的目标（不在必带里）
  const need = T.filter(k => !must.has(k));
  // 权重表
  const rows = ypRateRows();
  // 权重和
  let tot = 0;
  // 概率累加
  let p = 0;
  // 逐个权重
  for (const [w, wt] of rows) {
    // 权重和
    tot += wt;
    // 这一档保留几条
    const n = Math.max(1, Math.min(cap, Math.round(u * w)));
    // 精确：抽中 + 秘技截断一起算
    p += wt * ypFuseExactP(pool, must, u, cap, T, n);
  }
  // 归一
  p = tot ? p / tot : 0;
  // 池超过单次保留上限时，改用固定种子蒙特卡洛（抽中 + 秘技截断都在抽样里）
  if (u > cap) p = ypFuseDrawMC(base, mate, pool, [...must], cap, rows, need).p;
  // 两只都带诀才算杂交
  const hasJ = s => s.sk.some(x => ypFam(x.k) === 'jue');
  // 是否杂交
  const hyb = hasJ(base) && hasJ(mate);
  // 杂交逐条修正（损失 - 换出收益）
  for (const k of T) {
    // 画押项不会被替换
    if (must.has(k)) continue;
    // 只影响诀
    if (hyb) p *= ypHybFactor(pool, must, u, cap, rows, k);
  }
  // 乘上种族系数
  return Math.max(0, Math.min(1, p * spF));
}
// 概率算法：池 ≤ 单次上限时超几何可精确求解，超过上限改用蒙特卡洛
function ypProbMethod(base, mate) {
  // 缺一不可
  if (!base || !mate) return 'n/a';
  // 词条池
  const pool = ypPool(base, mate);
  // 上限：带骊龙 18
  const cap = pool.has('x:m.lilong') ? 18 : 16;
  // 返回
  return pool.size <= cap ? 'exact' : 'mc';
}
// 池 > 单次上限：固定种子蒙特卡洛，估算一次抽齐目标的概率（不含杂交 / 秘技近似）
const YP_PMC = new Map();
// 蒙特卡洛抽样次数：默认 400，过程页「提高精度」可提到 4000
let ypMCRuns = 400;
// 种子：池 / 必带 / 目标都先排序再拼，结果与父母 sk 的数组顺序无关；
// 同一配置重复打开（即使父母 sk 顺序不同）也会得到同一组抽样，不需要改种子生成
function ypFuseDrawMC(base, mate, pool, must, cap, rows, need) {
  // 缓存键：父母 + 池 + 必带 + 目标 + 抽样次数（不同精度不能复用）
  const key = `${base.id}|${mate.id}|${cap}|${[...pool.keys()].sort().join(',')}|${[...must].sort().join(',')}|${[...need].sort().join(',')}|${ypMCRuns}`;
  // 命中缓存
  if (YP_PMC.has(key)) return YP_PMC.get(key);
  // FNV 哈希做种子，同一配置结果一致
  let seed = 2166136261;
  // 逐字符混入
  for (let i = 0; i < key.length; i++) { seed ^= key.charCodeAt(i); seed = (seed * 16777619) >>> 0; }
  // 本地 LCG，不碰游戏随机数
  const rnd = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
  // 权重和
  const tot = rows.reduce((n, r) => n + r[1], 0);
  // 必带之外的池
  const rest0 = [...pool.keys()].filter(k => must.indexOf(k) < 0);
  // 目标集合
  const needSet = new Set(need);
  // 命中数
  let hit = 0;
  // 样本数
  const N = ypMCRuns;
  // 逐个样本
  for (let t = 0; t < N; t++) {
    // 按权重抽保留比例
    let x = rnd() * tot, w = rows[rows.length - 1][0], acc = 0;
    // 找档
    for (const [a, b] of rows) { acc += b; if (x < acc) { w = a; break; } }
    // 这一档保留几条
    const n = Math.max(1, Math.min(cap, Math.round(pool.size * w)));
    // 洗牌
    const rest = rest0.slice();
    // Fisher-Yates
    for (let i = rest.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); const tmp = rest[i]; rest[i] = rest[j]; rest[j] = tmp; }
    // 必带优先，再按洗牌结果补满
    let keys = must.concat(rest).slice(0, Math.max(n, must.length));
    // 秘技截断：画押的秘技先留，其余随机留到 4 条
    const mis = keys.filter(k => ypIsMi(k));
    // 超了才截断
    if (mis.length > 4) {
      // 画押秘技
      const keepMust = mis.filter(k => must.indexOf(k) >= 0);
      // 非画押秘技
      const restMi = mis.filter(k => must.indexOf(k) < 0);
      // 洗牌
      for (let i = restMi.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); const tmp = restMi[i]; restMi[i] = restMi[j]; restMi[j] = tmp; }
      // 保留集合
      const keep = new Set(keepMust.concat(restMi.slice(0, Math.max(0, 4 - keepMust.length))));
      // 过滤
      keys = keys.filter(k => !ypIsMi(k) || keep.has(k));
    }
    // 目标是否都在
    let ok = true;
    // 逐个检查
    for (const k of needSet) if (keys.indexOf(k) < 0) { ok = false; break; }
    // 计分
    if (ok) hit++;
  }
  // 概率
  const p = hit / N;
  // 标准误（二项分布）：衡量这个概率估计本身有多不稳
  const se = Math.sqrt(Math.max(0, p * (1 - p) / N));
  // 结果
  const res = { p, se, runs: N };
  // 写缓存
  YP_PMC.set(key, res);
  // 限制缓存大小
  if (YP_PMC.size > 300) YP_PMC.delete(YP_PMC.keys().next().value);
  // 返回
  return res;
}
// 蒙特卡洛诊断：只有池超过上限时才有
function ypMCDiag(base, mate) {
  // 缺一不可
  if (!base || !mate) return null;
  // 词条池
  const pool = ypPool(base, mate);
  // 上限
  const cap = pool.has('x:m.lilong') ? 18 : 16;
  // 池没超上限：精确模式，没有 MC 误差
  if (pool.size <= cap) return null;
  // 必带
  const must = [];
  // 主灵画押
  if (base.lock && pool.has(base.lock)) must.push(base.lock);
  // 副灵画押
  if (mate.lock && pool.has(mate.lock) && mate.lock !== base.lock) must.push(mate.lock);
  // 权重表
  const rows = ypRateRows();
  // 必带外还要抽的目标
  const need = ypT().filter(k => must.indexOf(k) < 0);
  // 返回
  return ypFuseDrawMC(base, mate, pool, must, cap, rows, need);
}
// 单次概率的中间量，导出诊断用
function ypFuseTrace(base, mate) {
  // 缺一只就不算
  if (!base || !mate) return null;
  // 词条池
  const pool = ypPool(base, mate);
  // 必带（画押）
  const must = [];
  // 主灵画押
  if (base.lock && pool.has(base.lock)) must.push(base.lock);
  // 副灵画押
  if (mate.lock && pool.has(mate.lock) && mate.lock !== base.lock) must.push(mate.lock);
  // 池大小
  const u = pool.size;
  // 上限
  const cap = pool.has('x:m.lilong') ? 18 : 16;
  // 必带外还要抽的目标
  const need = ypT().filter(k => must.indexOf(k) < 0);
  // 权重表
  const rows = ypRateRows();
  // 权重和
  const tot = rows.reduce((n, r) => n + r[1], 0);
  // 逐档展开
  const branches = rows.map(([w, wt]) => {
    // 这一档保留条数
    const n = Math.max(1, Math.min(cap, Math.round(u * w)));
    // 必带之外还能抽几条
    const s = n - must.length;
    // 这一档能凑齐目标的概率
    const term = ypAllIn(u - must.length, Math.min(s, u - must.length), need.length);
    // 返回
    return { w, wt, n, s, term };
  });
  // 返回
  return { u, cap, must, uFree: u - must.length, need: need.map(k => k), branches, p: ypFuseP(base, mate, YP.onlyHi, ypSpReq()) };
}
// 给底子挑最优材料：先粗筛补缺口与杂项，再对前 16 个算精确概率
// 最近一次最优材料结果：同一底子状态重复调用直接复用（过程页 / 方案页会多次取）
// ypBestMate 的入参字段清单：缓存键与显式配置共用这一份，禁止另写拼接
const YP_BEST_FIELDS = ['base', 'potSig', 'targets', 'onlyHi', 'loSet', 'hiSet', 'kindMin', 'aptMin', 'scoreMode', 'allowCoverLoss', 'mateId', 'gMin', 'gHard', 'growDone', 'allowSoul', 'useSp', 'sp', 'spGoal', 'wx', 'forDisplay'];
// 由当前全局状态组装一份完整配置（调用方只需要调这一个入口）
// 快照语义不对称：targets 是浅拷贝快照；loSet / hiSet / aptMin 只持有引用，不是快照
// 约定：配置只供同步执行期间使用，调用方不得异步持有（否则集合/数组被改会悄悄改变判定）
function ypBestCfg(base, forDisplay) {
  // 返回快照：目标拷一份，集合只读引用，其余为值
  return {
    // 底子
    base: base || null,
    // 壶指纹
    potSig: ypPotSig(),
    // 目标
    targets: [...YP.targets],
    // 全局只认高级
    onlyHi: YP.onlyHi,
    // 逐条「普通即可」
    loSet: YP.loSet,
    // 逐条「仍要高级」
    hiSet: YP.hiSet,
    // 品阶下限
    kindMin: YP.kindMin,
    // 资质下限
    aptMin: YP.aptMin,
    // 选材口径
    scoreMode: YP.scoreMode,
    // 允许少命中一条
    allowCoverLoss: YP.allowCoverLoss,
    // 指定材料
    mateId: YP.mateId,
    // 成长建议线、材料硬排除与成品成长门槛
    gMin: YP.gMin,
    gHard: YP.gHard,
    growDone: YP.growDone,
    // 魂可当材料
    allowSoul: YP.allowSoul,
    // 种族过滤
    useSp: YP.useSp,
    sp: YP.sp,
    // 目标成品种族（优先于手动种族过滤）
    spGoal: YP.spGoal,
    // 五行过滤
    wx: YP.wx,
    // 展示口径
    forDisplay: !!forDisplay,
    // 内部标记：说明这已经是完整配置对象（ypBestMate 据此拒绝未组装的入参）
    __best: true,
  };
}
// 缓存键：按字段清单机械生成，字段增删只改清单
function ypBestKey(c) {
  // 逐字段
  return YP_BEST_FIELDS.map(f => {
    // 原值
    const v = c[f];
    // 底子取参与判定的字段（lock 也影响概率：画押词条会进必带，故显式入键）
    if (f === 'base') return v ? `${v.id},${v.kind},${v.sp},${v.apt ? v.apt.join('.') : ''},${v.g},${v.sk ? v.sk.map(x => x.k + (x.hi ? 1 : 0)).join('.') : ''},${v.lock || ''}` : '';
    // 集合排序后拼接
    if (f === 'targets' || f === 'loSet' || f === 'hiSet') return v ? [...v].sort().join(',') : '';
    // 资质数组
    if (f === 'aptMin') return v ? v.join(',') : '';
    // 布尔归一
    if (f === 'forDisplay') return v ? 1 : 0;
    // 其余原样
    return v == null ? '' : String(v);
  }).join('|');
}
let ypBestCk = '', ypBestVal = null;
// 最优材料：只接受显式配置对象（forDisplay 由 ypBestCfg 写入），不再兼容 (base, forDisplay)
function ypBestMate(c) {
  // 契约检查：不是 ypBestCfg 组装出来的对象直接拒绝，避免不完整配置在后面抛 TypeError
  if (!c || c.__best !== true) return null;
  // 底子
  const base = c.base;
  // 没底子
  if (!base) return null;
  // 缓存键：由字段清单生成
  const ck = ypBestKey(c);
  // 命中缓存：只存 id + 概率；材料可能已被消耗，取不到就当无候选
  if (ypBestCk === ck) {
    // 没有候选
    if (!ypBestVal) return null;
    // 重新找材料
    const m = yaoFind(ypBestVal.mateId);
    // 还在壶里、且仍然可用才返回（面板外收藏 / 画押 / 誓约后 id 不变，命中也要重查一次，否则执行时会被游戏拒绝）
    return m && ypMatOk(m, base, c) ? { mate: m, p: ypBestVal.p } : null;
  }
  // 种族要求
  const sp = ypSpReq(c);
  // 当前底子是否还有品阶 / 种族等非词条门槛需要推进；品质门槛已删除
  const metaNeed = (c.kindMin >= 0 && base.kind < c.kindMin)
    || (!!sp && base.sp !== sp);
  // 主灵词条
  const bKeys = new Set(base.sk.map(x => x.k));
  // 主灵高级情况
  const bHi = new Map(base.sk.map(x => [x.k, x.hi || 0]));
  // 目标
  const T = ypT(c);
  // 目标词条是否已经全部满足；只有此时才允许零增益的纯数值优化材料
  const allHit = T.every(k => ypHit(base, k, c.onlyHi));
  // 粗筛结果
  const rough = [];
  // 扫壶
  for (const s of A.yao.pot) {
    // 不能当材料
    if (!ypMatOk(s, base, c)) continue;
    // 补上的缺口
    let gain = 0;
    // 主灵没有的新词条
    let fresh = 0;
    // 材料自己的 key
    const seen = new Set();
    // 逐条看材料
    for (const x of s.sk) {
      // 重复的只算一次
      if (seen.has(x.k)) continue;
      // 记下
      seen.add(x.k);
      // 主灵没有
      if (!bKeys.has(x.k)) fresh++;
    }
    // 逐条目标
    for (const k of T) {
      // 主灵没有，材料有（逐条判断档位）
      if (!bKeys.has(k) && s.sk.some(x => x.k === k && (!ypHiReq(k, c) || x.hi))) gain++;
      // 主灵只有普通，材料有高级
      else if (ypHiReq(k, c) && !bHi.get(k) && s.sk.some(x => x.k === k && x.hi)) gain++;
    }
    // 期望成品的资质
    const exApt = ypFuseApt(base.apt, s.apt);
    // 期望成长
    const exG = ypFuseG(base.g, s.g);
    // 词条未齐时仍要求材料能补缺口；已经全命中时允许用高成长 / 高资质材料继续优化
    if (gain <= 0 && !c.forDisplay && !metaNeed && !allHit) continue;
    // 旧口径系数与加权数值分：一遍遍历同时算，避免重复调 yaoLine
    const vp = ypValPair(exApt, exG, T, c);
    // 成长口径：材料综合分（成长 35 / 下限 25 / 资质 25 / 池重合 15）
    const ms = ypMateScore(base, s, T, c);
    // 成长口径：补缺口 → 综合分 → 加权数值 → 旧系数 → 杂项少 → 条数少
    if (ypScoreNew(c)) rough.push({ s, key: [-gain, -ms, -vp.head, -vp.val, fresh, s.sk.length] });
    // 旧口径：完全保持原顺序
    else rough.push({ s, key: [-gain, ypGrowthPen(s, c), -vp.val, fresh, s.sk.length] });
  }
  // 没有候选
  if (!rough.length) { ypBestCk = ck; ypBestVal = null; return null; }
  // 排序
  rough.sort((a, b) => { for (let i = 0; i < a.key.length; i++) { if (Math.abs(a.key[i] - b.key[i]) > 1e-9) return a.key[i] - b.key[i]; } return 0; });
  // 精确评估的候选
  const cand = rough.slice(0, 16).map(x => x.s);
  // 用户固定的那只一定要算
  if (c.mateId) {
    // 找它
    const m = yaoFind(c.mateId);
    // 合法且不在候选里
    if (m && ypMatOk(m, base, c) && cand.indexOf(m) < 0) cand.push(m);
  }
  // 最佳
  let best = null;
  // 最佳材料对应的真实命中概率；排序键首位在品质优先时不是概率，不能混用
  let bestP = 0;
  // 最佳键（越靠前越优）
  let bk = null;
  // 逐个精算
  for (const s of cand) {
    // 概率
    const p = ypFuseP(base, s, c.onlyHi, sp, c);
    // 池大小，用来打破平手
    const u = ypPool(base, s).size;
    // 这只材料能补几条目标
    let g = 0;
    // 逐条目标
    for (const k of T) if (!bKeys.has(k) && s.sk.some(x => x.k === k && (!ypHiReq(k, c) || x.hi))) g++;
    // 期望成品的资质
    const exApt = ypFuseApt(base.apt, s.apt);
    // 期望成长
    const exG = ypFuseG(base.g, s.g);
    // 期望成品的品质缺口：只看炼妖后的期望值，不要求材料自身先达标
    const exQuality = ypQualityMissing({ g: exG }, exApt, c).length;
    // 全部目标已命中后，把数值期望放在概率与词条增益之前，优先选能抬高双亲平均值的材料
    const qualityFirst = g === 0 && allHit;
    // 成长口径：通常先看概率 / 补词条；品质优化阶段先看期望缺口，再看概率与成长综合分
    const key = qualityFirst
      ? [-exQuality, p, -ypGrowthPen(s, c), ypMateScore(base, s, T, c), ypValHead(exApt, exG, T, c), -u]
      : (ypScoreNew(c)
        ? [p, g, -exQuality, -ypGrowthPen(s, c), ypMateScore(base, s, T, c), ypValHead(exApt, exG, T, c), -u]
        : [p, g, -exQuality, -ypGrowthPen(s, c), ypValF(exApt, exG, T), -u]);
    // 更优就换
    if (!bk || ypKeyGt(key, bk)) { bk = key; best = s; bestP = p; }
  }
  // 返回：p 始终是真实命中概率，与排序键解耦
  const out = best ? { mate: best, p: bestP } : null;
  // 写缓存：不持有材料对象，避免材料被消耗后仍返回旧引用
  ypBestCk = ck; ypBestVal = out ? { mateId: best.id, p: bestP } : null;
  // 返回
  return out;
}
// 单次能稳定保留几条：用「底子 + 最肥的材料」估算上限
function ypFuseLimit(base) {
  // 参与判定的目标
  const T = ypT();
  // 底子条数
  const bN = base ? base.sk.length : 0;
  // 材料最多几条
  let mMax = 0;
  // 单只材料最多同时覆盖几条目标
  let cover = 0;
  // 扫可用材料
  if (base) for (const s of ypMats(base)) {
    // 最肥的
    if (s.sk.length > mMax) mMax = s.sk.length;
    // 合并后的池
    const u = ypPool(base, s);
    // 覆盖目标数
    let c = 0;
    // 逐条
    for (const k of T) if (u.has(k)) c++;
    // 记最大
    if (c > cover) cover = c;
  }
  // 保留上限
  const cap = 16;
  // 合并后的池大小上限（材料最多 8 条）
  const uMax = Math.min(cap + 8, bN + mMax);
  // 权重表
  const rows = ypRateRows();
  // 只算权重 ≥ 10% 的档，1% 的极端档不算「稳定」
  let nEff = 0;
  // 逐档
  for (const [w, wt] of rows) if (wt >= 10) nEff = Math.max(nEff, Math.max(1, Math.min(cap, Math.round(uMax * w))));
  // 返回
  return { cap, bN, mMax, uMax, nEff, cover, need: T.length };
}
// 连续批命补 n 条的累计成功率
function ypBookChain(base, n) {
  // 没有
  if (!base || !(n > 0)) return 1;
  // 累计
  let p = 1;
  // 逐条
  for (let i = 0; i < n; i++) {
    // 虚灵：模拟已经加了 i 条
    const s = { sk: base.sk.concat(Array.from({ length: i }, () => ({ k: '_tmp', hi: 0 }))) };
    // 这一档加格率
    const c = typeof yaoBookChance === 'function' ? yaoBookChance(s) : 0;
    // 乘上
    p *= c;
  }
  // 返回
  return p;
}
// 目标压到 n 条后的真实单次概率（给「减目标」建议用）
function ypTrimSuggest(base) {
  // 没底子
  if (!base) return [];
  // 词条统计
  const stat = ypAffixStat();
  // 排序：身上已有的优先，其次壶里数量多的
  const list = ypT().slice().sort((a, b) => (ypHit(base, b, YP.onlyHi) ? 1 : 0) - (ypHit(base, a, YP.onlyHi) ? 1 : 0) || ((stat.get(b) || { n: 0 }).n - (stat.get(a) || { n: 0 }).n));
  // 结果
  const out = [];
  // 原目标
  const keep = YP.targets;
  // 算完一定要还原
  try {
    // 从 5 条试到 1 条
    for (let n = Math.min(5, list.length); n >= 1; n--) {
      // 临时换目标
      YP.targets = new Set(list.slice(0, n));
      // 最优单次
      const pick = ypBestMate(ypBestCfg(base));
      // 概率
      const p = pick ? pick.p : 0;
      // 有解就记
      if (p > 0) out.push({ n, keys: list.slice(0, n), p, mate: pick.mate.id });
    }
  } finally {
    // 还原
    YP.targets = keep;
  }
  // 返回
  return out;
}
// 单步凑不齐时的推进材料：优先一次补最多缺口，其次池小、条数少
// 由当前全局状态组装推进材料配置（与 ypBestCfg 同一套做法；无缓存，故不生成键）
function ypProgCfg(base) {
  // 快照语义与 ypBestCfg 一致：targets 拷贝，集合 / 数组持引用，只供同步使用
  return {
    // 底子
    base: base || null,
    // 目标
    targets: [...YP.targets],
    // 全局只认高级与逐条档位
    onlyHi: YP.onlyHi,
    loSet: YP.loSet,
    hiSet: YP.hiSet,
    // 资质下限
    aptMin: YP.aptMin,
    // 选材口径
    scoreMode: YP.scoreMode,
    // 成长建议线、材料硬排除与成品成长门槛
    gMin: YP.gMin,
    gHard: YP.gHard,
    growDone: YP.growDone,
    // 魂可当材料
    allowSoul: YP.allowSoul,
    // 种族过滤
    useSp: YP.useSp,
    sp: YP.sp,
    // 目标成品种族（优先于手动种族过滤）
    spGoal: YP.spGoal,
    // 五行过滤
    wx: YP.wx,
    // 内部标记：说明这已经是完整配置对象（ypProgressMate 据此拒绝未组装的入参）
    __best: true,
  };
}
// 推进材料：只接受显式配置对象，不再兼容直接传底子
function ypProgressMate(c) {
  // 契约检查：不是 ypProgCfg 组装出来的对象直接拒绝，避免不完整配置在后面抛 TypeError
  if (!c || c.__best !== true) return null;
  // 底子
  const base = c.base;
  // 没底子
  if (!base) return null;
  // 主灵已有词条
  const have = new Map(base.sk.map(x => [x.k, x.hi || 0]));
  // 目标
  const T = ypT(c);
  // 最优
  let best = null;
  // 扫可用材料
  for (const s of ypMats(base, c)) {
    // 能补上的缺口
    let gain = 0;
    // 逐条目标
    for (const k of T) {
      // 是否需要高级
      // 这条是否需要高级（逐条判断）
      const needHi = ypHiReq(k, c);
      // 主灵已有这条
      const cur = have.has(k);
      // 主灵已满足（没有这条，或有高级/不需要高级）
      if (cur && (!needHi || have.get(k))) continue;
      // 材料能补：有这条，且需要高级时要高级
      if (s.sk.some(x => x.k === k && (!needHi || x.hi))) gain++;
    }
    // 目标全部命中后，允许零词条增益的材料参与，用高资质 / 高成长双亲继续优化
    const allHit = T.every(k => ypHit(base, k, c.onlyHi));
    if (gain <= 0 && !allHit) continue;
    // 池大小
    const u = ypPool(base, s).size;
    // 期望成品的资质
    const exApt = ypFuseApt(base.apt, s.apt);
    // 期望成长
    const exG = ypFuseG(base.g, s.g);
    // 旧口径系数与加权数值分：一遍遍历同时算
    const vp = ypValPair(exApt, exG, T, c);
    // 成长档位
    const pen = ypGrowthPen(s, c);
    // 成长口径：缺口多 → 综合分 → 加权数值 → 池小 → 条数少
    // 旧口径：缺口多 → 成长达标 → 期望数值高 → 池小 → 条数少
    const key = ypScoreNew(c)
      ? [gain, ypMateScore(base, s, T, c), vp.head, -u, -s.sk.length]
      : [gain, -pen, vp.val, -u, -s.sk.length];
    // 更优就换
    if (!best || ypKeyGt(key, best.key)) best = { mate: s, gain, u, pen, val: vp.val, key };
  }
  // 返回
  return best;
}
// 推进材料排行（诊断用）：验证「最优推进一次到底能补几条」
function ypProgressTop(base, n) {
  // 没底子
  if (!base) return [];
  // 主灵已有词条
  const have = new Map(base.sk.map(x => [x.k, x.hi || 0]));
  // 目标
  const T = ypT();
  // 排行
  const out = [];
  // 扫可用材料
  for (const s of ypMats(base)) {
    // 能补上的缺口
    let gain = 0;
    // 补到的是哪几条
    const hit = [];
    // 逐条目标
    for (const k of T) {
      // 是否需要高级
      // 这条是否需要高级（逐条判断）
      const needHi = ypHiReq(k);
      // 主灵已满足
      if (have.has(k) && (!needHi || have.get(k))) continue;
      // 材料能补
      if (s.sk.some(x => x.k === k && (!needHi || x.hi))) { gain++; hit.push(k); }
    }
    // 补不上就不记
    if (gain > 0) {
      // 期望成品的资质
      const exApt = ypFuseApt(base.apt, s.apt);
      // 期望成长
      const exG = ypFuseG(base.g, s.g);
      // 旧口径系数与加权数值分：一遍遍历同时算
      const vp = ypValPair(exApt, exG, T);
      // 成长口径综合分
      const ms = ypScoreNew() ? ypMateScore(base, s, T) : 0;
      // 记一条（val 在成长口径下换成加权值）
      out.push({ id: s.id, gain, keys: hit, u: ypPool(base, s).size, sk: s.sk.length, val: ypScoreNew() ? vp.head : vp.val, ms });
    }
  }
  // 缺口多 → 综合分 → 期望数值高 → 池小 → 条数少（旧口径 ms 恒为 0，自动退化）
  out.sort((a, b) => b.gain - a.gain || b.ms - a.ms || b.val - a.val || a.u - b.u || a.sk - b.sk);
  // 截断
  return out.slice(0, n || 3);
}

