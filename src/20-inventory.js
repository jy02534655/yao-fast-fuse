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
// 杂灵技还能靠写目标时被顶掉；杂秘技会永久占格，直接压缩鸣位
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
// 2 = 带非目标秘技（永久占格，命中再多也排在最后）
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
    // 不在目标里：会永久占格，直接降档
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
    // 杂技：杂秘技先于杂灵技，直接决定能不能排满 12 灵技 + 1 契 + 3 鸣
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
// 收藏底子：只排除绑定，不做格位过滤；玩家可以强制指定，面板再提示放不放得下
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
  const list = A.yao.pot.filter(s => s && s.keep && !s.bind).filter(s => ypRaceOk(s));
  // 命中数只算一次，避免排序比较时反复全量扫
  const dec = list.map(s => {
    // 命中数
    let hit = 0;
    // 统计
    for (const k of T) if (ypHit(s, k, YP.onlyHi)) hit++;
    // 返回
    return { s, hit };
  });
  // 命中多的在前（同分保持壶内原顺序）
  dec.sort((a, b) => b.hit - a.hit);
  // 写缓存
  ypFavOut = dec.map(x => x.s); ypFavCk = ck;
  // 返回
  return ypFavOut;
}
// 当前底子
function ypBase() {
  // 目标
  const T = ypT();
  // 指定了就用指定的；收藏底子允许玩家强行指定（放不下全部目标时由面板提示）
  const s = YP.baseId ? yaoFind(YP.baseId) : null;
  // 还在且（放得下 或 是玩家指定的收藏）
  if (s && (ypBaseFits(s, T) || s.keep)) return s;
  // 结果里的孩子
  const r = YP.result ? yaoFind(YP.result.child.id) : null;
  // 还在且放得下
  if (r && ypBaseFits(r, T)) return r;
  // 没有手动选底子：先接上次那只 / 壶里最接近完成的半成品
  const rb = ypResumeBest();
  // 有就自动作为当前工作对象
  if (rb && rb.s) { YP.baseId = rb.s.id; return rb.s; }
  // 自动挑一个：ypBases 已先筛掉放不下目标的底子，再按「带目标秘技 → 无秘技 → 带非目标秘技」排好
  const list = ypBases();
  // 收藏优先：没有半成品可续跑时，也先拿收藏里的非魂底子
  return list.find(s => !ypIsSoul(s) && s.keep) || list.find(s => !ypIsSoul(s)) || list[0] || null;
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
// 占位预算：灵技 + 秘技 共用 16 格（骊珠 18），秘技上限按游戏实际口径读取
// 口径 = 目标本身 + 底子不可顶掉的杂技；排不下的鸣只压鸣位，若不可顶掉的秘技已超上限则判为不可行
// 底子杂技分两类：杂灵技会被写目标时顶掉，杂秘技会永久占格（直接压缩鸣位）
function ypSlotBudget(base0) {
  // 底子：传了就用传入的，保证体检与实际执行按同一只算
  const base = base0 === undefined ? ypBase() : base0;
  // 目标
  const T = ypT();
  // 格子上限：底子自己带骊珠才算 18
  const cap = base ? ypCapN(base) : 16;
  // 秘技上限：按游戏实际口径（不同妖灵 / 装备种类可能不同），不写死
  const miCap = ypMiCap(base);
  // 底子现有秘技 key
  const baseMiKeys = base ? base.sk.filter(x => ypIsMi(x.k)).map(x => x.k) : [];
  // 底子现有秘技集合
  const baseMiSet = new Set(baseMiKeys);
  // 目标灵技条数（含普通 / 高级）
  const ling = T.filter(k => !ypIsMi(k)).length;
  // 目标秘技
  const tgtMi = T.filter(k => ypIsMi(k));
  // 目标里的鸣
  const selMingKeys = tgtMi.filter(k => ypIsMing(k));
  // 目标里的非鸣秘技（契 / 化 / 变 / 诀）：必须占的秘技格
  const nonMingMi = tgtMi.filter(k => !ypIsMing(k)).length;
  // 底子永久杂秘技：不在目标里的秘技，顶不掉
  const junkMi = baseMiKeys.filter(k => T.indexOf(k) < 0).length;
  // 底子杂灵技：不在目标里的灵技，保守按占格算
  const junkLing = base ? base.sk.filter(x => !ypIsMi(x.k) && T.indexOf(x.k) < 0).length : 0;
  // 底子已有的目标鸣（不用再夺魂）
  const baseMingInTgt = selMingKeys.filter(k => baseMiSet.has(k));
  // 还没在底子上的目标鸣
  const newMings = selMingKeys.filter(k => !baseMiSet.has(k));
  // 最终鸣条数：底子已有先算
  let planMing = baseMingInTgt.length;
  // 初始秘技占格：永久杂秘技 + 非鸣目标秘技 + 已有鸣
  let mi = junkMi + nonMingMi + planMing;
  // 逐条加新鸣，受秘技实际上限与总格上限
  for (const k of newMings) {
    // 模板最多 3 鸣
    if (planMing >= 3) break;
    // 秘技上限
    if (mi + 1 > miCap) break;
    // 总格上限（灵技 + 秘技 + 底子杂灵技）
    if (ling + mi + 1 + junkLing > cap) break;
    // 收下
    planMing++;
    // 占格 +1
    mi++;
  }
  // 本次要新增的秘技格
  const added = Math.max(0, mi - baseMiKeys.length);
  // 目标占格总数（底子杂灵技不在这里重复加，它只在说明里提示会挤占）
  const total = ling + mi;
  // 灵技还能放多少（目标口径）
  const lingRoom = Math.max(0, cap - mi);
  // 已选鸣条数
  const selMing = selMingKeys.length;
  // 真正不可行：底子不可顶掉的秘技 + 目标秘技实际排下来超过上限，或目标灵技 + 秘技超格
  const over = mi > miCap || total > cap;
  // 说明
  let msg = '';
  if (mi > miCap) msg = `秘技 ${mi} 条超过上限 ${miCap} 条（底子永久杂秘技 ${junkMi} + 目标非鸣秘技 ${nonMingMi} + 鸣 ${planMing}），换无秘技底子或减少秘技目标`;
  else if (total > cap) msg = `灵技 ${ling} + 秘技 ${mi} = ${total} 条，超过 ${cap} 格上限，最多只能 ${lingRoom} 条灵技`;
  else {
    // 不超限时把「为什么只能这么多」说清，不报超出
    const bits = [];
    if (junkLing) bits.push(`底子自带 ${junkLing} 条非目标灵技，会挤占目标格 / 鸣位（换无杂技底子可腾出）`);
    if (junkMi) bits.push(`底子自带 ${junkMi} 条非目标秘技，永久占 ${junkMi} 格`);
    if (selMing > planMing) bits.push(`已选 ${selMing} 条鸣，当前底子排得下 ${planMing} 条`);
    msg = bits.join('；');
  }
  // 返回
  return { ling, mi, miCap, total, cap, lingRoom, over, msg, baseMi: junkMi, added, junkMi, junkLing, planMing, selMing };
}

