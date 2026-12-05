/* ---------- 蒙特卡洛（只跑模型，不碰游戏状态） ---------- */
// 模拟「用最优材料一直炼，底子每次换成孩子」
function ypSimulate(trials) {
  // 底子
  const base0 = ypBase();
  // 没底子
  if (!base0 || !ypT().length) return null;
  // 目标
  const T = ypT();
  // 种族
  const spReq = ypSpReq();
  // 材料池：取最优的 40 只，按概率排序
  const mats = ypMats(base0).map(s => ({ s, p: ypFuseP(base0, s, YP.onlyHi, spReq) })).sort((a, b) => b.p - a.p).slice(0, 40);
  // 没材料
  if (!mats.length) return null;
  // 固定种子：同一底子 / 材料 / 目标 / 设置下结果稳定，且不推进游戏随机数
  const rnd = ypRndOf([base0.id, base0.apt, base0.g, base0.kind, mats.map(m => m.s.id).join(','), ypTargetSig()].join('|'));
  // 次数样本
  const counts = [];
  // 上限
  const MAX = 200;
  // 逐个样本
  for (let t = 0; t < trials; t++) {
    // 虚拟池
    let pool = ypPool(base0, null);
    // 虚拟画押
    let lock = base0.lock || '';
    // 虚拟种族
    let sp = base0.sp;
    // 虚拟品阶
    let kind = base0.kind;
    // 虚拟资质
    let apt = base0.apt.slice();
    // 虚拟成长
    let g = base0.g;
    // 轮次
    let n = 0;
    // 是否命中
    let hit = false;
    // 一直炼
    while (n < MAX) {
      // 每次都用当前最合适的材料（列表已按概率降序）
      const mate = mats[0];
      // 虚拟炼一次
      const r = ypVirtFuse(pool, lock, sp, kind, apt, g, mate.s, spReq, rnd);
      // 池 / 锁 / 状态
      pool = r.pool;
      // 画押
      lock = r.lock;
      // 种族
      sp = r.sp;
      // 品阶
      kind = r.kind;
      // 资质
      apt = r.apt;
      // 成长
      g = r.g;
      // 次数
      n++;
      // 判定
      if (ypVirtHit(pool, lock, sp, kind, apt, g, T, spReq)) { hit = true; break; }
    }
    // 记录（没命中记为 MAX）
    counts.push(hit ? n : MAX);
  }
  // 排序取分位
  counts.sort((a, b) => a - b);
  // 分位
  const q = f => counts[Math.min(counts.length - 1, Math.floor(counts.length * f))];
  // 单次费用
  const cost = ypFuseCostSafe();
  // 返回
  return {
    trials,
    p50: q(.5),
    p90: q(.9),
    jade50: q(.5) * cost.jade,
    jade90: q(.9) * cost.jade,
    gold50: q(.5) * cost.gold,
    gold90: q(.9) * cost.gold,
    fail: counts.filter(x => x >= MAX).length / trials,
  };
}
// 本地随机数：FNV 哈希做种子 + LCG；只给模型模拟用，绝不碰游戏随机数
function ypRndOf(key) {
  // 初始种子
  let seed = 2166136261;
  // 统一转字符串
  const s = String(key == null ? '' : key);
  // 逐字符混入
  for (let i = 0; i < s.length; i++) { seed ^= s.charCodeAt(i); seed = Math.imul(seed, 16777619) >>> 0; }
  // 返回 0–1 的取数函数
  return () => {
    // 线性同余
    seed = (Math.imul(seed, 1103515245) + 12345) >>> 0;
    // 取高 31 位归一化
    return (seed & 0x7fffffff) / 0x80000000;
  };
}
// 虚拟炼妖：只复刻词条 / 画押 / 品阶 / 资质的规则
function ypVirtFuse(pool, lock, sp, kind, apt, g, mate, spReq, rnd) {
  // 新池
  const out = new Map(pool);
  // 合并材料
  for (const x of mate.sk) {
    // 旧值
    const h = out.get(x.k);
    // 高级取最大
    if (h === undefined || (x.hi || 0) > h) out.set(x.k, x.hi || 0);
  }
  // 合并画押
  const must = [];
  // 底子画押
  if (lock && out.has(lock)) must.push(lock);
  // 材料画押
  if (mate.lock && out.has(mate.lock) && mate.lock !== lock) must.push(mate.lock);
  // 上限
  const cap = out.has('x:m.lilong') ? 18 : 16;
  // 池大小
  const u = out.size;
  // 权重
  const rows = ypRateRows();
  // 权重和
  let tot = 0;
  // 抽样
  let x = rnd() * rows.reduce((n, r) => n + r[1], 0);
  // 命中档
  let w = rows[rows.length - 1][0];
  // 找档
  for (const [a, b] of rows) { tot += b; if (x < tot) { w = a; break; } }
  // 保留条数
  const n = Math.max(1, Math.min(cap, Math.round(u * w)));
  // 必带
  const keys = must.slice();
  // 其余打乱
  const rest = [...out.keys()].filter(k => !must.includes(k));
  // 洗牌
  for (let i = rest.length - 1; i > 0; i--) {
    // 随机交换
    const j = Math.floor(rnd() * (i + 1));
    // 交换
    const tmp = rest[i]; rest[i] = rest[j]; rest[j] = tmp;
  }
  // 补齐
  for (const k of rest) {
    // 够了
    if (keys.length >= n) break;
    // 加一条
    keys.push(k);
  }
  // 秘技截断
  const mis = keys.filter(k => ypIsMi(k));
  // 超过 4 条
  if (mis.length > 4) {
    // 必带秘技先留
    const keepMi = [...mis.filter(k => must.includes(k)), ...mis.filter(k => !must.includes(k))].slice(0, 4);
    // 过滤
    for (let i = keys.length - 1; i >= 0; i--) if (ypIsMi(keys[i]) && !keepMi.includes(keys[i])) keys.splice(i, 1);
  }
  // 新词条池
  const np = new Map();
  // 写回
  for (const k of keys) np.set(k, out.get(k));
  // 游戏平衡（炼妖的资质区间 / 异色权重都从这里读，读不到才用兜底）
  const FB = (typeof YAO_BAL !== 'undefined' && YAO_BAL.fuse) || {};
  // 资质区间系数：原版 yao.js:300 是「较低 × lo ~ 较高 × hi」
  const AL = Number.isFinite(FB.lo) ? FB.lo : .95;
  // 资质区间上限
  const AH = Number.isFinite(FB.hi) ? FB.hi : 1.03;
  // 异色权重表：原版 yao.js:320 用 YAO_BAL.fuse.alt，下标按父母里异色的只数
  const ALT = Array.isArray(FB.alt) ? FB.alt : [.02, .1, .3];
  // 种族二选一
  const nsp = rnd() < .5 ? sp : mate.sp;
  // 品阶
  const nkind = rnd() < (ALT[(kind === 2 ? 1 : 0) + (mate.kind === 2 ? 1 : 0)] || 0) ? 2 : 1;
  // 资质：每维在原版区间里取，材料资质会一起拉高上限 / 拉低下限（yao.js:300）
  const napt = apt.map((v, i) => {
    // 材料这一维的资质
    const mv = mate.apt && Number.isFinite(mate.apt[i]) ? mate.apt[i] : v;
    // 区间下限：较低者
    const lo = Math.min(v, mv) * AL;
    // 区间上限：较高者
    const hi = Math.max(v, mv) * AH;
    // 区间内均匀取整，并按存档归一化的 3000 上限截断
    return Math.min(3000, Math.round(lo + (hi - lo) * rnd()));
  });
  // 成长取其一
  let ng = rnd() < .5 ? g : mate.g;
  // 异色：父母都不是异色时成长 +0.04（yao.js:321；炼妖不给异色额外资质倍率，那个只在收妖时算）
  if (nkind === 2 && kind !== 2 && mate.kind !== 2) ng = Math.min(1.5, Math.round((ng + .04) * 1000) / 1000);
  // 画押继承：主灵的优先
  const nlock = lock && np.has(lock) ? lock : mate.lock && np.has(mate.lock) ? mate.lock : '';
  // 种族要求不满足时也算失败（孩子种族随机）
  return { pool: np, lock: nlock, sp: nsp, kind: nkind, apt: napt, g: ng, spReq };
}
// 虚拟命中判定
function ypVirtHit(pool, lock, sp, kind, apt, g, T, spReq) {
  // 种族
  if (spReq && sp !== spReq) return false;
  // 词条
  for (const k of T) {
    // 池里没有
    if (!pool.has(k)) return false;
    // 这条要高级（逐条判断）
    if (ypHiReq(k) && !pool.get(k)) return false;
  }
  // 品阶
  if (YP.kindMin >= 0 && kind < YP.kindMin) return false;
  // 虚拟成品的资质与成长使用同一套门槛
  if (!ypQualityOk({ apt, g }, apt)) return false;
  // 通过
  return true;
}

