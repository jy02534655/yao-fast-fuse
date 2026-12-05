/* ---------- 方案 ---------- */
// 定向合成缓存：键覆盖全部输入，命中就不再枚举 C(n,3)
let ypSynthCk = '', ypSynthVal = null;
// 缓存键：壶指纹 + 目标与逐条档位 + 资质门槛 + 种族 / 五行 + 成长硬门槛 + 选材口径
function ypSynthKey() {
  // 资质下限
  const apt = YP.aptMin.join('.');
  // 种族 / 五行：目标成品种族优先，必须写入缓存键
  const race = (YP.useSp ? 1 : 0) + ':' + (YP.sp || '') + ':' + YP.wx + ':' + (YP.spGoal || '');
  // 材料成长硬门槛 + 成品成长门槛
  const g = (YP.gHard ? 1 : 0) + ':' + (YP.growDone ? 1 : 0) + ':' + YP.gMin;
  // 拼起来：品阶也是合成结果的最终目标条件
  return `${ypPotSig()}|${ypTargetSig(YP.targets, YP.onlyHi, YP.loSet, YP.hiSet)}|${apt}|${race}|${g}|${YP.scoreMode}|${YP.kindMin}`;
}
// 写定向合成缓存并返回
function ypSynthSave(ck, val) {
  // 记下
  ypSynthCk = ck; ypSynthVal = val;
  // 返回
  return val;
}
// 定向合成方案：三只覆盖全部目标，手选最多 3 条
function ypSynthPlan() {
  // 状态签名
  const ck = ypSynthKey();
  // 命中缓存
  if (ck === ypSynthCk && ypSynthVal) return ypSynthVal;
  // 参与判定的目标
  const T = ypT();
  // 没目标
  if (!T.length) return ypSynthSave(ck, { ok: false, reason: '先勾目标词条', best: null });
  // 合成材料要求
  let cands = A.yao.pot.filter(s => !s.keep && !s.bind && !(typeof yaoIsSoul === 'function' && yaoIsSoul(s)));
  // 有五行 / 种族要求就只留符合的
  cands = cands.filter(s => ypRaceOk(s));
  // 不够三只
  if (cands.length < 3) return ypSynthSave(ck, { ok: false, reason: `可当合成材料的妖灵只有 ${cands.length} 只，需要 3 只`, best: null });
  // 覆盖数
  const cov = s => {
    // key 集合
    const set = new Set(s.sk.map(x => x.k));
    // 命中数
    let c = 0;
    // 统计
    for (const k of T) if (set.has(k)) c++;
    // 返回
    return c;
  };
  // 排序：覆盖多、资质/成长好、条数少优先（好的资质进候选池，别被覆盖数挤出去）
  // 成长口径：覆盖 → 加权数值 → 旧系数 → 条数少；旧口径保持原样
  cands.sort((a, b) => ypScoreNew()
    ? (cov(b) - cov(a) || ypValHead(b.apt, b.g, T) - ypValHead(a.apt, a.g, T) || ypValF(b.apt, b.g, T) - ypValF(a.apt, a.g, T) || a.sk.length - b.sk.length)
    : (cov(b) - cov(a) || ypValF(b.apt, b.g, T) - ypValF(a.apt, a.g, T) || a.sk.length - b.sk.length));
  // 候选池，控制组合数量
  const pool = cands.slice(0, 24);
  // 可行组合
  let best = null;
  // 最接近的组合（不可行时用来解释）
  let near = null;
  // 被资质/成长校验拦下的原因：apt 资质 / g 成长
  let gateWhy = '';
  // 枚举三元组
  for (let i = 0; i < pool.length; i++) {
    // 第二只
    for (let j = i + 1; j < pool.length; j++) {
      // 第三只
      for (let k = j + 1; k < pool.length; k++) {
        // 三只
        const trio = [pool[i], pool[j], pool[k]];
        // 共有词条（自动必带）
        const auto = new Set(trio[0].sk.map(x => x.k).filter(x => trio.every(m => m.sk.some(y => y.k === x))));
        // 并集
        const uni = new Set(trio.flatMap(m => m.sk.map(x => x.k)));
        // 还需要手选的
        const manual = T.filter(x => !auto.has(x));
        // 目标种族：优先用户要求的，否则取品阶最高的材料
        const spId = ypSpReq() || trio.slice().sort((a, b) => b.kind - a.kind)[0].sp;
        // 记录最接近的组合
        if (!near || auto.size > near.auto.length) near = { trio, auto: [...auto], manual, spId, near: true };
        // 有目标拿不到
        if (T.some(x => !uni.has(x))) continue;
        // 手选上限 3
        if (manual.length > 3) continue;
        // 合成后的期望资质：三只最大 ×1.00~1.05（这是唯一能拔资质的一步）
        const exApt = ypSynthApt(trio);
        // 合成后的期望成长：三只最大
        const exG = ypSynthG(trio);
        // 需要高级的目标在当前三只里有没有高级来源；没有时不能宣称最终达标
        const hiMiss = T.filter(k => ypHiReq(k) && !trio.some(m => (m.sk || []).some(x => x.k === k && x.hi)));
        // 品阶下限：记录当前三只的最高品阶是否覆盖要求
        const kindOk = YP.kindMin < 0 || Math.max(...trio.map(m => m.kind || 0)) >= YP.kindMin;
        // 高级来源与品阶的综合标记，只用于优先推荐和风险提示，不阻断补词条路线
        const metaOk = !hiMiss.length && kindOk;
        // 用户设的资质下限：这一组做不出达标成品就跳过
        if (!ypAptGate(null, exApt)) { if (gateWhy !== 'apt') gateWhy = 'apt'; continue; }
        // 成品品质：资质按所有已填维度；成长在“材料硬排除”或“成品达标”任一开启时作为合成可行线
        const quality = ypQualityMissing({ g: exG }, exApt);
        const growHard = (YP.gHard || YP.growDone) && YP.gMin > 0 && exG < YP.gMin - 1e-9;
        if (quality.some(x => x.type === 'apt') || growHard) {
          // 记录具体被哪类门槛拦截，供无可行组合时解释
          if (quality.some(x => x.type === 'apt')) { if (gateWhy !== 'apt') gateWhy = 'apt'; }
          else if (!gateWhy) gateWhy = 'g';
          continue;
        }
        // 期望数值：成长口径用封顶降权后的加权值，旧口径用原系数
        const val = ypScoreNew() ? ypValHead(exApt, exG, T) : ypValF(exApt, exG, T);
        // 数值偏移夹到 ±0.5，只在基础分相近时微调，不能翻转「自动必带 / 手选余量」的主导地位
        const vbias = Math.max(-0.5, Math.min(0.5, (val - 1) * 5));
        // 打分：能同时覆盖高级来源和品阶下限的组合优先，其次看自动必带与数值
        const sc = (metaOk ? 1000 : 0) + auto.size * 10 + (3 - manual.length) * 4 + vbias - trio.reduce((n, m) => n + m.sk.length, 0) * .01;
        // 更优：保留最终命中风险信息，供界面区分“词条必带”和“完整目标可收尾”
        if (!best || sc > best.sc) best = { trio, auto: [...auto], manual, spId, sc, near: false, exApt, exG, metaOk, hiMiss, kindOk };
      }
    }
  }
  // 可行
  if (best) return ypSynthSave(ck, { ok: true, reason: '', best });
  // 全壶并集，用来判断到底缺什么
  const uniAll = new Set(cands.flatMap(s => s.sk.map(x => x.k)));
  // 一条都没有的词条
  const lack = T.filter(k => !uniAll.has(k));
  // 原因
  let reason;
  // 完全没有来源
  if (lack.length) reason = `壶里没有能当材料的妖灵带「${lack.map(k => ypKn(k)).join('、')}」`;
  // 资质门槛把组合全拦了
  else if (gateWhy === 'apt') reason = `按当前「资质 ≥」要求没有可行的三只：合成资质 = 三只最大 ×1.00–1.05，所有已填下限的维度都会检查`;
  // 成长硬门槛把组合全拦了
  else if (gateWhy === 'g') reason = `按成长 ≥ ${YP.gMin}（直接排除）没有可行的三只：合成成长取三只最大`;
  // 手选放不下
  else reason = `目标 ${T.length} 条，手选最多 3 条，需要至少 ${T.length - 3} 条被三只同时带上；目前最多共有 ${near ? near.auto.length : 0} 条`;
  // 返回
  return ypSynthSave(ck, { ok: false, reason, best: near });
}
// 批命可用的目标
function ypBookPlan(base) {
  // 结果
  const out = [];
  // 没底子
  if (!base) return out;
  // 残页表
  const P = ypPages();
  // 残页成功率只与底子有关，循环外算一次
  const chance = typeof yaoBookChance === 'function' ? yaoBookChance(base) : 1;
  // 逐条目标（所有目标都参与判定）
  for (const k of ypT()) {
    // 已有
    const cur = base.sk.find(x => x.k === k);
    // 已经满足（逐条档位）
    if (cur && (!ypHiReq(k) || cur.hi)) continue;
    // 需要高级
    const needHi = ypHiReq(k) ? 1 : 0;
    // 页面
    const pg = P[k];
    // 有对应残页：诀看 jt+js 两类页（或壶里有妖灵带），其余看 pages[k] 所需档位
    const has = ypIsJue(k) ? ypJueHasSource(k) : !!(pg && (pg[needHi] || 0) > 0);
    // 记下来
    out.push({ k, has, needHi, cur: !!cur, chance });
  }
  // 未画押的条数（画押的那条不会被顶掉，其余都可能）
  const unlocked = ypUnlockedN(base);
  // 边界警告：只剩 1 条未画押时，失败必定顶掉它
  if (unlocked <= 1 && base.sk.length > 0) out.warn = '只剩 1 条未画押，批命失败必定顶掉它';
  // 还没画押时，提醒先锁住「补回来最难」的那条目标（该档残页最少的）
  if (out.length && !base.lock) {
    // 候选按难度排序，取第一条
    const top = ypLockCand(base)[0];
    // 残页为 0 的也要提示：那条一旦被顶掉就补不回来
    if (top) out.warn = (out.warn ? out.warn + '；' : '') + `建议先画押「${ypKn(top.k)}」再写：它需要的${top.need ? '朱批' : '普通'}残页只剩 ${top.n} 张，被顶掉后最难补回来`;
  }
  // 返回
  return out;
}
// 画押候选：底子身上、属于目标、当前已满足的词条，按「补回来有多难」排序
// 难度 = 该条所需档位（高级要朱批 / 普通要普通）的残页剩余张数，越少越难补；同数量时满足的优先、高级优先、再按 key 定序
function ypLockCand(base) {
  // 没底子
  if (!base) return [];
  // 残页表
  const P = ypPages();
  // 目标集合
  const T = new Set(ypT());
  // 结果
  const list = [];
  // 逐条看底子身上的词条
  for (const x of base.sk) {
    // 不是目标不锁
    if (!T.has(x.k)) continue;
    // 需要哪一档：1 高级 / 0 普通（秘技恒为普通）
    const need = ypHiReq(x.k) ? 1 : 0;
    // 诀用 jt+js 普通档合计；其余读 pages[k] 两档
    const isJue = ypIsJue(x.k);
    const lo = isJue ? ypKeyPageLo(x.k) : ((P[x.k] && (P[x.k][0] || 0)) || 0);
    const hi = isJue ? 0 : ((P[x.k] && (P[x.k][1] || 0)) || 0);
    // 记一条
    list.push({ k: x.k, need, lo, hi, n: need ? hi : lo, sat: ypHit(base, x.k, YP.onlyHi) });
  }
  // 已满足的优先（锁住的是有效进度），再比该档库存升序，再高级优先，最后按 key 稳定排序
  list.sort((a, b) => (b.sat - a.sat) || (a.n - b.n) || (b.need - a.need) || String(a.k).localeCompare(String(b.k)));
  // 返回
  return list;
}
// 画押建议：遵循用户手动指定（'' 自动 / 'none' 不锁 / 具体 key），否则取「最难补」的第一条
function ypLockPlan(base) {
  // 没底子
  if (!base) return null;
  // 资源（与 yaoLock 的消耗一致）
  const cost = (typeof YAO_BAL !== 'undefined' && YAO_BAL.jade && YAO_BAL.jade.lock) || 30;
  if (A.yao.jade < cost || A.yao.cinnabar < 1) return null;
  // 已经画押
  if (base.lock) return null;
  // 用户选择不画押
  if (YP.lockPick === 'none') return null;
  // 候选
  const cand = ypLockCand(base);
  // 没有
  if (!cand.length) return null;
  // 手动指定优先（指定的那条不在了就退回自动，避免锁到不存在的词条）
  if (YP.lockPick) {
    // 还在候选里
    const hit = cand.find(c => c.k === YP.lockPick);
    // 用指定的
    if (hit) return hit.k;
  }
  // 自动：最难补的那条
  return cand[0].k;
}
// 批命残页缺口：逐条判断需要普通还是高级，再按类型汇总
function ypBookGap(base, rat0) {
  // 没底子
  if (!base) return [];
  // 棘轮预估（优先复用整页已算好的）
  const rat = rat0 || ypBookRatchet(base);
  // 完全不可行
  if (!rat) return [];
  // 残页表
  const P = ypPages();
  // 还缺的目标
  const miss = ypT().filter(k => !ypHit(base, k, YP.onlyHi));
  // 每条需要的档位：0 普通 / 1 高级
  const needOf = k => ypHiReq(k) ? 1 : 0;
  // 缺高级的
  const hiKeys = miss.filter(k => needOf(k) === 1);
  // 缺普通的
  const loKeys = miss.filter(k => needOf(k) === 0);
  // 结果
  const out = [];
  // 不可行：残页完全没有 / 总量不足时给补页指引，格数 / 已齐等其它原因不归这里
  if (!rat.ok) {
    // 总量不足：每条都有页，但共用页 key 的库存不够，说明每类缺几张
    if (rat.pageShort && rat.pageShort.length) return [`残页总量不足：${ypPageShortText(rat.pageShort)}，补到至少每条都能写一次再开始`];
    // 不是缺残页
    if (!rat.lackPages || !rat.lackPages.length) return [];
    // 按档位分组列出
    const hiLack = hiKeys.filter(k => !(((P[k] || [])[1]) > 0));
    const loLack = loKeys.filter(k => !(((P[k] || [])[0]) > 0));
    // 高级
    if (hiLack.length) out.push(`高级残页不足：${hiLack.map(k => ypKn(k)).join('、')} 没有高级残页（需高级）`);
    // 普通
    if (loLack.length) out.push(`普通残页不足：${loLack.map(k => ypKn(k)).join('、')} 没有普通残页（需普通）`);
    // 返回
    return out;
  }
  // 不需要补
  if (!(rat.pages > 0)) return [];
  // 逐条算缺口：残页按词条一一对应，每条只用它自己的库存，不能跨条均摊
  const Ti = ypT();
  // 这条自己平均需要多少张（模拟时按目标下标累计）
  const needOfKey = k => { const i = Ti.indexOf(k); return i >= 0 && rat.per ? rat.per[i] : 0; };
  // 同类型缺口 = 各条缺口之和
  const deficit = keys => keys.reduce((n, k) => {
    // 这条需要的张数
    const need = Math.ceil(needOfKey(k));
    // 这条现有的对应档位
    const have = ((P[k] || [])[needOf(k)]) || 0;
    // 累加这条自己的缺口
    return n + Math.max(0, need - have);
  }, 0);
  // 高级缺口
  const dHi = deficit(hiKeys);
  // 普通缺口
  const dLo = deficit(loKeys);
  // 高级不足：去合成
  if (dHi > 0) out.push(`高级残页不足：还差约 ${dHi} 张（需高级：${hiKeys.map(k => ypKn(k)).join('、')}）`);
  // 普通不足：去刷 / 超度，不能合成
  if (dLo > 0) out.push(`普通残页不足：还差约 ${dLo} 张（需普通：${loKeys.map(k => ypKn(k)).join('、')}）`);
  // 返回
  return out;
}
// 缺口清单
function ypGaps(base, mate, p, rat0) {
  // 结果
  const out = [];
  // 批命残页缺口（普通 / 高级分开），复用同一帧已算好的棘轮
  const pgGap = ypBookGap(base, rat0);
  // 单次费用
  const cost = ypFuseCostSafe();
  // 没底子
  if (!base) {
    // 提示
    out.push('当前筛选下没有可用主灵底子：检查手动材料种族 / 五行、目标容量与杂词条；收藏本身可以当主灵');
    // 返回
    return out;
  }
  // 概率为 0：说明缺什么
  if (!(p > 0)) {
    // 池：底子 + 全部材料
    const pool = ypPool(base, mate);
    // 逐条目标（所有目标都参与判定）
    for (const k of ypT()) {
      // 池里没有
      if (!pool.has(k)) {
        // 池里没有：说清全壶到底有没有、为什么用不了
        out.push(`「${ypKn(k)}」${ypLackNote(k)}`);
        // 下一条
        continue;
      }
      // 这条要高级但壶里只有普通（逐条判断）
      if (ypHiReq(k) && !pool.get(k)) out.push(`「${ypKn(k)}」只有普通版，需要朱批残页升成高级`);
    }
    // 种族要求
    if (ypSpReq() && !A.yao.pot.some(s => s.sp === ypSpReq() && s.id !== base.id && ypMatOk(s, base))) out.push(`没有别的「${ypSpReq()}」可以当材料`);
    // 没有材料
    if (!ypMats(base).length) out.push('没有可用材料（收藏 / 誓约 / 魂 / 画押 都不参与）');
    // 批命缺页也要说出来（普通 / 高级动作不同）
    out.push(...pgGap);
    // 返回
    return out;
  }
  // 期望次数
  const need = 1 / p;
  // 材料数
  const mats = ypMats(base).length;
  // 材料不够
  if (mats < need) out.push(`材料约缺 ${Math.ceil(need - mats)} 只（期望 ${need.toFixed(1)} 次）`);
  // 魂玉缺口
  if (A.yao.jade < need * cost.jade) out.push(`魂玉约缺 ${ypNum(Math.ceil(need * cost.jade - A.yao.jade))}`);
  // 金币缺口
  if (cost.gold > 0 && S.gold < need * cost.gold) out.push(`金币约缺 ${ypNum(Math.ceil(need * cost.gold - S.gold))}`);
  // 批命缺页
  out.push(...pgGap);
  // 返回
  return out;
}
// 最终目标：能不能入器
function ypGoal(spirit, host) {
  // 词条是否齐
  const miss = [...ypT()].filter(k => !spirit || !ypHit(spirit, k, YP.onlyHi));
  // 种族
  const spOk = !ypSpReq() || (spirit && spirit.sp === ypSpReq());
  // 品阶
  const kindOk = YP.kindMin < 0 || (spirit && spirit.kind >= YP.kindMin);
  // 成品品质：资质按所有已填维度检查，成长按“成品达标才收尾”开关检查
  const qualityMissing = spirit ? ypQualityMissing(spirit) : [];
  const aptOk = !!spirit && qualityMissing.every(x => x.type !== 'apt');
  const growOk = !!spirit && qualityMissing.every(x => x.type !== 'g');
  // 宿主
  const hosts = ypHosts();
  // 魂玉
  const jadeOk = A.yao.jade >= (typeof YAO_BAL !== 'undefined' && YAO_BAL.jade ? YAO_BAL.jade.imbue : 10);
  // 誓约
  const bindOk = typeof yaoBoundElse === 'function' && spirit ? !yaoBoundElse(spirit) : true;
  // 汇总
  return { miss, spOk, kindOk, aptOk, growOk, qualityMissing, hosts, jadeOk, bindOk, ok: !!(spirit && !miss.length && spOk && kindOk && aptOk && growOk && hosts.length && jadeOk && bindOk) };
}
// 装备词条预览（按宿主 ilvl 算）
function ypPreview(s, host) {
  // 没东西
  if (!s || !host || typeof yaoLine !== 'function') return [];
  // 逐条算
  const out = [];
  // 遍历词条
  for (const x of s.sk) {
    // 只算普通灵技
    if (ypIsMi(x.k)) continue;
    // 算值
    let v = 0;
    // 出错就当 0
    try { v = yaoLine(x, s, host.ilvl || 1).v; } catch (e) { v = 0; }
    // 记下来
    out.push({ k: x.k, hi: x.hi, v });
  }
  // 按值排
  out.sort((a, b) => b.v - a.v);
  // 返回
  return out;
}
// 方案签名，用于判断蒙特卡洛结果是否过期
function ypSig() {
  // 目标 + 开关 + 底子
  return [...YP.targets].sort().join(',') + '|' + YP.onlyHi + '|' + [...YP.loSet].sort().join(',') + '|' + [...YP.hiSet].sort().join(',') + '|' + ypSpReq() + '|' + YP.wx + '|' + YP.kindMin + '|' + YP.aptMin.join(',') + '|' + (YP.baseId || '') + '|' + YP.gMin + '|' + YP.gHard + '|' + YP.growDone + '|' + [...YP.plans].sort().join(',');
}

