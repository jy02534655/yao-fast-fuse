/* plan.js：由业务状态生成 HTML 的视图函数；事件绑定与计算留在业务分片。 */


/* ---- ypGoalBox（原 94-paste.js） ---- */

// 执行中的目标达成度：N/M 条 + 进度条 + 还差哪几条 + 残页/预计 + 最近被顶掉什么
function ypGoalBox() {
  // 底子
  const base = ypBase();
  // 目标
  const T = ypT();
  // 已有
  const hit = base ? T.filter(k => ypHit(base, k, YP.onlyHi)) : [];
  // 还差
  const miss = base ? T.filter(k => !ypHit(base, k, YP.onlyHi)) : T;
  // 比例
  const pct = T.length ? Math.round(hit.length / T.length * 100) : 0;
  // 批命预估
  const rat = ypBookRatchet(base);
  // 残页总量
  const stock = ypPageStock();
  // 最近被顶掉
  const ev = (YP.lastEvict || []).map(k => ypKn(k)).join('、');
  // 最近新加
  const ad = (YP.lastAdd || []).map(k => ypKn(k)).join('、');
  // 返回
  return __YP_HTML__('plan/ypGoalBox-1');
}


/* ---- ypStepResult（原 94-paste.js） ---- */

// 第四步：结果
function ypStepResult(d0) {
  // 结果
  const res = YP.result;
  // 毕业汇总（仅在它仍属于当前结果页时显示，避免串到后续普通炼妖 / 合成结果）
  const grad = ypGradResultCurrent() ? ypGradResultBox() : '';
  // 没有产出
  if (!res) return __YP_HTML__('plan/ypStepResult-1');
  // 活着的孩子
  const spirit = yaoFind(res.child.id) || res.child;
  // 宿主
  const hosts = ypHosts();
  // 选定宿主
  const host = (YP.hostId && hosts.find(x => x.id === YP.hostId)) || hosts[0];
  // 最终判定
  const goal = ypGoal(spirit, host);
  // 方案下一轮建议（复用整窗渲染传下来的）
  const d = d0 || ypPlanData();
  // 缺口：已经达成就不念缺口
  const gaps = goal.ok ? [] : ypGaps(spirit, null, 0, d.ratchet);
  // 入器对比
  const cmp = ypCompare(host, spirit);
  // 宿主乘区（强化 / 深渊）
  const mp = cmp ? ypMulParts(host) : null;
  // 旧装备乘区
  const mw = cmp ? ypMulParts(cmp.worn) : null;
  // 按勾选叠加：强化 × 深渊
  const nextMul = mp ? (YP.estPlus ? mp.plusMul : 1) * (YP.estAbyss ? mp.abyssMul : 1) : 1;
  // 旧装备按同样的勾选算
  const nowMul = mw ? (YP.estPlus ? mw.plusMul : 1) * (YP.estAbyss ? mw.abyssMul : 1) : 1;
  // 展示一个乘完的值
  const mv = (v, m) => v ? ypV1(v * m) : '—';
  // 假设说明：实际 / 满值 / 未计入都写明
  const asm = [];
  if (mp) {
    // 强化
    if (!YP.estPlus) asm.push('强化未计入');
    else if (mp.plusMax) asm.push('宿主未强化，强化按 +15 满值假设计算');
    else asm.push(`宿主实际强化 +${mp.plus}`);
    // 深渊
    if (!YP.estAbyss) asm.push('深渊未计入');
    else if (mp.abyssMax) asm.push('宿主未蚀刻深渊，深渊按 5 阶满值假设计算');
    else asm.push(`宿主实际深渊 ${mp.lv} 阶${mp.greed ? '（含贪婪）' : ''}`);
    // 当前列的算法
    if (cmp.worn && cmp.old.length && (YP.estPlus || YP.estAbyss)) asm.push('当前列按旧装备自身的强化 / 深渊计算');
  }
  // 对比块：没有宿主时也把勾选项画出来，但禁用并说明原因
  const cmpBox = !cmp ? __YP_HTML__('plan/cmpBox-1') : __YP_HTML__('plan/cmpBox-2');
  // ETA
  const etaN = d.p > 0 ? Math.ceil(1 / d.p) : 0;
  // 返回
  return __YP_HTML__('plan/ypStepResult-2');
}


