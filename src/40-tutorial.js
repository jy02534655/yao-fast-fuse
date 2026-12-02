/* ---------- 教程对齐：成长 / 批命升高级 / 灵力 / 试穿 / 队列 ---------- */
// 单条灵技的自带灵力（复刻 yao.js yaoItemPow）：普通 pow[0]、高级 pow[1]、秘技 miPow，再 × 成长 × 10
function ypLingPow(s) {
  // 没有器灵
  if (!s) return 0;
  // 游戏平衡
  const B = (typeof YAO_BAL !== 'undefined' && YAO_BAL) || {};
  // 档位
  const P = Array.isArray(B.pow) ? B.pow : [1, 2];
  // 秘技
  const MP = Number.isFinite(B.miPow) ? B.miPow : 1.5;
  // 合计
  const raw = (s.sk || []).reduce((n, x) => n + (ypIsMi(x.k) ? MP : (P[x.hi ? 1 : 0] || 0)), 0);
  // 乘成长再 ×10，保留一位
  return Math.round(raw * (s.g || 1) * 10) / 10;
}
// 强化倍率：每级 +8%，+15 = ×2.2
function ypPlusM(plus) {
  // 与 items.js plusM 一致
  return 1 + .08 * (plus || 0);
}
// 强化到目标等级还要多少石头（含失败重试与 +10 以上掉级，给个期望值）
function ypEnhExpect(plus, to, r) {
  // 目标
  const T = to == null ? 15 : to;
  // 期望
  let n = 0;
  // 逐级
  for (let p = plus; p < T; p++) {
    // 成功率（items.js enhCost.ch）
    const ch = p < 5 ? 1 : Math.max(.2, 1 - (p - 4) * .1);
    // 单次石头
    const sh = 3 + p * 3 + (r || 0) * 2;
    // 有失败重试；+10 以上失败掉一级，按 1.5 倍惩罚估
    const risk = p >= 10 ? 1.5 : 1;
    // 累加
    n += sh / ch * risk;
  }
  // 取整
  return Math.round(n);
}
// 批命里「升成高级」的部分：身上已有普通、且箱里有这张高级残页 = 100% 成功、0 魂玉
function ypBookUp(base) {
  // 没底子
  if (!base) return [];
  // 残页
  const P = ypPages();
  // 结果
  const out = [];
  // 逐条
  for (const x of base.sk) {
    // 秘技没有高级；已经是高级跳过
    if (x.hi || ypIsMi(x.k)) continue;
    // 高级残页
    const pg = P[x.k];
    // 没有
    if (!pg || !(pg[1] > 0)) continue;
    // 记下来
    out.push({ k: x.k, n: pg[1] });
  }
  // 返回
  return out;
}
// 静默升高级：批命前自动把已有普通版升上去，不重画、不打断流程
// 与 ypBookUpRun 的差异：这里是自动流程的一环，运行中被占用时静默返回 0（不写 note、不重画）
function ypBookUpSilent() {
  // 炼妖在跑时不动同一只底子，避免两个流程同时改写
  if (YP.running) return 0;
  // 底子
  const base = ypBase();
  // 没有
  if (!base) return 0;
  // 待升列表
  const list = ypBookUp(base);
  // 成功数
  let ok = 0;
  // 逐条写
  for (const x of list) {
    // 调游戏批命
    const r = typeof yaoBook === 'function' ? yaoBook(base.id, x.k, 1) : { err: '没有 yaoBook' };
    // 成功计数
    if (r && !r.err) ok++;
  }
  // 有改动就清模拟缓存（目标没变，但档位变了）
  if (ok) { YP.mc = null; YP.mcKey = ''; ypPotDirty(); }
  // 返回成功条数
  return ok;
}
// 批量把上面这些升成高级（每条 1 张残页，必定成功）
// 与 ypBookUpSilent 的差异：这是用户点击的按钮，运行中被占用时写 note 并重画，给出明确反馈
function ypBookUpRun() {
  // 炼妖在跑时先别升：两个流程会同时改同一只底子
  if (YP.running) { YP.note = '先暂停炼妖再升高级'; YP.noteKind = 'bad'; ypRender(); return; }
  // 一键毕业（含暂停）进行中：毕业会自己升高级，手工再升会打乱它的阶段
  if (YP.grad.on || YP.grad.paused) { YP.note = '一键毕业进行中，先停止毕业再升高级'; YP.noteKind = 'bad'; ypRender(); return; }
  // 底子
  const base = ypBase();
  // 待升
  const list = ypBookUp(base);
  // 没有
  if (!base || !list.length) { YP.note = '没有可 100% 升高级的条目（需要身上有普通版 + 箱里有高级残页）'; YP.noteKind = 'bad'; ypRender(); return; }
  // 成功数
  let ok = 0;
  // 逐条
  for (const x of list) {
    // 真调用游戏批命
    const r = typeof yaoBook === 'function' ? yaoBook(base.id, x.k, 1) : { err: '没有 yaoBook' };
    // 成功
    if (r && !r.err) ok++;
  }
  // 清缓存
  YP.mc = null; YP.mcKey = ''; YP.why = false; ypPotDirty();
  // 说明
  YP.note = `已把 ${ok}/${list.length} 条升成高级（0 魂玉，100% 成功）`; YP.noteKind = ok ? 'good' : 'bad';
  // 重画
  ypRender();
}
// 试穿：把器灵塞进宿主算出来的伤害 / 坚韧倍率（复刻 yao_ui.js yaoTryRows）
function ypTryRows(host, ling) {
  // 没宿主或没游戏函数
  if (!host || !ling || typeof yaoTryRows !== 'function' || typeof yaoItemFix !== 'function') return [];
  try {
    // 深拷贝宿主
    const c = JSON.parse(JSON.stringify(host));
    // 放入器灵
    c.ling = JSON.parse(JSON.stringify(ling));
    // 武器要带基伤
    if (c.t === 'weapon') c.ling.base = { min: host.min || 0, max: host.max || 0 };
    // 重算词条
    yaoItemFix(c);
    // 交给游戏算
    return yaoTryRows(c) || [];
  } catch (e) {
    // 出错就不显示
    return [];
  }
}
// 一条灵技在 +15 后的实际数值（词条值 × plusM；灵器不吃 ilvl 之外的加成）
function ypAffAt(aff, plus) {
  // 没词条
  if (!aff) return [];
  // 逐条
  return aff.map(f => ({ k: f.k, raw: f.v, at: Math.round(f.v * ypPlusM(plus) * 10) / 10, pct: !!(typeof AFF !== 'undefined' && AFF[f.k] && AFF[f.k].p) }));
}
// 材料池体检：成长达标几只、魂几只、被硬门槛排掉几只
function ypPoolStat() {
  // 底子
  const base = ypBase();
  // 全部可炼
  const all = base ? ypMats(base) : [];
  // 达标
  const ok = all.filter(s => ypGrowthOk(s)).length;
  // 魂
  const soul = A.yao.pot.filter(s => ypIsSoul(s)).length;
  // 返回
  return { all: all.length, ok, low: all.length - ok, soul };
}
// 全壶残页总量（普通 + 高级）
function ypPageStock() {
  // 残页表
  const P = ypPages();
  // 累加
  let n = 0;
  // 逐 key
  for (const k of Object.keys(P)) {
    // 双档
    n += (P[k][0] || 0) + (P[k][1] || 0);
  }
  // 返回
  return n;
}
// 批命棘轮缓存：键覆盖全部输入，命中就直接复用上一帧结果
let ypBookRatCk = '', ypBookRatVal = null;
// 缓存键：底子词条 + 画押 + 目标与逐条档位 + 各页 key 的两档张数
// 残页总量不足也要阻断，所以数量变化必须进键，不能只记「有没有」
function ypBookRatKey(base) {
  // 底子词条与高级标记（骊珠 / 秘技数都在里面）
  const sk = base.sk.map(x => x.k + (x.hi ? 1 : 0)).join('.');
  // 目标 + 全局档位 + 逐条档位
  const ts = ypTargetSig(YP.targets, YP.onlyHi, YP.loSet, YP.hiSet);
  // 目标涉及的页 key（诀会展开成 jt / js）
  const need = ypPageNeed([...YP.targets]);
  // 逐页记两档张数
  const pg = Object.keys(need).sort().map(pk => {
    // 这一页的两档
    const p = (A.yao.pages || {})[pk] || [];
    // 页 key + 普通 / 高级张数
    return pk + '=' + (p[0] || 0) + '/' + (p[1] || 0);
  }).join(',');
  // 拼起来
  return `${base.id}|${sk}|${base.lock || ''}|${ts}|${pg}`;
}
// 批命直写：条数只增不减（失败 = 顶掉一条未画押的，条数不变），用蒙特卡洛估期望残页
function ypBookRatchet(base) {
  // 没底子
  if (!base) return null;
  // 状态签名
  const ck = ypBookRatKey(base);
  // 命中缓存
  if (ck === ypBookRatCk && ypBookRatVal) return ypBookRatVal;
  // 目标
  const T = ypT();
  // 底子已有秘技（含诀）
  const mi = base.sk.filter(x => ypIsMi(x.k)).length;
  // 格子上限
  const cap = ypCapN(base);
  // 秘技上限：按游戏实际口径
  const miCap = ypMiCap(base);
  // 已有目标
  const has = T.filter(k => ypHit(base, k, YP.onlyHi));
  // 缺的
  const miss = T.filter(k => !ypHit(base, k, YP.onlyHi));
  // 底子现有的诀条数
  const jueBase = base.sk.filter(x => ypIsJue(x.k)).length;
  // 已命中的诀目标（这些诀已被目标占用，不能拿改）
  const jueHit = has.filter(k => ypIsJue(k)).length;
  // 可原地改写的空余诀：已有诀 - 已命中的诀目标
  const jueSpare = Math.max(0, jueBase - jueHit);
  // 缺的诀目标
  const jueMiss = miss.filter(k => ypIsJue(k));
  // 需要新增的诀格：能靠空余诀原地改写的不占新格
  const jueNew = Math.max(0, jueMiss.length - jueSpare);
  // 缺的非诀秘技（化 / 契 / 变 / 其他）
  const miMiss = miss.filter(k => ypIsMi(k) && !ypIsJue(k)).length;
  // 最终秘技条数：底子现有 + 新增诀格 + 新增非诀秘技
  const miFinal = mi + jueNew + miMiss;
  // 缺的灵技（非秘技）条数
  const lingMiss = miss.filter(k => !ypIsMi(k)).length;
  // 目标最终要占的格数：灵技 + 秘技
  const slotNeed = lingMiss + miFinal;
  // 灵技可用格：按最终秘技数扣，避免特殊词条偷吃灵技格
  const room = Math.max(0, cap - miFinal);
  // 残页表
  const P = ypPages();
  // 每条缺口需要哪种残页：0 普通 / 1 高级（逐条判断，不再全局一刀切）
  const needOf = k => ypHiReq(k) ? 1 : 0;
  // 缺高级残页的目标
  const needHi = miss.filter(k => needOf(k) === 1);
  // 缺普通残页的目标
  const needLo = miss.filter(k => needOf(k) === 0);
  // 按各自需要的档位判断有没有残页（诀没有 x:j.* 残页，要 jt+js 两类页都有普通档）
  const lackPages = miss.filter(k => {
    // 诀：jt / js 任一页缺普通档就算缺
    if (ypIsJue(k)) return ypJuePageKeys(k).some(pk => !P[pk] || !(P[pk][0] > 0));
    // 普通词条：按需要的档位判断
    const p = P[k]; return !p || !(p[needOf(k)] > 0);
  });
  // 灵技现有条数
  const ling0 = base.sk.filter(x => !ypIsMi(x.k)).length;
  // 结果骨架（mi / room 用最终秘技数，界面提示才和实际一致）
  const out = { cap, room, ling0, mi: miFinal, start: has.length, need: T.length, miss: miss.length, lackPages, pageShort: [], needHi, needLo, pages: 0, pagesHi: 0, pagesLo: 0, p50: 0, p90: 0, p90Hi: 0, p90Lo: 0, per: [], ok: false, why: '' };
  // 秘技上限：炼妖会截断、批命写超上限只会顶掉旧的，永远凑不齐
  if (miFinal > miCap) {
    // 说明：原地改写的诀不新增秘技，只有真正新增的才计入
    out.why = `秘技将达到 ${miFinal} 条，超过上限 ${miCap} 条（底子 ${mi} + 新增 ${miFinal - mi}），先减掉 ${miFinal - miCap} 条秘技目标，或换一只不带非目标秘技的底子`;
    // 写缓存并返回
    ypBookRatCk = ck; ypBookRatVal = out;
    return out;
  }
  // 目标占格超过上限（诀原地改写不占格，不再重复扣）
  if (slotNeed > cap) {
    // 说明
    out.why = `目标要占 ${slotNeed} 格（灵技 ${lingMiss} + 秘技 ${miFinal}），超过上限 ${cap} 格，先减掉 ${slotNeed - cap} 条目标，或换一只天生词条更少的底子`;
    // 写缓存并返回
    ypBookRatCk = ck; ypBookRatVal = out;
    return out;
  }
  // 已经齐了
  if (!miss.length) {
    // 可行
    out.ok = true;
    // 写缓存并返回
    ypBookRatCk = ck; ypBookRatVal = out;
    return out;
  }
  // 有 key 没残页
  if (lackPages.length) {
    // 说明；鸣没有残页可写，要补一句来源是魂
    out.why = `缺 ${lackPages.length} 条没有残页：${lackPages.map(k => ypKn(k)).join('、')}${lackPages.some(k => ypIsMing(k)) ? '（鸣没有残页，只能靠带鸣的魂夺魂继承）' : ''}`;
    // 写缓存并返回
    ypBookRatCk = ck; ypBookRatVal = out;
    return out;
  }
  // 按页 key 汇总总需求与总库存：多条诀共用同一个诀页 / 术页时，只看「有没有」会漏掉总量不足
  const pageShort = ypPageShort(miss);
  // 记进结果
  out.pageShort = pageShort;
  // 总量不够就提前阻断，说明每类缺几张
  if (pageShort.length) {
    // 说明
    out.why = `残页总量不足：${ypPageShortText(pageShort)}，先补到至少每条都能写一次`;
    // 写缓存并返回
    ypBookRatCk = ck; ypBookRatVal = out;
    return out;
  }
  // 伪随机（独立于游戏 RNG）
  let seed = 20261113;
  // LCG
  const rnd = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
  // 加格率
  const pAt = n => (typeof yaoBookChance === 'function') ? yaoBookChance({ sk: new Array(n).fill({ k: '_', hi: 0 }) }) : (n >= 10 ? .1 : [1, 1, 1, 1, .7, .55, .4, .3, .2, .15][n] || .1);
  // 诀目标单独核算：改诀原地换内容必中、不占新格，不进加格率随机模拟；按最坏每条 2 张普通页（jt+js 各一）计入预算，实际只会更省
  const jueMissIdx = [];
  // 逐目标记下缺的诀下标
  T.forEach((k, i) => { if (ypIsJue(k) && !ypHit(base, k, YP.onlyHi)) jueMissIdx.push(i); });
  // 诀固定消耗（普通档）
  const juePages = jueMissIdx.length * 2;
  // 已有的非诀目标数（模拟填槽用，诀不占灵技槽）
  const hasLing = has.filter(k => !ypIsJue(k)).length;
  // 一轮模拟（只模拟非诀目标的加格 / 顶格）
  const one = () => {
    // 灵技槽：目标下标或 -1
    const slots = [];
    // 先填已有的非目标灵技
    for (let i = 0; i < ling0; i++) slots.push(-1);
    // 把已有的非诀目标放进槽
    for (let i = 0; i < Math.min(hasLing, slots.length); i++) slots[i] = i;
    // 残页总数
    let pages = 0;
    // 高级残页消耗
    let ph = 0;
    // 普通残页消耗
    let pl = 0;
    // 逐条消耗：每条目标自己吃掉的残页数（残页按词条一一对应，不能跨条均摊）
    const per = new Array(T.length).fill(0);
    // 安全阀
    for (let g = 0; g < 20000; g++) {
      // 缺的目标下标（诀走 yaoJuePage 单独路径，不在此加格模拟）
      const missing = [];
      // 逐个
      for (let i = 0; i < T.length; i++) if (!ypIsJue(T[i]) && slots.indexOf(i) < 0) missing.push(i);
      // 齐了
      if (!missing.length) break;
      // 挑一条
      const k = missing[Math.floor(rnd() * missing.length)];
      // 消耗
      pages++;
      // 这条自己吃掉一张
      per[k]++;
      // 按这条需要的档位计数
      if (needOf(T[k]) === 1) ph++; else pl++;
      // 条数（灵技）
      const n = slots.length;
      // 成功加格
      if (mi + n < cap && rnd() < pAt(n)) { slots.push(k); continue; }
      // 失败：顶掉一条随机灵技
      if (!n) continue;
      // 随机位置
      slots[Math.floor(rnd() * n)] = k;
    }
    // 叠加诀的固定消耗：每条缺的诀记 2 张
    for (const i of jueMissIdx) per[i] = 2;
    // 返回（含诀）
    return { pages: pages + juePages, ph, pl: pl + juePages, per };
  };
  // 取样
  const R = 1200;
  // 收集
  const arr = [];
  // 累加
  for (let i = 0; i < R; i++) arr.push(one());
  // 总页数排序
  const tot = arr.map(x => x.pages).sort((a, b) => a - b);
  // 高级页数排序
  const his = arr.map(x => x.ph).sort((a, b) => a - b);
  // 普通页数排序
  const los = arr.map(x => x.pl).sort((a, b) => a - b);
  // 取分位
  out.pages = Math.round(tot.reduce((a, b) => a + b, 0) / R);
  out.pagesHi = Math.round(his.reduce((a, b) => a + b, 0) / R);
  out.pagesLo = Math.round(los.reduce((a, b) => a + b, 0) / R);
  // 逐条平均消耗：每条目标自己要吃多少张（残页按词条一一对应）
  out.per = T.map((k, i) => arr.reduce((n, x) => n + (x.per[i] || 0), 0) / R);
  out.p50 = tot[Math.floor(R * .5)];
  out.p90 = tot[Math.floor(R * .9)];
  out.p90Hi = his[Math.floor(R * .9)];
  out.p90Lo = los[Math.floor(R * .9)];
  out.ok = true;
  // 写缓存
  ypBookRatCk = ck; ypBookRatVal = out;
  // 返回
  return out;
}
// 批命预算：期望 × 4，并保证普通 / 高级两类各自 p90 的 1.5 倍之和（混合目标两类都要吃），下限 20
function ypBookBudget(r) {
  // 没有预估
  if (!r) return 0;
  // 普通 p90：取不到按 0
  const lo = Number.isFinite(r.p90Lo) ? r.p90Lo : 0;
  // 高级 p90：取不到按 0
  const hi = Number.isFinite(r.p90Hi) ? r.p90Hi : 0;
  // 两类长尾相加：只取较紧的一类，混合目标时会低估另一类的消耗
  const tail = Math.ceil(lo * 1.5) + Math.ceil(hi * 1.5);
  // 预算
  return Math.max(20, r.pages * 4, tail);
}
// 批命直写每批写几张：写完让出事件循环，避免长循环卡住界面
const YP_BOOK_STEP = 3;
// 批写作业令牌：每次开写 / 停止都自增，已排队的下一批看到令牌变了就立刻退出
let ypBookTok = 0;
// 当前批写作业：预算 90% 暂停后，用户点「继续加预算 / 停止」时要用它恢复
let ypBookJob = null;

