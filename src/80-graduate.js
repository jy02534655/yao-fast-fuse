/* ---------- 一键毕业：只写已选灵技 / 契 → 升高级 → 夺魂补鸣 → 复核入器 ---------- */
// 通用词条判定与容量查询已迁至 20-inventory.js，供提质工作台 / 凑秘技 / 毕业等流程共用
// 壶里带某条鸣的魂（排除底子、誓约、收藏与画押魂）
function ypMingSouls(k, base) {
  // 结果
  const out = [];
  // 扫壶
  for (const s of A.yao.pot) {
    // 必须是不等于底子的魂
    if (!ypIsSoul(s) || (base && s.id === base.id)) continue;
    // 誓约 / 收藏 / 画押都属于不可由毕业流程自动消耗的保护标记
    if (s.bind || s.keep || s.lock) continue;
    // 必须带这条鸣
    if ((s.sk || []).some(x => x.k === k)) out.push(s);
  }
  // 返回
  return out;
}
// 壶里带某条鸣的魂有几只（选择器里标来源用）
function ypMingSoulN(k, base) {
  // 没有账号数据就当 0
  if (typeof A === 'undefined' || !A || !A.yao || !A.yao.pot) return 0;
  // 复用扫壶
  return ypMingSouls(k, base).length;
}
// 一次扫壶，统计每条鸣有多少只可夺魂的魂（批量判定时避免逐条扫壶）
function ypMingCountMap(base) {
  // 结果：鸣 key -> 魂只数
  const m = new Map();
  // 没有账号数据
  if (typeof A === 'undefined' || !A || !A.yao || !A.yao.pot) return m;
  // 扫一遍壶
  for (const s of A.yao.pot) {
    // 排除非魂、当前底子与誓约 / 收藏 / 画押之魂，与 ypMingSouls 选材口径一致
    if (!ypIsSoul(s) || (base && s.id === base.id) || s.bind || s.keep || s.lock) continue;
    // 逐条词条
    for (const x of (s.sk || [])) {
      // 只统计鸣
      if (ypIsMing(x.k)) m.set(x.k, (m.get(x.k) || 0) + 1);
    }
  }
  // 返回
  return m;
}
// 枚举全部鸣（YAO_MI 里 kind=ming）；读不到表返回空
function ypAllMingKeys() {
  // 表不存在返回空
  if (typeof YAO_MI === 'undefined' || !YAO_MI) return [];
  // 结果
  const out = [];
  // 逐 key
  for (const k of Object.keys(YAO_MI)) {
    // 只留鸣
    if (YAO_MI[k] && YAO_MI[k].kind === 'ming') out.push(k);
  }
  // 返回
  return out;
}
// 毕业计划：只执行玩家勾选的灵技 / 契 / 鸣，不再自动补未选词条
function ypGradPlan(base) {
  // 目标快照
  const sel = [...YP.targets];
  // 底子词条：没传底子时按空列表处理
  const sk = (base && base.sk) || [];
  // 只写已选基础灵技；底子已有但未选的灵技不会进入计划
  const ling = sel.filter(k => ypTargetKind(k) === 'basic');
  // 契只取玩家明确勾选的条目
  const qi = sel.find(k => ypIsQiKey(k)) || '';
  // 鸣也只取玩家明确勾选的条目，不再从壶里自动补鸣
  const mings = sel.filter(k => ypIsMing(k));
  // 一键毕业不会写化 / 变 / 诀等其它特殊目标，单独列出防止静默漏做
  const unsupported = sel.filter(k => {
    // 基础、当前契、鸣由本流程处理，其余特殊类型需要改用普通方案
    return ypTargetKind(k) !== 'basic' && k !== qi && !ypIsMing(k);
  });
  // 总条数上限（骊珠 18，其余 16）
  const cap = base ? ypCapN(base) : 16;
  // 秘技上限：按游戏实际口径读取
  const miCap = ypMiCap(base);
  // 底子现有秘技 key
  const baseMiKeys = sk.filter(x => ypIsMi(x.k)).map(x => x.k);
  // 底子现有秘技集合，用于去重
  const baseMiSet = new Set(baseMiKeys);
  // 所有已选秘技都视为最终目标，包括化 / 变 / 诀等暂不支持自动写入的类型
  const targetMiSet = new Set(sel.filter(k => ypIsMi(k)));
  // 未选秘技不在本次成品目标里，但在夺魂阶段仍会占格；夺魂不会顶掉它们
  const foreignMi = baseMiKeys.filter(k => !targetMiSet.has(k));
  // 已命中的诀目标占用原有诀，不能再拿去改写
  const jueHit = sel.filter(k => ypIsJue(k) && baseMiSet.has(k)).length;
  // 底子现有诀条数
  const jueBaseN = baseMiKeys.filter(k => ypIsJue(k)).length;
  // 可原地改写的空余诀
  const jueSpare = Math.max(0, jueBaseN - jueHit);
  // 还缺的诀目标
  const jueMiss = sel.filter(k => ypIsJue(k) && !baseMiSet.has(k)).length;
  // 诀真正需要新增的格数
  const jueNew = Math.max(0, jueMiss - jueSpare);
  // 缺的非诀、非鸣秘技
  const otherNew = sel.filter(k => ypIsMi(k) && !ypIsJue(k) && !ypIsMing(k) && !baseMiSet.has(k)).length;
  // 缺的鸣
  const mingNew = mings.filter(k => !baseMiSet.has(k)).length;
  // 最终秘技条数：现有秘技 + 各类真正新增的格，不把可改写的诀重复算一遍
  const miTotal = baseMiKeys.length + jueNew + otherNew + mingNew;
  // 底子自带、但不在已选灵技里的灵技总数（包含后续可能被批命顶掉的部分）
  const foreignLingRows = sk.filter(x => !ypIsMi(x.k) && ling.indexOf(x.k) < 0);
  // 兼容现有界面字段：杂灵技总数
  const junkLing = foreignLingRows.length;
  // 仅升高级时不会批命新灵技，这些多余灵技会原样保留；缺灵技时才可能在批命过程中被随机顶掉
  const lingWillWriteNow = ling.some(k => !sk.some(x => x.k === k));
  // 没有任何新灵技 / 契要写时，多余灵技必然残留
  const foreignLingResidual = !lingWillWriteNow && !(qi && !baseMiSet.has(qi)) ? foreignLingRows : [];
  // 最终鸣集合：已选鸣与底子旧鸣取并集
  const finalMingSet = new Set(baseMiKeys.filter(k => ypIsMing(k)));
  // 加入已选鸣
  for (const k of mings) finalMingSet.add(k);
  // 最终鸣条数
  const mingFinalN = finalMingSet.size;
  // 除鸣以外的秘技占格
  const otherMiN = Math.max(0, miTotal - mingFinalN);
  // 没有新灵技 / 契要写时，残留杂灵技会一直占着总格；还有批命缺口时才可能被随机顶掉
  const residualLingN = foreignLingResidual.length;
  // 给鸣留下的位置：秘技上限与扣除必然残留灵技后的总格取较小值
  const mingRoom = Math.max(0, Math.min(miCap - otherMiN, cap - ling.length - otherMiN - residualLingN));
  // 排不下的鸣数量：大于 0 时必须在开跑前拦下，不能静默少做
  const mingShort = Math.max(0, mingFinalN - mingRoom);
  // 最终秘技是否超过上限
  const miOver = miTotal > miCap;
  // 已选灵技 + 最终秘技 + 必然残留杂灵技是否超过总格
  const capOver = ling.length + miTotal + residualLingN > cap;
  // 未选灵技 key：一键毕业要求开跑前处理干净，避免把随机残留带进成品
  const foreignLing = foreignLingRows.map(x => x.k);
  // 返回计划与容量明细
  return { ling, qi, mings, unsupported, foreignMi, foreignLing, foreignLingResidual, junkLing, miTotal, otherMiN, mingRoom, cap, miCap, miOver, capOver, mingShort, room: Math.max(0, mings.length - mingShort) };
}
// 底子对当前一键毕业目标的可执行评估：供收藏弹窗、下拉和换底建议共用
function ypBaseGradRating(s) {
  // 无效底子不能作为主灵
  if (!s || ypIsSoul(s)) return { ok: false, hard: true, tier: 99, miss: 0, hit: 0, reason: '魂不能当主灵', plan: null };
  // 当前目标
  const T = ypT();
  // 目标命中数（高级目标按高级要求统计）
  const hit = T.filter(k => ypHit(s, k, YP.onlyHi)).length;
  // 生成毕业计划
  const p = ypGradPlan(s);
  // 必然残留的非目标灵技 key
  const residualLing = p.foreignLingResidual.map(x => x.k);
  // 不支持的特殊目标
  if (p.unsupported.length) return { ok: false, hard: true, tier: 90, miss: p.unsupported.length, hit, reason: '含一键毕业不处理的特殊词条', plan: p };
  // 秘技 / 总格 / 鸣位不足：同时列出必然残留的灵技，便于判断该换还是减少目标
  if (p.miOver || p.capOver || p.mingShort > 0) {
    // 残留灵技名称
    const lingTx = residualLing.length ? `；残留灵技：${residualLing.map(ypKn).join('、')}` : '';
    // 未选秘技名称
    const miTx = p.foreignMi.length ? `；未选秘技：${p.foreignMi.map(ypKn).join('、')}` : '';
    // 返回容量阻断
    return { ok: false, hard: true, tier: 80, miss: p.mingShort, hit, reason: `少 ${p.mingShort} 个鸣位或总格子不足${lingTx}${miTx}`, plan: p };
  }
  // 未选秘技不能保证被定向顶掉，不列入“可直接毕业”
  if (p.foreignMi.length) return { ok: false, hard: true, tier: 70, miss: p.foreignMi.length, hit, reason: `有未选秘技：${p.foreignMi.map(ypKn).join('、')}`, plan: p };
  // 任何未选灵技都不能由一键毕业保证移除，开跑前要求换干净底子或加入目标
  if (p.foreignLing.length) return { ok: false, hard: true, tier: 60, miss: p.foreignLing.length, hit, reason: `有未选灵技：${p.foreignLing.map(ypKn).join('、')}`, plan: p };
  // 一键毕业不会改变成长 / 资质：不满足成品品质线时不能标为“可直接毕业”
  const quality = ypQualityMissing(s);
  if (quality.length) return { ok: false, hard: true, tier: 50, miss: quality.length, hit, reason: `品质未达成品要求：${ypQualityText(s)}`, quality, plan: p };
  // 可直接执行：还需要补的灵技越少越好，已在底子上的鸣次之
  const residualNote = '';
  const missLing = p.ling.filter(k => !(s.sk || []).some(x => x.k === k)).length;
  // 已有目标鸣数量
  const hitMing = p.mings.filter(k => (s.sk || []).some(x => x.k === k)).length;
  // 返回可行评级
  return { ok: true, hard: false, tier: 0, miss: missLing, hit, hitMing, reason: (missLing ? `还需写 ${missLing} 条灵技` : '目标灵技已齐，可直接准备夺魂') + residualNote, plan: p };
}
// 毕业预算：普通残页按还缺的灵技 + 缺的契逐条算，高级残页按仍是普通的灵技算
function ypGradBudget(base, plan, P0) {
  // 残页表：优先复用调用方已经算好的
  const P = P0 || ypPages();
  // 还缺的灵技
  const missLing = plan.ling.filter(k => !base.sk.some(x => x.k === k));
  // 仍是普通的目标灵技
  const lowLing = plan.ling.filter(k => !base.sk.some(x => x.k === k && x.hi));
  // 契是否还缺
  const qiMiss = !!(plan.qi && !base.sk.some(x => x.k === plan.qi));
  // 还需要普通页的 key
  const normalKeys = missLing.concat(qiMiss ? [plan.qi] : []);
  // 普通页最低需求 / 现有
  const needNormal = normalKeys.length;
  // 现有普通页合计
  const haveNormal = normalKeys.reduce((n, k) => n + ((P[k] && (P[k][0] || 0)) || 0), 0);
  // 高级页最低需求 / 现有
  const needHigh = lowLing.length;
  // 现有高级页合计
  const haveHigh = lowLing.reduce((n, k) => n + ((P[k] && (P[k][1] || 0)) || 0), 0);
  // 入器魂玉
  const jadeNeed = (typeof YAO_BAL !== 'undefined' && YAO_BAL.jade && YAO_BAL.jade.imbue) || 10;
  // 硬缺口：一条普通页都没有（其余逐条缺口算软缺口）
  const hardNormal = needNormal > 0 && haveNormal === 0;
  // 软缺口：普通页或高级页总量不足
  const soft = haveNormal < needNormal || haveHigh < needHigh;
  // 预算签名：目标 / 预算变化时要求重新确认
  const key = [needNormal, haveNormal, needHigh, haveHigh, jadeNeed, plan.ling.join(','), plan.qi, plan.mings.join(',')].join('|');
  // 返回
  return { P, missLing, lowLing, normalKeys, needNormal, haveNormal, needHigh, haveHigh, jadeNeed, hardNormal, soft, key };
}
// 夺魂单次成功率：优先读游戏平衡表，读不到按 2.8.x 的 25%
function ypStealP() {
  // 游戏平衡表
  const F = (typeof YAO_BAL !== 'undefined' && YAO_BAL && YAO_BAL.fuse) || {};
  // 候选字段（不同版本命名不同）
  const p = Number(F.steal);
  // 合法就用游戏的
  if (Number.isFinite(p) && p > 0 && p <= 1) return p;
  // 兜底
  return .25;
}
// 一键毕业按「每条鸣的魂数」估算夺魂成功率
function ypGradMingOdds(plan, base) {
  // 单次成功率
  const p = ypStealP();
  // 只计算当前底子仍缺少的鸣；已拥有的鸣不应把整体成功率乘成 0
  const rows = plan.mings.filter(k => !base || !base.sk.some(x => x.k === k)).map(k => {
    // 带这条鸣、可当副灵的魂
    const n = ypMingSouls(k, base).length;
    // n 只都没抢到的概率是 (1-p)^n
    const ok = n > 0 ? 1 - Math.pow(1 - p, n) : 0;
    // 返回
    return { k, n, ok };
  });
  // 整体成功率：各条鸣互相独立，连乘
  const all = rows.reduce((x, r) => x * r.ok, 1);
  // 返回
  return { p, rows, all };
}
// 鸣的来源：返回来源玩法、说明与一键开刷动作；不是鸣或读不到表时返回 null
function ypMingSrc(k) {
  // 游戏秘技表
  const M = (typeof YAO_MI !== 'undefined' && YAO_MI) ? YAO_MI[k] : null;
  // 不是鸣就没有来源信息
  if (!M || M.kind !== 'ming') return null;
  // 鸣表里的短 key（jersey / c_gate / u_lamp / v_arbiter / taotie）
  const id = M.k;
  // 鸣的详细数据（src 标明来源玩法）
  const D = (typeof YAO_MING !== 'undefined' && YAO_MING) ? YAO_MING[id] : null;
  // 读不到就放弃
  if (!D) return null;
  // 神兽之魂
  if (D.src === 'myth') {
    // 神兽表
    const T = (typeof MYTH !== 'undefined' && MYTH) ? MYTH[id] : null;
    // 神兽名
    const nm = T ? T.n : id;
    // 这只神兽所在的界（最低要打到这一层才会现身）
    const floor = (T && typeof MYTH_REALMS !== 'undefined' && MYTH_REALMS[T.realm]) ? MYTH_REALMS[T.realm].from : 100;
    // 是否击败过它：许愿只对击败过的神兽开放
    const killed = !!(typeof mythAcc === 'function' && mythAcc().kills && mythAcc().kills[id] > 0);
    // 当前心愿
    const w = (typeof mythWish === 'function') ? mythWish() : null;
    // 心愿要满几格
    const need = (typeof MYTH_BAL === 'object' && MYTH_BAL && MYTH_BAL.wish) ? MYTH_BAL.wish.need : 10;
    // 说明：层数、许愿条件、收魂几率
    const detail = `神兽「${nm}」之魂：传奇秘境 ${floor} 层以上守护者 ${killed ? '可许愿定向' : '（先击败一次才能在许愿里选它）'}；击败收魂 8%（真身 16%，保底 12 次）`
      + (killed ? `；当前心愿 ${w && w.k === id ? `${w.n}/${need}` : '未设置'}` : '');
    // 返回
    return { src: 'myth', id, name: nm, floor, detail, act: `myth:${id}`, actLabel: killed ? '设心愿并开秘境' : '开秘境' };
  }
  // 王庭残魂
  if (D.src === 'court') {
    // 王庭首领表
    const B = (typeof RAID_BOSSES !== 'undefined' ? RAID_BOSSES : []).find(x => x.id === id);
    // 首领名
    const nm = B ? B.name : id;
    // 返回
    return { src: 'court', id, name: nm, detail: `王庭残魂：单人 / 团本击败「${nm}」收魂 20%（保底 5 次）`, act: 'raid', actLabel: '打开王庭单人' };
  }
  // 终焉残魂
  if (D.src === 'ultra') {
    // 终焉首领表
    const B = (typeof ULTRA_BOSSES !== 'undefined' ? ULTRA_BOSSES : []).find(x => x.id === id);
    // 首领名
    const nm = B ? B.name : id;
    // 返回
    return { src: 'ultra', id, name: nm, detail: `终焉残魂：超高难本击败「${nm}」收魂 25%（保底 4 次）；可自动选最高战力友军循环挑战`, act: 'ultra', actLabel: '自动刷终焉' };
  }
  // 誓约之魂
  if (D.src === 'vow') {
    // 深渊誓约表
    const B = (typeof ABYSS_LORDS !== 'undefined' ? ABYSS_LORDS : []).find(x => x.id === id);
    // 誓约主名
    const nm = B ? (B.n || B.name) : id;
    // 返回
    return { src: 'vow', id, name: nm, detail: `誓约之魂：深渊击败誓约之主「${nm}」收魂 30%（保底 4 次；和角色绑定，只有该角色能入器）`, act: 'abyss', actLabel: '打开深渊誓约' };
  }
  // 四凶核心：饕餮
  if (D.src === 'core') {
    // 返回
    return { src: 'core', id, name: D.n, detail: '四凶核心：幽冥森罗殿首领饕餮（第 50 层起每 50 层一次）收魂 25%（保底 5 次）', act: 'yin:50', actLabel: '去幽冥第 50 层' };
  }
  // 其他来源
  return null;
}
// 残页来源说明：lo 普通 / hi 高级（朱批）/ qi 契页
function ypPageSrc(kind) {
  // 契页
  if (kind === 'qi') return { detail: '契页：幽冥森罗殿第 50 层首领饕餮 50%；精英击杀 2% / 秘境守护者也会掉随机秘技页；也可用 150 魂玉在炼妖壶里换随机契页', act: 'yin:50', actLabel: '去幽冥刷' };
  // 高级（朱批）
  if (kind === 'hi') return { detail: '高级（朱批）残页：幽冥每通过一层 30% 掉生死簿 / 朱批（其中 15% 是朱批）；精英击杀 2% / 秘境守护者 2 张也可能是朱批', act: 'yin:1', actLabel: '去幽冥刷' };
  // 普通
  return { detail: '普通残页：精英击杀 2% / 秘境守护者 2 张 / 幽冥每通过一层 30%（其中 15% 是朱批）；也可用 12 魂玉换随机普通页', act: 'yin:1', actLabel: '去幽冥刷' };
}
// 一键毕业体检：按流程顺序返回卡点；hard = 条件不满足，不能开跑
function ypGradReady(base0) {
  // 底子：没传就按当前选择
  const base = base0 === undefined ? ypBase() : base0;
  // 残页表
  const P = ypPages();
  // 计划：没底子就空计划
  const plan = base ? ypGradPlan(base) : { ling: [], qi: '', mings: [], room: 0 };
  // 卡点清单
  const items = [];
  // 加入一条卡点
  const add = o => { items.push(o); };
  // 没有底子：后面的检查都没意义
  if (!base) {
    // 加入卡点
    add({ id: 'base', phase: 'ling', hard: true, title: '没有可当主灵的底子', detail: '在「1 提质」里选一只普通妖灵当底子（魂不能当主灵）' });
    // 返回
    return { base: null, plan, P, items, hard: true, soft: false, hostOk: false, jadeOk: false, jadeNeed: 10, odds: { rows: [], all: 1 }, bud: null, askKey: '' };
  }
  // 秘技 / 总格预算：底子 + 目标已经超上限时明确不执行，避免写出被截断的产物
  const sb = ypSlotBudget(base);
  // 底子当前秘技明细，供容量提示直接显示 2/4 与具体旧秘技
  const baseMiNow = base.sk.filter(x => ypIsMi(x.k));
  // 超过上限：列为硬卡点，必须换无秘技底子或减少秘技目标
  if (sb.over) add({ id: 'miover', phase: 'ling', hard: true, title: '底子 + 目标会超过槽位上限', detail: `${sb.msg}；换一只无秘技底子，或减少秘技目标后再执行`, key: 'miover' });
  // 已选特殊类型里，一键毕业只处理契与鸣；其它类型必须走普通方案，不能静默漏掉
  if (plan.unsupported.length) add({ id: 'unsupportedMi', phase: 'ling', hard: true, title: `一键毕业不自动写入：${plan.unsupported.map(ypKn).join('、')}`, detail: '化 / 变 / 诀等特殊词条请用方案页的批命直写 / 合成 / 炼妖；若只想跑灵技、契和鸣，请先从目标里移除这些词条', keys: plan.unsupported });
  // 已选鸣 + 必要秘技 / 灵技排不下：在消耗残页与魂之前直接拦下
  if (plan.mingShort > 0 || plan.miOver || plan.capOver) add({ id: 'mingcap', phase: 'soul', hard: true, title: `当前底子无法完整放入已选目标（少 ${plan.mingShort} 个鸣位）`, detail: `最终秘技 ${plan.miTotal}/${plan.miCap}，已选灵技 ${plan.ling.length} 条，总格上限 ${plan.cap}；底子现有秘技 ${baseMiNow.length}/${plan.miCap}，未选旧秘技：${plan.foreignMi.length ? plan.foreignMi.map(ypKn).join('、') : '无'}。夺魂只加空位、不顶旧秘技；单纯减少鸣只会保留这些旧秘技。请换一只不带未选秘技的底子；若继续培养这只，只能自行用普通批命 / 炼妖等方式尝试腾位，顶掉哪条是随机的，不保证只删孤注`, key: 'mingcap' });
  // 未选秘技无法被定向删除：无论后面是否还有批命，都在消耗残页 / 魂之前拦截
  if (plan.foreignMi.length) add({ id: 'foreignlock', phase: 'ling', hard: true, title: `底子有未选秘技：${plan.foreignMi.map(ypKn).join('、')}`, detail: '一键毕业不能保证批命只顶掉它们，继续跑可能浪费残页后仍留下废秘技。请换一只干净底子；若确实要保留，就把它们加入目标', keys: plan.foreignMi });
  // 任何未选灵技都可能成为最终成品里的杂词条；一键毕业不做随机洗词条，要求开跑前处理干净
  if (plan.foreignLing.length) add({ id: 'foreignling', phase: 'ling', hard: true, title: `底子有 ${plan.foreignLing.length} 条未选灵技：${plan.foreignLing.map(ypKn).join('、')}`, detail: '后续升级不会删除它们，批命顶掉哪条也是随机的。请换一只只带目标灵技的底子；若这些词条确实要保留，就把它们加入目标', keys: plan.foreignLing });
  // 目标里没有基础灵技时，不强制补满 12 条；只有完全没有目标才拦截
  if (!plan.ling.length && !plan.qi && !plan.mings.length && !plan.unsupported.length) add({ id: 'ling0', phase: 'ling', hard: true, title: '没有可执行的目标', detail: '去「0 目标」勾选要写的灵技、契或鸣' });
  // 品质不会被写词条 / 升高级 / 夺魂改变：开跑前直接拦截，避免投入资源后才发现不能入器
  const qualityMissing = ypQualityMissing(base);
  if (qualityMissing.length) add({ id: 'quality', phase: 'imbue', hard: true, title: `当前底子品质未达成品要求：${ypQualityText(base)}`, detail: '批命、升高级、夺魂和入器都不会提高成长 / 资质。请换一只达标的底子，或先通过普通炼妖 / 三只定向合成提升品质，再重新启动毕业。资质检查所有已填下限的维度；成长需勾选“成品达标才收尾 / 入器”', key: 'quality' });
  // 还缺的灵技（身上没有）
  const missLing = plan.ling.filter(k => !base.sk.some(x => x.k === k));
  // 还缺且一张普通残页都没有的灵技
  const noPageLing = missLing.filter(k => !(P[k] && (P[k][0] || 0) > 0));
  // 汇总成一条卡点
  if (noPageLing.length) {
    // 来源说明
    const s = ypPageSrc('lo');
    // 加入
    add({ id: 'pageLing', phase: 'ling', hard: true, title: `缺普通残页：${noPageLing.map(ypKn).join('、')}`, detail: s.detail, act: s.act, actLabel: s.actLabel, keys: noPageLing });
  }
  // 契是可选项：只有玩家明确勾选才检查契页
  if (plan.qi && !base.sk.some(x => x.k === plan.qi) && !(P[plan.qi] && (P[plan.qi][0] || 0) > 0)) {
    // 来源说明
    const s = ypPageSrc('qi');
    // 加入
    add({ id: 'pageQi', phase: 'qi', hard: true, title: `契「${ypKn(plan.qi)}」没有普通残页`, detail: s.detail, act: s.act, actLabel: s.actLabel });
  }
  // 仍是普通的目标灵技
  const lowLing = plan.ling.filter(k => !base.sk.some(x => x.k === k && x.hi));
  // 其中没有高级残页的
  const noHi = lowLing.filter(k => !(P[k] && (P[k][1] || 0) > 0));
  // 汇总成一条卡点：没有朱批就升不满，入器会停在上一阶段
  if (noHi.length) {
    // 来源说明
    const s = ypPageSrc('hi');
    // 加入
    add({ id: 'pageHi', phase: 'up', hard: true, title: `缺高级（朱批）残页：${noHi.map(ypKn).join('、')}`, detail: s.detail, act: s.act, actLabel: s.actLabel, keys: noHi });
  }
  // 每条目标鸣都要有可夺魂的魂
  // 有没有鸣缺魂（缺魂时成功率必然是 0，不再重复提醒）
  let mingMiss = false;
  for (const k of plan.mings) {
    // 已经在底子上就不算缺
    if (base.sk.some(x => x.k === k)) continue;
    // 壶里带这条鸣、能当副灵的魂
    const n = ypMingSouls(k, base).length;
    // 有魂就继续
    if (n > 0) continue;
    // 记下缺魂
    mingMiss = true;
    // 来源
    const s = ypMingSrc(k) || { detail: '壶里没有带这条鸣的魂，残页也抽不到鸣；只能靠对应玩法收魂', act: '', actLabel: '' };
    // 加入卡点
    add({ id: 'ming:' + k, phase: 'soul', hard: true, title: `缺「${ypKn(k)}」的魂`, detail: s.detail, act: s.act, actLabel: s.actLabel, key: k });
  }
  // 宿主
  const hosts = ypHosts();
  // 没有宿主只阻断入器，不阻止先完成写词条 / 升高级 / 夺魂
  if (!hosts.length) add({ id: 'host', phase: 'imbue', hard: false, title: '入器前需要一件白装宿主', detail: '可先执行前面的阶段；到达入器前会暂停，保留底子。准备武器 / 戒指 / 护符 / 副手（未封器灵）后点继续', act: 'gradequip', actLabel: '打开装备 / 背包' });
  // 入器魂玉
  const jadeNeed = (typeof YAO_BAL !== 'undefined' && YAO_BAL.jade && YAO_BAL.jade.imbue) || 10;
  // 够不够
  const jadeOk = A.yao.jade >= jadeNeed;
  // 不够只提醒（可以先跑，入器前会再校验）
  if (!jadeOk) add({ id: 'jade', phase: 'imbue', hard: false, title: `魂玉不够入器（${A.yao.jade}/${jadeNeed}）`, detail: '幽冥每通过一层 +2 魂玉（首领层 +6）；刷够再开始更稳', act: 'yin:1', actLabel: '去幽冥刷' });
  // 夺魂成功率
  const odds = ypGradMingOdds(plan, base);
  // 低于 90% 只提醒，开跑前会要求二次确认；缺魂时已有更具体的卡点，不重复
  if (!mingMiss && odds.rows.length > 0 && odds.all < .9) add({ id: 'odds', phase: 'soul', hard: false, title: `夺魂成功率约 ${Math.round(odds.all * 100)}%`, detail: `每只魂 ${Math.round(ypStealP() * 100)}% 继承鸣，失败只消耗魂；多备几只更稳`, key: 'odds' });
  // 预算（复用原有口径）
  const bud = ypGradBudget(base, plan, P);
  // 二次确认签名（与开始逻辑共用）
  const askKey = bud.key + '|' + odds.rows.map(x => x.n).join(',') + '|' + Math.min(A.yao.jade, bud.jadeNeed);
  // 目标成品种族与底子不一致（只提示事实：毕业流程不含炼妖）
  if (YP.spGoal && base && base.sp !== YP.spGoal) add({ id: 'spgoal', phase: 'imbue', hard: false, title: `底子种族「${yaoSilentName(base.sp)}」≠ 目标成品种族「${yaoSilentName(YP.spGoal)}」`, detail: '毕业流程不做炼妖，成品种族仍是底子种族；炼妖时孩子种族为父母各 50%', key: 'spgoal' });
  // 有没有硬卡点
  const hard = items.some(x => x.hard);
  // 返回
  return { base, plan, P, items, hard, soft: items.some(x => !x.hard), hostOk: !!hosts.length, jadeOk, jadeNeed, odds, bud, askKey };
}
// 面板里能不能直接开一局（战斗中 / 团本 / 终焉里不行）
function ypFarmBusy() {
  // 秘境 / 幽冥
  if (typeof RF !== 'undefined' && RF && RF.on) return '现在正在秘境 / 幽冥里';
  // 王庭团本
  if (typeof RD !== 'undefined' && RD && RD.on) return '现在正在王庭团本里';
  // 终焉本
  if (typeof ULTRA !== 'undefined' && ULTRA && ULTRA.on) return '现在正在终焉本里';
  // 空闲
  return '';
}
// 一键开刷：按卡点直达对应玩法（幽冥 / 传奇秘境 / 王庭 / 终焉 / 深渊）
function ypFarm(v) {
  // 动作串
  const s = String(v || '');
  // 冒号位置
  const i = s.indexOf(':');
  // 动作名
  const kind = i < 0 ? s : s.slice(0, i);
  // 参数
  const arg = i < 0 ? '' : s.slice(i + 1);
  // 秘境 / 幽冥占用：直接走官方退出接口自动结束，不再要求用户手动退
  if (typeof RF !== 'undefined' && RF && RF.on) ypLeaveRift();
  // 退出后仍可能有王庭 / 终焉占用
  const busy = ypFarmBusy();
  // 还有战斗就提示先退出
  if (busy) { YP.note = `${busy}，先退出来再一键开刷`; YP.noteKind = 'bad'; ypRender(); return; }
  // 幽冥：直接开对应层
  if (kind === 'yin') {
    // 没有入口
    if (typeof yinStart !== 'function') { YP.note = '这个版本没有幽冥入口'; YP.noteKind = 'bad'; ypRender(); return; }
    // 最高层
    const best = (typeof S !== 'undefined' && S && S.yin && S.yin.best) || 0;
    // 参数 1 / 空表示从最高层的下一层开始
    const f = Math.max(1, (!arg || +arg === 1) ? (best + 1) : +arg);
    // 开打
    const ok = yinStart(f);
    // 成功：关掉游戏弹窗与面板，直接进战斗
    if (ok) { if (typeof closeModal === 'function') closeModal(); YP.note = `已进入幽冥第 ${f} 层：通关给魂玉 / 残页，首领层还可能掉契页与饕餮之魂`; YP.noteKind = 'good'; ypClose(); return; }
    // 失败
    YP.note = '现在进不了幽冥：需要在主线第 30 阶段后（孟萤开局即可），且不能在战斗 / 团本里'; YP.noteKind = 'bad'; ypRender(); return;
  }
  // 传奇秘境：设心愿 + 层数，再打开秘境面板
  if (kind === 'myth') {
    // 神兽 id
    const k = arg;
    // 神兽表
    const T = (typeof MYTH !== 'undefined' && MYTH) ? MYTH[k] : null;
    // 统一计算目标起始层、可挑战层、自定义上限和最终层
    const plan = ypRiftFloorPlan(k);
    // 无论是挑战层不足还是自定义上限不足，都在改心愿 / 进本前停止
    if (plan.blocked) { YP.note = ypRiftFloorBlockText(plan, T ? T.n : k); YP.noteKind = 'bad'; ypRender(); return; }
    // 最终生效层必须同时满足目标界、可挑战层和自定义上限
    const floor = plan.floor;
    // 许愿是否成功（没击败过会失败）
    let wished = false;
    // 先设心愿：满格换目标也能立刻算成就绪
    if (typeof mythSetWish === 'function') wished = mythSetWish(k);
    // 层数来源
    const bestNow = ypRiftBestNow();
    // 四象深层仍保留高层收益策略
    const deep4 = !!(T && T.realm >= 4 && bestNow >= 150);
    // 基础来源文案
    let floorWhy = YP.riftFloor > 0 ? '手动默认层' : (deep4 ? '四象深层：权重固定，真身 / 结晶 / 经验更多' : '目标界起始层，权重最高且战斗压力更低');
    // 手动层过低、被上限截取时补充实际调整原因
    floorWhy += ypRiftFloorAdjustText(plan);
    // 把层数调到目标层
    if (typeof S !== 'undefined' && S && S.rift) S.rift.pick = Math.min(plan.max, Math.max(1, floor));
    // 存档
    ypSaveGame();
    // 先关面板，再打开秘境面板
    ypClose();
    // 打开秘境
    if (typeof openRift === 'function') openRift();
    // 非逢十层时补一句口径说明，避免误以为层数选错了
    const gateNote = ypRiftGate(floor) ? '' : (wished ? `；${floor} 层是普通层（随机神兽 8%），但心愿满后这里仍必出目标神兽` : `；${floor} 层是普通层（随机神兽 8%，逢十 25%）`);
    // 说明（面板已关，这条提示下次打开还能看到）
    YP.note = wished ? `已把心愿设为「${T ? T.n : k}」并把层数调到 ${floor} 层（${floorWhy}）：每通关一层传奇秘境心愿 +1，满 10 格后下一个守护者必是它${gateNote}`
      : `已把秘境层数调到 ${floor} 层（${floorWhy}）；还没击败过「${T ? T.n : k}」，不能许愿，先刷到它一次再回来设心愿${gateNote}`;
    // 颜色
    YP.noteKind = wished ? 'good' : 'warn';
    // 结束
    return;
  }
  // 王庭：打开单人挑战
  if (kind === 'raid') {
    // 没有入口
    if (typeof raidOpenSolo !== 'function') { YP.note = '这个版本没有王庭单人入口'; YP.noteKind = 'bad'; ypRender(); return; }
    // 关面板
    ypClose();
    // 打开单人挑战
    raidOpenSolo(true);
    // 说明
    YP.note = '已打开王庭单人挑战：选一个难度打对应首领，击败就有 20% 收残魂（保底 5 次）';
    // 颜色
    YP.noteKind = 'good';
    // 结束
    return;
  }
  // 终焉：自动选最高战力友军并循环
  if (kind === 'ultra') {
    // 直接启动自动循环（条件 / 队伍 / 占用都在 ypUltraStart 里校验）
    ypUltraStart();
    // 结束
    return;
  }
  // 深渊：打开誓约
  if (kind === 'abyss') {
    // 没有入口
    if (typeof openAbyss !== 'function') { YP.note = '这个版本没有深渊誓约入口'; YP.noteKind = 'bad'; ypRender(); return; }
    // 关面板
    ypClose();
    // 打开深渊
    openAbyss();
    // 说明
    YP.note = '已打开深渊誓约：击败誓约之主有 30% 收誓约之魂（和当前角色绑定）';
    // 颜色
    YP.noteKind = 'good';
    // 结束
    return;
  }
  // 未知动作
  YP.note = '这个来源暂时不能一键打开，按说明手动前往'; YP.noteKind = 'bad'; ypRender();
}
// 神兽最佳层数：界越低层越浅；读不到神兽表时退回 100
function ypMythFloorOf(k) {
  // 神兽表
  const T = (typeof MYTH !== 'undefined' && MYTH) ? MYTH[k] : null;
  // 表的界序号
  const r = T ? T.realm : 0;
  // 固定表命中就用固定表
  if (YP_MYTH_FLOOR[r]) return YP_MYTH_FLOOR[r];
  // 兜底读游戏界表
  if (T && typeof MYTH_REALMS !== 'undefined' && MYTH_REALMS[r]) return MYTH_REALMS[r].from;
  // 最终兜底
  return 100;
}
// 每个界的神兽名单（用于面板里的固定层数表）
function ypMythFloorGroups() {
  // 没有神兽表就返回空
  if (typeof MYTH === 'undefined' || !MYTH) return [];
  // 逐界收集
  return [0, 1, 2, 3, 4].map(r => {
    // 这一界的神兽 key
    const keys = Object.keys(MYTH).filter(k => MYTH[k] && MYTH[k].realm === r);
    // 界名
    const nm = (typeof MYTH_REALMS !== 'undefined' && MYTH_REALMS[r]) ? MYTH_REALMS[r].n : `界 ${r + 1}`;
    // 返回：层数 / 界名 / 神兽名
    return { realm: r, floor: ypMythFloorOf(keys[0] || ''), name: nm, keys, names: keys.map(k => MYTH[k].n) };
  }).filter(x => x.keys.length);
}
// 自动退出秘境 / 幽冥（含深渊誓约 / 远征）：走官方 riftQuit，按失败结算，不返还钥匙
function ypLeaveRift() {
  // 不在秘境里
  if (typeof RF === 'undefined' || !RF || !RF.on) return false;
  // 官方退出入口
  if (typeof riftQuit === 'function') riftQuit();
  // 兜底：直接标记退出并结算
  else { RF.quit = true; if (typeof riftEnd === 'function') riftEnd(false); }
  // 退出时的结算弹窗顺手关掉，避免挡住后面要开的玩法
  if (typeof closeModal === 'function' && typeof document !== 'undefined') {
    // 弹窗节点
    const m = document.getElementById('modal');
    // 开着才关
    if (m && m.classList.contains('on')) closeModal();
  }
  // 已退出
  return true;
}
// 刷新当前资源：清掉壶 / 选材 / 批命 / 自检 / 进度缓存，按当前存档重算
function ypRefresh() {
  // 壶指纹失效
  ypPotDirty();
  // 上次重画看到的 id 集合哈希清空
  ypPotTouchFull = '';
  // 底子候选缓存
  ypBasesCk = ''; ypBasesOut = null;
  // 最优材料缓存
  ypBestCk = ''; ypBestVal = null;
  // 批命棘轮缓存
  ypBookRatCk = ''; ypBookRatVal = null;
  // 合成缓存
  ypSynthCk = ''; ypSynthVal = null;
  // 自检缓存
  ypSelfCk = ''; ypSelfVal = null;
  // 进度材料缓存
  ypProgCk = ''; ypProgVal = null; ypProgAt = 0;
  // 资质 / 数值基准缓存
  ypAptDimKey = ''; ypAptDimVal = null; ypValKey = ''; ypValBase = 0;
  // 凑资源运行中手动刷新：下一拍强制完整复查，不等待 25 局节点
  if (YP.mi && YP.mi.on) {
    // 清除计划缓存与复查局数，确保下一拍重新读取全部页 / 魂
    YP.mi.forceCheck = true;
    YP.mi.recheckAt = 0;
    // 若定时器异常缺失，手动刷新也尝试恢复同一条任务链
    if (!YP.mi.timer && typeof ypMiSchedule === 'function') ypMiSchedule(600);
  }
  // 方案标记重算
  YP.replan = true;
  // 蒙特卡洛 / 不可行原因缓存
  YP.mc = null; YP.mcKey = ''; YP.why = false;
  // 说明
  YP.note = '已刷新：魂玉 / 金币 / 朱砂 / 壶与残页按当前存档重读';
  // 颜色
  YP.noteKind = 'good';
  // 重画
  ypRender();
}
// 终焉友军：自己 + 战力最高的 3 位可用影子队友（官方 ultraCandidates 的 eff 口径）
function ypUltraPick() {
  // 官方候选
  const list = (typeof ultraCandidates === 'function') ? ultraCandidates() : [];
  // 自己
  const self = list.find(c => c && c.self && c.ok) || null;
  // 其他可用队友，按面板战力从高到低
  const others = list.filter(c => c && c.ok && !c.self).sort((a, b) => (b.eff || 0) - (a.eff || 0));
  // 4 人队：自己固定 1 号位，再取最强 3 位
  const party = (self ? [self] : []).concat(others.slice(0, 3));
  // 返回
  return { list, self, others, party };
}
// 开始终焉自动循环：先校验入口与队伍，再进入循环拍
function ypUltraStart() {
  // 状态
  const U = YP.ultra;
  // 已经在跑
  if (U.on) return;
  // 一键毕业并行：不再拦截（炼妖壶写词条与副本循环互不依赖），只在提示里区分
  const gradParallel = !!(YP.grad.on || YP.grad.paused);
  // 炼妖 / 批命在跑时不并行
  if (YP.running || YP.bw > 0) { YP.note = '先暂停炼妖或批命写入，再开终焉循环'; YP.noteKind = 'bad'; ypRender(); return; }
  // 王庭团本里不能开终焉
  if (typeof RD !== 'undefined' && RD && RD.on) { YP.note = '现在正在王庭团本里，先退出再开终焉循环'; YP.noteKind = 'bad'; ypRender(); return; }
  // 没解锁：所有无副作用校验都必须先于退出秘境 / 幽冥
  if (typeof ultraUnlocked === 'function' && !ultraUnlocked()) { YP.note = '终焉本还没解锁：先通关永夜王庭普通难度'; YP.noteKind = 'bad'; ypRender(); return; }
  // 没有官方入口
  if (typeof ultraStart !== 'function') { YP.note = '这个版本没有终焉入口'; YP.noteKind = 'bad'; ypRender(); return; }
  // 队伍
  const pick = ypUltraPick();
  // 可用友军不足 4 人
  if (pick.party.length < 4) { YP.note = `可用友军不足：需要自己 + 3 位 ${typeof LEVEL_CAP !== 'undefined' ? LEVEL_CAP : 70} 级新规则角色（当前 ${pick.party.length} 人）`; YP.noteKind = 'bad'; ypRender(); return; }
  // 已经在终焉里：只接管当前局，不重开
  if (typeof ULTRA !== 'undefined' && ULTRA && ULTRA.on) { YP.note = '已经在终焉本里：这一局打完后会自动接着开下一局'; YP.noteKind = 'warn'; }
  // 秘境 / 幽冥占用：确认可以启动终焉后才退出，避免校验失败仍按失败结算退出
  if (typeof RF !== 'undefined' && RF && RF.on) { ypLeaveRift(); YP.note = '已自动退出秘境 / 幽冥，继续开终焉循环'; YP.noteKind = 'warn'; }
  // 初始化循环
  U.on = true; U.done = 0; U.fail = 0; U.timer = 0; U.seenOn = false; U.stopReq = false; U.stop = ''; U.owner = S; U.last = null;
  // 本轮跳过统计
  U.skipped = 0; U.skipLog = []; U.waitSince = 0; U.waitKind = '';
  // 记开始时是否已经首通
  U.cleared0 = !!(typeof A !== 'undefined' && A && A.ultra && A.ultra.cleared);
  // 次数合法化：0 = 一直跑
  U.count = Math.max(0, Math.min(999, Math.floor(+U.count || 0)));
  // 状态
  U.state = '准备开始第 1 轮';
  // 说明
  YP.note = `终焉自动循环开始：自己 + ${pick.party.slice(1).map(c => c.name).join('、')}；${U.count ? `计划 ${U.count} 轮` : '持续到手动停止'}`
    + (gradParallel ? '；一键毕业继续在后台跑，进度分别在浮动条 / 过程页显示' : '');
  // 颜色
  YP.noteKind = 'good';
  // 关面板，避免遮住战斗；保留一键毕业后台运行
  ypClose(true);
  // 浮动停止条
  ypUltraFloat();
  // 开跑
  ypUltraTick();
}
// 界面「打完退出」统一入口：面板与浮动条共用，停止原因保持一致
function ypUltraStopByUi() {
  // 打完当前局再停
  ypUltraStop('手动停止');
}
// 完全退出本局并停止循环（官方 ultraLeave）：本周已击败首领保留，本局当前首领奖励放弃
function ypUltraForceLeave() {
  // 状态
  const U = YP.ultra;
  // 没在跑
  if (!U.on) return;
  // 先停循环
  U.on = false; U.stopReq = false; U.stop = '手动退出本局'; U.waitSince = 0; U.waitKind = '';
  // 清定时器
  if (U.timer) { clearTimeout(U.timer); U.timer = 0; }
  // 剧情开着先关掉，交给官方 onClose 继续结算
  if (typeof storySession !== 'undefined' && storySession && typeof storyClose === 'function') storyClose();
  // 官方退出接口：没在终焉里就不调用
  if (typeof ultraLeave === 'function' && typeof ULTRA !== 'undefined' && ULTRA && ULTRA.on) ultraLeave();
  // 状态
  U.state = '已停止：手动退出本局';
  // 说明
  YP.note = '已退出本局并停止终焉循环：本周已击败的首领保留，本局当前首领奖励放弃';
  // 颜色
  YP.noteKind = 'warn';
  // 浮动条
  ypUltraFloat();
  // 面板开着才重画
  if (YP.open) ypRender();
}
// 终焉浮动条：独立挂 body，面板关掉 / 战斗 / 剧情里都能点到
// 终焉状态一句话：浮动条和面板共用，避免两处文案不一致
function ypUltraStateText() {
  // 状态
  const U = YP.ultra;
  // 没在跑：区分从未开始 / 上次怎么停的
  if (!U.on) return U.stop ? ('已停止：' + U.stop) : '未开始';
  // 已请求停止：本局结束后停
  if (U.stopReq) return '已请求打完退出：本局结束后停';
  // 运行中：用 tick 写的具体状态
  return U.state || '进行中';
}
// 终焉浮动条层级：面板打开时压到面板之下（避免遮住面板底部按钮），关面板恢复高于游戏 UI
function ypUltraFloatZ() {
  // 节点
  const el = document.getElementById('yp-ultra-float');
  // 没有就不用管
  if (!el) return;
  // 面板（#yfp）z-index 是 2147483000；面板开着就降到它下面
  el.style.zIndex = (typeof YP !== 'undefined' && YP.open) ? '2147482990' : '2147483600';
}
// 自动跳过当前剧情：官方 storySkip / storyClose，记录类型与次数
function ypUltraSkipStory(reason) {
  // 状态
  const U = YP.ultra;
  // 没开循环 / 关了自动跳过
  if (!U.on || !U.skipStory) return false;
  // 没有剧情会话
  if (typeof storySession === 'undefined' || !storySession) return false;
  // 当前会话
  const ss = storySession;
  // 类型 id
  const id = ss.id || '';
  // 标题
  const title = (ss.s && ss.s.n) || '';
  // 官方跳过是否成功
  let ok = false;
  // 优先走官方 storySkip（写已读 / 走 onClose）
  if (typeof storySkip === 'function') { try { ok = storySkip(); } catch (e) { ok = false; } }
  // 官方跳过没成功：点官方「跳过剧情」按钮
  if (!ok && typeof document !== 'undefined') {
    // 官方按钮
    const b = document.querySelector('#story [data-act="skip"]');
    // 点它
    if (b && typeof b.click === 'function') { b.click(); ok = true; }
  }
  // 还没关：直接走官方退场（会触发 onClose）
  if (typeof storyClose === 'function' && typeof storySession !== 'undefined' && storySession) storyClose();
  // 计数
  U.skipped++;
  // 记录类型
  U.skipLog.push(id + (title ? '·' + title : ''));
  // 只留最近 12 条
  if (U.skipLog.length > 12) U.skipLog.shift();
  // 状态
  U.state = `已自动跳过剧情：${title || id || '未知'}`;
  // 刷新浮动条
  ypUltraFloat();
  // 成功
  return true;
}
// 等待兜底：同一类等待超过 ms 就强制停循环，并在浮动条提示卡在哪
function ypUltraWait(kind, label, ms) {
  // 状态
  const U = YP.ultra;
  // 没在跑
  if (!U.on) return true;
  // 当前时间
  const now = Date.now();
  // 换了等待类型：重新计时
  if (U.waitKind !== kind) { U.waitKind = kind; U.waitSince = now; U.state = label; ypUltraFloat(); return false; }
  // 等了多久
  const sec = Math.max(0, Math.floor((now - U.waitSince) / 1000));
  // 还没超时：更新提示
  if (now - U.waitSince < (ms || 30000)) { U.state = `${label}（${sec}s）`; ypUltraFloat(); return false; }
  // 超时：强制停循环（不强行关游戏弹窗，避免误关结局）
  ypUltraStop(`卡在${label}超过 ${Math.floor((ms || 30000) / 1000)} 秒`, true);
  // 已停
  return true;
}
// 终焉循环一拍：先处理局末，再自动跳过剧情，最后开下一局
function ypUltraTick() {
  // 状态
  const U = YP.ultra;
  // 没在跑
  if (!U.on) { ypUltraFloat(); return; }
  // 面板开着且停在方案页时顺便刷状态（节流重画，保住滚动位置）
  if (YP.open && YP.step === 2 && !YP.tuoMode) ypRenderSoon();
  // 清旧定时器
  if (U.timer) { clearTimeout(U.timer); U.timer = 0; }
  // 排下一拍
  const next = (ms) => { U.timer = setTimeout(ypUltraTick, ms); ypUltraFloat(); };
  // 换角色：停
  if (S !== U.owner) return ypUltraStop('角色已切换');
  // 逻辑入口被关：停
  if (typeof ultraUnlocked === 'function' && !ultraUnlocked()) return ypUltraStop('终焉本未解锁');
  // 进了秘境 / 幽冥：停，避免两套自动互相抢
  if (typeof RF !== 'undefined' && RF && RF.on) return ypUltraStop('检测到秘境 / 幽冥，循环已停');
  // 进了王庭团本（非终焉）：停
  if (typeof RD !== 'undefined' && RD && RD.on && !(typeof ULTRA !== 'undefined' && ULTRA.on)) return ypUltraStop('检测到王庭团本，循环已停');
  // 一局结束：先处理，哪怕结算 / 结局剧情开着，避免首通结局被跳过或永远等
  if (U.seenOn && !(typeof ULTRA !== 'undefined' && ULTRA && ULTRA.on)) {
    // 清标记
    U.seenOn = false;
    // 轮数 +1
    U.done++;
    // 结果
    const r = (typeof ULTRA !== 'undefined' && ULTRA) ? ULTRA.result : null;
    // 记最近一局
    U.last = r ? { win: !!r.win, kills: r.kills || 0, wipes: r.wipes || 0, elapsed: r.elapsed || 0 } : { win: false, kills: 0, wipes: 0, elapsed: 0 };
    // 成功清失败连击
    if (U.last.win) U.fail = 0; else U.fail++;
    // 首通：保留结局 / 名字输入，停循环
    const firstClear = !!(r && r.win && r.full && !U.cleared0);
    // 首通：不关剧情、不关弹窗，直接停
    if (firstClear) {
      // 清定时器
      if (U.timer) { clearTimeout(U.timer); U.timer = 0; }
      // 清运行态
      U.on = false; U.seenOn = false; U.stopReq = false; U.waitSince = 0; U.waitKind = '';
      // 停止原因
      U.stop = '首通记录已保存：先看完结局';
      // 状态
      U.state = '已停止：首通记录已保存';
      // 说明
      YP.note = '首通记录已保存：结局看完后点「开始循环」可继续刷残魂（之后会自动跳过剧情）';
      // 颜色
      YP.noteKind = 'good';
      // 浮动条
      ypUltraFloat();
      // 重画
      if (YP.open) ypRender();
      // 结束
      return;
    }
    // 非首通：结局剧情开着就自动跳过；关了自动跳过则停下等玩家看
    if (typeof storySession !== 'undefined' && storySession) {
      // 自动跳过
      if (U.skipStory) ypUltraSkipStory('局末结局');
      // 没开自动跳过：停，保留剧情
      else { ypUltraStop('局末剧情未跳过（自动跳过已关）'); return; }
    }
    // 官方刻名弹窗：必须玩家输入名字，无法自动推进；停下并说明
    if (typeof document !== 'undefined' && document.getElementById('ultraName')) {
      // 停下循环，保留输入框
      return ypUltraStop('等待刻名：请写下第五个名字后再点「开始循环」');
    }
    // 关掉结算弹窗，准备下一局（剧情还在播时 GAME.running 为 false，上面已经处理）
    if (r && typeof closeModal === 'function' && typeof document !== 'undefined' && !(typeof storySession !== 'undefined' && storySession)) {
      // 弹窗节点
      const m = document.getElementById('modal');
      // 开着才关
      if (m && m.classList.contains('on')) closeModal();
      // 清官方结算态
      if (typeof ULTRA !== 'undefined' && ULTRA) ULTRA.result = null;
    }
    // 次数到了：停
    if (U.count && U.done >= U.count) return ypUltraStop(`已完成 ${U.done} 轮`);
    // 用户点了停止：当前局打完就停
    if (U.stopReq) return ypUltraStop('已按请求停止');
    // 失败不继续：停
    if (!U.contFail && !U.last.win) return ypUltraStop('本局失败，已按设置停止');
    // 连续 3 轮失败：停
    if (U.fail >= 3) return ypUltraStop('连续 3 轮失败，已停止');
    // 准备下一局
    U.state = `第 ${U.done + 1} 轮准备中`;
    // 清等待计时
    U.waitSince = 0; U.waitKind = '';
    // 给游戏一点时间收尾
    next(1200);
    // 结束这一拍
    return;
  }
  // 游戏暂停 / 剧情：剧情优先走官方 skip；没有剧情就按暂停 / 弹窗兜底
  if (typeof GAME !== 'undefined' && GAME && GAME.running === false) {
    // 首通结局保护（极端情况：上一拍没看到 ULTRA.on）
    if (typeof storySession !== 'undefined' && storySession && !U.cleared0 && typeof A !== 'undefined' && A && A.ultra && A.ultra.cleared) {
      ypUltraStop('首通结局已保存，先看完');
      return;
    }
    // 剧情会话
    if (typeof storySession !== 'undefined' && storySession) {
      // 自动跳过
      if (U.skipStory) { ypUltraSkipStory('运行中剧情'); U.waitSince = 0; U.waitKind = ''; next(400); return; }
      // 没开自动跳过：等玩家，超时停
      if (ypUltraWait('story', '等待剧情（自动跳过已关）', 30000)) return;
      next(800); return;
    }
    // 没有剧情：先处理首领结算弹窗（有些情况下游戏暂停会让官方自动继续的计时停下来）
    const modalOnPause = typeof document !== 'undefined' && document.getElementById('modal') && document.getElementById('modal').classList.contains('on');
    // 首领结算：直接走官方继续
    if (typeof ULTRA !== 'undefined' && ULTRA && ULTRA.loot && modalOnPause) {
      // 官方继续函数
      if (typeof ultraContinue === 'function') ultraContinue();
      // 状态
      U.state = '已自动继续首领结算';
      // 半秒后再看
      next(400);
      // 结束
      return;
    }
    // 没有剧情：可能是暂停菜单 / 未知弹窗，超时停
    if (ypUltraWait('pause', '等待剧情 / 暂停 / 弹窗', 30000)) return;
    next(800); return;
  }
  // 有进展：清等待计时
  U.waitSince = 0; U.waitKind = '';
  // 角色倒地：等复活，超时停
  if (typeof R !== 'undefined' && R && R.hero && R.hero.dead > 0) {
    if (ypUltraWait('dead', '等待角色复活', 30000)) return;
    next(600); return;
  }
  // 正在战斗：官方会在首领之间自动继续，这里只等
  if (typeof ULTRA !== 'undefined' && ULTRA && ULTRA.on) {
    // 标记这一局已经开始
    U.seenOn = true;
    // 首领结算弹窗：官方 contT 秒后自动继续，超过 15 秒说明卡住
    const modalOn = typeof document !== 'undefined' && document.getElementById('modal') && document.getElementById('modal').classList.contains('on');
    // 有结算弹窗
    if (ULTRA.loot && modalOn) {
      // 等待并兜底
      if (ypUltraWait('loot', '等待首领结算自动继续', 15000)) return;
    } else {
      // 没弹窗：清等待
      U.waitSince = 0; U.waitKind = '';
      // 状态
      U.state = `第 ${U.done + 1} 轮战斗中`;
    }
    // 一秒后再看
    next(1000);
    // 结束这一拍
    return;
  }
  // 没有在战斗：清掉上一局残留的结算弹窗（避免挡住开新局）
  if (typeof ULTRA !== 'undefined' && ULTRA && ULTRA.result) {
    // 弹窗节点
    const m = (typeof document !== 'undefined') ? document.getElementById('modal') : null;
    // 开着才关
    if (m && m.classList.contains('on') && typeof closeModal === 'function') closeModal();
    // 清官方结算态
    ULTRA.result = null;
  }
  // 检查条件后开一局
  const pick = ypUltraPick();
  // 队伍不够：停
  if (pick.party.length < 4) return ypUltraStop('可用友军不足 4 人');
  // 开打：官方终焉入口缺失时不能硬调，否则会抛错（交给下方的开不起来分支收尾）
  const ok = typeof ultraStart === 'function' ? ultraStart(pick.party.map(c => c.slot), 0) : false;
  // 开不起来：停（避免无限重试）
  if (!ok) return ypUltraStop('终焉本开不起来（可能仍在战斗 / 团本 / 秘境里）');
  // 状态
  U.state = `第 ${U.done + 1} 轮已开打`;
  // 清等待
  U.waitSince = 0; U.waitKind = '';
  // 一秒后再看
  next(1000);
}
// 停止终焉循环：普通点击只停后续轮次；force=true 用于卡死兜底，立即停调度
function ypUltraStop(reason, force) {
  // 状态
  const U = YP.ultra;
  // 没在跑
  if (!U.on) { ypUltraFloat(); return; }
  // 战斗中默认不打断：标记当前局打完停；force 则立即停调度
  if (!force && typeof ULTRA !== 'undefined' && ULTRA && ULTRA.on) {
    // 记停止请求
    U.stopReq = true;
    // 状态
    U.state = '当前局打完后停止';
    // 说明
    YP.note = '已停止终焉循环：当前这一局打完就不再开下一局（想立刻退出用浮动条「马上退出」）';
    // 颜色
    YP.noteKind = 'warn';
    // 浮动条立即反馈
    ypUltraFloat();
    // 重画
    if (YP.open) ypRender();
    // 结束
    return;
  }
  // 清定时器
  if (U.timer) { clearTimeout(U.timer); U.timer = 0; }
  // 清运行态
  U.on = false; U.seenOn = false; U.stopReq = false; U.waitSince = 0; U.waitKind = '';
  // 停止原因
  U.stop = reason || '';
  // 状态
  U.state = reason ? ('已停止：' + reason) : '已停止';
  // 关掉残留结算弹窗（剧情暂停 / 刻名输入时不关，避免打断结局）
  if (typeof ULTRA !== 'undefined' && ULTRA && ULTRA.result && typeof closeModal === 'function' && typeof document !== 'undefined' && (typeof GAME === 'undefined' || !GAME || GAME.running !== false) && !document.getElementById('ultraName')) {
    // 弹窗节点
    const m = document.getElementById('modal');
    // 开着才关
    if (m && m.classList.contains('on')) closeModal();
    // 清官方结算态
    ULTRA.result = null;
  }
  // 说明
  YP.note = '终焉循环已停止' + (reason ? `：${reason}` : '');
  // 颜色
  YP.noteKind = 'warn';
  // 浮动条
  ypUltraFloat();
  // 重画
  if (YP.open) ypRender();
}
// 是否逢十层（统一口径）：层数从 1 开始，10 / 20 / ... 为逢十；0 = 自动推荐，不算具体层
function ypRiftGate(lv) {
  // 转成数字，空值按 0 处理
  const n = +lv || 0;
  // 只有正整数且能被 10 整除才算逢十（小数不算）
  return Number.isInteger(n) && n > 0 && n % 10 === 0;
}
// 当前角色最高秘境层 / 可挑战上限（官方 riftBest / riftPickMax，角色级）
function ypRiftBestNow() {
  // 有官方函数就用官方口径
  if (typeof riftBest === 'function') return Math.max(0, Math.floor(riftBest() || 0));
  // 退回存档字段：新规则 best2，旧规则 best
  const r = (typeof S !== 'undefined' && S && S.rift) ? S.rift : {};
  // 新规则标记
  const nr = (typeof isNewRules === 'function') ? isNewRules() : true;
  // 记录值
  return Math.max(0, Math.floor((nr ? r.best2 : r.best) || 0));
}
// 可挑战上限：官方允许比最高纪录高 1 层
function ypRiftMaxNow() {
  // 官方函数优先
  if (typeof riftPickMax === 'function') return Math.max(1, Math.floor(riftPickMax() || 1));
  // 退回最高 +1
  return Math.max(1, ypRiftBestNow() + 1);
}
// 心愿是否已满：满 10 格且击败过这只神兽，下一只够格守护者必是它
function ypMythReadyFor(k) {
  // 数据不全
  if (!k || typeof MYTH === 'undefined' || !MYTH[k] || typeof mythWish !== 'function' || typeof mythAcc !== 'function') return false;
  // 心愿
  const w = mythWish();
  // 需要格数
  const need = (typeof MYTH_BAL === 'object' && MYTH_BAL && MYTH_BAL.wish) ? MYTH_BAL.wish.need : 10;
  // 击败记录
  const kills = mythAcc().kills || {};
  // 满格且击败过才算就绪
  return !!(w && w.k === k && w.n >= need && kills[k] > 0);
}
// 普通掉落封顶层：官方 RULES2.rift.capFloor（默认 46，等效第 100 阶段）
function ypRiftCapFloor() {
  // 官方配置
  const c = (typeof RULES2 === 'object' && RULES2 && RULES2.rift && RULES2.rift.capFloor) || 46;
  // 至少 1 层
  return Math.max(1, Math.floor(c));
}
// 单只神兽的推荐层：低界无论心愿是否就绪都优先起始层；只有四象深层保留高层收益策略
function ypOptimalRiftFloor(k) {
  // 当前最高 / 可挑战
  const best = ypRiftBestNow(), max = ypRiftMaxNow();
  // 不是神兽：取普通掉落封顶层，封顶后只多结晶 / 巅峰经验
  const gate = (typeof MYTH !== 'undefined' && MYTH && MYTH[k]) ? ypMythFloorOf(k) : 0;
  // 没目标
  if (!gate) return Math.max(1, Math.min(best || 1, ypRiftCapFloor()));
  // 建议层统一向下取整到 10 的倍数，且不低于目标界起始层
  const snap = v => ypRiftSnapFloor(v, gate);
  // 四象：140 起权重固定，150 起 30% 真身（收魂 16%、双倍神话掉落），取最高稳定层（向下取整）
  if (MYTH[k].realm >= 4 && best >= 150) return snap(Math.min(best, max));
  // 低界 / 心愿已就绪：起始层目标权重最高、怪物最弱，不再为了结晶和经验默认冲深层
  return gate;
}
// 统一计算秘境最终选层：手动默认层或推荐层 → 抬到目标起始层 → 受可挑战层和自定义上限约束
function ypRiftFloorPlan(k, gateOverride) {
  // 目标界起始层；多目标展示时可显式传入最高起始层
  const gate = gateOverride == null ? ypMythFloorOf(k) : Math.max(0, Math.floor(+gateOverride || 0));
  // 官方允许挑战的最高层
  const max = ypRiftMaxNow();
  // 自定义上限：0 表示不额外限制
  const cap = ypRiftFloorClamp(typeof YP !== 'undefined' ? YP.riftMaxFloor : 0);
  // 实际可用天花板取可挑战层与自定义上限的较小值
  const ceiling = cap > 0 ? Math.min(max, cap) : max;
  // 手动默认层：0 表示使用推荐层
  const manual = ypRiftFloorClamp(typeof YP !== 'undefined' ? YP.riftFloor : 0);
  // 自动推荐只负责基础策略，不在此处提前应用自定义上限
  const rec = gate > 0 ? (k ? ypOptimalRiftFloor(k) : gate) : ypOptimalRiftFloor(k);
  // 本次原始请求层
  const requested = manual > 0 ? manual : rec;
  // 是否因为低于目标起始层而需要抬高
  const raised = gate > 0 && requested < gate;
  // 是否被自定义上限截取
  const customCapped = cap > 0 && requested > cap && cap <= max;
  // 没有自定义上限或上限不低于可挑战层时，是否被可挑战层截取
  const challengeCapped = requested > max && (!cap || cap >= max);
  // 先保证不低于目标界，再同时应用可挑战层和自定义上限
  const floor = Math.max(1, Math.min(max, cap > 0 ? cap : max, Math.max(gate, requested || gate, 1)));
  // 上限低于目标起始层：即使心愿已满也不会遇到目标，必须停止而不是偷偷换层
  const blocked = gate > 0 && ceiling < gate;
  // 返回统一选层结果和调整原因
  return { gate, max, cap, ceiling, manual, rec, requested, raised, customCapped, challengeCapped, floor, blocked };
}
// 选层被抬高或截取时的补充说明
function ypRiftFloorAdjustText(p) {
  // 没有调整时返回空串
  if (!p) return '';
  // 可用天花板低于目标起始层：本次不会进本，不能显示成已经抬到或压到某个有效层
  if (p.blocked) return '；可用层数上限低于目标起始层，已阻止启动';
  // 低于目标起始层：说明实际会抬到哪里
  if (p.raised) return `；低于目标起始层，已抬到 ${p.gate} 层`;
  // 自定义上限生效：说明最终层来自上限
  if (p.customCapped) return `；超过选层上限，已压到 ${p.floor} 层`;
  // 可挑战层生效：说明最终层来自进度上限
  if (p.challengeCapped) return `；超过当前可挑战层，已压到 ${p.floor} 层`;
  // 无调整
  return '';
}
// 上限不足时的统一停止文案，区分进度不足和自定义上限过低
function ypRiftFloorBlockText(p, name) {
  // 目标显示名
  const who = name || '目标神兽';
  // 自定义上限和挑战进度都不足：两个条件都要说明
  if (p.cap > 0 && p.cap < p.gate && p.max < p.gate) return `「${who}」只在秘境 ${p.gate} 层以上出现；当前可挑战 ${p.max} 层、选层上限 ${p.cap} 层，都低于目标起始层 ${p.gate}。先把最高纪录推到 ${Math.max(p.gate - 1, 1)} 层，再把选层上限设到至少 ${p.gate} 层或 0（不限制）`;
  // 仅自定义上限不足：提示调高上限，不要求冲层
  if (p.cap > 0 && p.cap < p.gate) return `「${who}」只在秘境 ${p.gate} 层以上出现；当前选层上限 ${p.cap} 层低于目标起始层 ${p.gate}，已停止以免刷不到目标。请把上限设到至少 ${p.gate} 层或 0（不限制）`;
  // 其余情况是可挑战进度不足
  return `「${who}」只在秘境 ${p.gate} 层以上出现，你现在最高只能进 ${p.max} 层；先把秘境最高纪录打到 ${Math.max(p.gate - 1, 1)} 层，再回来一键凑`;
}
// 某只神兽在指定层的「每只守护者出现率」百分比（含 25% / 8% 换算）
function ypMythSharePct(k, lv) {
  // 神兽表
  const M = (typeof MYTH !== 'undefined' && MYTH) ? MYTH[k] : null;
  // 不是神兽
  if (!M) return 0;
  // 目标界
  const realm = M.realm;
  // 当前层所在界
  const cur = Math.max(0, Math.min(4, Math.floor((lv - 100) / 10)));
  // 深层从 140 开始
  const deep = lv >= 140;
  // 每界只数
  const per = { 0: 0, 1: 0, 2: 0, 3: 0, 4: 0 };
  // 逐只累加
  for (const x in MYTH) if (MYTH[x] && MYTH[x].realm >= 0) per[MYTH[x].realm]++;
  // 深层权重
  const W = [1, 1, 1.5, 2, 4.5];
  // 该只占每次神兽刷新的比例
  let share = 0;
  // 深层：按界权重 / 界内只数
  if (deep) share = (W[realm] / 10) / per[realm];
  // 同界：当前界总权重 60%（山野 100%）
  else if (realm === cur) share = (realm === 0 ? 1 : .6) / per[realm];
  // 低界：剩余 40% 由低界均分
  else if (realm < cur) share = (.4 / cur) / per[realm];
  // 高于当前界：不会出现
  else return 0;
  // 逢十 25%，普通 8%（口径统一走 ypRiftGate）
  const p = ypRiftGate(lv) ? .25 : .08;
  // 返回百分比
  return share * p * 100;
}
// 方案页展示用：当前最高 + 推荐层 + 依据（多目标取最高起始层）
function ypRiftInfo() {
  // 最高 / 可挑战
  const best = ypRiftBestNow(), max = ypRiftMaxNow();
  // 普通掉落封顶层
  const cap = ypRiftCapFloor();
  // 目标列表（去重）
  const targets = [];
  // 当前心愿目标
  const w = (typeof mythWish === 'function') ? mythWish() : null;
  // 有心愿先放进去
  if (w && w.k && typeof MYTH !== 'undefined' && MYTH[w.k]) targets.push({ k: w.k, floor: ypMythFloorOf(w.k), name: MYTH[w.k].n });
  // 当前底子
  const base = (typeof G !== 'undefined' && G && G.baseId) ? ypSoulById(G.baseId) : null;
  // 从方案里缺魂的鸣反推神兽来源
  if (base) {
    // 方案
    const plan = ypGradPlan(base);
    // 逐条缺魂的鸣
    for (const k of plan.mings) {
      // 底子已有就不缺
      if (base.sk.some(x => x.k === k)) continue;
      // 来源
      const s = ypMingSrc(k);
      // 只收秘境神兽
      if (!s || s.src !== 'myth' || typeof MYTH === 'undefined' || !MYTH[s.id]) continue;
      // 去重
      if (targets.some(x => x.k === s.id)) continue;
      // 加入
      targets.push({ k: s.id, floor: ypMythFloorOf(s.id), name: MYTH[s.id].n });
    }
  }
  // 没有目标：普通掉落封顶层
  if (!targets.length) {
    // 无目标时也允许手动默认层和上限参与最终层数计算
    const plan = ypRiftFloorPlan('', 0);
    // 普通掉落推荐层
    const rec = plan.rec;
    // 返回无目标状态；没有神兽起始层，因此不触发目标界阻断
    return { best, max, cap, rec, final: plan.floor, plan, capLow: false, blocked: false, why: `普通掉落 ${cap} 层封顶：再高只多深渊结晶 / 巅峰经验，词条和残页不涨`, gate: 0, targets };
  }
  // 单目标：按目标界 + 心愿状态算
  if (targets.length === 1) {
    // 单目标
    const t = targets[0];
    // 统一选层结果：rec 是策略推荐，final 是考虑手动层和上限后的实际层
    const plan = ypRiftFloorPlan(t.k);
    // 策略推荐层
    const rec = plan.rec;
    // 自定义上限是否低于目标起始层
    const capLow = plan.cap > 0 && plan.cap < t.floor;
    // 起始层出现率
    const pg = +ypMythSharePct(t.k, t.floor).toFixed(2);
    // 最高层出现率
    const pb = best > t.floor ? +ypMythSharePct(t.k, best).toFixed(2) : 0;
    // 挑战进度或自定义上限不足
    if (plan.blocked) {
      // 两种限制同时存在时使用统一说明
      const why = ypRiftFloorBlockText(plan, t.name);
      // 返回阻断状态，界面单独显示红色警告
      return { best, max, cap, rec: t.floor, final: plan.floor, plan, capLow, blocked: true, why, gate: t.floor, targets };
    }
    // 心愿就绪：低界也优先起始层，避免为了额外资源承受深层战斗压力
    if (ypMythReadyFor(t.k)) return { best, max, cap, rec, final: plan.floor, plan, capLow, blocked: false, why: `心愿「${t.name}」已就绪：目标必出，但仍优先 ${t.floor} 层起始层，怪物更弱且目标权重更高；想刷深层资源可手填更高默认层`, gate: t.floor, targets };
    // 四象深层
    if (MYTH[t.k].realm >= 4 && best >= 150) return { best, max, cap, rec, final: plan.floor, plan, capLow, blocked: false, why: `四象 140 起权重固定（140 层约 ${pg}%/守护者，${best} 层约 ${pb}%）；150 起 30% 真身（收魂 16%、双倍神话掉落），推荐最高稳定层`, gate: t.floor, targets };
    // 其他界
    return { best, max, cap, rec, final: plan.floor, plan, capLow, blocked: false, why: `${t.floor} 层约 ${pg}% / 守护者；${best > t.floor ? `${best} 层约 ${pb}%（${(pg / (pb || 1)).toFixed(1)} 倍差距）；` : ''}起始层权重最高且战斗压力更低${best > t.floor ? '，再往上只会稀释目标权重' : ''}`, gate: t.floor, targets };
  }
  // 多目标：取最高起始层，保证每只都能出现
  const gate = Math.max(...targets.map(x => x.floor));
  // 多目标统一按最高起始层推荐，不套用某一只的深层策略
  const plan = ypRiftFloorPlan('', gate);
  // 自定义上限是否低于共同起始层
  const capLow = plan.cap > 0 && plan.cap < gate;
  // 挑战进度或自定义上限不足
  if (plan.blocked) {
    // 统一阻断说明
    const why = ypRiftFloorBlockText(plan, '这些目标');
    // 返回阻断状态
    return { best, max, cap, rec: gate, final: plan.floor, plan, capLow, blocked: true, why, gate, targets };
  }
  // 多目标统一按最高起始层刷：高层守护者池也含低界神兽，可顺带刷出低层目标
  return { best, max, cap, rec: gate, final: plan.floor, plan, capLow, blocked: false, why: `${gate} 层能同时容下这些神兽；高层池也含低界神兽，一键凑会先按 ${gate} 层刷，低层目标有概率顺带出`, gate, targets };
}
// 阶段中文名
const YP_GRAD_PHASE = { ling: '写灵技', qi: '写契', up: '升高级', soul: '夺魂补鸣', imbue: '入器', done: '完成' };
// 毕业流程当前状态一句话
function ypGradStateTx() {
  // 状态
  const G = YP.grad;
  // 暂停：带上原因，离开过程页 / 关闭面板可区分
  if (G.paused) return '已暂停' + (G.pauseWhy ? `（${G.pauseWhy}）` : '');
  // 运行中
  if (G.on) return '毕业中 · ' + (YP_GRAD_PHASE[G.phase] || '准备');
  // 已结束
  return '已结束';
}
// 入器后核对宿主实际位置：优先按宿主 id，id 不可用时只接受唯一的最终词条完全匹配
function ypGradFindImbued(hostId, finalSk) {
  // 装备栏与背包都可能存放成品；每一项记录来源和槽位
  const entries = [];
  // 装备栏对象可能是 ring1 / ring2 等键
  if (typeof S !== 'undefined' && S && S.equip) {
    for (const [slot, it] of Object.entries(S.equip)) if (it) entries.push({ where: 'equip', slot, it });
  }
  // 背包数组
  if (typeof S !== 'undefined' && S && Array.isArray(S.inv)) {
    for (const it of S.inv) if (it) entries.push({ where: 'bag', slot: '', it });
  }
  // 判断装备上的器灵是否包含本次最终词条；快照为空时只要求存在器灵
  const hasFinalSk = it => {
    // 必须有器灵词条数组
    if (!it.ling || !Array.isArray(it.ling.sk)) return false;
    // 没有快照可比对时，至少确认已经入器
    if (!Array.isArray(finalSk) || !finalSk.length) return true;
    // 最终每条 key / 高低档都必须存在，避免只凭宿主 id 误认未生效装备
    return finalSk.every(s => it.ling.sk.some(z => z.k === s.k && !!z.hi === !!s.hi));
  };
  // 先用入器前宿主 id + 器灵词条精确匹配
  if (hostId) {
    const byId = entries.find(x => x.it.id === hostId && hasFinalSk(x.it));
    if (byId) return byId;
  }
  // 没有最终词条快照时不能做唯一性兜底匹配
  if (!Array.isArray(finalSk) || !finalSk.length) return null;
  // 词条完全一致的候选必须唯一，避免把另一件相同成品误认成本次产物
  const same = entries.filter(x => {
    // 必须已经入器
    if (!x.it.ling || !Array.isArray(x.it.ling.sk)) return false;
    // 长度一致
    if (x.it.ling.sk.length !== finalSk.length) return false;
    // 每条 key 与高低档都一致
    return finalSk.every(s => x.it.ling.sk.some(z => z.k === s.k && !!z.hi === !!s.hi));
  });
  // 唯一候选才返回
  return same.length === 1 ? same[0] : null;
}
// 当前结果页是否仍展示最近一次毕业汇总：进入新流程或改目标后，旧汇总只保留在内存供诊断
function ypGradResultCurrent() {
  // 读取毕业状态
  const G = YP.grad;
  // 只有毕业收尾后的 done 阶段才算当前结果
  return !!(G && G.result && G.phase === 'done');
}
// 目标 / 底子变化时作废尚未结束的毕业会话：只停流程，不自动消耗资源，也不删除已有进度
function ypGradCancelForConfig(reason) {
  // 读取毕业状态
  const G = YP.grad;
  // 没有运行或暂停中的会话时无需处理
  if (!G || (!G.on && !G.paused)) return;
  // 令牌 +1，作废已排队的毕业动作
  G.tok++;
  // 清掉下一拍定时器，避免旧会话继续推进
  if (G.timer) { clearTimeout(G.timer); G.timer = 0; }
  // 退出运行与暂停态，旧 G.ling / G.mings / G.targetKeys 不再允许直接续跑
  G.on = false; G.paused = false; G.phase = ''; G.pauseWhy = '';
  // 记录作废原因，供诊断与界面提示
  G.stop = reason || '目标或底子已修改，旧毕业计划已作废';
  // 明确告诉用户需要重新启动；当前底子与已写词条都会保留
  YP.note = `${G.stop}；确认当前配置后请重新点「下一步：执行」`;
  YP.noteKind = 'warn';
}
// 作废旧毕业结果的页面归属：不删除快照，避免诊断丢失，但不能与新一轮普通结果混显
function ypGradInvalidateResult() {
  // 读取毕业状态
  const G = YP.grad;
  // 仅当前展示中的毕业结果需要退出 done 归属
  if (G && G.phase === 'done') {
    // 清空阶段，底部恢复普通结果操作
    G.phase = '';
    // 清空停止原因，避免下一轮误读旧原因
    G.stop = '';
  }
}
// 汇总快照：入器后底子已消耗，用入器前保存的词条兜底
function ypGradSnapshot() {
  // 状态
  const G = YP.grad;
  // 实时底子
  const base = G.baseId ? ypSoulById(G.baseId) : null;
  // 词条：优先实时，其次入器前快照
  const sk = base ? base.sk : (G.finalSk || []);
  // 灵技
  const ling = sk.filter(x => !ypIsMi(x.k));
  // 秘技
  const mi = sk.filter(x => ypIsMi(x.k));
  // 鸣
  const mings = mi.filter(x => ypIsMing(x.k));
  // 返回
  return {
    name: G.name,
    total: sk.length,
    lingN: ling.length,
    lingHi: ling.filter(x => x.hi).length,
    qiN: mi.filter(x => ypIsQiKey(x.k)).length,
    mingN: mings.length,
    // 最终实际保留的鸣，不能把启动时的目标列表当成已经成功
    mings: mings.map(x => ypKn(x.k)),
    // 本次夺魂成功的次数单独展示，便于核对“目标 4 条”与“新成功几条”
    mingGain: G.mingGain ? G.mingGain.slice() : [],
    mingFail: G.mingFail.slice(),
    soulTry: G.soulTry,
    soulOk: G.soulOk,
    soulFail: G.soulFail,
    soulUsed: G.used.soul,
    pages: G.used.pages,
    pagesHi: G.used.hi,
    jade: G.used.jade,
    gold: G.used.gold,
    imbued: G.imbued || '',
    hostSlot: G.hostSlot || '',
    imbueWhere: G.imbueWhere || '',
    // 入器失败但保留了最终词条快照
    finalOnly: !G.imbued && !!(G.finalSk && G.finalSk.length),
    // 产物是否还在壶里（入器成功 / 被别处消耗时为 false）
    baseAlive: !!base,
    // 产物 id（结果页收藏按钮用）
    baseId: base ? base.id : '',
    // 产物名字（产物不在时也能显示）
    baseName: base ? yaoName(base) : '',
    // 是否已收藏（收藏后批量超度 / 自动超度 / 批量炼妖都不会动它）
    kept: !!(base && base.keep),
    stop: G.stop || '',
  };
}
// 结束毕业：落汇总、清定时器、切结果页
function ypGradFinish(reason) {
  // 状态
  const G = YP.grad;
  // 已经结束过就不再重复
  if (G.phase === 'done' && !G.on) return;
  // 停循环
  G.on = false; G.paused = false;
  // 清定时器
  if (G.timer) { clearTimeout(G.timer); G.timer = 0; }
  // 阶段
  G.phase = 'done';
  // 停止原因
  G.stop = reason || '';
  // 失败 / 中止时产物仍在壶里：按「停止时自动收藏」设置直接收藏，避免被批量超度清掉
  const keepBase = G.baseId ? ypSoulById(G.baseId) : null;
  // 还在壶里、还没收藏、且用户允许自动收藏
  if (keepBase && !keepBase.keep && YP.autoKeep) ypKeep(keepBase);
  // 汇总快照：先保留产物 id / 位置，供结果页收藏与查看
  G.result = ypGradSnapshot();
  // 已入器或产物被别处消耗：清掉方案页当前底子选择，避免下一轮继续引用不存在的 id
  // 手动停止 / 写入失败时产物仍在壶里，必须保留 YP.baseId 以便继续处理
  if (G.result && !G.result.baseAlive) {
    // 只清当前选择，不重置目标 / 档位 / 方案；G.result 仍保留上一轮快照
    YP.baseId = null;
    YP.basePinnedId = '';
    // 同步清掉材料 id，避免下一轮沿用旧材料
    YP.mateId = null;
  }
  // 说明
  YP.note = reason ? ('一键毕业停止：' + reason) : '一键毕业完成，见下方汇总';
  // 颜色
  YP.noteKind = reason ? 'bad' : 'good';
  // 正常完成给个音效
  if (!reason && typeof sfx === 'function') sfx('legend');
  // 进结果页
  YP.step = 4;
  // 记到过的最远步骤
  YP.reached = 4;
  // 壶内容变了
  ypPotDirty();
  // 重画
  ypRender();
}
// 重置毕业状态：读档 / 重新开始时清掉所有会话态
function ypGradReset() {
  // 状态
  const G = YP.grad;
  // 令牌 +1：已排队的一步直接作废
  G.tok++;
  // 清定时器
  if (G.timer) { clearTimeout(G.timer); G.timer = 0; }
  // 运行态
  G.on = false; G.paused = false; G.phase = '';
  // 底子与计划
  G.baseId = ''; G.name = ''; G.ling = []; G.qi = ''; G.mings = [];
  // 进度
  G.mingDone = []; G.mingFail = []; G.steps = 0; G.fps = {}; G.fpLast = ''; G.fpRun = 0;
  // 暂停原因
  G.pauseWhy = '';
  // 预算确认态
  G.gradAsk = false; G.gradAskKey = '';
  // 资源计数
  G.used = { pages: 0, hi: 0, soul: 0, jade: 0, gold: 0 };
  // 夺魂计数
  G.soulTry = 0; G.soulOk = 0; G.soulFail = 0;
  // 每条鸣已消耗的魂数，用于单条鸣的安全阀
  G.soulByMing = {};
  // 结束态与入器核对信息
  G.stop = ''; G.imbued = ''; G.hostId = ''; G.hostSlot = ''; G.imbueWhere = ''; G.mingGain = [];
  // 开跑时锁定的宿主 id：运行中不再跟随面板上的改动
  G.hostPick = '';
  G.result = null; G.finalSk = null; G.upShort = 0; G.paint = 0;
}
// 夺魂前资源安全阀：返回 true 表示已停
function ypGradGuard() {
  // 安全阀关
  if (!YP.guard.on) return false;
  // 单次费用
  const cost = ypFuseCostSafe();
  // 魂玉低于下限
  if (A.yao.jade - cost.jade < YP.guard.jade) { ypGradFinish(`安全阀：夺魂后魂玉将低于 ${YP.guard.jade}`); return true; }
  // 金币低于下限
  if (cost.gold > 0 && S.gold - cost.gold < YP.guard.gold) { ypGradFinish(`安全阀：夺魂后金币将低于 ${ypNum(YP.guard.gold)}`); return true; }
  // 通过
  return false;
}
// 夺魂安全阀：按目标鸣条数与实际夺魂概率，算出单条鸣允许消耗的魂数上限
function ypGradSoulCap(G, base, ming) {
  // 夺魂概率：优先用游戏给出的实际值，缺失时沿用 25% 兜底
  const p = typeof ypStealP === 'function' ? Math.max(.01, Math.min(1, ypStealP())) : .25;
  // 还缺的鸣条数：只统计本次开跑的目标鸣，已拿到或底子自带的都不算
  const n = Math.max(1, G.mings.filter(k => !G.mingDone.includes(k) && !base.sk.some(x => x.k === k)).length);
  // 整体成功率 = 每条成功率^n ≥ 0.9，每条允许的失败概率 q 满足 (1-q)^n = 0.9
  const allowedFail = 1 - Math.pow(0.9, 1 / n);
  // 1-p 的幂次降到 q 以下即可；向上取整保证整体成功率不低于 90%
  const need = Math.max(1, Math.ceil(Math.log(allowedFail) / Math.log(1 - p)));
  // 已为这条鸣消耗过的不再计入新配额
  const used = (G.soulByMing || {})[ming] || 0;
  // 允许的消耗上限：命数之外再多给 1 只余量，避免概率边缘反复补一只
  return Math.max(1, need + 1 - used);
}
// 阶段：补齐已选基础灵技
function ypGradLing(G, base) {
  // 还没有上身的目标灵技（普通即可）
  const miss = G.ling.filter(k => !base.sk.some(x => x.k === k));
  // 齐了 → 写契；没有选契时由写契阶段继续跳到升高级
  if (!miss.length) { G.phase = 'qi'; return true; }
  // 残页表
  const P = ypPages();
  // 有普通残页的缺口
  const ok = miss.filter(k => P[k] && (P[k][0] || 0) > 0);
  // 一条都没页
  if (!ok.length) { ypGradFinish(`灵技还缺「${miss.map(ypKn).join('、')}」，且没有对应普通残页`); return false; }
  // 全部词条都画押：批命没有任何可顶掉的条目，继续写只会白耗残页
  if (base.sk.length && !ypUnlockedN(base)) { ypGradFinish('所有词条都画押了，批命无法改写'); return false; }
  // 按残页数量降序，先写存量多的
  ok.sort((a, b) => (P[b][0] || 0) - (P[a][0] || 0));
  // 写一条普通
  const r = yaoBook(base.id, ok[0], 0);
  // 游戏拒绝
  if (r && r.err) { ypGradFinish('批命写入被拒：' + r.err); return false; }
  // 计数
  G.used.pages++;
  // 壶内容与底子候选缓存都已改变；强制下一次读取新词条，避免最后一条后画面停在旧状态
  ypPotDirty();
  ypBasesCk = ''; ypBasesOut = null; ypResumeCk = '';
  // 继续
  return true;
}
// 阶段：写 1 条契
function ypGradQi(G, base) {
  // 没配置契就跳过
  if (!G.qi) { G.phase = 'up'; return true; }
  // 已经带上
  if (base.sk.some(x => x.k === G.qi)) { G.phase = 'up'; return true; }
  // 灵技先补齐（写契可能顶掉一条灵技）
  if (G.ling.some(k => !base.sk.some(x => x.k === k))) { G.phase = 'ling'; return true; }
  // 全部词条都画押：换不了
  if (base.sk.length && !ypUnlockedN(base)) { ypGradFinish('所有词条都画押了，写不进契'); return false; }
  // 残页表
  const P = ypPages();
  // 没有普通残页
  if (!P[G.qi] || !(P[G.qi][0] > 0)) { ypGradFinish(`契「${ypKn(G.qi)}」没有普通残页`); return false; }
  // 写契
  const r = yaoBook(base.id, G.qi, 0);
  // 游戏拒绝
  if (r && r.err) { ypGradFinish('写契被拒：' + r.err); return false; }
  // 计数
  G.used.pages++;
  // 壶内容变了
  ypPotDirty();
  // 写契可能顶掉灵技：回灵技阶段补
  G.phase = 'ling';
  // 继续
  return true;
}
// 阶段：把已选灵技升成高级（100% 成功、不顶词条）
function ypGradUp(G, base) {
  // 仍是普通的灵技
  const lo = base.sk.filter(x => !ypIsMi(x.k) && !x.hi && G.ling.includes(x.k));
  // 都升完了 → 夺魂
  if (!lo.length) { G.phase = 'soul'; return true; }
  // 残页表
  const P = ypPages();
  // 有高级残页的那条
  const able = lo.find(x => P[x.k] && (P[x.k][1] || 0) > 0);
  // 高级残页用完：不能带着普通灵技入器，直接收尾并保留底子
  if (!able) { G.upShort = lo.length; ypGradFinish(`有 ${lo.length} 条灵技缺高级残页，已停止（底子未入器）`); return false; }
  // 升一条
  const r = yaoBook(base.id, able.k, 1);
  // 游戏拒绝：同样不能假装升满，直接收尾
  if (r && r.err) { G.upShort = lo.length; ypGradFinish('升高级被拒：' + r.err + '；已停止（底子未入器）'); return false; }
  // 计数：高级残页
  G.used.pages++; G.used.hi++;
  // 壶内容变了
  ypPotDirty();
  // 继续
  return true;
}
// 阶段：夺魂补鸣（每次 25%，失败只损失魂）
function ypGradSoul(G, base) {
  // 底子已有的鸣算完成
  for (const k of G.mings) if (!G.mingDone.includes(k) && base.sk.some(x => x.k === k)) G.mingDone.push(k);
  // 还没处理的鸣
  const todo = G.mings.filter(k => !G.mingDone.includes(k));
  // 开跑时的目标快照；不能用运行中可能被修改的新勾选来判断
  const targetKeys = G.targetKeys || [];
  // 进入夺魂后不会再有批命替换：未选秘技若仍在，必然保留到成品
  const foreignNow = base.sk.filter(x => ypIsMi(x.k) && targetKeys.indexOf(x.k) < 0).map(x => x.k);
  // 未选灵技在升级 / 夺魂阶段也不会被删除，必须在消耗魂之前停止
  const foreignLingNow = base.sk.filter(x => !ypIsMi(x.k) && targetKeys.indexOf(x.k) < 0).map(x => x.k);
  // 两类计划外词条一起报告
  const foreignAll = [...foreignNow, ...foreignLingNow];
  // 在消耗第一只魂之前停止；已经夺魂过的情况下也不会继续扩大消耗
  if (foreignAll.length) {
    // 记录停止原因
    ypGradFinish(`未选词条仍在：${foreignAll.map(ypKn).join('、')}；后续升级 / 夺魂不会顶掉它们，已停止且未入器。请换干净底子，或把确实要保留的条目加入目标`);
    // 不进入夺魂 / 入器
    return false;
  }
  // 都处理完了：有失败鸣就不入器
  if (!todo.length) {
    // 缺鸣：保留底子，说明未入器
    if (G.mingFail.length) { ypGradFinish(`有 ${G.mingFail.length} 条鸣未拿到，已停止（底子未入器）；已保留底子，补魂后可重跑`); return false; }
    // 全部拿到才进下一步
    G.phase = 'imbue';
    // 继续
    return true;
  }
  // 秘技达到当前实际上限：夺魂不会顶旧词条，继续试只会白白消耗魂
  const miCapNow = ypMiCap(base);
  // 已满：逐条记原因并停止
  if (ypMiN(base) >= miCapNow) {
    // 逐条记原因
    for (const k of todo) G.mingFail.push({ k, why: `秘技已满 ${miCapNow} 条，夺魂不会顶掉旧秘技` });
    // 不入器
    ypGradFinish(`秘技已满 ${miCapNow} 条，仍有 ${todo.length} 条鸣未拿到；已停止，未消耗魂（底子未入器）；请换底子或减少目标后重跑`);
    // 结束
    return false;
  }
  // 总条数满
  const cap = ypCapN(base);
  // 到上限：加不进新鸣，直接收尾
  if (base.sk.length >= cap) {
    // 逐条记原因
    for (const k of todo) G.mingFail.push({ k, why: `总条数已到 ${cap} 条上限` });
    // 不入器
    ypGradFinish(`总条数已到 ${cap} 条上限，仍有 ${todo.length} 条鸣未拿到；已停止（底子未入器）；已保留底子，补魂后可重跑`);
    // 结束
    return false;
  }
  // 当前要抢的鸣
  const ming = todo[0];
  // 壶里带这条鸣的魂
  const souls = ypMingSouls(ming, base);
  // 没魂可抢：换下一条鸣
  if (!souls.length) { G.mingFail.push({ k: ming, why: '壶里没有带这条鸣的魂' }); G.mingDone.push(ming); return true; }
  // 安全阀
  if (ypGradGuard()) return false;
  // 单条鸣的消耗上限：按实际夺魂概率与剩余条数算命数，避免一条难抢的鸣把整壶魂烧光
  const mingCap = ypGradSoulCap(G, base, ming);
  // 这条鸣已经消耗过多少只魂
  const mingUsed = (G.soulByMing || {})[ming] || 0;
  // 超过单条上限：换下一条鸣，不要把所有魂都烧在这一条上
  if (mingUsed >= mingCap) {
    // 记录失败原因
    G.mingFail.push({ k: ming, why: `已消耗 ${mingUsed} 只魂仍未抢到（上限 ${mingCap} 只）` });
    // 标记完成，换下一条
    G.mingDone.push(ming);
    // 说明
    YP.note = `夺魂失败：这条鸣已用 ${mingUsed} 只魂仍未抢到，换下一条鸣（${ypKn(ming)}）`;
    YP.noteKind = '';
    // 继续
    return true;
  }
  // 次数上限按开跑目标的备魂总量计算，并保留 12 次余量；避免较多鸣被固定 60 次提前截断
  const soulCap = Math.max(60, G.mings.reduce((n, k) => n + ypMiSoulNeed(k), 0) + 12);
  // 超过安全上限
  if (G.soulTry >= soulCap) { ypGradFinish(`夺魂超过 ${soulCap} 次仍未补满；已停止（底子未入器）；已保留底子，补魂后可重跑`); return false; }
  // 夺魂前资源
  const j0 = A.yao.jade, g0 = S.gold;
  // 真炼：魂当副灵，结果永远是主灵副本
  const r = yaoFuse(base.id, souls[0].id);
  // 次数与消耗
  G.soulTry++; G.used.soul++;
  // 记到这条鸣的消耗计数
  if (!G.soulByMing) G.soulByMing = {};
  G.soulByMing[ming] = mingUsed + 1;
  // 实际扣的魂玉
  G.used.jade += Math.max(0, j0 - A.yao.jade);
  // 实际扣的金币
  G.used.gold += Math.max(0, g0 - S.gold);
  // 出错
  if (!r || r.err) { ypGradFinish('夺魂失败：' + ((r && r.err) || '未知错误') + '；已停止（底子未入器）；已保留底子，补魂后可重跑'); return false; }
  // 换底子 id（旧主灵已被移除）；同步面板底子，后续阶段与界面都用新 id
  G.baseId = r.child.id;
  // 面板选中的底子同步到新副本
  YP.baseId = r.child.id;
  // 壶内容变了
  ypPotDirty();
  // 抢到了
  if (r.steal) {
    // 成功计数与本次实际获得的鸣
    G.soulOk++;
    if (!G.mingGain) G.mingGain = [];
    G.mingGain.push(ming);
    // 标记完成
    G.mingDone.push(ming);
    // 说明
    YP.note = `夺魂成功：拿到「${ypKn(ming)}」`;
    YP.noteKind = 'good';
  } else {
    // 失败计数
    G.soulFail++;
    // 还有同鸣的魂就下一拍继续试
    if (!ypMingSouls(ming, r.child).length) { G.mingFail.push({ k: ming, why: '同鸣的魂已用完仍未抢到' }); G.mingDone.push(ming); }
    // 说明
    YP.note = `夺魂失败：魂已消耗，换下一只重试（${ypKn(ming)}）`;
    YP.noteKind = '';
  }
  // 继续
  return true;
}
// 阶段：入器
function ypGradImbue(G, base) {
  // 宿主候选
  const hosts = ypHosts();
  // 开跑时锁定了宿主：锁定值失效就不猜，停下来让玩家确认，避免入器进错装备
  if (G.hostPick && !hosts.some(x => x.id === G.hostPick)) {
    ypGradPause('开跑时选定的宿主已不在背包里（可能被消耗或卖掉）；请重新选择宿主后继续');
    return false;
  }
  // 指定或第一件：优先用开跑时锁定的宿主，避免面板中途改宿主影响本轮
  const host = (G.hostPick && hosts.find(x => x.id === G.hostPick))
    || (YP.hostId && hosts.find(x => x.id === YP.hostId))
    || hosts[0];
  // 没有宿主：暂停在入器前，保留毕业状态与底子；准备装备后从原阶段继续
  if (!host) { ypGradPause('缺少白装宿主，请准备武器 / 戒指 / 护符 / 副手后继续'); return false; }
  // 入器前复核：缺高级灵技 / 缺鸣 / 缺契都不入器，保住底子
  const missLing = G.ling.filter(k => !base.sk.some(x => x.k === k && x.hi));
  // 目标鸣是否都已拿到
  const missMing = G.mings.filter(k => !base.sk.some(x => x.k === k));
  // 契是否已写入
  const missQi = G.qi && !base.sk.some(x => x.k === G.qi);
  // 入器前最后检查未选秘技：即使执行流程被跳过，也不能把夹带废秘技的产物入器
  const targetKeys = G.targetKeys || [];
  // 计划外秘技列表
  const extraMi = base.sk.filter(x => ypIsMi(x.k) && targetKeys.indexOf(x.k) < 0).map(x => x.k);
  // 计划外灵技列表：不能把未勾选的杂灵技带进最终成品
  const extraLing = base.sk.filter(x => !ypIsMi(x.k) && targetKeys.indexOf(x.k) < 0).map(x => x.k);
  // 拼复核说明
  const miss = [];
  // 缺高级
  if (missLing.length) miss.push(`缺高级灵技 ${missLing.map(k => ypKn(k)).join('、')}`);
  // 缺鸣
  if (missMing.length) miss.push(`缺鸣 ${missMing.map(k => ypKn(k)).join('、')}`);
  // 缺契
  if (missQi) miss.push(`缺契 ${ypKn(G.qi)}`);
  // 有未选秘技同样不入器
  if (extraMi.length) miss.push(`存在未选秘技 ${extraMi.map(k => ypKn(k)).join('、')}`);
  // 有未选灵技同样不入器
  if (extraLing.length) miss.push(`存在未选灵技 ${extraLing.map(k => ypKn(k)).join('、')}`);
  // 入器前再次检查品质，防止面板外换了底子或配置后沿用旧计划
  const qualityText = ypQualityText(base);
  if (qualityText) miss.push(`品质未达要求（${qualityText}）`);
  // 有缺口就停止；缺鸣时明确提示底子已保留、补魂后能重跑
  if (miss.length) { ypGradFinish(`入器前复核未通过：${miss.join('；')}；已停止（底子未入器）${missMing.length ? '；已保留底子，补魂后可重跑' : ''}`); return false; }
  // 魂玉需求
  const need = (typeof YAO_BAL !== 'undefined' && YAO_BAL.jade && YAO_BAL.jade.imbue) || 10;
  // 魂玉不够
  if (A.yao.jade < need) { ypGradFinish(`魂玉不够入器（需要 ${need}）`); return false; }
  // 誓约之魂不能入器
  if (typeof yaoBoundElse === 'function' && yaoBoundElse(base)) { ypGradFinish('誓约之魂和别的角色立过约，不能入器'); return false; }
  // 入器后妖灵会消失：先保存最终词条
  G.finalSk = base.sk.map(x => ({ k: x.k, hi: x.hi }));
  // 执行入器：官方入器接口缺失时按失败处理，不能静默当成已入器
  const r = typeof yaoImbue === 'function' ? yaoImbue(base.id, host.id) : { err: '这个版本没有入器接口' };
  // 失败
  if (!r || r.err) { ypGradFinish('入器失败：' + ((r && r.err) || '未知错误')); return false; }
  // 记装备名、入器前宿主与部位
  G.imbued = r.it ? ypItemLabel(r.it) : ypItemLabel(host);
  G.hostId = host.id || '';
  G.hostSlot = host.t || '';
  // 立即核对装备栏 / 背包；找不到时不把“已核对入器”当成事实
  const found = ypGradFindImbued(G.hostId, G.finalSk);
  // 位置描述：装备栏具体槽位、背包，或游戏返回成功但暂未核对到
  G.imbueWhere = found ? (found.where === 'equip' ? `equip:${found.slot}` : 'bag') : 'unknown';
  // 底子已经进了装备
  G.baseId = '';
  // 收尾
  ypGradFinish('');
  // 结束
  return false;
}
// 灵技/契阶段的缺口指纹：同一「阶段 + 缺口集合」反复出现，说明在互相顶词条
function ypGradFp(G, base) {
  // 只检测写灵技 / 写契这两个会互相顶掉的阶段
  if (G.phase !== 'ling' && G.phase !== 'qi') return '';
  // 还缺的灵技（排序保证指纹稳定）
  const missLing = G.ling.filter(k => !base.sk.some(x => x.k === k)).sort();
  // 契是否还缺
  const missQi = G.qi && !base.sk.some(x => x.k === G.qi) ? 1 : 0;
  // 指纹
  return G.phase + '|' + missLing.join(',') + '|' + missQi;
}
// 推进一个原子动作：返回 false 表示流程已结束
function ypGradStep() {
  // 状态
  const G = YP.grad;
  // 实时底子：每拍按 id 重新取，绝不复用上一拍的旧对象
  const base = ypSoulById(G.baseId);
  // 不见了
  if (!base) { ypGradFinish('底子不见了（可能被别处消耗）'); return false; }
  // 循环检测：指纹 = phase + 缺口灵技排序串 + 契是否缺
  const fp = ypGradFp(G, base);
  // 写灵技 / 写契阶段
  if (fp) {
    // 连续相同指纹计数：状态没有推进就累加
    if (fp === G.fpLast) G.fpRun = (G.fpRun || 0) + 1;
    // 指纹变了：说明有推进，从 1 重新数
    else { G.fpLast = fp; G.fpRun = 1; }
    // 累计该指纹出现次数（诊断用，能抓到「两态来回切换」）
    const n = (G.fps[fp] || 0) + 1;
    // 记下
    G.fps[fp] = n;
    // 连续 40 次推进仍是同一缺口，或同一指纹累计 80 次：灵技和契在互相顶，继续写只会烧残页
    if (G.fpRun > 40 || n > 80) {
      ypGradFinish(`写灵技 / 写契循环：同一缺口状态连续 ${G.fpRun} 次、累计 ${n} 次，已停止（底子未入器）`);
      return false;
    }
  } else {
    // 离开这两个阶段就清掉计数，避免把正常阶段算进来
    G.fps = {}; G.fpLast = ''; G.fpRun = 0;
  }
  // 动作数 +1
  G.steps++;
  // 超过安全上限
  if (G.steps > 3000) { ypGradFinish('动作数超过安全上限，已停止'); return false; }
  // 按阶段分发
  if (G.phase === 'ling') return ypGradLing(G, base);
  // 写契
  if (G.phase === 'qi') return ypGradQi(G, base);
  // 升高级
  if (G.phase === 'up') return ypGradUp(G, base);
  // 夺魂
  if (G.phase === 'soul') return ypGradSoul(G, base);
  // 入器
  if (G.phase === 'imbue') return ypGradImbue(G, base);
  // 未知阶段
  ypGradFinish('未知阶段：' + G.phase);
  // 结束
  return false;
}
// 毕业循环：每拍推进最多 3 个动作，然后让出事件循环
function ypGradTick() {
  // 状态
  const G = YP.grad;
  // 不在跑
  if (!G.on) return;
  // 不在过程页（拓印模式 / 其他页 / 面板关掉）就暂停，避免不可见地继续消耗
  if (!YP.open || YP.step !== 3 || YP.tuoMode) { ypGradPause('离开过程页'); return; }
  // 本拍令牌
  const tok = G.tok;
  // 每拍都检查同 id 妖灵的词条 / 画押等字段，不能只在手动刷新时发现最后一条已写入
  ypPotTouch();
  // 同步异常兜底：必须能收尾，否则按钮会永久卡住
  try {
    // 一拍做 3 个动作
    for (let i = 0; i < 3 && G.on && G.phase !== 'done'; i++) {
      // 推进一个动作
      if (!ypGradStep()) break;
    }
  } catch (e) {
    // 出错收尾
    ypGradFinish('毕业流程出错：' + ((e && e.message) || e));
  }
  // 已停止或令牌变了：不再排队
  if (!G.on || tok !== G.tok) return;
  // 没结束：节流重画后排下一步
  if (G.phase !== 'done') {
    // 每次写入 / 夺魂后都强制重画；同时保留 150ms 节流，避免拖慢连续动作
    const changed = G.potSig !== ypPotSig();
    // 记录本次壶指纹
    G.potSig = ypPotSig();
    // 有变化或距上次重画超过 150ms 就立即刷新，最后一条完成后不再停在旧界面
    if (changed || Date.now() - (G.paint || 0) > 150) { G.paint = Date.now(); ypRender(); }
    // 排下一步
    G.timer = setTimeout(ypGradTick, 0);
  }
}
// 开始一键毕业
function ypGradStart() {
  // 概率实验会回滚壶与资源，禁止毕业流程与其并发
  if (YP.expBusy) { YP.note = '概率对照实验运行中，请先等待实验结束'; YP.noteKind = 'bad'; ypRender(); return; }
  // 状态
  const G = YP.grad;
  // 已经在跑
  if (G.on || G.paused) { YP.note = '一键毕业正在运行，先停止再重开'; YP.noteKind = 'bad'; ypRender(); return; }
  // 凑资源可能正在副本中：两条自动流程串行，避免同时消耗壶内资源或更换底子 id
  if (YP.mi && YP.mi.on) { YP.note = '自动凑秘技仍在运行：请等它结束，或先停止凑资源，再开始毕业'; YP.noteKind = 'warn'; ypRender(); return; }
  // 终焉自动循环并行：不再拦截（副本循环与壶内写词条互不依赖），只在提示里区分
  const ultraParallel = !!YP.ultra.on;
  // 炼妖 / 批命在跑时不并行
  if (YP.running || YP.bw > 0) { YP.note = '先暂停炼妖或批命写入，再开一键毕业'; YP.noteKind = 'bad'; ypRender(); return; }
  // 统一体检：方案页清单与开始按钮用同一份判定
  const R = ypGradReady();
  // 底子
  const base = R.base;
  // 没底子
  if (!base) { YP.note = '当前筛选下没有可用主灵底子；请回方案页查看候选，或调整手动材料种族 / 五行与目标容量。目标成品种族不会排除毕业底子'; YP.noteKind = 'bad'; ypRender(); return; }
  // 魂不能当主灵
  if (ypIsSoul(base)) { YP.note = '魂不能当主灵；请选一只普通妖灵当底子'; YP.noteKind = 'bad'; ypRender(); return; }
  // 有硬卡点：不执行，只把缺什么 / 卡在哪一步说清楚
  if (R.hard) {
    // 硬卡点
    const hs = R.items.filter(x => x.hard);
    // 说明：逐条列出卡点，具体来源在方案页清单里
    YP.note = `不能开始（${hs.length} 项未满足）：${hs.map(x => x.title).join('；')}。方案页清单里有每项来源与一键开刷`;
    // 红色提示
    YP.noteKind = 'bad';
    // 重画
    ypRender();
    // 不执行
    return;
  }
  // 计划 / 残页表 / 预算 / 成功率都复用体检结果
  const plan = R.plan, P = R.P, bud = R.bud, odds = R.odds;
  // 魂玉不够入器：不直接拦，改为警告 + 显式确认（入器阶段还会再校验一次）
  const jadeShort = !R.jadeOk;
  // 夺魂成功率偏低：需要二次确认
  const lowOdds = odds.rows.length > 0 && odds.all < .9;
  // 二次确认签名（与体检结果一致）
  const askKey = R.askKey;
  // 残页不足 / 成功率偏低 / 魂玉不够入器：二次确认后仍可开跑
  if (bud.soft || lowOdds || jadeShort) {
    // 首次点击或条件变化：只提示，不启动
    if (!G.gradAsk || G.gradAskKey !== askKey) {
      // 记确认态
      G.gradAsk = true; G.gradAskKey = askKey;
      // 拼出提示原因
      const why = [];
      // 残页不足
      if (bud.soft) why.push(`残页预算不足：普通 ${bud.haveNormal}/${bud.needNormal}、高级 ${bud.haveHigh}/${bud.needHigh}`);
      // 夺魂成功率偏低
      if (lowOdds) why.push(`夺魂成功率仅约 ${Math.round(odds.all * 100)}%（${odds.rows.map(x => `${ypKn(x.k)} ${x.n} 只`).join('、')}）`);
      // 魂玉不够入器
      if (jadeShort) why.push(`魂玉不够入器：需要 ${bud.jadeNeed}，现有 ${A.yao.jade}`);
      // 说明
      YP.note = `${why.join('；')}；再点一次「下一步：执行」会照常跑，但可能在入器前停下`;
      // 黄色提示
      YP.noteKind = 'warn';
      // 重画后按钮变「仍要开始」
      ypRender();
      // 等第二次点击
      return;
    }
  }
  // 重置状态：没有灵技 / 契要写时，第一步会自动推进到升高级或夺魂
  G.on = true; G.paused = false; G.phase = 'ling'; G.tok++;
  // 底子与计划
  G.baseId = base.id; G.name = yaoName(base);
  // 开跑时锁定宿主：只认此刻面板上选中的宿主，且必须仍在可用宿主列表里
  G.hostPick = (YP.hostId && ypHosts().some(x => x.id === YP.hostId)) ? YP.hostId : '';
  // 本次只执行玩家勾选的灵技 / 契 / 鸣，数量以计划为准
  G.ling = plan.ling.slice(); G.qi = plan.qi; G.mings = plan.mings.slice();
  // 保存开跑时的完整目标快照，供夺魂前 / 入器前识别计划外秘技
  G.targetKeys = [...YP.targets];
  // 进度计数
  G.mingDone = []; G.mingFail = []; G.steps = 0; G.fps = {}; G.fpLast = ''; G.fpRun = 0;
  // 运行态没有暂停原因
  G.pauseWhy = '';
  // 预算确认态
  G.gradAsk = false; G.gradAskKey = '';
  // 资源计数
  G.used = { pages: 0, hi: 0, soul: 0, jade: 0, gold: 0 };
  // 夺魂计数
  G.soulTry = 0; G.soulOk = 0; G.soulFail = 0;
  // 每条鸣已消耗的魂数，用于单条鸣的安全阀
  G.soulByMing = {};
  // 结束态
  G.stop = ''; G.result = null; G.imbued = ''; G.finalSk = null; G.upShort = 0; G.paint = 0;
  // 清掉旧炼妖结果，避免结果页串数据
  YP.result = null; YP.last = null;
  // 记底子
  YP.baseId = base.id;
  // 切到过程页
  YP.step = 3;
  // 记到过的最远步骤
  if (YP.reached < 3) YP.reached = 3;
  // 说明
  YP.note = `一键毕业开始：${G.ling.length} 灵技 + ${G.qi ? 1 : 0} 契 + ${G.mings.length} 鸣`
    + (ultraParallel ? '；终焉循环仍在后台跑，两个进度独立' : '');
  YP.noteKind = '';
  // 壶内容变了
  ypPotDirty();
  // 重画
  ypRender();
  // 开跑
  ypGradTick();
}
// 暂停：离开过程页 / 关面板都走这里，原因写进 pauseWhy
function ypGradPause(why) {
  // 状态
  const G = YP.grad;
  // 没在跑
  if (!G.on) return;
  // 停
  G.on = false; G.paused = true;
  // 记暂停原因
  G.pauseWhy = why || '';
  // 清定时器
  if (G.timer) { clearTimeout(G.timer); G.timer = 0; }
  // 说明：区分离开过程页与关闭面板
  YP.note = '毕业流程已暂停' + (why ? `（${why}）` : '') + '，点「继续毕业」接着跑';
  YP.noteKind = '';
  // 暂停后立即重绘，避免界面停留在“运行中”
  if (typeof ypRender === 'function') ypRender();
}
// 继续
function ypGradResume() {
  // 状态
  const G = YP.grad;
  // 不在暂停
  if (!G.paused || G.phase === 'done') return;
  // 凑资源运行中不恢复毕业：等它结束或手动停止后再继续，避免两条流程同时改壶
  if (YP.mi && YP.mi.on) { YP.note = '自动凑秘技仍在运行：请等它结束，或先在方案页 / 浮层停止凑资源，再继续毕业'; YP.noteKind = 'warn'; ypRender(); return; }
  // 恢复
  G.paused = false; G.on = true; G.tok++;
  // 宿主重新锁定：开跑时选的宿主若已失效，改用面板当前选择（必须在可用宿主里）
  if (G.hostPick && !ypHosts().some(x => x.id === G.hostPick)) {
    // 面板当前选择仍可用时改用它
    if (YP.hostId && ypHosts().some(x => x.id === YP.hostId)) G.hostPick = YP.hostId;
    // 否则清空锁定，交给入器阶段重新判定
    else G.hostPick = '';
  }
  // 清暂停原因
  G.pauseWhy = '';
  // 说明
  YP.note = '一键毕业继续';
  YP.noteKind = '';
  // 重画
  ypRender();
  // 开跑
  ypGradTick();
}
// 手动停止
function ypGradStop() {
  // 状态
  const G = YP.grad;
  // 没在跑
  if (!G.on && !G.paused) return;
  // 令牌 +1，作废已排队的一步
  G.tok++;
  // 结束并汇总
  ypGradFinish('手动停止');
}
// 重开
function ypReset() {
  // 停
  YP.running = false;
  // 清定时器
  ypClearTimer();
  // 清状态
  YP.result = null; YP.history = []; YP.serial = 0; YP.baseId = null; YP.mateId = null;
  // 次数 / 费用
  YP.attempts = 0; YP.segDone = 0; YP.dirty = false;
  // 进展基线
  YP.best = 0; YP.stall = 0;
  // 说明
  YP.note = ''; YP.noteKind = ''; YP.last = null;
  // 图表
  YP.mc = null; YP.mcKey = ''; YP.arm = '';
  // 清空目标 / 重开时同步停止批量提质并丢弃旧候选 id
  ypQualityReset(true);
  // 上一批产物记录一并清空，不把旧目标的产物带到新流程
  YP.quality.lastBatchOutputs = [];
  // 无条件作废当前批写作业：清空目标后不能继续按旧目标消耗残页
  ypBookTok++;
  // 清空作业引用、询问态与进度，不能依赖要求 bw>0 的 ypBookStop
  ypBookJob = null; YP.bwAsk = false; YP.bw = 0; YP.bwN = 0;
  // 未存档计数与不可逆确认态一起清掉，避免重置后还残留倒计时
  YP.unsaved = 0; ypArmClear();
  // 一键毕业：停定时器并清空阶段与汇总，避免重开面板残留进度
  YP.grad.tok++;
  // 清定时器
  if (YP.grad.timer) { clearTimeout(YP.grad.timer); YP.grad.timer = 0; }
  // 清运行态
  YP.grad.on = false; YP.grad.paused = false; YP.grad.phase = ''; YP.grad.result = null;
  // 自检记录与清单一起清掉，新一轮从干净状态开始
  YP.selfCheck = { downgrades: [], live: false };
  YP.selfIssues = []; YP.selfOpen = false;
  // 本轮计时与采样基线清掉，过程页显示「未开始」而不是「采样中」
  YP.t0 = 0; YP.pages0 = 0; YP.a0 = 0;
  // 诊断摘要一并清掉，避免上一轮的数据混进新一轮
  YP.trace = [];
  // 悬浮关掉
  YP.mini = false;
  // 回配置页
  YP.step = 2;
  // 重画
  ypRender();
}
// 再来一轮：保留目标 / 底子 / 方案 / 安全阀，清掉本轮运行态，直接开跑
function ypRedo() {
  // 清续跑记录（lastRun / done）
  ypRunClear();
  // 记下要保留的配置
  const keepBase = YP.baseId, keepHost = YP.hostId;
  const keepT = new Set(YP.targets), keepLo = new Set(YP.loSet), keepHi = new Set(YP.hiSet);
  const keepPlans = new Set(YP.plans), keepMate = YP.mateId;
  // 完整重置本轮状态（会清底子与目标）
  ypReset();
  // 还原目标与逐条档位
  YP.targets = keepT; YP.loSet = keepLo; YP.hiSet = keepHi;
  // 还原底子 / 宿主 / 材料 / 方案
  YP.baseId = keepBase; YP.hostId = keepHost; YP.mateId = keepMate; YP.plans = keepPlans;
  // 步骤标记回到最初（方案前的配置视为已到过）
  YP.reached = 2;
  // 清缓存
  YP.mc = null; YP.mcKey = '';
  // 直接进执行页
  YP.step = 3;
  // 重画
  ypRender();
  // 立即开始（安全阀、预算、目标达成停止条件都保留）
  ypStart();
}
// 搜索框防抖：输入时先不回显重画，80ms 后合并成一次（窗口短于一次点击间隔，减少旧列表停留）
let ypQTimer = 0;
// 档位切换合并重画：连续点「高 / 普」只在停下来后整页重画一次
let ypRTimer = 0;
// 中文输入法是否正在合成：合成期间绝不能重画，否则候选框被销毁，中文根本打不进去
let ypImeOn = false;
// 过程页读数节流：只影响展示，不参与选材 / 执行判定
// display-only：ypTick / ypStepOnce / ypBookWriteRun 等执行路径一律不得读这份缓存
let ypProgCk = '', ypProgVal = null, ypProgAt = 0;
// 只更新进度条文字
function ypProgress() {
  // 读档 / 切角色瞬间账号或角色存档可能暂时不可用：宁可不刷进度，也不要抛错断掉炼妖定时器
  if (typeof A === 'undefined' || !A || !A.yao || typeof S === 'undefined' || !S) return;
  // 消耗
  const j = Math.max(0, YP.jade0 - A.yao.jade);
  // 金币
  const g = Math.max(0, YP.gold0 - S.gold);
  // 当前主灵
  const b = YP.baseId ? yaoFind(YP.baseId) : null;
  // 最优材料（500ms 内同一只底子复用读数；真正选材在 ypTick 里另算，不读这里）
  const now = Date.now();
  // 节流键
  const ck = b ? b.id : '';
  // 命中节流窗口
  let pick;
  if (ck === ypProgCk && now - ypProgAt < 500) pick = ypProgVal;
  // 重新算（缓存只存概率，不持有材料对象；材料可能已被消耗）
  else { pick = b ? ypBestMate(ypBestCfg(b)) : null; ypProgCk = ck; ypProgVal = pick ? { p: pick.p } : null; ypProgAt = now; }
  // 单次概率
  const p = pick ? pick.p : 0;
  // 单次费用
  const cost = ypFuseCostSafe();
  // 期望剩余次数（几何分布无记忆，直接用 1/p）
  const n = p > 0 ? Math.ceil(1 / p) : 0;
  // ETA 文案
  const eta = p > 0 ? `预计还需约 ${n} 次 / ${ypNum(n * cost.jade)} 魂玉` : '当前凑不齐目标（不可行）';
  // 文案
  const txt = `本段 ${YP.segDone}/${YP_CHUNK} · 累计 ${YP.attempts}/${YP.limit} 次 · 魂玉 -${ypNum(j)} · 金币 -${ypNum(g)} · ${eta}`;
  // 目标达成度
  const T = ypT();
  // 底子
  const base = b || ypBase();
  // 已有
  const hit = base ? T.filter(k => ypHit(base, k, YP.onlyHi)).length : 0;
  // 达成文案
  const mm = `${hit}/${T.length} 条`;
  // 残页
  const pg = ypPageStock();
  // 所有进度行（过程页 + 悬浮条）
  const list = document.querySelectorAll('#yfp [data-yp-progress]');
  // 逐个更新
  for (const el of list) el.textContent = txt;
  // 达成度
  const l2 = document.querySelectorAll('#yfp [data-yp-mm]');
  // 逐个更新
  for (const el of l2) el.textContent = mm;
  // 残页数
  const l3 = document.querySelectorAll('#yfp [data-yp-pg]');
  // 逐个更新
  for (const el of l3) el.textContent = `${pg} 张`;
  // 已写条数
  const hitTx = `${hit}/${T.length}`;
  // 逐个更新
  for (const el of document.querySelectorAll('#yfp [data-yp-hit]')) el.textContent = hitTx;
  // 还差条数
  const missTx = `还差 ${Math.max(0, T.length - hit)} 条`;
  // 逐个更新
  for (const el of document.querySelectorAll('#yfp [data-yp-miss]')) el.textContent = missTx;
  // 已消耗（残页按本轮差额，魂玉 / 金币按实际差额）
  const usedTx = `残页 ${Math.max(0, (YP.pages0 || 0) - pg)} 张 · 魂玉 ${ypNum(j)}${g ? ` · 金币 ${ypNum(g)}` : ''}`;
  // 逐个更新
  for (const el of document.querySelectorAll('#yfp [data-yp-used]')) el.textContent = usedTx;
  // 实测每次耗时
  const per = YP.t0 && YP.attempts > (YP.a0 || 0) ? (Date.now() - YP.t0) / (YP.attempts - (YP.a0 || 0)) : 0;
  // 期望剩余次数
  const remN = p > 0 ? Math.max(0, n - YP.attempts) : 0;
  // 预计剩余文案（单步概率为 0 时不能再说「已够」）
  const etaTx = !YP.t0 ? '未开始' : (p <= 0 ? '单步无法达成' : (remN <= 0 ? '期望次数已够' : (per > 0 ? `约 ${ypDur(remN * per)}` : '采样中')));
  // 逐个更新
  for (const el of document.querySelectorAll('#yfp [data-yp-eta]')) el.textContent = etaTx;
}