/* ---- ypStepRun（原 94-paste.js） ---- */

// 第二步：过程
function ypStepRun(d0) {
  // 数据
  const d = d0 || ypPlanData();
  // 组合判定
  const combo = ypCombo(d);
  // 方案顺序
  const on = ['sp', 'book', 'lock', 'synth', 'fuse'].filter(id => YP.plans.has(id)).map(id => YPM[id]).join(' → ') || '（未勾选任何方案）';
  // 实时消耗
  const j = Math.max(0, YP.jade0 - A.yao.jade);
  // 金币
  const g = Math.max(0, YP.gold0 - S.gold);
  // 状态
  const state = YP.running ? '炼妖中' : (YP.attempts ? '已暂停' : '未开始');
  // 蒙特卡洛诊断（精确模式为 null）
  const mc = d.pick && d.pick.mate ? ypMCDiag(d.base, d.pick.mate) : null;
  // 算法文案：蒙特卡洛带上抽样次数与标准误
  const algoTx = !(d.pick && d.pick.mate) ? '—' : (ypProbMethod(d.base, d.pick.mate) === 'exact' ? '精确超几何' : `蒙特卡洛 ${mc ? mc.runs : 400} 次${mc ? ` ±${(mc.se * 100).toFixed(1)}%` : ''}`);
  // 误差过大提示：标准误超过抽样概率的 30%（提示旁给出提高精度的按钮）
  const mcLow = !!(mc && mc.p > 0 && mc.se > mc.p * 0.3);
  // 提示文案
  const mcWarn = mcLow ? '样本偏少，建议增加抽样次数或换精确模式（目标与池再收紧一些）' : '';
  // 预计还需次数
  const etaN = d.p > 0 ? Math.ceil(1 / d.p) : 0;
  // 当前池
  const pool = d.pick && d.pick.mate ? ypPool(d.base, d.pick.mate) : ypPool(d.base, null);
  // 上限
  const capNow = pool.has('x:m.lilong') ? 18 : 16;
  // 安全阀
  const gd = YP.guard;
  // 已写条数：按底子当前实际带的目标条数算（读实时状态，不用旧快照）
  const hitNow = d.base ? ypT().filter(k => ypHit(d.base, k, YP.onlyHi)).length : 0;
  // 还差哪几条（默认收起，展开才列名字）
  const missKeys = d.base ? ypT().filter(k => !ypHit(d.base, k, YP.onlyHi)) : ypT();
  // 已消耗残页：与本轮开始时比
  const usedPages = Math.max(0, (YP.pages0 || 0) - ypPageStock());
  // 实测每次耗时（暂停时间不计入）
  const per = YP.t0 && YP.attempts > (YP.a0 || 0) ? (Date.now() - YP.t0) / (YP.attempts - (YP.a0 || 0)) : 0;
  // 期望还需次数
  const remN = d.p > 0 ? Math.max(0, Math.ceil(1 / d.p) - YP.attempts) : 0;
  // 预计剩余时间：实测速度 × 期望剩余次数（单步概率为 0 时如实说明）
  const etaWall = !YP.t0 ? '未开始' : (d.p <= 0 ? '单步无法达成' : (remN <= 0 ? '期望次数已够' : (per > 0 ? `约 ${ypDur(remN * per)}` : '采样中')));
  // 批命缺口：只在勾了批命、还有没写的目标时显示（不拦执行）
  let gapTx = '';
  // 有底子、有缺口、勾了批命
  if (d.base && missKeys.length && YP.plans.has('book')) {
    // 批命预估（一帧内已有就复用）
    const rat = d.ratchet || ypBookRatchet(d.base);
    // 预计总需求
    const need = rat && rat.pages ? rat.pages : 0;
    // 现有（只算缺口条目当前需要的档位；诀用 jt+js 普通档合计）
    const have = missKeys.reduce((n, k) => n + (ypIsJue(k) ? ypKeyPageLo(k) : ypPageN(k, ypHiReq(k) ? 1 : 0)), 0);
    // 有预估才显示
    if (need > 0) gapTx = __YP_HTML__('plan/ypStepRun-1');
  }
  // 返回
  return __YP_HTML__('plan/ypStepRun-2');
}


