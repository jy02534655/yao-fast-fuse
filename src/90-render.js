/* ---------- 渲染 ---------- */
// 注入样式
function ypStyle() {
  // 已经有
  if (document.getElementById('yfp-style')) return;
  // 建 style
  const st = document.createElement('style');
  // id
  st.id = 'yfp-style';
  // 规则
  st.textContent = typeof YP_UI_CSS === 'string' ? YP_UI_CSS : '';
  // 挂到 head
  document.head.appendChild(st);
}
// 方案中文名
const YPM = { sp: '兑换', book: '批命', lock: '画押', synth: '合成', fuse: '炼妖' };
// 方案数据：概率、期望、各方案可行性
function ypPlanData() {
  // 底子
  const base = ypBase();
  // 最优材料：展示口径不做「补缺口」硬门槛，避免没有能一步补齐的材料时读数全空
  const pick = base ? ypBestMate(ypBestCfg(base, true)) : null;
  // 单次概率
  const p = pick ? pick.p : 0;
  // 单次费用
  const cost = ypFuseCostSafe();
  // 期望次数
  const need = p > 0 ? 1 / p : 0;
  // 可用材料数
  const mats = base ? ypMats(base).length : 0;
  // 合成
  const syn = ypSynthPlan();
  // 批命
  const book = base ? ypBookPlan(base) : [];
  // 画押
  const lock = base ? ypLockPlan(base) : null;
  // 种族要求
  const spId = ypSpReq();
  // 该族妖魄
  const soul = spId && A.yao.soul ? (A.yao.soul[spId] || 0) : 0;
  // 兑换需要多少
  const essence = (typeof YAO_BAL !== 'undefined' && YAO_BAL.essence && YAO_BAL.essence.need) || 10;
  // 合成费用
  const scost = typeof yaoSynthCost === 'function' ? yaoSynthCost() : { jade: 20, gold: 0 };
  // 全壶覆盖
  const cov = ypCoverage();
  // 单次保留上限
  const lim = ypFuseLimit(base);
  // 批命直写的真实期望（条数棘轮）
  const ratchet = ypBookRatchet(base);
  // 返回
  return { base, pick, p, cost, need, mats, syn, book, lock, spId, soul, essence, scost, cov, lim, ratchet };
}
// 当前勾选组合能不能达成目标
function ypCombo(d) {
  // 勾选判断
  const on = id => YP.plans.has(id);
  // 参与判定的目标
  const T = ypT();
  // 一条目标都没有
  if (!T.length) {
    // 没勾
    return { ok: false, why: '还没勾选目标词条' };
  }
  // 单次保留上限
  const lim = d.lim || ypFuseLimit(d.base);
  // 魂当底子：只能批命/拓印，炼妖和合成都不吃它
  if (d.base && ypIsSoul(d.base)) {
    // 还缺几条
    const need = T.filter(k => !ypHit(d.base, k, YP.onlyHi));
    // 已齐
    if (!need.length) return { ok: true, how: '魂底子已经带齐目标：先画押关键条，再入器' };
    // 残页够不够
    const pgOk = need.every(k => { const p = (A.yao.pages || {})[k]; return !!(p && (p[0] + p[1] > 0)); });
    // 不可行说明
    return { ok: false, why: `魂不能当主灵炼妖（yao.js:280 直接拒绝），炼妖/合成对这只无效；还缺 ${need.length} 条，${pgOk ? '只能用批命逐条补，失败会顶掉未画押词条' : '其中一部分没有残页，补不齐，换底子或减目标'}` };
  }
  // 合成确定性
  if (on('synth') && d.syn.ok && d.syn.best && d.syn.best.metaOk) return { ok: true, how: '定向合成可覆盖全部目标词条，并提供所需高级来源与品阶（100%）' };
  // 批命直写：条数只增不减（失败只顶掉一条，条数不变），所以按「期望残页」判，不按连乘概率判
  const rat = d.ratchet;
  if (on('book') && rat && rat.ok && ypPageStock() >= rat.pages) {
    return { ok: true, how: `批命直写：条数只增不减，期望 ${rat.pages} 张残页（中位 ${rat.p50} / 90% 分位 ${rat.p90}；普通 p90 ${rat.p90Lo} / 高级 p90 ${rat.p90Hi}），0 魂玉` };
  }
  // 残页不够 / 缺残页：只在「只勾了批命」时直接下结论，否则继续看别的方案
  if (on('book') && rat && rat.ok && YP.plans.size === 1) {
    return { ok: false, why: `批命直写可行，但残页不够：期望 ${rat.pages} 张，现有 ${ypPageStock()} 张，还差 ${rat.pages - ypPageStock()} 张` };
  }
  // 批命不可行的具体原因（缺残页 / 超格）
  if (on('book') && rat && !rat.ok && rat.why && YP.plans.size === 1) {
    return { ok: false, why: rat.why };
  }
  // 兼容旧的连乘口径（只用于展示）
  const able = d.book.filter(x => x.has);
  const miss = d.base ? T.filter(k => !ypHit(d.base, k, YP.onlyHi)) : T;
  // 残页够不够补满
  const bookCover = on('book') && miss.length > 0 && able.length >= miss.length;
  // 连续批命的累计成功率
  const chain = bookCover ? ypBookChain(d.base, miss.length) : 0;
  // 成功率太低就不算「可行」，只在原因里说明
  if (bookCover && chain >= .01) return { ok: true, how: `批命 ${miss.length} 次可补齐（累计成功率约 ${ypPct(chain)}，每次失败会顶掉一条，建议先画押）` };
  // 炼妖：单步就能凑齐
  if (on('fuse') && d.p > 0) return { ok: true, how: `炼妖单次 ${ypPct(d.p)}，期望 ${d.need.toFixed(1)} 次` };
  // 炼妖：单步凑不齐，还要看条数放不放得下
  if (on('fuse') && d.cov && !d.cov.lack.length) {
    // 条数超过单次能稳定保留的上限
    if (T.length > lim.nEff) {
      // 返回不可行，写清数字
      return { ok: false, why: `目标 ${T.length} 条放不下：单次最多稳定保留 ${lim.nEff} 条（底子 ${lim.bN} + 最肥材料 ${lim.mMax}），多轮炼妖的主灵会稳定在 4 条左右` };
    }
    // 这一步先补几条
    const g = d.base ? ypProgressMate(ypProgCfg(d.base)) : null;
    // 还差几条
    const left = d.base ? T.filter(k => !ypHit(d.base, k, YP.onlyHi)).length : T.length;
    // 返回
    return { ok: true, multi: true, how: `分步炼妖：单步只补 ${g ? g.gain : 1} 条，还差 ${left} 条；需要在 ${lim.nEff} 条以内才攒得起来` };
  }
  // 不行：给一句最短的原因
  let why;
  // 两种产出方案都没勾
  if (!on('fuse') && !on('synth')) why = '没勾「炼妖」或「合成」，没有能产出妖灵的方案';
  // 全壶没有来源：只把「残页 / 夺魂都补不了」的算死路；能用残页写、鸣能用魂补的不算
  else if (d.cov && d.cov.lack.length) {
    // 真死路
    const dead = d.cov.lack.filter(k => !ypLackAlt(k, d.base));
    // 都能补：按一键毕业执行
    if (!dead.length) return { ok: true, how: '炼妖材料凑不齐，但缺的条目能用残页写、鸣能用魂夺魂补；按一键毕业执行' };
    // 只列真死路
    why = dead.slice(0, 3).map(k => `「${ypKn(k)}」${ypLackNote(k)}`).join('；') + (bookCover ? `；残页可补，但 ${miss.length} 连批命累计只有 ${ypPct(chain)}` : '');
  }
  // 没材料
  else if (!d.mats) why = '没有可用材料（收藏 / 誓约 / 魂 / 画押 都不参与）';
  // 批命能补但成功率太低
  else if (bookCover) why = `批命虽能补齐 ${miss.length} 条，但连续成功 ${miss.length} 次的累计概率只有 ${ypPct(chain)}`;
  // 目标过多
  else if (T.length > lim.nEff) why = `目标 ${T.length} 条超过单次上限 ${lim.nEff} 条`;
  // 其他
  else why = '勾选的方案在当前库存下达不成目标';
  // 返回
  return { ok: false, why };
}
// 批命某条能把单次概率从多少提到多少
function ypBookGain(base) {
  // 结果
  const out = [];
  // 没底子
  if (!base) return out;
  // 残页
  const P = ypPages();
  // 当前概率
  const before = (ypBestMate(ypBestCfg(base)) || { p: 0 }).p;
  // 缺的目标
  for (const k of ypT()) {
    // 已有就不算
    if (ypHit(base, k, YP.onlyHi)) continue;
    // 残页
    const pg = P[k];
    // 要高级还是普通（逐条判断）
    const needHi = ypHiReq(k) ? 1 : 0;
    // 没有可用残页
    if (!pg || !((pg[needHi] || 0) > 0)) continue;
    // 克隆底子并补上这条
    const clone = { id: base.id, sp: base.sp, kind: base.kind, apt: base.apt, g: base.g, lock: base.lock, sk: base.sk.concat([{ k, hi: needHi }]) };
    // 批命后的概率
    const after = (ypBestMate(ypBestCfg(clone)) || { p: 0 }).p;
    // 记下来
    out.push({ k, before, after, needHi });
  }
  // 返回
  return out;
}
// 不可行的逐条原因 + 可执行建议（带量化）
function ypReasons(d) {
  // 数据
  const D = d || ypPlanData();
  // 主灵
  const base = D.base;
  // 覆盖
  const cov = D.cov;
  // 结果
  const out = [];
  // 没勾目标
  if (!YP.targets.size) out.push({ t: '还没勾选任何目标词条', s: '在「0 目标 · 提质」页点词条芯片，或粘贴装备文本导入' });
  // 没底子
  if (!base) out.push({ t: '当前筛选下没有可用主灵底子', s: '收藏可以当主灵；请检查手动材料种族 / 五行、目标容量和杂词条。目标成品种族不会排除毕业底子，可点「显示问题底子」查看原因' });
  // 没材料
  if (base && !D.mats) out.push({ t: '没有可用材料', s: '收藏 / 誓约 / 魂 / 画押 的妖灵都不参与炼妖；解掉其中一只的限制，或取消种族过滤' });
  // 逐条目标
  for (const k of ypT()) {
    // 全壶记录
    const o = cov.all.get(k);
    // 主灵已有（逐条档位）
    const onBase = !!base && base.sk.some(x => x.k === k && (!ypHiReq(k) || x.hi));
    // 全壶真的没有（cov.all 现在扫全壶，不再只看材料池）
    if (!o) {
      // 诀：残页看 jt+js 两类页的普通档；其余按 pages[k] 分档
      const isJue = ypIsJue(k);
      let lo, hi, tier;
      if (isJue) {
        // 拆成诀页 / 术页
        const ks = ypJuePageKeys(k);
        // 各页普通档张数
        const n0 = ypPageN(ks[0], 0), n1 = ypPageN(ks[1], 0);
        // 合计
        lo = n0 + n1; hi = 0;
        // 两类都有才算够凑这条诀
        tier = (n0 > 0 && n1 > 0) ? `诀页 + 术页共 ${lo} 张，够批命写；` : `诀页 ${n0} 张、术页 ${n1} 张——凑这条诀需要两类页都有货，缺的去刷对应诀页 / 术页；`;
      } else {
        // 这条的残页：按普通 / 高级分档
        const pg = (A.yao && A.yao.pages && A.yao.pages[k]) || null;
        // 普通（生死簿）张数
        lo = pg ? (pg[0] || 0) : 0;
        // 高级（朱批）张数
        hi = pg ? (pg[1] || 0) : 0;
        // 按目标档位写清楚够不够：要高级就不能拿普通的充数
        tier = ypHiReq(k)
          ? (hi > 0 ? `高级残页 ${hi} 张，够批命写；` : `高级残页 0 张、普通 ${lo} 张——普通残页不能升成高级，朱批只能靠精英 / 秘境 / 幽冥掉落，或把这条降为普通；`)
          : (lo > 0 ? `普通残页 ${lo} 张，够批命写；` : `普通残页 0 张、高级 ${hi} 张——高级残页不能当普通用，需刷生死簿残页，或把这条改成高级；`);
      }
      out.push({ t: `「${ypKn(k)}」壶里没有妖灵带这条`, s: `全壶 ${A.yao.pot.length} 只里确实 0 只带这条；${tier}也可以去收带「${ypKn(k)}」的妖灵，或换掉这条目标`, k: ypReasonDownOk(k) ? k : '' });
      // 下一条
      continue;
    }
    // 主灵已经有，来源判断跳过
    if (onBase) continue;
    // 条件过滤后拿不到：逐只查全壶持有者，说清到底为什么用不了
    if (!cov.union.has(k)) {
      // 全壶持有者（不看材料池）
      const hs = ypHoldersOf(k);
      // 能当材料的只数 / 其中带高级的只数
      const okN = hs.filter(x => !x.why).length;
      const hiN = hs.filter(x => x.hi).length;
      // 全是魂
      const soulOnly = hs.length > 0 && hs.every(x => x.why === 'soul');
      // 原因集合
      const rs = new Set(hs.map(x => x.why).filter(Boolean));
      // 建议
      const tip = [];
      // 只在魂身上：普通词条不会随夺魂转移，鸣才有 25%
      if (soulOnly) tip.push(ypIsMing(k) ? '鸣只能靠夺魂：把带这条的魂当副灵（每次 25% 继承），或走「一键毕业」的夺魂阶段' : '魂身上的普通词条不会随夺魂转移，只能靠残页批命');
      // 有可用的但档位不够
      else if (okN > 0) tip.push(`可用 ${okN} 只都只有普通档，把这条降为普通或先用朱批升高级`);
      // 其余按原因给动作
      else {
        // 收藏
        if (rs.has('keep')) tip.push('取消收藏后才能当材料（会被消耗）');
        // 誓约
        if (rs.has('bind')) tip.push('誓约妖灵游戏里不允许炼妖');
        // 画押
        if (rs.has('lock')) tip.push('取消画押后才能当材料');
        // 种族 / 五行
        if (rs.has('race')) tip.push('取消种族 / 五行过滤');
        // 门槛
        if (rs.has('kind') || rs.has('apt') || rs.has('grow')) tip.push('放宽品阶 / 资质 / 成长门槛');
      }
      // 标题按「有没有」区分
      out.push({
        t: hs.length ? `「${ypKn(k)}」壶里有 ${hs.length} 只，但都不能当材料` : `「${ypKn(k)}」壶里没有妖灵带这条`,
        s: hs.length ? `${ypWhyBrief(hs)}${hiN ? `（其中高级 ${hiN} 只）` : ''}；${tip.join('；')}` : '全壶 0 只带这条',
        k: ypReasonDownOk(k) ? k : ''
      });
    }
  }
  // 合成不可行
  if (!D.syn.ok) out.push({ t: `定向合成不可行：${D.syn.reason}`, s: '先合成一次减少缺口，或把目标压到 3 条以内' });
  // 妖魄不够
  if (D.spId && D.soul < D.essence) out.push({ t: `妖魄不够兑换：${D.soul}/${D.essence}`, s: `还差 ${D.essence - D.soul} 妖魄；继续分解同族妖灵，或取消种族限制` });
  // 目标条数超过单次可保留上限
  const lim = D.lim || ypFuseLimit(base);
  if (base && ypT().length > lim.nEff) out.push({ t: `目标 ${ypT().length} 条，超过单次能稳定保留的 ${lim.nEff} 条`, s: `底子 ${lim.bN} 条 + 最肥材料 ${lim.mMax} 条 → 池约 ${lim.uMax} 条；权重 10% 以上的档最多保留 ${lim.nEff} 条，多轮炼妖的主灵会稳定在 4 条左右，攒不到 ${ypT().length} 条` });
  // 单只材料覆盖不足（参考信息）
  if (base && lim.cover < ypT().length) out.push({ t: `最后一步需要主灵 + 材料一次覆盖 ${ypT().length} 条，目前单只材料最多提供 ${lim.cover} 条`, s: `所以要先把其中 ${ypT().length - lim.cover} 条攒到主灵身上；可主灵每次只保留约 ${lim.nEff} 条，这就是卡点` });
  // 批命单条提升
  const gains = ypBookGain(base).filter(g => g.after > 0);
  for (const g of gains) out.push({ t: `批命「${ypKn(g.k)}」后单次概率 ${ypPct(g.before)} → ${ypPct(g.after)}`, s: `消耗 1 张残页；在「1 方案 → 批命」点一下就能升${g.needHi ? '高级' : '格'}，再回来跑` });
  // 缺的词条没有残页
  const missNow = base ? ypT().filter(k => !ypHit(base, k, YP.onlyHi)) : [];
  // 有残页的
  const withPage = D.book.filter(x => x.has);
  // 缺词条且一张残页都没有
  if (missNow.length && !withPage.length) out.push({ t: `缺的 ${missNow.length} 条词条都没有对应残页`, s: '去刷朱批残页，或改为炼妖/合成产出' });
  // 残页够但单条批命救不回来
  if (!gains.length && missNow.length > 1 && withPage.length >= missNow.length) out.push({ t: `批命可逐条补 ${missNow.length} 条，但要连续成功 ${missNow.length} 次`, s: `累计成功率约 ${ypPct(ypBookChain(base, missNow.length))}；从 ${base ? base.sk.length : 0} 条加到 ${(base ? base.sk.length : 0) + missNow.length} 条，每次失败都会顶掉一条已有词条，建议先画押保住一条` });
  // 目标压小后的真实概率
  const trims = ypTrimSuggest(base).slice(0, 2);
  for (const g of trims) out.push({ t: `把目标压到 ${g.n} 条后单次约 ${ypPct(g.p)}`, s: `建议保留：${g.keys.map(k => ypKn(k)).join('、')}；期望约 ${(1 / g.p).toFixed(1)} 次` });
  // 合成可行时给出具体三只
  if (D.syn.ok) out.push({ t: D.syn.best.metaOk ? '定向合成可覆盖完整目标' : '定向合成可必定带上目标词条', s: `用 ${D.syn.best.trio.map(s => yaoName(s)).join(' / ')} 三只，自动必带 ${D.syn.best.auto.length} 条 + 手选 ${D.syn.best.manual.length} 条${D.syn.best.metaOk ? '' : '；高级来源或品阶仍有缺口，合成后必须重新核对完整目标'}` });
  // 魂玉不够单次
  if (D.cost && A.yao.jade < D.cost.jade) out.push({ t: `魂玉不够一次炼妖：${A.yao.jade}/${D.cost.jade}`, s: `先攒到至少 ${D.cost.jade} 魂玉` });
  // 没有任何具体原因
  if (!out.length) out.push({ t: '勾选的方案组合在当前库存下达不成目标', s: '勾上「炼妖」兜底，或点「按推荐勾选」' });
  // 返回
  return out;
}
// 这条目标就地降为普通是否能解决：要高级，且普通残页能写 / 壶里有可用普通版
function ypReasonDownOk(k) {
  // 不需要高级就没有降档一说
  if (!k || !ypHiReq(k)) return false;
  // 普通残页够批命写进去
  if (ypPageN(k, 0) > 0) return true;
  // 壶里有能当主灵或材料的普通版
  const b = ypBase();
  // 可用池
  const list = b ? [b, ...ypMats(b)] : [];
  // 找普通版
  return list.some(s => s && s.sk.some(x => x.k === k && !x.hi));
}
// 降档后的底栏文案：按重算结果区分「已可行」与「仍不可行」
function ypDownNote(k, d) {
  // 组合是否已经可行（ypPlanData 不返回 combo，必须现算）
  const c = ypCombo(d);
  // 重算后的原因
  const nr = ypReasons(d);
  // 仍不可行：直接给下一条与做法
  if (!c.ok && nr.length) return { note: `已把「${ypKn(k)}」降为普通；仍不可行：${nr[0].t}；下一步：${nr[0].s}`, kind: 'warn' };
  // 已可行
  return { note: `已把「${ypKn(k)}」降为普通，方案已重算`, kind: 'good' };
}
// 把单条目标降为普通：语义等同目标页的手动切换，一次只降这一条
function ypDownOne(k) {
  // 降了也没用的不给降，避免白点
  if (!ypReasonDownOk(k)) return false;
  // 只动这一条
  YP.loSet.add(k); YP.hiSet.delete(k);
  // 目标档位变了，方案要重算
  ypTargetChanged();
  // 手动操作：清掉自检自动降档记录，不冒充自检
  YP.selfCheck = { downgrades: [], live: false };
  // 落盘，重开后仍生效
  ypExecSave();
  // 成功
  return true;
}
// 时间戳：20261112_2130
function ypStamp() {
  // 现在
  const d = new Date();
  // 补零
  const p = n => String(n).padStart(2, '0');
  // 返回
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}_${p(d.getHours())}${p(d.getMinutes())}`;
}
// 诊断数据：配置 + 概率中间量 + 各方案可行性 + 最近产出 + 根因
function ypDiag() {
  // 数据
  const d = ypPlanData();
  // 底子
  const base = d.base;
  // 最优材料
  const mate = d.pick ? d.pick.mate : null;
  // 单次概率中间量
  const ft = ypFuseTrace(base, mate);
  // 蒙特卡洛诊断（精确模式下为 null）
  const mcDiag = mate ? ypMCDiag(base, mate) : null;
  // 词条统计
  const stat = ypAffixStat();
  // 残页
  const pages = (A.yao && A.yao.pages) || {};
  // 宿主
  const hosts = ypHosts();
  // 选定宿主
  const host = (YP.hostId && hosts.find(x => x.id === YP.hostId)) || hosts[0] || null;
  // 种族计数
  const bySp = {};
  // 扫可用材料
  for (const s of d.cov.mats) bySp[s.sp] = (bySp[s.sp] || 0) + 1;
  // 组合结论
  const combo = ypCombo(d);
  // 推进材料排行（验证 gain 到底能不能 >1）
  const progTop = base ? ypProgressTop(base, 3) : [];
  // 一次性取最优推进材料，避免重复扫描
  const prog = base ? ypProgressMate(ypProgCfg(base)) : null;
  // 压目标后的真实概率（带期望次数）
  const trims = (base ? ypTrimSuggest(base) : []).map(x => ({ n: x.n, keys: x.keys, p: x.p, mate: x.mate, expect: Math.round(1 / x.p) }));
  // 批命缺几条
  const missN = base ? ypT().filter(k => !ypHit(base, k, YP.onlyHi)).length : 0;
  // 批命累计成功率
  const chain = base && missN > 1 ? ypBookChain(base, missN) : 0;
  // 返回
  return {
    tool: 'yao_plan_fuse',
    uiVersion: YP_VER,
    modVersion: YP_VER,
    generatedAt: new Date().toISOString(),
    game: {
      version: (typeof GAME_VER !== 'undefined' && GAME_VER) || (typeof VERSION !== 'undefined' && VERSION) || 'unknown',
      jade: A.yao.jade,
      gold: S.gold,
      cinnabar: A.yao.cinnabar || 0,
      soul: A.yao.soul || {},
      pot: A.yao.pot.length,
      cap: typeof yaoCap === 'function' ? yaoCap() : 0,
      pages: Object.keys(pages).reduce((n, k) => n + (pages[k][0] || 0) + (pages[k][1] || 0), 0),
      // 蚀刻 / 腐化接口只读探测：用于确认游戏是否支持装备词条锁定，不执行洗练或修改
      etch: (() => {
        // 收集全局可访问的函数名；只记录名称和参数个数，不导出存档
        const names = [];
        // 遍历有限全局对象，避免访问敏感值或触发 getter 副作用
        try {
          for (const k of Object.keys(globalThis)) {
            // 只看名称可能与深渊蚀刻 / 腐化 / 词条保留有关的函数
            if (!/abyss|etch|corrupt|decay|caff|affix|forge|preserve/i.test(k)) continue;
            // 读取属性描述符而不是直接取值，避免触发全局 getter 的副作用
            const desc = Object.getOwnPropertyDescriptor(globalThis, k);
            // 只记录值为函数的全局项，不读取其他对象
            if (desc && typeof desc.value === 'function') names.push(`${k}/${desc.value.length}`);
          }
        } catch (e) {}
        // 收集背包和已装备物品中的深渊数据，避免只看白装宿主而漏掉正在洗练的装备
        const items = [];
        // 物品来源列表：背包逐件记录位置，装备栏按槽位记录
        const sources = [];
        // 背包是数组时加入全部物品
        if (typeof S !== 'undefined' && S && Array.isArray(S.inv)) S.inv.forEach((it, i) => sources.push({ where: `inv[${i}]`, item: it }));
        // 装备栏是对象时按槽位加入
        if (typeof S !== 'undefined' && S && S.equip) Object.keys(S.equip).forEach(slot => sources.push({ where: `equip.${slot}`, item: S.equip[slot] }));
        // 最多采样 30 件带深渊数据的物品，避免诊断过大
        for (const src of sources) {
          // 已达到采样上限就停止
          if (items.length >= 30) break;
          // 当前物品
          const it = src.item;
          // 空槽位跳过
          if (!it || typeof it !== 'object') continue;
          // 优先调用游戏 abyssOf，读不到时退回常见字段
          let ab = null;
          try { ab = typeof abyssOf === 'function' ? abyssOf(it) : (it.abyss || null); } catch (e) { ab = null; }
          // 没有深渊数据的物品不记录
          if (!ab || typeof ab !== 'object') continue;
          // 深渊对象的键名可直接显示是否存在 locked / fixed / keep 等字段
          let abText = '';
          try { abText = JSON.stringify(ab).slice(0, 3000); } catch (e) { abText = '[unserializable]'; }
          // 单独保存 caffx 的类型和有限值，判断它是冷却时间、消耗数量还是保留列表
          let caffx = null;
          // 只有物品存在该字段时才记录
          if (Object.prototype.hasOwnProperty.call(it, 'caffx')) {
            try { caffx = { type: typeof it.caffx, value: JSON.stringify(it.caffx).slice(0, 1500) }; } catch (e) { caffx = { type: typeof it.caffx, value: '[unserializable]' }; }
          }
          // 记录物品 id、相关键名、caffx 和深渊对象的有限 JSON，不导出整件装备
          items.push({
            where: src.where,
            id: it.id || it.uid || '',
            itemKeys: Object.keys(it).filter(k => /abyss|etch|corrupt|caff|affix|lock|fix|keep|preserve/i.test(k)).slice(0, 30),
            caffx,
            abyssKeys: Object.keys(ab).slice(0, 40),
            abyss: abText,
          });
        }
        // 如果蚀刻面板本身已有锁定 / 保留按钮，记录其可见文字，便于直接适配原生交互
        const lockControls = [];
        try {
          if (typeof document !== 'undefined' && document.querySelectorAll) {
            document.querySelectorAll('button, input[type="checkbox"], [role="button"]').forEach(el => {
              // 读取按钮文字，输入框没有文字时读关联 title / aria-label
              const text = String((el.innerText || el.textContent || '') + ' ' + (el.title || '') + ' ' + (el.getAttribute && (el.getAttribute('aria-label') || ''))).trim();
              // 只保留明确与锁定 / 固定 / 保留有关的控件
              if (/锁|固定|保留|守住|不被顶/.test(text) && lockControls.length < 30) lockControls.push(text.replace(/\s+/g, ' ').slice(0, 120));
            });
          }
        } catch (e) {}
        // 读取关键函数源码摘要：只用于判断参数含义，不调用函数
        const fnSource = {};
        // 重点检查腐化入口和随机词条生成，限制长度避免诊断过大
        ['abyssCorrupt', 'abyssRollCaff', 'abyssNormItem'].forEach(k => {
          try {
            // 只接受函数，避免读取同名存档对象
            if (typeof globalThis[k] === 'function') fnSource[k] = String(globalThis[k]).slice(0, 12000);
          } catch (e) {}
        });
        // 记录当前面板 / 弹窗的少量结构，判断是否已经打开蚀刻但按钮不是 button 标签
        const dialogs = [];
        try {
          if (typeof document !== 'undefined' && document.querySelectorAll) {
            document.querySelectorAll('.modal,.dialog,[role="dialog"],.panel').forEach(el => {
              // 只记录可见面板，且必须包含深渊 / 蚀刻 / 腐化文字
              const text = String(el.innerText || '').replace(/\s+/g, ' ').trim();
              if (text && /蚀刻|腐化|滴落|深渊/.test(text) && dialogs.length < 5) dialogs.push(text.slice(0, 2500));
            });
          }
        } catch (e) {}
        // 返回接口名、深渊物品结构和当前可见锁定控件；全程只读
        return {
          functions: names.slice(0, 80),
          fnSource,
          items,
          lockControls,
          dialogs,
          hostSample: host ? {
            keys: Object.keys(host).filter(k => /etch|corrupt|abyss|caff|affix|lock|fix|sk/i.test(k)).slice(0, 30),
            etch: host.etch || host.etched || host.abyss || null,
          } : null,
        };
      })(),
      // 词条预览依赖的游戏函数是否存在，便于排查“悬停没有数值”
      entryPreview: {
        yaoLine: typeof yaoLine === 'function',
        yaoItemFix: typeof yaoItemFix === 'function',
        yaoMiDesc: typeof yaoMiDesc === 'function',
        affCount: typeof AFF !== 'undefined' && AFF ? Object.keys(AFF).length : 0,
        sample: (() => {
          // 取第一个普通目标做一次真实预览，记录是否能算出数值
          const k = [...YP.targets].find(x => !ypIsMi(x));
          // 没有普通目标就不采样
          if (!k) return null;
          // 计算普通档
          const r = ypAffPreviewOne(k, 1, base || null, null);
          // 返回 key / 数值 / 提示文本，不导出完整存档
          return { k, ok: !!(r && Number.isFinite(r.v)), v: r ? r.v : null, tip: ypEntryEffect(k, base || null, null) };
        })(),
      },
    },
    targets: [...YP.targets].map(k => ({
      key: k,
      name: ypKn(k),
      requireHi: ypHiReq(k),
      inPot: stat.has(k) ? stat.get(k).n : 0,
      inPotHi: stat.has(k) ? stat.get(k).hi : 0,
      onBase: !!base && base.sk.some(x => x.k === k),
      union: d.cov.union.has(k),
      pages: pages[k] ? (pages[k][0] || 0) + (pages[k][1] || 0) : 0,
    })),
    settings: {
      onlyHi: YP.onlyHi,
      kindMin: YP.kindMin,
      aptMin: YP.aptMin,
      useSp: YP.useSp,
      sp: YP.sp,
      // 目标成品种族：诊断导出里也要能看出这次锁了哪个族
      spGoal: YP.spGoal,
      plans: ['sp', 'book', 'lock', 'synth', 'fuse'].reduce((o, id) => { o[id] = YP.plans.has(id); return o; }, {}),
      step: YP.step,
      limit: YP.limit,
      autoKeep: YP.autoKeep,
      sortMode: YP.sortMode,
      targetSource: YP.src,
    },
    paste: YP.pasteData ? {
      name: YP.pasteData.name,
      slot: YP.pasteData.slot,
      affixes: YP.pasteData.affixes.length,
      keys: YP.pasteData.keys,
      gems: YP.pasteData.gems,
      dup: YP.pasteData.dup,
      unknown: YP.pasteData.unknown,
      msg: YP.pasteMsg,
    } : null,
    // 宿主固有剔除：dataSource 说明这套判定是从哪儿来的
    inherent: {
      dataSource: 'items.js genItem(): it.imp 只在 t==="offhand" 生成，orb→dmgPct / quiver→ias / shield→无；职业表见 web/heroes/*.js，孟萤见 dlc/yao/envoy.js:141',
      slot: YP.pasteData ? (ypSlotOf(YP.pasteData.slot || '') || ypSlotOf(YP.pasteData.name || '')) : '',
      bname: YP.pasteData ? ypBaseName(YP.pasteData.name || YP.pasteData.slot || '') : '',
      offKind: YP.pasteData ? ypOffKind(ypBaseName(YP.pasteData.name || YP.pasteData.slot || '')) : '',
      cut: (YP.pasteCut || []).map(x => ({ k: x.k, text: x.text, why: x.why, sure: !!x.sure })),
      suspect: (YP.pasteSuspect || []).map(x => ({ k: x.k, text: x.text, why: x.why })),
    },
    capCheck: Object.assign({}, ypCapCheck(ypT())),
    base: base ? { id: base.id, name: yaoName(base), sp: base.sp, kind: base.kind, apt: base.apt, g: base.g, lock: base.lock, sk: base.sk.map(x => x.k + (x.hi ? '↑' : '')) } : null,
    host: host ? { id: host.id, name: host.name || host.bname || '', slot: host.t, ilvl: host.ilvl || 1 } : null,
    // 宿主候选：0 只 = 背包里没有可入器的白装；>0 但 host 为空 = 用户没选
    hostPool: { candidates: hosts.length, picked: YP.hostId || '', reason: hosts.length ? (YP.hostId ? '' : '有候选但未选定') : '背包里没有可入器的宿主（白装 / 无器灵 / 部位合法）' },
    materials: { usable: d.cov.mats.length, bySpecies: bySp, excludedBySpecies: !!ypSpReq() },
    // 部位预检 + 灵技/秘技共用格子预算
    slotBudget: ypSlotBudget(),
    hostSlots: ypHostSlots(),
    // 教程对齐：成长门槛 / 魂保护 / 先升高级
    growth: Object.assign({ gMin: YP.gMin, hard: YP.gHard, growDone: YP.growDone, aptMin: YP.aptMin.slice(), allowSoul: YP.allowSoul, scoreMode: YP.scoreMode, allowCoverLoss: YP.allowCoverLoss }, ypPoolStat()),
    bookUpgrade: ypBookUp(base),
    ling: base ? { pow: ypLingPow(base), lingF: 1 + ypLingPow(base) / 100, plusM15: ypPlusM(15) } : null,
    fuse: {
      mateId: mate ? mate.id : null,
      p: d.p,
      // 概率算法：exact = 精确超几何；mc = 池超过上限后的蒙特卡洛
      approxMethod: mate ? ypProbMethod(base, mate) : 'n/a',
      // 蒙特卡洛统计量：mcRuns 抽样次数 / mcSE 标准误（0~1） / mcP 抽样概率
      mcRuns: mcDiag ? mcDiag.runs : 0,
      mcSE: mcDiag ? mcDiag.se : 0,
      mcP: mcDiag ? mcDiag.p : 0,
      expect: d.need,
      cost: d.cost,
      trace: ft,
      limit: d.lim,
      targetCount: ypT().length,
      cover: d.lim.cover,
      fallback: d.p > 0 ? '' : (d.cov.lack.length ? '全壶并集缺目标，无法靠轮次合并' : (ypT().length > d.lim.nEff ? `目标条数 ${ypT().length} > 单次稳定保留 ${d.lim.nEff}，多轮攒不起来` : '单步凑不齐，走分步合并（先补缺口）')),
      progressMate: prog ? { id: prog.mate.id, gain: prog.gain } : null,
      // 推进材料前三名：gain 恒为 1 说明材料词条太散，一次只能补一条
      progressTop: progTop,
      progressGainMax: progTop.length ? progTop[0].gain : 0,
      trim: trims,
    },
    // 凑资源独立状态：定位“按钮无反应”时必须能区分运行锁、定时器与旧报告
    mi: {
      on: YP.mi.on,
      mini: !!YP.mi.mini,
      timer: !!YP.mi.timer,
      mode: YP.mi.mode,
      status: YP.mi.status,
      runs: YP.mi.runs,
      cap: YP.mi.cap,
      baseId: YP.mi.baseId || '',
      busyClose: !!YP.mi.busyClose,
      startedUltra: !!YP.mi.startedUltra,
      report: YP.mi.report ? { reason: YP.mi.report.reason, met: !!YP.mi.report.met, runs: YP.mi.report.runs } : null,
    },
    runState: {
      // 炼妖是否在跑
      running: YP.running,
      // 本轮次数
      attempts: YP.attempts,
      // 次数上限
      limit: YP.limit,
      // 本段已炼次数
      segDone: YP.segDone,
      // 本轮最多命中条数
      bestHit: YP.best,
      // 连续没进展次数
      stall: YP.stall,
      // 批命直写预算张数（0 = 没在写）
      bw: YP.bw,
      // 批命直写已写张数
      bwN: YP.bwN,
      // 本轮用魂玉换普通残页的张数与消耗
      pageBuy: { n: YP.pageBuy.n, jade: YP.pageBuy.jade },
      // 定时器只导出是否存在与间隔，不导出函数本身；loop 指明是哪条链
      timer: { on: !!(YP.timer || YP.bw > 0), ms: 0, loop: YP.timer ? 'fuse' : (YP.bw > 0 ? 'book' : 'none') },
      // 当前状态说明与颜色
      note: YP.note,
      noteKind: YP.noteKind,
    },
    guard: {
      on: YP.guard.on,
      jade: YP.guard.jade,
      gold: YP.guard.gold,
      cinnabar: YP.guard.cinnabar,
      stall: YP.guard.stall,
      wouldTrigger: !YP.guard.on ? '' : (A.yao.jade <= YP.guard.jade ? '魂玉低于下限' : (S.gold <= YP.guard.gold ? '金币低于下限' : (YP.guard.cinnabar > 0 && YP.plans.has('lock') && (A.yao.cinnabar || 0) < YP.guard.cinnabar ? '朱砂低于下限' : ''))),
    },
    bookChain: missN > 1 ? {
      missing: missN,
      pages: d.book.filter(x => x.has).length,
      // 现有残页总数（够不够刷完这一串）
      owned: Object.keys(pages).reduce((n, k) => n + (pages[k][0] || 0) + (pages[k][1] || 0), 0),
      chance: chain,
      // 期望批命次数（每次吃 1 张残页）
      expect: chain > 0 ? Math.round(1 / chain) : 0,
      // 这条估算只乘了「加格率」，没算「加出来正好是要的那条」，所以是乐观下界
      note: '这是旧口径（按连续成功连乘），仅作对照；真实机制是条数只增不减，见 bookRatchet',
    } : null,
    // 批命直写的真实期望：失败只替换一条，条数不变
    bookRatchet: d.ratchet ? {
      ok: d.ratchet.ok,
      why: d.ratchet.why,
      pages: d.ratchet.pages,
      p50: d.ratchet.p50,
      p90: d.ratchet.p90,
      cap: d.ratchet.cap,
      room: d.ratchet.room,
      mi: d.ratchet.mi,
      start: d.ratchet.start,
      need: d.ratchet.need,
      stock: ypPageStock(),
      // 未画押条数：画押的那条不会被顶掉，其余都可能被替换
      unlocked: d.base ? d.base.sk.filter(x => x.k !== d.base.lock).length : 0,
      // 只剩 1 条未画押时的边界警告（与 5.2 ⑦ 对应）
      unlockedWarn: (ypBookPlan(d.base) || {}).warn || '',
    } : null,
    // 底子路线建议（与 5.2 ⑥ 对应）：魂底子重合度与省下的高级残页
    baseAdv: (() => {
      // 复用同一套判定
      const a = ypBaseAdv();
      // 没底子
      if (!a) return null;
      // 返回
      return { soul: a.soul, soulOverlap: a.soulOverlap, soulPagesSaved: a.hi, upCost: a.upCost, recommend: a.soul ? a.soulOk : true };
    })(),
    plans: {
      sp: { on: YP.plans.has('sp'), spId: d.spId, soul: d.soul, need: d.essence },
      book: d.book.map(x => ({ key: x.key || x.k, name: ypKn(x.k), hasPage: x.has, needHi: x.needHi, onBase: x.cur })),
      lock: { on: YP.plans.has('lock'), pick: d.lock, jade: A.yao.jade, cinnabar: A.yao.cinnabar || 0 },
      synth: { on: YP.plans.has('synth'), ok: d.syn.ok, reason: d.syn.reason, cost: d.scost, candidates: d.cov.mats.length, autoNeeded: Math.max(0, ypT().length - 3) },
      fuse: { on: YP.plans.has('fuse'), p: d.p, mats: d.mats },
    },
    synthDetail: d.syn.best ? {
      ok: d.syn.ok,
      // true = 只是「最接近」的参考组合，不满足手选上限，不能当真执行
      near: !!d.syn.best.near,
      manualMax: 3,
      ids: d.syn.best.trio.map(s => s.id),
      auto: d.syn.best.auto,
      manual: d.syn.best.manual,
      autoCount: d.syn.best.auto.length,
      manualCount: d.syn.best.manual.length,
      unionSize: new Set(d.syn.best.trio.flatMap(m => m.sk.map(x => x.k))).size,
      candidates: A.yao.pot.filter(s => !s.keep && !s.bind && !(typeof yaoIsSoul === 'function' && yaoIsSoul(s)) && ypRaceOk(s)).length,
      spId: d.syn.best.spId,
    } : { ok: false, reason: d.syn.reason },
    combo,
    reasons: ypReasons(d),
    history: YP.trace.slice(-20),
    lastResult: YP.result ? { id: YP.result.child.id, matched: YP.result.matched, reason: YP.result.reason, attempts: YP.result.attempts, missing: YP.result.missing } : null,
    // 最近一次毕业：用于区分“游戏返回成功”和“已在装备栏 / 背包核对到”
    grad: { phase: YP.grad.phase, stop: YP.grad.stop, hostId: YP.grad.hostId, hostSlot: YP.grad.hostSlot, imbued: YP.grad.imbued, imbueWhere: YP.grad.imbueWhere, soulTry: YP.grad.soulTry, soulOk: YP.grad.soulOk, soulFail: YP.grad.soulFail, mingGain: YP.grad.mingGain, mingFail: YP.grad.mingFail },
    rootCause: 'v2.2.0–v2.4.1 的六处判定修正（单步 p=0 短路、并集覆盖只是必要条件、平手按池最小、批命优先、modVersion 硬编码、话术与 near 标记）已移入 docs/炼妖方案说明 的版本历史，本字段不再重复长文。',
  };
}
// 导出诊断：优先写日志目录 → 下载 → 剪贴板
function ypDiagSave() {
  // 内容
  const text = JSON.stringify(ypDiag(), null, 2);
  // 文件名
  const name = 'yao_diag_' + ypStamp() + '.json';
  // 落地说明
  let where = '';
  // 1. 直接写 %APPDATA%\IdleAbyssPrincesses\logs
  try {
    // 取 require
    const req = typeof require === 'function' ? require : (typeof window !== 'undefined' && window.require ? window.require : null);
    // 有 node 能力
    if (req && typeof process !== 'undefined' && process.env) {
      // 模块
      const fs = req('fs'), path = req('path'), os = req('os');
      // 应用目录
      const root = process.env.APPDATA || path.join(os.homedir(), 'AppData', 'Roaming');
      // 日志目录
      const dir = path.join(root, 'IdleAbyssPrincesses', 'logs');
      // 建目录
      fs.mkdirSync(dir, { recursive: true });
      // 文件路径
      const file = path.join(dir, name);
      // 写文件
      fs.writeFileSync(file, text, 'utf8');
      // 记录位置
      where = '已写入 ' + file;
    }
  } catch (e) {
    // 写不了就走下一步
    where = '';
  }
  // 2. Blob 下载
  if (!where) {
    try {
      // 内容
      const blob = new Blob([text], { type: 'application/json' });
      // 临时地址
      const url = URL.createObjectURL(blob);
      // 造链接
      const a = document.createElement('a');
      // 指向内容
      a.href = url;
      // 文件名
      a.download = name;
      // 挂上再点
      document.body.appendChild(a);
      // 触发下载
      a.click();
      // 摘掉
      if (a.remove) a.remove(); else document.body.removeChild(a);
      // 释放
      setTimeout(() => URL.revokeObjectURL(url), 4000);
      // 记录位置
      where = '已下载到系统下载目录：' + name;
    } catch (e) {
      // 下载不行就下一步
      where = '';
    }
  }
  // 3. 剪贴板
  if (!where) {
    try {
      // 剪贴板
      const nav = typeof navigator !== 'undefined' ? navigator : null;
      // 新 API
      if (nav && nav.clipboard && nav.clipboard.writeText) nav.clipboard.writeText(text);
      // 老 API
      else {
        // 临时文本框
        const ta = document.createElement('textarea');
        // 内容
        ta.value = text;
        // 挂上
        document.body.appendChild(ta);
        // 选中
        ta.select();
        // 复制
        document.execCommand('copy');
        // 摘掉
        if (ta.remove) ta.remove(); else document.body.removeChild(ta);
      }
      // 记录
      where = '已复制到剪贴板（' + name + '），请粘贴保存';
    } catch (e) {
      // 全都不行
      where = '导出失败：' + ((e && e.message) || e);
    }
  }
  // 记到状态里
  YP.diag = where;
  // 说明
  YP.note = where;
  // 颜色
  YP.noteKind = where.indexOf('导出失败') === 0 ? 'bad' : 'good';
  // 重画
  ypRender();
}
