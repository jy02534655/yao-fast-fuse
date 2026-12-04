/* ---------- 库存扫描 ---------- */
// 壶里的词条统计
function ypAffixStat() {
  // key -> {n 总数, hi 高级数}
  const m = new Map();
  // 扫一遍壶
  for (const s of A.yao.pot) {
    // 逐条
    for (const x of s.sk) {
      // 取旧值
      const o = m.get(x.k) || { n: 0, hi: 0 };
      // 总数加一
      o.n++;
      // 高级再加
      if (x.hi) o.hi++;
      // 写回
      m.set(x.k, o);
    }
  }
  // 返回
  return m;
}
// 是不是「魂」（打法首领掉的那种，带「鸣」；游戏里 yaoIsSoul 读种族表的 ming 标记）
function ypIsSoul(s) {
  // 游戏判定优先
  if (typeof yaoIsSoul === 'function') return !!yaoIsSoul(s);
  // 兜底：名称带「之魂」
  return !!(s && String(s.sp).indexOf('之魂') >= 0);
}
// 成长是否达标（教程建议线 1.10；传配置时读配置）
function ypGrowthOk(s, c) {
  // 下限
  const gMin = c ? c.gMin : YP.gMin;
  // 没设下限就都算达标
  if (!(gMin > 0)) return true;
  // 比下限低
  return !!(s && s.g + 1e-9 >= gMin);
}
// 材料成长权重：0 达标 / 1 不达标（只降权时用来排在后面）
function ypGrowthPen(s, c) {
  // 硬排除已经走不到这里
  return ypGrowthOk(s, c) ? 0 : 1;
}
// 材料是否可用（默认不消耗收藏 / 誓约 / 魂 / 画押；魂需显式开启；传配置时读配置）
function ypMatOk(s, base, c) {
  // 空、自己都不行
  if (!s || !base || s.id === base.id) return false;
  // 游戏自己的批量规则已经排除收藏、誓约、魂
  if (typeof yaoFuseOk === 'function' && !yaoFuseOk(s)) return false;
  // 画押过的材料太贵，不吃
  if (s.lock) return false;
  // 魂默认不作为炼妖材料：教程里魂是毕业的种子；高级设置里显式开启才会被消耗
  if (!(c ? c.allowSoul : YP.allowSoul) && ypIsSoul(s)) return false;
  // 成长硬门槛
  if ((c ? c.gHard : YP.gHard) && !ypGrowthOk(s, c)) return false;
  // 种族 / 五行过滤
  if (!ypRaceOk(s, c)) return false;
  // 通过
  return true;
}
// 可用材料列表（传配置时读配置）
function ypMats(base, c) {
  // 结果
  const out = [];
  // 扫壶
  for (const s of A.yao.pot) if (ypMatOk(s, base, c)) out.push(s);
  // 返回
  return out;
}
// 壶指纹缓存：不是时间窗口，靠显式失效（每次真正改壶 + 每次重画的 id 集合哈希兜底）
let ypPotSigGen = 1, ypPotSigCk = '', ypPotSigVal = '', ypPotSigArr = null;
// 标记壶状态已变：下一次取指纹重算
function ypPotDirty() { ypPotSigGen++; }
// 上次重画时看到的壶 id 集合哈希
let ypPotTouchFull = '';
// 单只妖灵参与指纹的串：ypPotSig 与 ypPotTouch 共用，防止两处口径漂移
function ypPotLine(s) {
  // 资质兜底
  const apt = Array.isArray(s.apt) ? s.apt.join('.') : '';
  // 词条兜底
  const sk = Array.isArray(s.sk) ? s.sk.map(x => x.k + (x.hi ? 1 : 0)).join('.') : '';
  // 这一只的可变状态
  return `${s.id},${s.keep ? 1 : 0}${s.bind ? 1 : 0}${s.lock ? 1 : 0},${apt},${s.g},${s.kind},${sk}`;
}
// 兜底失效：静态浏览时按全字段哈希（5000 只约 1-2ms），运行态只按 id 集合（约 0.5ms）
// 运行态改词条只来自本模组（批命直写），会显式置脏，不必每帧全量扫描
// 静态态覆盖面板外改字段（收藏 / 画押 / 词条 / 资质 / 成长），id 集合不变也能发现
function ypPotTouch() {
  // 壶
  const pot = (A.yao && A.yao.pot) || [];
  // 是否校验全字段：非运行态才做，避免运行期间每帧多花 1-2ms
  const fullFields = !YP.running;
  // FNV 初值
  let h = 2166136261;
  // 逐只
  for (let i = 0; i < pot.length; i++) {
    // 这一只参与哈希的串
    const t = fullFields ? ypPotLine(pot[i]) : String(pot[i].id);
    // 逐字符混入
    for (let j = 0; j < t.length; j++) h = Math.imul(h ^ t.charCodeAt(j), 16777619) >>> 0;
  }
  // 长度 + 哈希
  const full = `${pot.length}:${h.toString(36)}`;
  // 没变
  if (full === ypPotTouchFull) return;
  // 记下
  ypPotTouchFull = full;
  // 置脏
  ypPotDirty();
}
// 壶指纹：逐只混入 id / 收藏 / 誓约 / 画押 / 资质 / 成长 / 品阶 / 词条
// 5000 只规模下只做一次线性扫描，比「按 id 重排一次」便宜；同数量替换也能正确失效
function ypPotSig() {
  // 代数 + 长度都没变才复用；任一处变动都重算
  const ck = `${ypPotSigGen}:${A.yao.pot.length}`;
  // 命中缓存（代数、长度、数组引用都没变）
  if (ck === ypPotSigCk && A.yao.pot === ypPotSigArr) return ypPotSigVal;
  // FNV 初值
  let h = 2166136261;
  // 逐只
  for (const s of A.yao.pot) {
    // 这一只的可变状态（与失效检测共用同一构造）
    const t = ypPotLine(s);
    // 逐字符混入
    for (let i = 0; i < t.length; i++) h = Math.imul(h ^ t.charCodeAt(i), 16777619) >>> 0;
  }
  // 长度 + 哈希，减少碰撞歧义
  ypPotSigVal = `${A.yao.pot.length}:${h.toString(36)}`;
  // 记下代数 / 数组引用
  ypPotSigCk = ck; ypPotSigArr = A.yao.pot;
  // 返回
  return ypPotSigVal;
}
// 底子「杂技」：不在目标里的灵技 / 秘技条数
// 杂灵技 / 未选秘技都可能在批命失败时被顶掉；但夺魂只加空位，未选秘技会保留并占鸣位
function ypBaseJunk(s, T0) {
  // 目标
  const T = T0 || ypT();
  // 目标集合
  const set = new Set(T);
  // 没底子
  if (!s) return { ling: 0, mi: 0, junk: 0, locked: 0, clean: true };
  // 分类计数
  let ling = 0, mi = 0, locked = 0;
  // 逐条看底子词条
  for (const x of (s.sk || [])) {
    // 是目标就不算杂
    if (set.has(x.k)) continue;
    // 灵技 / 秘技分开数
    if (ypIsMi(x.k)) mi++; else ling++;
    // 画押的杂技不能被批命顶掉
    if (s.lock === x.k) locked++;
  }
  // 返回
  return { ling, mi, junk: ling + mi, locked, clean: ling + mi === 0 };
}
// 底子档位：0 = 带目标秘技且没有非目标秘技（最优先：能省目标，又不白占格）
// 1 = 本身没有秘技（次优：不额外占格）
// 2 = 带非目标秘技（在夺魂阶段会占格，命中再多也排在最后）
function ypBaseTier(s, T0) {
  // 目标
  const T = T0 || ypT();
  // 目标集合
  const set = new Set(T);
  // 有没有秘技 / 有没有目标秘技 / 有没有非目标秘技
  let any = false, hit = false, junk = false;
  // 扫底子秘技
  for (const x of (s && s.sk) || []) {
    // 不是秘技
    if (!ypIsMi(x.k)) continue;
    // 有秘技
    any = true;
    // 在目标里：能省一条目标
    if (set.has(x.k)) hit = true;
    // 不在目标里：可能保留到夺魂阶段，直接降档
    else junk = true;
  }
  // 带非目标秘技最差，无论是否同时带目标秘技
  if (junk) return 2;
  // 无秘技次之
  if (!any) return 1;
  // 带目标秘技且没有非目标秘技最优先
  return 0;
}
// 底子能不能放下全部目标：把自带非目标秘技也计入槽位预算
// 和 ypBookRatchet 的口径一致：诀可原地改写的不新增秘技格
function ypBaseFits(s, T0) {
  // 没底子
  if (!s) return false;
  // 目标
  const T = T0 || ypT();
  // 格子上限与秘技上限：都按游戏实际口径
  const cap = ypCapN(s);
  const miCap = ypMiCap(s);
  // 底子现有秘技 key（含非目标秘技，它们不能被顶掉）
  const baseMi = (s.sk || []).filter(x => ypIsMi(x.k)).map(x => x.k);
  // 底子已有目标 / 还缺的目标（尊重逐条高级档位）
  const has = T.filter(k => ypHit(s, k, YP.onlyHi));
  const miss = T.filter(k => !ypHit(s, k, YP.onlyHi));
  // 底子现有的诀条数
  const jueBase = (s.sk || []).filter(x => ypIsJue(x.k)).length;
  // 已命中的诀目标（这些诀已被目标占用，不能再拿来改）
  const jueHit = has.filter(k => ypIsJue(k)).length;
  // 可原地改写的空余诀
  const jueSpare = Math.max(0, jueBase - jueHit);
  // 缺的诀目标
  const jueMiss = miss.filter(k => ypIsJue(k)).length;
  // 需要新增的诀格：能靠空余诀改写的不占新格
  const jueNew = Math.max(0, jueMiss - jueSpare);
  // 缺的非诀秘技条数
  const miMiss = miss.filter(k => ypIsMi(k) && !ypIsJue(k)).length;
  // 最终秘技条数：底子全部秘技 + 新增诀格 + 新增非诀秘技
  const miFinal = baseMi.length + jueNew + miMiss;
  // 最终占格：缺的灵技 + 最终秘技
  const slotNeed = miss.filter(k => !ypIsMi(k)).length + miFinal;
  // 放得下才进候选
  return miFinal <= miCap && slotNeed <= cap;
}
// 全部种族匹配且未绑定的底子：不过滤容量 / 杂词条，供下拉保留当前问题底子或按需查看
function ypAllRaceBases() {
  // 壶未就绪时返回空
  if (typeof A === 'undefined' || !A || !A.yao || !Array.isArray(A.yao.pot)) return [];
  // 只保留有效、未绑定、符合种族要求的对象
  return A.yao.pot.filter(s => s && !s.bind && ypRaceOk(s));
}
// 底子候选缓存键 / 结果：同一壶状态与目标下只排一次
let ypBasesCk = '', ypBasesOut = null;
// 候选 / 收藏 / 切换建议共用的失效键：壶指纹 + 目标 + 档位 + 选材口径
function ypBasesKey() {
  return ypPotSig() + '|' + ypTargetSig(YP.targets, YP.onlyHi, YP.loSet, YP.hiSet) + '|' + (YP.allowCoverLoss ? 1 : 0) + (YP.allowSoul ? 1 : 0) + '|' + YP.scoreMode + '|wx' + YP.wx + '|' + ypSpReq();
}
// 底子候选：带目标秘技（且无非目标秘技）→ 无秘技 → 带非目标秘技，再比杂技 / 命中 / 数值
// 放不下全部目标（含底子自带非目标秘技）的底子直接不进候选
function ypBases() {
  // 壶状态 + 目标（含逐条档位）+ 选材口径（允许少命中 / 旧口径 / 魂可当材料都会改变排序）
  const ck = ypBasesKey();
  // 命中缓存
  if (ck === ypBasesCk && ypBasesOut) return ypBasesOut;
  // 目标数组
  const T = ypT();
  // 全部可当底子的：收藏（keep）只禁止当材料，不禁止当主灵批命 / 炼妖 / 入器
  // 之前用 yaoFuseOk 过滤会把收藏的底子整只排除，导致「继续这只」永远选不到收藏
  // 现在只排除已绑定；魂仍可当底子直接批命培养
  const list = A.yao.pot
    .filter(s => !s.bind)
    .filter(s => ypRaceOk(s))
    .filter(s => ypBaseFits(s, T));
  // 每个底子的评分（decorate：只算 n 次）
  const score = s => {
    // 已有 key
    const set = new Set(s.sk.map(x => x.k));
    // 命中数
    let c = 0;
    // 统计
    for (const k of T) if (set.has(k)) c++;
    // 旧口径：期望成品数值系数（资质 × 成长折成词条值）
    const val = ypValF(s.apt, s.g, T);
    // 新口径：成长敏感度加权（封顶项降权）
    const head = ypValHead(s.apt, s.g, T);
    // 杂技：杂秘技先于杂灵技，影响一键毕业的容量与残留词条判断
    const junk = ypBaseJunk(s, T);
    // 档位：带目标秘技 > 无秘技 > 带非目标秘技
    const tier = ypBaseTier(s, T);
    // 旧口径：档位 / 杂技优先，再比数值
    if (!ypScoreNew()) return [-tier, -junk.mi, -junk.ling, val, c, -s.sk.length, s.kind, typeof yaoScore === 'function' ? yaoScore(s) : 0];
    // 新口径：档位 / 杂技优先，再比命中与加权数值，旧系数只做平手键
    return [-tier, -junk.mi, -junk.ling, ...ypRankKey(c, head), val, -s.sk.length, s.kind, typeof yaoScore === 'function' ? yaoScore(s) : 0];
  };
  // 先给每只算一次评分，排序时只比较现成的键
  const dec = list.map(s => ({ s, k: score(s) }));
  // 排序（比较语义与原来逐项比较完全一致）
  dec.sort((a, b) => {
    // 逐项比较
    for (let i = 0; i < a.k.length; i++) if (a.k[i] !== b.k[i]) return b.k[i] - a.k[i];
    // 稳定
    return a.s.id < b.s.id ? -1 : 1;
  });
  // 还原成妖灵列表
  const out = dec.map(x => x.s);
  // 写缓存
  ypBasesCk = ck; ypBasesOut = out;
  // 返回
  return out;
}
// 当前底子不是数值最高那只时，给出可切换提示
function ypBaseValAdvice() {
  // 当前底子
  const cur = ypBase();
  // 候选
  const list = ypBases();
  // 没底子 / 没候选
  if (!cur || !list.length) return null;
  // 更优的那只（魂不能当主灵，跳过）
  const best = list.find(s => !ypIsSoul(s));
  // 已经是它
  if (!best || best.id === cur.id) return null;
  // 目标
  const T = ypT();
  // 两边系数
  const vc = ypScoreNew() ? ypValHead(cur.apt, cur.g, T) : ypValF(cur.apt, cur.g, T);
  const vb = ypScoreNew() ? ypValHead(best.apt, best.g, T) : ypValF(best.apt, best.g, T);
  // 差距不到 2% 不值得提示
  if (!(vc > 0) || !(vb > vc * 1.02)) return null;
  // 返回
  return { cur, best, diff: Math.round((vb / vc - 1) * 100) };
}
// 当前底子不是最优档 / 同档有更干净候选时，给出切换建议
let ypCleanCk = '', ypCleanOut = null;
function ypBaseCleanAdvice() {
  // 当前底子
  const cur = ypBase();
  // 同一壶状态 / 目标 / 当前底子下只算一次（重画会反复问）
  const ck = ypBasesKey() + '|' + (cur ? cur.id : '');
  // 命中缓存
  if (ck === ypCleanCk) return ypCleanOut;
  // 算并写缓存（null 也是有效结果）
  ypCleanOut = ypBaseCleanAdviceCalc(cur); ypCleanCk = ck;
  // 返回
  return ypCleanOut;
}
// 切换建议的实际计算
function ypBaseCleanAdviceCalc(cur) {
  // 候选
  const list = ypBases();
  // 没底子 / 没候选
  if (!cur || !list.length) return null;
  // 找更优的：先看档位（带目标秘技 > 无秘技 > 带非目标秘技），同档再比杂技（魂不能当主灵，跳过）
  const ct = ypBaseTier(cur);
  // 当前杂技
  const cj2 = ypBaseJunk(cur);
  // 候选
  const best = list.filter(s => !ypIsSoul(s)).find(s => {
    // 候选档位
    const t = ypBaseTier(s);
    // 档位更好
    if (t < ct) return true;
    // 档位更差就不换
    if (t > ct) return false;
    // 同档比杂技
    const j = ypBaseJunk(s);
    // 杂秘技更少，或杂秘技持平但杂灵技更少
    return j.mi < cj2.mi || (j.mi === cj2.mi && j.ling < cj2.ling);
  });
  // 没有更优的
  if (!best || best.id === cur.id) return null;
  // 返回（带上双方档位，界面文案才说得准）
  return { cur, best, curJunk: cj2, bestJunk: ypBaseJunk(best), curTier: ct, bestTier: ypBaseTier(best) };
}
// 底子是否带「非目标秘技」：续跑自动选底子时排除，和选材口径保持一致
function ypBaseForeignMi(s, T0) {
  // 目标
  const T = T0 || ypT();
  // 目标集合
  const set = new Set(T);
  // 有任意一条秘技不在目标里就算
  return (s.sk || []).some(x => ypIsMi(x.k) && !set.has(x.k));
}
// 收藏底子：只排除绑定；调用方决定是否展示毕业阻断项，函数本身保留完整数据供当前底子使用
let ypFavCk = '', ypFavOut = null;
function ypFavBases() {
  // 没有壶就不做
  if (typeof A === 'undefined' || !A || !A.yao || !Array.isArray(A.yao.pot)) return [];
  // 同一壶状态与目标下只排一次（面板一次重画会多次取收藏候选）
  const ck = ypBasesKey();
  // 命中缓存
  if (ck === ypFavCk && ypFavOut) return ypFavOut;
  // 当前目标
  const T = ypT();
  // 收藏里的非绑定底子
  const list = A.yao.pot.filter(s => s && s.keep && !s.bind && !ypIsSoul(s)).filter(s => ypRaceOk(s));
  // 命中数与可执行评级只算一次
  const dec = list.map(s => {
    // 命中数
    let hit = 0;
    // 统计
    for (const k of T) if (ypHit(s, k, YP.onlyHi)) hit++;
    // 统一毕业评级；旧测试环境没有该函数时退化为仅按命中排序
    const rating = typeof ypBaseGradRating === 'function' ? ypBaseGradRating(s) : { ok: true, tier: 0, miss: 0 };
    // 返回
    return { s, hit, rating };
  });
  // 可执行优先，其次问题类型，再按还需补的词条数与命中数排序
  dec.sort((a, b) => {
    // 可执行状态优先
    if (a.rating.ok !== b.rating.ok) return a.rating.ok ? -1 : 1;
    // 都是不可执行时，问题等级低的在前
    if (a.rating.tier !== b.rating.tier) return a.rating.tier - b.rating.tier;
    // 还需补的灵技 / 冲突数量少的在前
    if ((a.rating.miss || 0) !== (b.rating.miss || 0)) return (a.rating.miss || 0) - (b.rating.miss || 0);
    // 最后比较命中数
    return b.hit - a.hit;
  });
  // 写缓存
  ypFavOut = dec.map(x => x.s); ypFavCk = ck;
  // 返回
  return ypFavOut;
}
// 全壶推荐可直接执行的底子：只扫描符合种族 / 成长基础条件的非魂候选，最多返回 limit 只
function ypRecommendBases(limit0) {
  // 默认最多 8 只，避免弹窗过长
  const limit = limit0 || 8;
  // 没有壶时返回空
  if (typeof A === 'undefined' || !A || !A.yao || !Array.isArray(A.yao.pot)) return [];
  // 候选评分
  const rows = [];
  // 先全量做低成本过滤，再对少量高命中候选算详细计划
  for (const s of A.yao.pot) {
    // 排除无效 / 魂 / 绑定 / 种族不符
    if (!s || s.bind || ypIsSoul(s) || !ypRaceOk(s)) continue;
    // 已有未选秘技的直接排除：它们会占掉鸣位并可能残留
    if (ypBaseForeignMi(s)) continue;
    // 目标命中数
    let hit = 0;
    // 逐条统计
    for (const k of ypT()) if (ypHit(s, k, YP.onlyHi)) hit++;
    // 保留命中最高的一批，避免对数千只逐一执行完整计划
    rows.push({ s, hit });
  }
  // 按命中数降序，同命中时词条少的优先（更干净）
  rows.sort((a, b) => (b.hit - a.hit) || ((a.s.sk || []).length - (b.s.sk || []).length));
  // 只详细评估前 120 只；若高命中候选都有残留杂灵技，再继续向后找干净底子
  const out = [];
  // 检查上限：最多详细看 400 只，兼顾 5000 只壶的响应速度
  const maxScan = Math.min(rows.length, 400);
  // 逐只评估
  for (let i = 0; i < maxScan && out.length < limit; i++) {
    // 候选
    const s = rows[i].s;
    // 详细评级
    const rating = ypBaseGradRating(s);
    // 只推荐可直接执行者
    if (!rating.ok) continue;
    // 加入结果
    out.push({ s, rating });
  }
  // 按“还需写的灵技少 → 已带鸣多 → 总词条少”排序
  out.sort((a, b) => (a.rating.miss - b.rating.miss) || ((b.rating.hitMing || 0) - (a.rating.hitMing || 0)) || ((a.s.sk || []).length - (b.s.sk || []).length));
  // 返回前 limit 只
  return out.slice(0, limit);
}
// 当前底子：只认玩家明确选择、正在执行的对象或本轮产物，不再自动选收藏 / 半成品
function ypBase() {
  // baseId 为空时清掉旧的手动标记，避免以后选到同 id 仍被误判为手动置顶
  if (!YP.baseId) YP.basePinnedId = '';
  // 指定了就读取；可能来自玩家手动选择，也可能来自正在执行的流程或炼妖产物
  const s = YP.baseId ? yaoFind(YP.baseId) : null;
  // 只要 baseId 来自明确选择、执行中对象或本轮产物就保持不变；容量 / 词条冲突交给体检提示，不能偷偷换底
  if (s) return s;
  // 结果里的孩子仅作为本轮已经产生的工作对象，不扫描全壶自动续跑
  const r = YP.result ? yaoFind(YP.result.child.id) : null;
  // 还在且放得下才沿用；执行流程本身会持续写入 baseId
  if (r && ypBaseFits(r, ypT())) return r;
  // 没有明确工作对象就返回空，由目标先行后的选底界面接管
  return null;
}
// 宿主装备候选：白装、无器灵、部位合法
function ypHosts() {
  // 没背包
  if (typeof S === 'undefined' || !S || !Array.isArray(S.inv)) return [];
  // 过滤
  return S.inv.filter(it => typeof yaoHostOk === 'function' ? yaoHostOk(it) : false);
}
// 部位名
function ypSlotName(t) {
  // 对应表
  const m = { weapon: '武器', ring: '戒指', amulet: '护符', offhand: '副手' };
  // 返回
  return m[t] || t;
}
// 装备显示名：优先用游戏的 itemLabel
function ypItemLabel(it) {
  // 游戏函数在就用
  try { if (typeof itemLabel === 'function') return itemLabel(it); } catch (e) { /* 退回字段 */ }
  // 退回字段
  return (it && (it.name || it.bname)) || '';
}
// 名字归一化：去空格、全角加号
function ypNormName(s) {
  // 返回
  return String(s || '').replace(/\s+/g, '').replace(/＋/g, '+');
}
// 去掉结尾的强化等级
function ypBareName(s) {
  // 返回
  return ypNormName(s).replace(/\+\d+$/, '');
}
// 在身上的成品灵器里按名字精确找（只做去掉 +N 的归一化，不做模糊猜测）
function ypWornByText(name) {
  // 目标名
  const want = ypBareName(name);
  // 没名字 / 没装备栏
  if (!want || typeof S === 'undefined' || !S || !S.equip) return null;
  // 逐格找
  for (const it of Object.values(S.equip)) {
    // 只认已入器的成品
    if (!it || !it.ling) continue;
    // 完全一致才算
    if (ypBareName(ypItemLabel(it)) === want) return it;
  }
  // 没找到
  return null;
}
// 按部位清点宿主：毕业要 4 件灵器（武器 / 副手 / 护符 / 戒指×2 里的两格）
function ypHostSlots() {
  // 全部候选
  const list = ypHosts();
  // 孟萤能封副手
  const env = !!(typeof S !== 'undefined' && S && S.cls === 'envoy');
  // 需求量：戒指要两格
  const want = env
    ? [{ t: 'weapon', n: 1 }, { t: 'ring', n: 2 }, { t: 'amulet', n: 1 }, { t: 'offhand', n: 1 }]
    : [{ t: 'weapon', n: 1 }, { t: 'ring', n: 2 }, { t: 'amulet', n: 1 }];
  // 逐项统计
  const rows = want.map(w => {
    // 该部位现有
    const have = list.filter(it => it.t === w.t).length;
    // 返回
    return { t: w.t, name: ypSlotName(w.t), need: w.n, have, ok: have >= w.n };
  });
  // 缺的
  const lack = rows.filter(r => !r.ok);
  // 返回
  return { env, total: list.length, rows, lack };
}
// 占位预算：灵技 + 秘技共用格数；不能先把已选鸣砍掉再报告“放得下”
// 底子未选秘技在夺魂阶段不会被顶掉，因此保守计入最终占格；诀可原地改写，不重复计算新格
function ypSlotBudget(base0) {
  // 底子：传了就用传入的，保证体检与实际执行按同一只算
  const base = base0 === undefined ? ypBase() : base0;
  // 目标
  const T = ypT();
  // 格子上限：底子自己带骊珠才算 18
  const cap = base ? ypCapN(base) : 16;
  // 秘技上限：按游戏实际口径读取
  const miCap = ypMiCap(base);
  // 底子现有秘技 key
  const baseMiKeys = base ? base.sk.filter(x => ypIsMi(x.k)).map(x => x.k) : [];
  // 目标灵技条数
  const ling = T.filter(k => !ypIsMi(k)).length;
  // 目标秘技
  const tgtMi = T.filter(k => ypIsMi(k));
  // 目标里的鸣
  const selMingKeys = tgtMi.filter(k => ypIsMing(k));
  // 已命中的诀目标不新增格；空余旧诀可被改写
  const jueHit = tgtMi.filter(k => ypIsJue(k) && baseMiKeys.indexOf(k) >= 0).length;
  // 底子现有诀条数
  const jueBase = base ? base.sk.filter(x => ypIsJue(x.k)).length : 0;
  // 可原地改写的空余诀
  const jueSpare = Math.max(0, jueBase - jueHit);
  // 缺的诀目标
  const jueMiss = tgtMi.filter(k => ypIsJue(k) && baseMiKeys.indexOf(k) < 0).length;
  // 诀真正需要新增的格子
  const jueNew = Math.max(0, jueMiss - jueSpare);
  // 缺的非诀秘技
  const otherMiss = tgtMi.filter(k => !ypIsJue(k) && baseMiKeys.indexOf(k) < 0).length;
  // 最终秘技条数：现有秘技 + 新增诀格 + 新增其它秘技
  const mi = baseMiKeys.length + jueNew + otherMiss;
  // 未选旧秘技：夺魂只加空位、不会顶掉它们，必须明确占格
  const foreignKeys = baseMiKeys.filter(k => T.indexOf(k) < 0);
  // 未选旧秘技条数
  const junkMi = foreignKeys.length;
  // 底子非目标灵技明细
  const foreignLingRows = base ? base.sk.filter(x => !ypIsMi(x.k) && T.indexOf(x.k) < 0) : [];
  // 杂灵技总数
  const junkLing = foreignLingRows.length;
  // 是否还有新灵技要批命
  const lingWillWrite = T.some(k => !ypIsMi(k) && !(base && base.sk.some(x => x.k === k)));
  // 是否还有新契要批命（契属于秘技，单独判断）
  const qiWillWrite = T.some(k => ypTargetKind(k) === 'qi' && baseMiKeys.indexOf(k) < 0);
  // 没有任何批命动作时，杂灵技会保留到夺魂和成品，必须计入总格
  const residualLing = !lingWillWrite && !qiWillWrite ? junkLing : 0;
  // 本次需要新增的秘技格
  const added = Math.max(0, mi - baseMiKeys.length);
  // 最终保守占格：已选灵技 + 最终秘技 + 必然残留的非目标灵技
  const total = ling + mi + residualLing;
  // 灵技还能放多少（按最终秘技与必然残留灵技扣除）
  const lingRoom = Math.max(0, cap - mi - residualLing);
  // 已选鸣条数：不再静默截断为 3 条
  const planMing = selMingKeys.length;
  // 超秘技上限或总格上限都不可直接执行
  const over = mi > miCap || total > cap;
  // 旧秘技名称，方便玩家判断是换底子还是删目标
  const foreignTx = foreignKeys.map(ypKn).join('、');
  // 说明
  let msg = '';
  if (mi > miCap) msg = `最终秘技 ${mi} 条超过上限 ${miCap} 条（底子现有 ${baseMiKeys.length} + 需新增 ${added}）${junkMi ? `；其中未选旧秘技 ${junkMi} 条：${foreignTx}，夺魂不会顶掉它们` : ''}。请减少秘技目标，或换一只不带未选秘技的底子`;
  else if (total > cap) msg = `已选灵技 ${ling} + 最终秘技 ${mi}${residualLing ? ` + 必然残留灵技 ${residualLing}` : ''} = ${total} 条，超过 ${cap} 格上限；请减少目标或换更干净的底子`;
  else {
    // 不超限时提示占格事实
    const bits = [];
    if (junkLing) bits.push(residualLing ? `底子自带 ${junkLing} 条非目标灵技，后续只升级 / 夺魂会保留并占格：${foreignLingRows.map(x => ypKn(x.k)).join('、')}` : `底子自带 ${junkLing} 条非目标灵技，后续批命可能随机顶掉，夺魂前仍可能占总格`);
    if (junkMi) bits.push(`底子自带 ${junkMi} 条未选秘技（${foreignTx}），夺魂不会顶掉它们；普通批命也只能随机尝试替换`);
    msg = bits.join('；');
  }
  // 返回
  return { ling, mi, miCap, total, cap, lingRoom, over, msg, baseMi: junkMi, foreignKeys, added, junkMi, junkLing, residualLing, planMing, selMing: selMingKeys.length };
}