/* ---- ypStepPlan（原 94-paste.js） ---- */

// 方案页主入口
function ypStepPlan(d0) {
  // 数据
  const d = d0 || ypPlanData();
  // 底子
  const base = d.base;
  // 当前推荐材料（用于材料行的炼妖期望）
  const mate = d.pick && d.pick.mate;
  // 底子已带几条目标
  const hitN = base ? ypMateHitN(base) : 0;
  // 底子选项
  // 底子候选：已按目标种族、有效命中与毕业成本排序
  const baseList = ypBases();
  // 单只选项（带毕业评级 / 收藏 / 杂词条标注）
  const baseOne = s => {
    // 统一毕业评级
    const rating = ypBaseGradRating(s);
    // 杂技
    const j = ypBaseJunk(s);
    // 档位：带目标秘技 > 无秘技 > 带非目标秘技
    const tier = ypBaseTier(s);
    // 档位标注
    const tierTag = tier === 0 ? ' · 带目标秘技' : (tier === 1 ? ' · 无秘技' : ' · 带非目标秘技');
    // 杂技标注
    const tag = j.clean ? ' · 无杂技' : ` · 杂灵技${j.ling}/杂秘技${j.mi}`;
    // 魂不能当主灵
    const soulTag = ypIsSoul(s) ? ' · 魂（不能当主灵）' : '';
    // 收藏标注：告诉玩家这只在收藏里，选中不会被炼妖吃掉
    const favTag = s.keep ? ' · 收藏' : '';
    // 异族标注：目标成品种族只影响炼妖，一键毕业不会改变底子种族
    const goalSpTag = YP.spGoal && s.sp !== YP.spGoal ? ' · 仅毕业(异族)' : '';
    // 空目标时没有「冲突」可言；正常目标下只分可毕业 / 有冲突
    const gradTag = !ypT().length ? ' · 未设目标' : (rating.ok ? ' · 可毕业' : ' · 有冲突');
    // 完整悬浮说明：名称 + 命中 / 杂词条 / 种族 + 毕业阻断原因
    const fullTip = `${yaoName(s)} · 命中 ${rating.hit}/${ypT().length}${goalSpTag} · ${rating.reason}${tierTag}${tag}`;
    // 返回：option 不支持可靠的逐行 title，把原因同步给外层 select 的当前项提示由事件层读取
    return __YP_HTML__('plan/baseOne-1');
    // favTag / goalSpTag / gradTag 由模板拼入选项文本
  };
  // 收藏只代表保护状态，不代表适合毕业；默认只显示可毕业项与当前已选问题底子
  const favAll = ypFavBases();
  // 当前底子即使有冲突也必须保留，避免正在培养的对象从下拉中凭空消失
  const curBase = base || (YP.baseId ? yaoFind(YP.baseId) : null);
  // 判断某只是否默认展示：可毕业、当前对象，或玩家明确要求查看全部问题底子
  const baseVisible = row => YP.showUnfitBases || (curBase && row.s.id === curBase.id) || row.rating.ok;
  // 显示全部时保留未通过容量初筛的种族候选；默认只合并收藏与可放得下目标的底子
  const raceList = YP.showUnfitBases ? ypAllRaceBases() : baseList;
  // 合并收藏与普通底子，统一排序并按 id 去重
  const choiceRows = ypBaseChoiceRows(favAll.concat(raceList));
  // 空目标时魂没有可写目标，先从候选里隐藏；当前已选魂仍保留，避免选中项凭空消失
  const pickRows = !ypT().length
    ? choiceRows.filter(row => !ypIsSoul(row.s) || (curBase && row.s.id === curBase.id))
    : choiceRows;
  // 可毕业候选数量：为 0 时不能让下拉彻底空白，否则玩家无法选择并处理现有问题底子
  const readyN = pickRows.filter(row => row.rating.ok).length;
  // 没有可毕业候选时自动展示问题项（仍按问题严重程度排序），但最多 60 只
  const fallbackUnfit = readyN === 0 && pickRows.length > 0;
  // 默认只展示可毕业候选；兜底或显示全部时保留前 60 只，避免下拉过长
  const visibleRows = pickRows
    .filter(row => fallbackUnfit || baseVisible(row))
    .slice(0, (YP.showUnfitBases || fallbackUnfit) ? 60 : 120);
  // 被毕业评级隐藏的数量；兜底展示时不再把这些算作隐藏项
  const hiddenN = fallbackUnfit ? 0 : pickRows.filter(row => !baseVisible(row)).length;
  // 当前未选底子时，直接显示首位候选的完整阻断原因，不依赖鼠标悬浮
  const firstRow = visibleRows[0] || null;
  // 当前已选对象优先显示它的状态；否则显示首位候选
  const reasonRow = curBase || firstRow;
  // 生成可见原因行所需的数据，HTML 结构统一放在 plan/baseReason 模板
  let baseReason = '';
  // 有当前对象或候选时显示其状态
  if (reasonRow) {
    // 统一评级与候选对象
    const rr = ypBaseGradRating(reasonRow.s || reasonRow);
    const rs = reasonRow.s || reasonRow;
    // 模板需要的字段
    const reasonOk = rr.ok;
    const reasonLabel = curBase ? '当前底子' : '首位候选';
    const reasonName = ypEsc(yaoName(rs));
    const reasonHit = rr.hit;
    const reasonTotal = ypT().length;
    const reasonSp = YP.spGoal && rs.sp !== YP.spGoal ? ' · 异族仅用于毕业' : '';
    const reasonText = ypEsc(rr.reason);
    // 渲染原因行
    baseReason = __YP_HTML__('plan/baseReason-1');
  } else {
    // 没有任何候选时使用独立空状态模板
    baseReason = __YP_HTML__('plan/baseReasonEmpty-1');
  }
  // 当前问题底子单独置顶，避免正在使用的对象淹没在候选列表中
  const curBad = curBase && !ypBaseGradRating(curBase).ok ? `<optgroup label="当前底子（有冲突，请处理或更换）">${baseOne(curBase)}</optgroup>` : '';
  // 当前对象不在其他分组重复出现；其余候选不再按收藏状态拆组
  const otherRows = visibleRows.filter(row => !curBase || row.s.id !== curBase.id);
  // 选项拼接：统一按有效命中与毕业成本排序，收藏仅作为行内标记
  const baseOpt = curBad
    + (otherRows.length ? `<optgroup label="候选（可毕业优先 · 再按有效命中排序）">${otherRows.map(row => baseOne(row.s)).join('')}</optgroup>` : '');
  // 合成说明
  const synDesc = d.syn.ok
    ? `${d.syn.best.metaOk ? '可覆盖完整目标' : '目标词条必定继承（不保证最终完整达标）'}：自动必带 ${d.syn.best.auto.length} 条 + 手选 ${d.syn.best.manual.length} 条；成品资质 攻${d.syn.best.exApt[0]} 御${d.syn.best.exApt[1]} 灵${d.syn.best.exApt[2]} · 成长 ${d.syn.best.exG.toFixed(3)}；${ypNum(d.scost.jade)} 魂玉 + ${ypNum(d.scost.gold)} 金币；画押会丢`
    : `不可行：${d.syn.reason}`;
  // 批命候选
  const able = d.book.filter(x => x.has);
  // 批命说明
  const bookDesc = able.length
    ? `有残页：${able.map(x => ypKn(x.k)).join('、')}；当前 ${base ? base.sk.length : 0} 条，加格率 ${Math.round((able[0].chance || 0) * 100)}%；消耗 1 张残页，失败会顶掉一条未画押词条`
    : '没有对应残页（或目标都已在身上）';
  // 画押候选（未锁时给下拉，选项里带两档残页数量）
  const lockCand = base && !base.lock ? ypLockCand(base) : [];
  // 画押成本
  const lockCost = (typeof YAO_BAL !== 'undefined' && YAO_BAL.jade && YAO_BAL.jade.lock) || 30;
  // 自动建议
  const lockAuto = lockCand[0] ? lockCand[0].k : '';
  // 画押下拉：自动 / 不画押 / 逐条候选
  const lockSel = lockCand.length ? __YP_HTML__('plan/lockSel-1') : '';
  // 画押说明
  const lockDesc = (d.lock ? `可锁「${ypKn(d.lock)}」；${lockCost} 魂玉 + 1 朱砂，之后 100% 继承、不被批命顶掉` : (base && base.lock ? `已画押「${ypKn(base.lock)}」` : (YP.lockPick === 'none' ? '已选择不画押' : `暂无可锁目标或资源不足（${lockCost} 魂玉 + 1 朱砂）`))) + lockSel;
  // 单步凑不齐时的推进材料（只算一次，模板里复用）
  const pgm = (!d.pick || !(d.pick.p > 0)) && d.base ? ypProgressMate(ypProgCfg(d.base)) : null;
  // 炼妖说明
  const fuseDesc = d.p > 0
    ? `单次 ${ypPct(d.p)}，期望 ${d.need.toFixed(1)} 次 / ${ypNum(d.need * d.cost.jade)} 魂玉 / ${ypNum(d.need * d.cost.gold)} 金币；材料够 ${d.mats} 次`
    : (d.cov.lack.filter(k => !ypLackAlt(k, d.base)).length ? '壶里没有目标来源，单次恒为 0' : `单步凑不齐，改为分步合并（这一步能补 ${pgm ? pgm.gain : 0} 条）`);
  // 兑换说明
  const spDesc = d.spId ? `召出「${ypEsc((yaoSilentName(d.spId)))}」：妖魄 ${d.soul}/${d.essence}（每次 10）` : '没有限制种族，可跳过';
  // 缺口
  const gaps = ypGaps(base, d.pick ? d.pick.mate : null, d.p, d.ratchet);
  // 可 100% 升高级的条目
  const ups = ypBookUp(base);
  // 批命直写预估（复用方案数据）
  const rat = d.ratchet;
  // 残页总量
  const pageStock = ypPageStock();
  // 底子占位预算（只读展示）
  const sbNow = base ? ypSlotBudget() : null;
  // 未选旧秘技数：夺魂阶段仍会占格
  const extraMi = sbNow ? sbNow.baseMi : 0;
  // 底子资质估计（只读）
  const aptCeil = ypBaseAptCeil(base);
  // 材料池体检
  const pst = ypPoolStat();
  // 组合判定
  const combo = ypCombo(d);
  // 方案块
  const plans = [
    ypPlanRow('sp', '妖魄兑换定种族', __YP_HTML__('plan/plans-1'), spDesc),
    ypPlanRow('book', '批命直写词条', __YP_HTML__('plan/plans-2'), bookDesc),
    ypPlanRow('lock', '画押保底', __YP_HTML__('plan/plans-3'), lockDesc),
    ypPlanRow('synth', '定向合成收尾', __YP_HTML__('plan/plans-4'), synDesc),
    ypPlanRow('fuse', '炼妖兜底重掷', __YP_HTML__('plan/plans-5'), fuseDesc),
  ].join('');
  // 自动凑秘技常驻条已并入 ypGradBox 的资源缺口清单上方，这里不再重复挂载
  // 安全阀
  const gd = YP.guard;
  // 未选底子：只显示选底指引，不展示以空底子算出的概率、占位和推荐材料
  if (!base) {
    // 候选数量
    const recN = ypRecommendBases(6).length;
    // 返回空状态与选底入口
    return __YP_HTML__('plan/ypStepPlan-1');
  }
  // 返回
  return __YP_HTML__('plan/ypStepPlan-2');
}
