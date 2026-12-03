/* ---------- 一键毕业：12 灵技 → 1 契 → 升高级 → 夺魂补鸣 → 入器 ---------- */
// 是不是「鸣」（x:m.*，魂自带、残页抽不到）
function ypIsMing(k) {
  // 游戏表优先
  const M = (typeof YAO_MI !== 'undefined') ? YAO_MI[k] : null;
  // 表命中按 kind 判断
  if (M) return M.kind === 'ming';
  // 兜底按前缀
  return /^x:m\./.test(String(k));
}
// 是不是「契」（x:q.*）
function ypIsQiKey(k) {
  // 游戏表优先
  const M = (typeof YAO_MI !== 'undefined') ? YAO_MI[k] : null;
  // 表命中按 kind 判断
  if (M) return M.kind === 'qi';
  // 兜底按前缀
  return /^x:q\./.test(String(k));
}
// 秘技条数：优先用游戏函数
function ypMiN(s) {
  // 游戏函数在就用
  if (typeof yaoMiCount === 'function') return yaoMiCount(s);
  // 兜底自己数
  return s ? (s.sk || []).filter(x => ypIsMi(x.k)).length : 0;
}
// 总条数上限：优先用游戏函数（骊珠 18）
function ypCapN(s) {
  // 游戏函数在就用
  if (typeof yaoLineCap === 'function') return yaoLineCap(s);
  // 兜底 16
  return 16;
}
// 秘技上限：优先用游戏给出的逐只上限（不同妖灵 / 装备种类可能不同）；读不到再退回平衡表 / 4
function ypMiCap(s) {
  // 游戏逐只上限（有底子对象才问，避免拿 undefined 调游戏函数）
  if (s && typeof yaoMiMax === 'function') {
    // 取实际值
    const n = +yaoMiMax(s);
    // 有效就用
    if (n > 0) return n;
  }
  // 兼容另一种命名
  if (s && typeof yaoMiCap === 'function') {
    // 取实际值
    const n = +yaoMiCap(s);
    // 有效就用
    if (n > 0) return n;
  }
  // 平衡表里的全局上限
  if (typeof YAO_MI_MAX !== 'undefined' && +YAO_MI_MAX > 0) return +YAO_MI_MAX;
  // 兜底 4
  return 4;
}
// 按 id 实时取壶里的妖灵：毕业流程每拍都重新取，避免夺魂换 id 后继续拿旧对象
function ypSoulById(id) {
  // 没 id
  if (!id) return null;
  // 账号数据不在
  if (typeof A === 'undefined' || !A || !A.yao || !A.yao.pot) return null;
  // 在壶里找
  return A.yao.pot.find(s => s && s.id === id) || null;
}
// 壶里带某条鸣的魂（排除底子与誓约魂）
function ypMingSouls(k, base) {
  // 结果
  const out = [];
  // 扫壶
  for (const s of A.yao.pot) {
    // 必须是不等于底子的魂
    if (!ypIsSoul(s) || (base && s.id === base.id)) continue;
    // 誓约之魂不能炼妖
    if (s.bind) continue;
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
    // 排除非魂、当前底子与誓约之魂
    if (!ypIsSoul(s) || (base && s.id === base.id) || s.bind) continue;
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
// 毕业计划：灵技 12 条 / 契 1 条 / 鸣最多 3 条
function ypGradPlan(base) {
  // 残页表
  const P = ypPages();
  // 用户已选目标
  const sel = [...YP.targets];
  // 用户选的基础灵技
  const selBasic = sel.filter(k => ypTargetKind(k) === 'basic');
  // 底子已有的基础灵技（先保留，少花残页）
  const own = base ? base.sk.map(x => x.k).filter(k => ypTargetKind(k) === 'basic') : [];
  // 残页表里能写的基础灵技，按普通页数量降序
  const cand = Object.keys(P).filter(k => ypTargetKind(k) === 'basic' && (P[k][0] || 0) > 0)
    .sort((a, b) => (P[b][0] || 0) - (P[a][0] || 0));
  // 合并去重取前 12
  const ling = [];
  // 依次加入：用户选的 → 底子已有 → 残页候选
  for (const k of [...selBasic, ...own, ...cand]) {
    // 够 12 条就停
    if (ling.length >= 12) break;
    // 去重
    if (ling.indexOf(k) < 0) ling.push(k);
  }
  // 契：用户选的优先
  let qi = sel.find(k => ypIsQiKey(k)) || '';
  // 没选就挑普通页最多的那条
  if (!qi) qi = Object.keys(P).filter(k => ypIsQiKey(k) && (P[k][0] || 0) > 0)
    .sort((a, b) => (P[b][0] || 0) - (P[a][0] || 0))[0] || '';
  // 还没有契页：底子身上已经带了一条契就直接沿用（不用再准备契页）
  if (!qi && base) qi = (base.sk.find(x => ypIsQiKey(x.k)) || {}).k || '';
  // 鸣：用户选的优先
  let mings = sel.filter(k => ypIsMing(k));
  // 没选就从壶里的魂自动挑
  if (!mings.length) {
    // 已出现过的鸣
    const seen = new Set();
    // 扫壶
    for (const s of A.yao.pot) {
      // 只认魂
      if (!ypIsSoul(s)) continue;
      // 魂带的鸣
      for (const x of (s.sk || [])) {
        // 去重后加入
        if (ypIsMing(x.k) && !seen.has(x.k)) { seen.add(x.k); mings.push(x.k); }
      }
    }
  }
  // 总条数上限（骊珠 18，其余 16）
  const cap = base ? ypCapN(base) : 16;
  // 秘技上限：按游戏实际口径
  const miCap = ypMiCap(base);
  // 底子现有秘技 key（杂秘技会永久占格，不能靠批命保证顶掉）
  const baseMiSet = new Set(base ? base.sk.filter(x => ypIsMi(x.k)).map(x => x.k) : []);
  // 契是否已经在底子上
  const qiOnBase = !!qi && baseMiSet.has(qi);
  // 底子自带、不在本次计划灵技里的灵技：占格且不能保证被顶掉
  const junkLing = base ? base.sk.filter(x => !ypIsMi(x.k) && ling.indexOf(x.k) < 0).length : 0;
  // 已经在底子上的目标鸣优先（不用再夺魂，也不新增秘技格）
  const onBaseMing = mings.filter(k => baseMiSet.has(k));
  // 候选顺序：底子已有 → 其余目标鸣
  const candMings = [...onBaseMing, ...mings.filter(k => !baseMiSet.has(k))];
  // 秘技现状：底子已有 + 还没写上的契
  let miTotal = baseMiSet.size + (qi && !qiOnBase ? 1 : 0);
  // 实际排得下的鸣
  const picked = [];
  // 逐条收鸣
  for (const k of candMings) {
    // 模板最多 3 鸣
    if (picked.length >= 3) break;
    // 已收过
    if (picked.indexOf(k) >= 0) continue;
    // 已在底子上的鸣：直接算进计划，不新增秘技格
    if (baseMiSet.has(k)) { picked.push(k); continue; }
    // 新鸣要新增 1 个秘技格，不能超过实际秘技上限
    if (miTotal + 1 > miCap) break;
    // 总格还要放得下：计划灵技 + 秘技 + 底子杂灵技
    if (ling.length + miTotal + 1 + junkLing > cap) break;
    // 收下
    picked.push(k);
    // 占格 +1
    miTotal++;
  }
  // 返回
  return { ling, qi, mings: picked, room: picked.length, junkLing, miTotal, cap };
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
  // 逐条鸣：魂数 + 至少成功一次的概率
  const rows = plan.mings.map(k => {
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
    add({ id: 'base', phase: 'ling', hard: true, title: '没有可当主灵的底子', detail: '在「1 目标」里选一只普通妖灵当底子（魂不能当主灵）' });
    // 返回
    return { base: null, plan, P, items, hard: true, soft: false, hostOk: false, jadeOk: false, jadeNeed: 10, odds: { rows: [], all: 1 }, bud: null, askKey: '' };
  }
  // 秘技 / 总格预算：底子 + 目标已经超上限时明确不执行，避免写出被截断的产物
  const sb = ypSlotBudget(base);
  // 超过上限：列为硬卡点，必须换无秘技底子或减少秘技目标
  if (sb.over) add({ id: 'miover', phase: 'ling', hard: true, title: '底子 + 目标会超过槽位上限', detail: `${sb.msg}；换一只无秘技底子，或减少秘技目标后再执行`, key: 'miover' });
  // 一条可写的灵技都没有
  if (!plan.ling.length) add({ id: 'ling0', phase: 'ling', hard: true, title: '没有可写的灵技', detail: '去「1 目标」勾选要写的词条，或准备一些普通残页' });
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
  // 契：没有可用契页
  if (!plan.qi) add({ id: 'qi0', phase: 'qi', hard: true, title: '没有可写的契', detail: '毕业模板需要 1 条契；先拿一张契页', act: 'yin:50', actLabel: '去幽冥刷' });
  // 契还没上身且没有普通契页
  else if (!base.sk.some(x => x.k === plan.qi) && !(P[plan.qi] && (P[plan.qi][0] || 0) > 0)) {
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
  // 没有可入器的白装
  if (!hosts.length) add({ id: 'host', phase: 'imbue', hard: true, title: '没有可入器的宿主', detail: '准备一件白装武器 / 戒指 / 护符 / 副手（没封过器灵）' });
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
  // 底子自带、且不在本次契/鸣里的秘技（占格事实）
  const miKeys = base ? base.sk.filter(x => ypIsMi(x.k)).map(x => x.k) : [];
  // 本次计划里的秘技
  const planMi = miKeys.filter(k => k === plan.qi || plan.mings.indexOf(k) >= 0).length;
  // 无关秘技
  const otherMi = Math.max(0, miKeys.length - planMi);
  // 有无关秘技时只报事实与模组预算
  if (otherMi > 0) add({ id: 'miedge', phase: 'soul', hard: false, title: `底子自带 ${otherMi} 条不在本次目标内的秘技`, detail: `按模组格位预算估计，本次鸣位为 ${plan.mings.length} 条（总格 ${ypCapN(base)} / 秘技上限 ${ypMiCap(base)}）`, key: 'miedge' });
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
    // 这只神兽的起始层（该界最低的逢十层）
    const bestFloor = ypMythFloorOf(k);
    // 当前能进的最高层
    const max = ypRiftMaxNow();
    // 许愿是否成功（没击败过会失败）
    let wished = false;
    // 先设心愿：满格换目标也能立刻算成就绪
    if (typeof mythSetWish === 'function') wished = mythSetWish(k);
    // 心愿是否已满
    const wishReady = ypMythReadyFor(k);
    // 自动推荐 / 手动覆盖
    let floor = YP.riftFloor > 0 ? YP.riftFloor : ypOptimalRiftFloor(k);
    // 低于目标界：抬到起始层，否则目标根本不会出现
    if (floor < bestFloor) floor = bestFloor;
    // 超过上限就按上限算
    if (floor > max) floor = max;
    // 上限不够：低于目标界起始层时目标根本不会出现（心愿满也一样）
    if (max < bestFloor) { YP.note = `「${T ? T.n : k}」只在传奇秘境 ${bestFloor} 层以上出现，你现在最高只能进 ${max} 层；先把秘境纪录推上去`; YP.noteKind = 'bad'; ypRender(); return; }
    // 层数来源
    const bestNow = ypRiftBestNow();
    // 四象深层
    const deep4 = !!(T && T.realm >= 4 && bestNow >= 150);
    // 来源文案
    const floorWhy = YP.riftFloor > 0 ? '手动覆盖' : (wishReady ? '心愿已就绪，取最高稳定层' : (deep4 ? '四象深层：权重固定，真身 / 结晶 / 经验更多' : '目标界起始层，权重最高'));
    // 把层数调到目标层
    if (typeof S !== 'undefined' && S && S.rift) S.rift.pick = Math.min(max, Math.max(1, floor));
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
  // 已经在终焉里：只接管当前局，不重开
  if (typeof ULTRA !== 'undefined' && ULTRA && ULTRA.on) { YP.note = '已经在终焉本里：这一局打完后会自动接着开下一局'; YP.noteKind = 'warn'; }
  // 秘境 / 幽冥占用：自动退出后再继续
  if (typeof RF !== 'undefined' && RF && RF.on) { ypLeaveRift(); YP.note = '已自动退出秘境 / 幽冥，继续开终焉循环'; YP.noteKind = 'warn'; }
  // 没解锁
  if (typeof ultraUnlocked === 'function' && !ultraUnlocked()) { YP.note = '终焉本还没解锁：先通关永夜王庭普通难度'; YP.noteKind = 'bad'; ypRender(); return; }
  // 没有官方入口
  if (typeof ultraStart !== 'function') { YP.note = '这个版本没有终焉入口'; YP.noteKind = 'bad'; ypRender(); return; }
  // 队伍
  const pick = ypUltraPick();
  // 可用友军不足 4 人
  if (pick.party.length < 4) { YP.note = `可用友军不足：需要自己 + 3 位 ${typeof LEVEL_CAP !== 'undefined' ? LEVEL_CAP : 70} 级新规则角色（当前 ${pick.party.length} 人）`; YP.noteKind = 'bad'; ypRender(); return; }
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
function ypUltraFloat() {
  // 没有 DOM
  if (typeof document === 'undefined') return;
  // 状态
  const U = YP.ultra;
  // 根节点
  let el = document.getElementById('yp-ultra-float');
  // 循环已停：短暂显示「已停止」再隐藏
  if (!U.on) {
    // 没有节点就不需要显示
    if (!el) return;
    // 清旧隐藏定时器
    if (U.floatT) { clearTimeout(U.floatT); U.floatT = 0; }
    // 停止原因
    const why = U.stop ? `：${U.stop}` : '';
    // 显示已停止
    el.style.display = 'flex';
    // 停止提示同样遵守层级：面板开着时不盖住面板
    ypUltraFloatZ();
    el.innerHTML = `<div style="color:#b9b5c8;font-size:12px;line-height:1.45">终焉循环已停止${ypEsc(why)}</div>`;
    // 5 秒后隐藏
    U.floatT = setTimeout(() => {
      // 这期间又开始了就不隐藏
      if (YP.ultra.on) return;
      // 节点还在就隐藏
      const e2 = document.getElementById('yp-ultra-float');
      if (e2) e2.style.display = 'none';
    }, 5000);
    // 结束
    return;
  }
  // 运行中：清掉旧的隐藏定时器
  if (U.floatT) { clearTimeout(U.floatT); U.floatT = 0; }
  // 没有节点就建
  if (!el) {
    // 建容器
    el = document.createElement('div');
    // id
    el.id = 'yp-ultra-float';
    // 固定右下、层级高于面板与游戏 UI
    el.style.cssText = 'position:fixed;right:12px;bottom:64px;z-index:2147483600;display:flex;flex-direction:column;gap:6px;min-width:190px;max-width:290px;padding:8px 10px;background:rgba(21,20,28,.97);border:1px solid #c9a227;border-radius:10px;box-shadow:0 8px 24px rgba(0,0,0,.65);font:12px/1.45 -apple-system,"Segoe UI","Microsoft YaHei",sans-serif;color:#e6e3ee;pointer-events:auto';
    // 点按钮：打完退出 / 马上退出
    el.addEventListener('click', e => {
      // 按钮
      const b = e.target && e.target.closest ? e.target.closest('button') : null;
      // 没点到按钮
      if (!b) return;
      // 打完退出：本局结束后停（与面板按钮共用同一入口）
      if (b.dataset.ultraStop) ypUltraStopByUi();
      // 马上退出：官方 ultraLeave 立即退出
      else if (b.dataset.ultraLeave) ypUltraForceLeave();
    });
    // 挂到 body
    document.body.appendChild(el);
  }
  // 显示
  el.style.display = 'flex';
  // 层级随手：面板开着时压到面板之下
  ypUltraFloatZ();
  // 主状态：与面板共用同一句话
  const main = ypUltraStateText();
  // 毕业并行状态
  const grad = (YP.grad.on || YP.grad.paused) ? `毕业：${YP.grad.paused ? '已暂停' : (YP.grad.phase || '进行中')}` : '';
  // 跳过统计
  const skip = U.skipped ? `已自动跳过剧情 ${U.skipped} 次` : '';
  // 打完退出按钮文案（与官方一致）
  const stopTx = U.stopReq ? '已请求打完退出' : '打完退出';
  // 打完退出按钮禁用态
  const stopDis = U.stopReq ? ' disabled' : '';
  // 渲染
  el.innerHTML = `<div style="color:#f0d070;font-weight:600">终焉自动循环 · 第 ${U.done + 1} 轮${U.count ? ` / ${U.count}` : ''} · 失败连击 ${U.fail}</div>
    <div style="color:#b9b5c8">${ypEsc(main)}</div>
    ${grad ? `<div style="color:#9fc6ff;font-size:11px">${ypEsc(grad)}</div>` : ''}
    ${skip ? `<div style="color:#8d88a0;font-size:11px">${ypEsc(skip)}</div>` : ''}
    <div style="display:flex;gap:6px;flex-wrap:wrap">
      <button data-ultra-stop="1"${stopDis} style="background:#2a2735;border:1px solid #5a556e;color:#e6e3ee;border-radius:7px;padding:5px 9px;cursor:pointer;font:inherit${U.stopReq ? ';opacity:.55' : ''}" title="打完退出：当前这一局打完后停止循环；本周已击败的首领进度保留">${stopTx}</button>
      <button data-ultra-leave="1" style="background:#7a2a35;border:1px solid #c46a76;color:#fff;border-radius:7px;padding:5px 9px;cursor:pointer;font:inherit" title="马上退出：立即用官方 ultraLeave 退出本局；放弃本局当前首领奖励，本周已击败的首领进度保留">马上退出</button>
    </div>`;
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
  // 开打
  const ok = ultraStart(pick.party.map(c => c.slot), 0);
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
// 终焉自动循环设置框
function ypUltraBox() {
  // 没解锁就不显示
  if (typeof ultraUnlocked === 'function' && !ultraUnlocked()) return '';
  // 状态
  const U = YP.ultra;
  // 队伍预览
  const pick = ypUltraPick();
  // 队友文案
  const team = pick.party.length ? pick.party.map(c => `${ypEsc(c.name)}（${typeof fmtBig === 'function' ? fmtBig(c.eff || 0) : Math.round(c.eff || 0)}）`).join(' + ') : '没有可用队友';
  // 状态行：与浮动条共用同一句话
  const st = ypUltraStateText();
  // 返回
  return `<div class="box" id="yp-ultra">
    <div class="t">终焉本自动循环</div>
    <div class="d">自动选最高战力友军：${team}</div>
    <div class="row"><span class="nm">轮数</span><input data-yp="ultracount" type="number" min="0" max="999" style="width:5em" value="${U.count}"><span class="hint">0 = 持续到手动停</span></div>
    <div class="row"><label class="sw"><input type="checkbox" data-yp="ultracontfail"${U.contFail ? ' checked' : ''}>失败也继续（连续 3 轮失败自动停）</label></div>
    <div class="row"><label class="sw"><input type="checkbox" data-yp="ultraskip"${U.skipStory ? ' checked' : ''}>自动跳过剧情（首通结局保留）</label><span class="hint">关掉后循环遇剧情会等，30 秒不动自动停</span></div>
    <div class="row" style="flex-wrap:wrap">
      ${U.on ? `<button class="btn danger" data-yp="ultrastop" title="打完退出：当前这一局打完后停止循环；本周已击败的首领进度保留">打完退出</button><button class="btn danger" data-yp="ultraleave" title="马上退出：立即用官方 ultraLeave 退出本局；放弃本局当前首领奖励，本周已击败的首领进度保留">马上退出</button>` : `<button class="btn pri" data-yp="ultrastart"${pick.party.length < 4 ? ' disabled title="自己 + 3 位可用友军才能开"' : ''}>开始循环</button>`}
      <button class="btn" data-yp="ultrapen" title="不想自动选人时打开官方墓墙">手动选人</button>
      <span class="hint">${ypEsc(st)}${U.on ? ` · 已完成 ${U.done} 轮${U.last ? ` · 最近一局${U.last.win ? '胜' : '负'} ${U.last.kills} 首领` : ''}` : ''}</span>
    </div>
    ${U.skipped ? `<div class="hint">已自动跳过 ${U.skipped} 次剧情：${U.skipLog.slice(-3).map(ypEsc).join('、')}${U.skipLog.length > 3 ? ' …' : ''}</div>` : ''}
    <div class="hint">运行中右下角有浮动条；面板内和浮动条都提供「打完退出」「马上退出」，走同一套官方逻辑：打完退出保留本局奖励，马上退出立即用官方 ultraLeave 退出并放弃本局当前首领奖励；两种都保留本周已击败的首领进度。复用官方终焉引擎：首领之间官方自动继续；本模组补「一局打完后自动再开一局」并自动跳过剧情；首通结局与刻名会停下，保留给玩家看。</div>
  </div>`;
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
// 单只神兽的最优层：心愿就绪取最高稳定层；四象 150+ 取最高；其他界取起始层
function ypOptimalRiftFloor(k) {
  // 当前最高 / 可挑战
  const best = ypRiftBestNow(), max = ypRiftMaxNow();
  // 不是神兽：取普通掉落封顶层，封顶后只多结晶 / 巅峰经验
  const gate = (typeof MYTH !== 'undefined' && MYTH && MYTH[k]) ? ypMythFloorOf(k) : 0;
  // 没目标
  if (!gate) return Math.max(1, Math.min(best || 1, ypRiftCapFloor()));
  // 建议层统一向下取整到 10 的倍数，且不低于目标界起始层
  const snap = v => ypRiftSnapFloor(v, gate);
  // 心愿已就绪：目标必出，取最高稳定层（向下取整到逢十层）
  if (ypMythReadyFor(k)) return snap(Math.max(gate, Math.min(best || gate, max)));
  // 四象：140 起权重固定，150 起 30% 真身（收魂 16%、双倍神话掉落），取最高稳定层（向下取整）
  if (MYTH[k].realm >= 4 && best >= 150) return snap(Math.min(best, max));
  // 其他界：起始层本来就是逢十层
  return gate;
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
    return { best, max, cap, rec: Math.max(1, Math.min(best || 1, cap)), why: `普通掉落 ${cap} 层封顶：再高只多深渊结晶 / 巅峰经验，词条和残页不涨`, gate: 0, targets };
  }
  // 单目标：按目标界 + 心愿状态算
  if (targets.length === 1) {
    // 单目标
    const t = targets[0];
    // 推荐
    const rec = ypOptimalRiftFloor(t.k);
    // 起始层出现率
    const pg = +ypMythSharePct(t.k, t.floor).toFixed(2);
    // 最高层出现率
    const pb = best > t.floor ? +ypMythSharePct(t.k, best).toFixed(2) : 0;
    // 目标界未解锁
    if (max < t.floor) return { best, max, cap, rec: t.floor, why: `目标界要 ${t.floor} 层，当前最高只能进 ${max} 层；先冲层`, gate: t.floor, targets };
    // 心愿就绪
    if (ypMythReadyFor(t.k)) return { best, max, cap, rec, why: `心愿「${t.name}」已就绪：目标必出，取最高稳定层，真身 / 结晶 / 巅峰经验更多`, gate: t.floor, targets };
    // 四象深层
    if (MYTH[t.k].realm >= 4 && best >= 150) return { best, max, cap, rec, why: `四象 140 起权重固定（140 层约 ${pg}%/守护者，${best} 层约 ${pb}%）；150 起 30% 真身（收魂 16%、双倍神话掉落），取最高稳定层`, gate: t.floor, targets };
    // 其他界
    return { best, max, cap, rec, why: `${t.floor} 层约 ${pg}% / 守护者；${best > t.floor ? `${best} 层约 ${pb}%（${(pg / (pb || 1)).toFixed(1)} 倍差距）；` : ''}起始层权重最高${best > t.floor ? '，再往上只会稀释目标权重' : ''}`, gate: t.floor, targets };
  }
  // 多目标：取最高起始层，保证每只都能出现
  const gate = Math.max(...targets.map(x => x.floor));
  // 目标界未解锁
  if (max < gate) return { best, max, cap, rec: gate, why: `目标界要 ${gate} 层，当前最高只能进 ${max} 层；先冲层`, gate, targets };
  // 多目标建议分开刷
  return { best, max, cap, rec: gate, why: `${gate} 层能同时容下这些神兽；目标多时建议按每只的起始层分别跑，权重更高`, gate, targets };
}
// 秘境层数设置 + 每个神兽起始层（许愿生效层）固定表
function ypRiftBox() {
  // 分组
  const groups = ypMythFloorGroups();
  // 表行
  const rows = groups.map(g => `<div class="kv"><span>${ypEsc(g.name)} · ${g.floor}+ 层</span><b>${g.names.map(ypEsc).join('、')}</b></div>`).join('');
  // 当前设置
  const cur = YP.riftFloor || 0;
  // 进度与推荐
  const info = ypRiftInfo();
  // 当前层是否逢十（统一走 ypRiftGate）
  const gate = ypRiftGate(cur);
  // 当前层说明
  const curTx = cur
    ? (gate ? `${cur} 层是逢十层：神兽刷新率 25%（普通层 8%）` : `${cur} 层是普通层：神兽刷新率 8%；逢十层才是 25%`) + (cur >= 150 ? '；150 层起 30% 真身（收魂 16%、双倍神话掉落）' : '；150 层起才有 30% 真身')
    : `自动推荐 ${info.rec} 层：${info.why}`;
  // 最近的下方逢十层
  const gateLo = Math.floor(cur / 10) * 10;
  // 最近的上方逢十层；当前层本身逢十时就取它自己
  const gateHi = gate ? cur : gateLo + 10;
  // 提示用的最近逢十层（10 层以下没有下方逢十层）
  const gateNear = gateLo > 0 ? `${gateLo} / ${gateHi}` : `${gateHi}`;
  // 手填了非逢十层：明确提示，不静默取整
  const offGate = cur > 0 && !gate;
  // 进度不足
  const low = info.gate && info.max < info.gate;
  // 建议层取整说明：有目标神兽时自动推荐已向下取整到逢十层
  const recRuleTx = info.gate
    ? '自动推荐向下取到 10 的倍数（646 → 640，不足 10 取 10，且不低于目标界起始层）'
    : '当前没有目标神兽：推荐层按普通掉落封顶层取，不强制逢十';
  // 返回
  return `<div class="box" id="yp-rift">
    <div class="t">秘境层数</div>
    <div class="hint">当前角色最高通过 <b>${info.best}</b> 层（可挑战 <b>${info.max}</b> 层）</div>
    <div class="hint">推荐层 <b>${info.rec}</b>：${info.why}</div>
    <div class="hint">建议层取整规则：${recRuleTx}；手填其他层按普通层 8% 生效，不会被自动改写。</div>
    <div class="hint">普通掉落（装备 ilvl / 宝石 / 魂玉 / 稀有率）在 <b>${info.cap}</b> 层封顶；再高只增加深渊结晶 / 巅峰经验（王庭碎片到 85 层封顶）。想刷这些再手填更高层（当前可填 ${info.max}）。</div>
    ${low ? `<div class="hint" style="color:#ff8a8a">目标界要 ${info.gate} 层，当前最高只能进 ${info.max} 层；先把秘境纪录推上去</div>` : ''}
    <div class="row"><span class="nm">默认层数</span><input data-yp="riftfloor" type="number" min="0" max="999" step="10" style="width:5em" value="${YP.riftFloor}" title="逢十层神兽刷新率 25%、普通层 8%；可手填任意层，不会自动改成别的值"><span class="hint">0 = 自动推荐</span></div>
    <div class="hint">${curTx}</div>
    ${offGate ? `<div class="hint" style="color:#ffcf6a">${cur} 层不是逢十层：随机神兽刷新率 8%（逢十 25%）。但心愿满后，任意 ≥ 目标界起始层的守护者仍必出心愿神兽，不影响定向许愿；最近的逢十层 ${gateNear}${gateHi > info.max ? `（${gateHi} 层还进不去，当前可挑战 ${info.max} 层）` : ''}。</div>` : ''}
    <div class="hint">手填 = 手动覆盖：高于推荐层就按手填；低于目标界起始层会被抬到起始层，避免神兽根本不出现；超过可挑战上限按上限算；非逢十层保留原值，不会自动取整。</div>
    ${rows ? `<details><summary class="hint">每个神兽的起始层 / 许愿生效层（固定数据）</summary>${rows}
      <div class="hint">这些层都是该界最低的逢十层：神兽刷新率 25%（普通层 8%）；许愿也只在 ≥ 该层生效。起点之后每 10 层同样是 25%，但目标界权重不会更高，且怪物更强。</div>
    </details>` : ''}
  </div>`;
}
// 词条产出条件说明：难度 / 层数不决定词条
function ypDropInfoBox() {
  // 返回
  return `<div class="box" id="yp-dropinfo">
    <div class="t">词条从哪来（难度 / 层数不决定词条）</div>
    <div class="hint">· 妖灵自带词条：由种族池 + 品质决定（野生 1-3 条 / 幼灵 2-4 条 / 异色 3-5 条；天生秘技率 10% / 50% / 100%，带秘技的种族首领必带 1 条）；与主线 / 秘境 / 幽冥的难度、层数无关。</div>
    <div class="hint">· 残页：秘境 / 幽冥的守护者 / 鬼将必掉 2 张普通残页（每张 15% 是朱批），另有 25% 化页 / 5% 契页 / 15% 诀页 / 5% 变页；幽冥每通过一层 30% 普通残页，每 10 层的首领层 100% 掉本区秘技页；主线 / 远征 / 王庭首领只有 10% 化页。深渊誓约的产出绑角色，不掉账号壶里的词条。</div>
    <div class="hint">· 想稳定拿词条：打秘境 / 幽冥的守护者与首领层（每 10 层），不是在低层主线刷小怪。秘境普通掉落（装备 ilvl / 宝石 / 魂玉 / 稀有率）在 46 层封顶，46 层以上只线性增加深渊结晶与巅峰经验；词条和残页概率不随层数上涨。</div>
  </div>`;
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
    mings: mings.map(x => ypKn(x.k)),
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
  // 汇总快照
  G.result = ypGradSnapshot();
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
  // 结束态
  G.stop = ''; G.imbued = ''; G.result = null; G.finalSk = null; G.upShort = 0; G.paint = 0;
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
// 阶段：写满 12 条基础灵技
function ypGradLing(G, base) {
  // 还没有上身的目标灵技（普通即可）
  const miss = G.ling.filter(k => !base.sk.some(x => x.k === k));
  // 齐了 → 写契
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
  // 壶内容变了
  ypPotDirty();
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
// 阶段：把 12 条灵技升成高级（100% 成功、不顶词条）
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
  // 都处理完了：有失败鸣就不入器
  if (!todo.length) {
    // 缺鸣：保留底子，说明未入器
    if (G.mingFail.length) { ypGradFinish(`有 ${G.mingFail.length} 条鸣未拿到，已停止（底子未入器）；已保留底子，补魂后可重跑`); return false; }
    // 全部拿到才进下一步
    G.phase = 'imbue';
    // 继续
    return true;
  }
  // 秘技满 4 条：再补也补不进，直接收尾
  if (ypMiN(base) >= 4) {
    // 逐条记原因
    for (const k of todo) G.mingFail.push({ k, why: '秘技已满 4 条' });
    // 不入器
    ypGradFinish(`秘技已满 4 条，仍有 ${todo.length} 条鸣未拿到；已停止（底子未入器）；已保留底子，补魂后可重跑`);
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
  // 次数上限
  if (G.soulTry >= 60) { ypGradFinish('夺魂超过 60 次仍未补满；已停止（底子未入器）；已保留底子，补魂后可重跑'); return false; }
  // 夺魂前资源
  const j0 = A.yao.jade, g0 = S.gold;
  // 真炼：魂当副灵，结果永远是主灵副本
  const r = yaoFuse(base.id, souls[0].id);
  // 次数与消耗
  G.soulTry++; G.used.soul++;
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
    // 成功计数
    G.soulOk++;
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
  // 指定或第一件
  const host = (YP.hostId && hosts.find(x => x.id === YP.hostId)) || hosts[0];
  // 没有宿主
  if (!host) { ypGradFinish('没有可入器的白装宿主（武器 / 戒指 / 护符）'); return false; }
  // 入器前复核：缺高级灵技 / 缺鸣 / 缺契都不入器，保住底子
  const missLing = G.ling.filter(k => !base.sk.some(x => x.k === k && x.hi));
  // 目标鸣是否都已拿到
  const missMing = G.mings.filter(k => !base.sk.some(x => x.k === k));
  // 契是否已写入
  const missQi = G.qi && !base.sk.some(x => x.k === G.qi);
  // 拼复核说明
  const miss = [];
  // 缺高级
  if (missLing.length) miss.push(`缺高级灵技 ${missLing.map(k => ypKn(k)).join('、')}`);
  // 缺鸣
  if (missMing.length) miss.push(`缺鸣 ${missMing.map(k => ypKn(k)).join('、')}`);
  // 缺契
  if (missQi) miss.push(`缺契 ${ypKn(G.qi)}`);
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
  // 执行入器
  const r = yaoImbue(base.id, host.id);
  // 失败
  if (!r || r.err) { ypGradFinish('入器失败：' + ((r && r.err) || '未知错误')); return false; }
  // 记装备名
  G.imbued = r.it ? (r.it.name || r.it.bname || '已入器') : '已入器';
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
    // 距上次重画超过 150ms 才重画，避免拖慢流程
    if (Date.now() - (G.paint || 0) > 150) { G.paint = Date.now(); ypRender(); }
    // 排下一步
    G.timer = setTimeout(ypGradTick, 0);
  }
}
// 开始一键毕业
function ypGradStart() {
  // 状态
  const G = YP.grad;
  // 已经在跑
  if (G.on || G.paused) { YP.note = '一键毕业正在运行，先停止再重开'; YP.noteKind = 'bad'; ypRender(); return; }
  // 终焉自动循环并行：不再拦截（副本循环与壶内写词条互不依赖），只在提示里区分
  const ultraParallel = !!YP.ultra.on;
  // 炼妖 / 批命在跑时不并行
  if (YP.running || YP.bw > 0) { YP.note = '先暂停炼妖或批命写入，再开一键毕业'; YP.noteKind = 'bad'; ypRender(); return; }
  // 统一体检：方案页清单与开始按钮用同一份判定
  const R = ypGradReady();
  // 底子
  const base = R.base;
  // 没底子
  if (!base) { YP.note = '壶里没有可当主灵的妖灵'; YP.noteKind = 'bad'; ypRender(); return; }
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
  // 重置状态
  G.on = true; G.paused = false; G.phase = 'ling'; G.tok++;
  // 底子与计划
  G.baseId = base.id; G.name = yaoName(base);
  // 12 灵技 / 1 契 / 最多 3 鸣
  G.ling = plan.ling.slice(); G.qi = plan.qi; G.mings = plan.mings.slice();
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
}
// 继续
function ypGradResume() {
  // 状态
  const G = YP.grad;
  // 不在暂停
  if (!G.paused || G.phase === 'done') return;
  // 恢复
  G.paused = false; G.on = true; G.tok++;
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
// 方案页的一键毕业入口：唯一主入口，条件不足只列卡点，不执行
function ypGradBox() {
  // 运行 / 暂停中不显示入口（过程页有进度）
  if (YP.grad.on || YP.grad.paused) return '';
  // 统一体检：与开始按钮共用同一份判定
  const R = ypGradReady();
  // 没底子：不显示入口（第一步先选底子）
  if (!R.base) return '';
  // 底子
  const base = R.base;
  // 计划
  const plan = R.plan;
  // 硬卡点
  const hard = R.items.filter(x => x.hard);
  // 软提醒
  const soft = R.items.filter(x => !x.hard);
  // 夺魂成功率
  const odds = R.odds;
  // 已选的鸣条数（目标里勾了但格子放不下的要明说）
  const selMingN = [...YP.targets].filter(k => ypIsMing(k)).length;
  // 底子杂技
  const bj = ypBaseJunk(base);
  // 更干净的底子建议
  const ca = ypBaseCleanAdvice();
  // 格子放不下的鸣：本次毕业会跳过，并说明是哪些底子词条占了格
  const capTx = selMingN > plan.mings.length
    ? `已选 ${selMingN} 条鸣，按当前底子排得下 ${plan.mings.length} 条（灵技 ${plan.ling.length}${plan.qi ? ' + 契 1' : ''}${bj.mi ? ` + 底子杂秘技 ${bj.mi}` : ''}${plan.junkLing ? ` + 底子杂灵技 ${plan.junkLing}` : ''}）；本次跳过 ${selMingN - plan.mings.length} 条`
    : '';
  // 更干净的底子建议（只给一次，两个分支复用）
  const cleanHint = ca ? `<div class="hint" style="color:#f0d070">当前底子有 ${bj.junk} 条非目标词条（杂秘技 ${bj.mi} / 杂灵技 ${bj.ling}）；「${ypEsc(yaoName(ca.best))}」${ca.bestTier === 0 ? '档位更优（带目标秘技）' : (ca.bestTier === 1 ? '档位更优（无秘技）' : '更干净')}，<button class="btn" data-yp="basepick" data-v="${ypEsc(ca.best.id)}">换底子</button></div>` : '';
  // 每条鸣对应的魂数
  const ms = plan.mings.map(k => ({ k, n: ypMingSouls(k, base).length }));
  // 卡点阶段名
  const ph = { ling: '写灵技', qi: '写契', up: '升高级', soul: '夺魂', imbue: '入器' };
  // 一条卡点：阶段 + 缺什么 + 来源 + 一键开刷
  const row = it => `<div class="row" style="align-items:flex-start;gap:6px;padding:2px 0">
    <span class="tag${it.hard ? ' miss' : ''}">${ypEsc(ph[it.phase] || '准备')}</span>
    <span style="flex:1"><b>${ypEsc(it.title)}</b><br><small class="hint">${ypEsc(it.detail || '')}</small></span>
    ${it.act ? `<button class="btn" data-yp="farm" data-v="${ypEsc(it.act)}">${ypEsc(it.actLabel || '去刷')}</button>` : ''}
  </div>`;
  // 灵技摘要
  const lingTx = plan.ling.map(k => ypKn(k)).join('、');
  // 鸣摘要
  const mingTx = ms.length ? ms.map(x => `${ypEsc(ypKn(x.k))}${x.n ? `（魂 ${x.n} 只）` : '（缺魂）'}`).join(' · ') : '未配置';
  // 有硬卡点：只列卡点，底部「下一步」不可点
  if (hard.length) return `<div class="box bad" id="yp-grad">
    <div class="t">一键毕业：还差 ${hard.length} 项，补齐后即可开跑</div>
    <div class="d">底子 <b>${ypEsc(yaoName(base))}</b>；计划 ${plan.ling.length} 条灵技${plan.qi ? ` + 1 契（${ypEsc(ypKn(plan.qi))}）` : '（没有可用契）'} + ${plan.mings.length} 鸣</div>
    ${hard.map(row).join('')}
    ${capTx ? `<div class="hint" style="color:#f0d070">${ypEsc(capTx)}</div>` : ''}
    ${cleanHint}
    ${soft.length ? `<div class="hint">另外提醒：${soft.map(x => ypEsc(x.title)).join('；')}</div>` : ''}
    <div class="hint">按上面每项补齐后，点底部「下一步：执行」开始</div>
  </div>`;
  // 条件齐：唯一主入口（按钮在底部操作行）
  return `<div class="box good" id="yp-grad">
    <div class="t">一键毕业：写灵技 → 写契 → 升高级 → 夺魂补鸣 → 入器</div>
    <div class="d">底子 <b>${ypEsc(yaoName(base))}</b>；计划 ${plan.ling.length} 条灵技${plan.qi ? ` + 1 契（${ypEsc(ypKn(plan.qi))}）` : ''} + ${plan.mings.length} 鸣</div>
    <div class="hint">灵技：${ypEsc(lingTx || '—')}</div>
    <div class="hint">鸣：${mingTx}</div>
    ${capTx ? `<div class="hint" style="color:#f0d070">${ypEsc(capTx)}</div>` : ''}
    ${cleanHint}
    ${odds.rows.length ? `<div class="hint"${odds.all < .9 ? ' style="color:#f0d070"' : ''}>夺魂成功率约 ${Math.round(odds.all * 100)}%：${odds.rows.map(x => `${ypEsc(ypKn(x.k))} ${Math.round(x.ok * 100)}%（${x.n} 只）`).join(' · ')}</div>` : ''}
    ${plan.room < 3 ? `<div class="hint" style="color:#f0d070">底子已有秘技 / 杂灵技占格，本次排得下 ${plan.room} 条鸣</div>` : ''}
    ${soft.map(row).join('')}
    <div class="hint">点底部「下一步：执行」开始；按顺序自动跑，可随时停止</div>
  </div>`;
}
// 过程页的毕业进度
function ypGradProgressBox() {
  // 状态
  const G = YP.grad;
  // 没跑过
  if (!G.phase) return '';
  // 底子
  const base = G.baseId ? ypSoulById(G.baseId) : null;
  // 当前词条：入器后用入器前快照
  const sk = base ? base.sk : (G.finalSk || []);
  // 灵技
  const ling = sk.filter(x => !ypIsMi(x.k));
  // 秘技
  const mi = sk.filter(x => ypIsMi(x.k));
  // 鸣
  const mings = mi.filter(x => ypIsMing(x.k));
  // 已上身的灵技目标数
  const lingDone = G.ling.filter(k => sk.some(x => x.k === k)).length;
  // 已升高级的目标数
  const hiN = G.ling.filter(k => sk.some(x => x.k === k && x.hi)).length;
  // 契是否在
  const qiOk = !!(G.qi && sk.some(x => x.k === G.qi));
  // 已拿到的鸣数
  const mingOk = G.mings.filter(k => sk.some(x => x.k === k)).length;
  // 返回
  return `<div class="box ${G.phase === 'done' ? (G.stop ? 'bad' : 'good') : ''}" id="yp-grad">
    <div class="t">一键毕业 · ${ypGradStateTx()}</div>
    <div class="d">阶段 ${YP_GRAD_PHASE[G.phase] || '—'}；底子 ${ypEsc(G.name || (base ? yaoName(base) : '—'))}</div>
    <div class="kv"><span>灵技</span><b>${lingDone} / ${G.ling.length}${G.ling.length ? `（高级 ${hiN}）` : ''}</b></div>
    <div class="kv"><span>契</span><b>${G.qi ? (qiOk ? '已写入' : '待写入') : '未配置'}</b></div>
    <div class="kv"><span>鸣</span><b>${mingOk} / ${G.mings.length}</b></div>
    <div class="kv"><span>夺魂</span><b>${G.soulTry} 次 · 成 ${G.soulOk} / 败 ${G.soulFail} · 魂耗 ${G.used.soul}</b></div>
    <div class="kv"><span>已用残页</span><b>${G.used.pages} 张${G.used.hi ? `（高级 ${G.used.hi}）` : ''}</b></div>
    <div class="kv"><span>当前条数</span><b>${sk.length} / ${base ? ypCapN(base) : 16}</b></div>
    ${G.mingFail.length ? `<div class="hint" style="color:#ffb0b0">${G.mingFail.map(x => `${ypEsc(ypKn(x.k))}：${ypEsc(x.why)}`).join('；')}</div>` : ''}
    ${G.upShort ? `<div class="hint" style="color:#f0d070">有 ${G.upShort} 条灵技缺高级残页，仍是普通</div>` : ''}
    <div class="row">
      ${(G.on || G.paused) ? `<button class="btn danger" data-yp="gradstop">停止毕业</button>` : ''}
      ${G.paused ? `<button class="btn pri" data-yp="gradresume">继续毕业</button>` : ''}
      ${(G.phase === 'done' && G.result) ? `<button class="btn" data-yp="go" data-v="4">看汇总</button>` : ''}
    </div>
  </div>`;
}
// 结果页的毕业汇总
function ypGradResultBox() {
  // 状态
  const G = YP.grad;
  // 没有汇总
  if (!G.result) return '';
  // 汇总
  const r = G.result;
  // 返回
  return `<div class="box ${r.stop ? 'bad' : 'good'}" id="yp-grad">
    <div class="t">一键毕业汇总${r.stop ? '（未全部完成）' : '（完成）'}</div>
    <div class="d">底子 ${ypEsc(r.name || '—')}；最终 ${r.total} 条 = 灵技 ${r.lingN}（高级 ${r.lingHi}）+ 契 ${r.qiN} + 鸣 ${r.mingN}</div>
    <div class="kv"><span>夺魂</span><b>${r.soulTry} 次 · 成功 ${r.soulOk} / 失败 ${r.soulFail} · 消耗魂 ${r.soulUsed} 只</b></div>
    <div class="kv"><span>残页 / 资源</span><b>残页 ${r.pages} 张${r.pagesHi ? `（高级 ${r.pagesHi}）` : ''} · 魂玉 ${ypNum(r.jade)} · 金币 ${ypNum(r.gold)}</b></div>
    <div class="kv"><span>鸣</span><b>${r.mings.length ? ypEsc(r.mings.join('、')) : '无'}</b></div>
    ${r.mingFail.length ? `<div class="kv"><span>未拿到</span><b>${r.mingFail.map(x => `${ypEsc(ypKn(x.k))}（${ypEsc(x.why)}）`).join('；')}</b></div>` : ''}
    <div class="kv"><span>入器</span><b>${r.imbued ? '已入器：' + ypEsc(r.imbued) : (r.finalOnly ? '未入器（仅记录最终词条，可手动入器）' : '未入器')}</b></div>
    <div class="kv"><span>产物</span><b>${r.baseAlive ? `${ypEsc(r.baseName || '底子')} · ${r.kept ? '已收藏（炼妖壶 → 壶中 → 筛选「收藏」）' : '未收藏（批量超度 / 自动超度可能会清掉）'}` : (r.imbued ? '已入器，底子已消耗' : '不在壶里（可能已被消耗）')}</b></div>
    ${r.baseAlive && !r.kept ? `<div class="row"><button class="btn" data-yp="gradkeep" data-v="${ypEsc(r.baseId || '')}">收藏产物（方便找到）</button><button class="btn" data-yp="yaopen">打开炼妖壶</button></div>` : `<div class="row"><button class="btn" data-yp="yaopen">打开炼妖壶（壶中 → 筛选「收藏」）</button></div>`}
    ${r.stop ? `<div class="hint" style="color:#ffb0b0">停止原因：${ypEsc(r.stop)}</div>` : ''}
  </div>`;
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
  // 批命直写进度归零（避免进度条残留）
  YP.bw = 0; YP.bwN = 0;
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
  YP.step = 1;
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
  // 步骤标记回到最初
  YP.reached = 1;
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

