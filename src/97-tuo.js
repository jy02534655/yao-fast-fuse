/* ---------- 拓印模式：复用游戏 yaoTuoFits / yaoTuoCheck / yaoTuo，不改游戏本体 ---------- */
// 目标灵器：身上 + 背包里所有带妖灵（ling）的装备
function ypTuoHosts() {
  // 结果
  const out = [];
  // 身上的灵器
  for (const it of Object.values(S.equip || {})) if (it && it.ling) out.push(it);
  // 背包里的灵器
  for (const it of (S.inv || [])) if (it && it.ling) out.push(it);
  // 返回
  return out;
}
// 料清单：直接复用游戏 yaoTuoFits（r===3 且上古/太古且未锁），不自己重写条件
// 背包里的可拓印传奇：只用于选料展示，不算「同名已生效」
function ypTuoMats() {
  // 游戏函数不在就返回空
  if (typeof yaoTuoFits !== 'function') return [];
  // 过滤背包里的可拓印传奇
  return (S.inv || []).filter(lg => yaoTuoFits(lg));
}
// 料档位名：太古优先（primal 也可能带 anc）
function ypTuoTier(lg) {
  // 太古
  if (lg && lg.primal) return '太古';
  // 上古
  if (lg && lg.anc) return '上古';
  // 兜底
  return '传奇';
}
// 料将获得的拓印词条名（读游戏 LEG 表，固定映射 x:t.传奇key）
function ypTuoAffName(lg) {
  // 传奇定义
  const L = (typeof LEG !== 'undefined' && lg) ? LEG[lg.leg] : null;
  // 有名用名
  return L ? L.name : ((lg && lg.leg) || '');
}
// 料将获得的词条描述（读游戏 LEG 表）
function ypTuoAffDesc(lg) {
  // 传奇定义
  const L = (typeof LEG !== 'undefined' && lg) ? LEG[lg.leg] : null;
  // 有描述用描述
  return L ? (L.desc || '') : '';
}
// 魂玉成本：优先用游戏 yaoTuoCost（太古 60 / 上古 120）
function ypTuoJade(lg) {
  // 游戏函数在就用
  if (typeof yaoTuoCost === 'function') return yaoTuoCost(lg);
  // 兜底
  return lg && lg.primal ? 60 : 120;
}
// 目标灵器是否已装备（只有已装备的灵器，拓印才可能生效）
function ypTuoEquipped(it) {
  // 没传
  if (!it) return false;
  // 身上每个栏位
  return Object.values(S.equip || {}).some(x => x && x.id === it.id);
}
// 把魔盒槽位的值解析成传奇 key：字符串直接用；对象取 .leg；其余按物品 id 在已装备 / 背包里反查
function ypTuoCubeLeg(v) {
  // 字符串：就是传奇 key
  if (typeof v === 'string') return v;
  // 对象：优先 .leg，其次 .k
  if (v && typeof v === 'object') return v.leg || v.k || '';
  // 数字 / 其他：按物品 id 反查（只在值不是 key 时才查，避免把背包里的传奇都算成已生效）
  if (v != null) {
    // id 统一成字符串比较
    const id = String(v);
    // 先看已装备
    const eq = Object.values(S.equip || {}).find(x => x && String(x.id) === id);
    // 再看背包
    const it = eq || (S.inv || []).find(x => x && String(x.id) === id);
    // 找到灵器就取它的传奇 key
    if (it && it.leg) return it.leg;
  }
  // 认不出
  return '';
}
// 魔盒里的灵器是否有无法解析的部件（结构变化时用于状态行显式提示）
function ypTuoCubeBad() {
  // 魔盒
  const cube = (S && S.cubeEq) || null;
  // 逐栏位
  for (const v of Object.values(cube || {})) {
    // 空栏跳过
    if (!v) continue;
    // 解析成传奇 key（字符串 / 对象 .leg / 物品 id 反查）
    const k = ypTuoCubeLeg(v);
    // 认不出 key，或传奇表里没有
    if (!k || (typeof LEG !== 'undefined' && !LEG[k])) return true;
  }
  // 都能解析
  return false;
}
// 当前已生效的拓印传奇 key（按装备栏顺序、同件按词条顺序，只算前 max 个）
// 生效来源只有：身上装备 + 魔盒槽位；背包里的传奇只是「可用的料」，不算已生效
function ypTuoActiveLegs() {
  // 结果
  const out = [];
  // 上限：优先读游戏平衡表，兜底 1
  const max = (typeof YAO_MING_BAL !== 'undefined' && YAO_MING_BAL.tuo && YAO_MING_BAL.tuo.max) || 1;
  // 栏位顺序：优先用游戏 SLOTS，兜底常见顺序
  const order = (typeof SLOTS !== 'undefined' && Array.isArray(SLOTS)) ? SLOTS : ['weapon', 'offhand', 'helm', 'shoulders', 'armor', 'gloves', 'belt', 'pants', 'boots', 'ring1', 'ring2', 'amulet'];
  // 逐栏位
  for (const sl of order) {
    // 这件灵器
    const it = S.equip && S.equip[sl];
    // 没有妖灵就跳过
    if (!it || !it.ling) continue;
    // 游戏判定这件灵器上生效的拓印（已含沉睡 / 乡愁 / 职业 / 路线过滤）
    const keys = typeof yaoTuoKeys === 'function'
      ? yaoTuoKeys(it)
      : (it.ling.sk || []).filter(x => String(x.k).indexOf('x:t.') === 0).map(x => String(x.k).slice(4));
    // 逐条
    for (const k of keys) {
      // 到上限就停
      if (out.length >= max) return out;
      // 记下来
      out.push(k);
    }
  }
  // 魔盒槽位：S.cubeEq 存的是传奇 key，不是物品 id；不要再回背包找同名物品
  const cube = (S && S.cubeEq) || null;
  // 逐魔盒栏位
  for (const v of Object.values(cube)) {
    // 到上限就停
    if (out.length >= max) return out;
    // 解析成传奇 key（字符串 / 对象 .leg / 物品 id 反查）
    const k = ypTuoCubeLeg(v);
    // 结构不认识或传奇表里没有：跳过（由 ypTuoCubeBad 在状态行显式提示）
    if (!k || (typeof LEG !== 'undefined' && !LEG[k])) continue;
    // 同名不重复记
    if (out.indexOf(k) < 0) out.push(k);
  }
  // 返回
  return out;
}
// 拓印效果是否生效：返回空串 = 生效，否则给原因（只做提示，不改变 yaoTuoCheck）
function ypTuoLiveWhy(host, lg) {
  // 传奇定义
  const L = (typeof LEG !== 'undefined' && lg) ? LEG[lg.leg] : null;
  // 表里没有
  if (!L) return '词条表里没有这件传奇';
  // 器灵沉睡：全身秘技都不生效
  if (typeof yaoAsleep === 'function' && yaoAsleep()) return '器灵沉睡中，拓印不生效';
  // 目标灵器带乡愁：其他秘技不生效
  if (typeof yaoMingHasIt === 'function' && yaoMingHasIt(host, 'u_village')) return '目标灵器带乡愁，其他秘技不生效';
  // 外职业：刻上也不生效（S.cls 缺失时按未知放行，避免老存档全被误判）
  if (L.cls && S.cls && L.cls !== S.cls) return '职业不符，刻上也不生效';
  // 路线未解锁：刻上也不生效
  if (L.cls && typeof routeAvailable === 'function' && !routeAvailable(L.cls, L.route)) return '路线未解锁，刻上也不生效';
  // 目标灵器没装备：装备后才可能生效
  if (!ypTuoEquipped(host)) return '目标灵器未装备，装备后才生效';
  // 已生效的拓印
  const act = ypTuoActiveLegs();
  // 同名已生效：不叠加
  if (act.indexOf(lg.leg) >= 0) return '同名拓印已生效，不叠加';
  // 已有占位拓印：本次刻上不生效
  const max = (typeof YAO_MING_BAL !== 'undefined' && YAO_MING_BAL.tuo && YAO_MING_BAL.tuo.max) || 1;
  if (act.length >= max) return '已有生效拓印，本次刻上不生效';
  // 生效
  return '';
}
// 把游戏 yaoTuoCheck 的原因归成短标签（只做归类，不重写判定）
function ypTuoWhyTag(why) {
  // 可拓印
  if (!why) return '';
  // 已拓印过这件
  if (why.indexOf('拓印过') >= 0) return '已拓印过';
  // 秘技满 4 条
  if (why.indexOf('秘技') >= 0) return '秘技已满 4 条';
  // 灵技满
  if (why.indexOf('灵技') >= 0) return '灵技已满';
  // 魂玉不足
  if (why.indexOf('魂玉') >= 0) return '魂玉不足';
  // 其他原样
  return why;
}
// 组装当前目标灵器下的料行（含可拓印判定、筛选、排序）
function ypTuoRows(host) {
  // 全部料 + 可拓印判定（复用 game yaoTuoCheck，空串 = 可拓印）
  let rows = ypTuoMats().map(lg => {
    // 判定结果
    const why = host && typeof yaoTuoCheck === 'function' ? yaoTuoCheck(host.id, lg.id) : '先选一件目标灵器';
    // 效果是否生效（职业 / 路线 / 装备栏 / 同名 / 占位 / 沉睡 / 乡愁）
    const liveWhy = host && !why ? ypTuoLiveWhy(host, lg) : '';
    // 一行
    return { lg, why, liveWhy, ok: !why, live: !why && !liveWhy };
  });
  // 档位筛选
  if (YP.tuoTier === 'anc') rows = rows.filter(r => r.lg.anc && !r.lg.primal);
  else if (YP.tuoTier === 'primal') rows = rows.filter(r => !!r.lg.primal);
  // 状态筛选：可拓印 = 能刻且会生效
  if (YP.tuoState === 'ok') rows = rows.filter(r => r.live);
  else if (YP.tuoState === 'no') rows = rows.filter(r => !r.live);
  // 档位序：太古在前
  const tr = lg => lg.primal ? 0 : 1;
  // 排序
  if (YP.tuoSort === 'tier') rows.sort((a, b) => tr(a.lg) - tr(b.lg) || ypTuoJade(a.lg) - ypTuoJade(b.lg));
  else if (YP.tuoSort === 'name') rows.sort((a, b) => String(ypTuoAffName(a.lg)).localeCompare(String(ypTuoAffName(b.lg))));
  else rows.sort((a, b) => ypTuoJade(a.lg) - ypTuoJade(b.lg) || tr(a.lg) - tr(b.lg));
  // 返回
  return rows;
}
// 目标灵器还能不能继续拓印：返回原因（空串 = 还能拓印）
// 只看结构：已有拓印词条（同一件只取第 1 个生效）或秘技名额已满
function ypTuoHostDone(h) {
  // 没灵器
  if (!h || !h.ling) return '';
  // 已有 x:t.* 拓印词条：再刻不会生效，视为已经拓印过
  if ((h.ling.sk || []).some(x => String(x && x.k).indexOf('x:t.') === 0)) return '已拓印过';
  // 秘技上限
  const miCap = (typeof YAO_MI_MAX !== 'undefined') ? YAO_MI_MAX : 4;
  // 秘技数
  const mi = typeof yaoMiCount === 'function' ? yaoMiCount(h.ling) : (h.ling.sk || []).filter(x => ypIsMi(x.k)).length;
  // 秘技已满：拓印要占 1 个秘技名额
  if (mi >= miCap) return '秘技已满';
  // 还能拓印
  return '';
}
// 目标灵器是否有至少 1 件能刻的料（复用游戏 yaoTuoCheck，空串 = 能刻）
function ypTuoHostHasMat(h, mats) {
  // 没有目标或没有判定函数：当作没有
  if (!h || typeof yaoTuoCheck !== 'function') return false;
  // 逐件料
  for (const lg of (mats || [])) {
    // 有一件能刻就够
    if (!yaoTuoCheck(h.id, lg.id)) return true;
  }
  // 一件都刻不了
  return false;
}
// 底子资质估计：壶内同族资质前 3 只，每维取最大 ×1.025（定向合成单步期望，封顶 3000）
function ypBaseAptCeil(base) {
  // 没有底子或没有壶
  if (!base || !A || !A.yao || !A.yao.pot) return null;
  // 同族且可作材料（誓约魂不能炼）
  const list = A.yao.pot.filter(s => s && s.sp === base.sp && !s.bind && s.apt);
  // 一只都没有
  if (!list.length) return null;
  // 按三维和取前 3
  const top = list.slice().sort((a, b) => (b.apt[0] + b.apt[1] + b.apt[2]) - (a.apt[0] + a.apt[1] + a.apt[2])).slice(0, 3);
  // 每维最大 ×1.025
  return [0, 1, 2].map(i => Math.min(3000, Math.round(Math.max(...top.map(s => s.apt[i] || 0)) * 1.025)));
}
// 执行一次拓印（游戏 yaoTuo 内部会二次校验 + 刷新属性 + 存档）
function ypTuoGo(lgId) {
  // 已在执行：防双击重入
  if (YP.tuoBusy) return;
  // 冷却中：两次确认点击太近，直接忽略（防双击绕过两段确认）
  if (Date.now() - (YP.tuoCool || 0) < 500) return;
  // 目标灵器
  const host = ypTuoHosts().find(x => x.id === YP.tuoHost);
  // 没目标
  if (!host) { YP.tuoNote = '先选一件目标灵器'; YP.tuoNoteKind = 'bad'; YP.tuoArm = ''; ypRender(); return; }
  // 料还在背包里
  const lg = (S.inv || []).find(x => x.id === lgId);
  // 料没了
  if (!lg) { YP.tuoNote = '这件料已经不在背包里了'; YP.tuoNoteKind = 'bad'; YP.tuoArm = ''; ypRender(); return; }
  // 效果复核：不生效的料不执行（按钮本来不渲染，这里兜底）
  const liveWhy = ypTuoLiveWhy(host, lg);
  // 不生效
  if (liveWhy) { YP.tuoNote = '不执行：' + liveWhy; YP.tuoNoteKind = 'warn'; YP.tuoArm = ''; ypRender(); return; }
  // 先记名字（执行后 lg 会被吞掉，引用还在但列表已移除）
  const lgName = ypItemLabel(lg), aff = ypTuoAffName(lg), jade = ypTuoJade(lg), hostName = ypItemLabel(host);
  // 置忙，直到执行与重画结束
  YP.tuoBusy = true;
  // 出错也要收尾
  try {
    // 调游戏执行（内部自带前置校验与存档）
    const r = typeof yaoTuo === 'function' ? yaoTuo(host.id, lg.id) : { err: '游戏没有 yaoTuo' };
    // 失败
    if (r && r.err) { YP.tuoNote = '拓印失败：' + r.err; YP.tuoNoteKind = 'bad'; }
    // 成功
    else {
      // 存档失败标记：yaoTuo 内部已 save，这里再显式 save 一次并检查返回值
      let saveBad = false;
      // 存档异常不影响已经完成的拓印，但必须提示玩家
      try { if (typeof save === 'function' && save() === false) saveBad = true; } catch (e) { saveBad = true; }
      // 文案
      YP.tuoNote = `已拓印：${hostName} ← ${aff}（吞掉「${lgName}」，魂玉 -${jade}）` + (saveBad ? '；⚠ 存档失败，请手动备份存档' : '');
      // 颜色
      YP.tuoNoteKind = saveBad ? 'warn' : 'good';
      // 写游戏日志，便于事后核对
      if (typeof log === 'function') log(`[yao_fast_fuse] 拓印 ${hostName} ← ${aff}（${lgName}，魂玉 -${jade}）${saveBad ? ' 存档失败' : ''}`);
    }
  } finally {
    // 清选中（料可能已被吞掉）
    YP.tuoPick = '';
    // 清待确认
    YP.tuoArm = '';
    // 确认态一起清掉，避免倒计时定时器残留
    ypArmClear();
    // 清忙
    YP.tuoBusy = false;
    // 记冷却时间
    YP.tuoCool = Date.now();
    // 重画
    ypRender();
  }
}
// 拓印页：顶部选目标灵器，中间卡片网格选料，底部固定详情与确认
function ypTuoPage() {
  // 操作提示（拓印成功 / 失败都靠它反馈）
  const noteHtml = YP.tuoNote ? `<div class="note ${YP.tuoNoteKind}">${ypEsc(YP.tuoNote)}</div>` : '';
  // 全部目标灵器（身上 + 背包里带妖灵的装备）
  const hostsAll = ypTuoHosts();
  // 没有灵器
  if (!hostsAll.length) return `<div class="box warn"><div class="t">没有可拓印的目标灵器</div><div class="d">拓印是给「带妖灵的灵器」刻上传奇特效。先给一件灵器入器（植入妖灵），再回来拓印。</div></div>${noteHtml}`;
  // 全部料（先算出来，目标过滤要用）
  const all = ypTuoMats();
  // 至少还有一件灵器没拓印过、秘技也没满
  const hosts = hostsAll.filter(h => !ypTuoHostDone(h));
  // 全都被排除：说明原因，不再显示空下拉（保留刚才的拓印提示）
  if (!hosts.length) return `<div class="box warn"><div class="t">没有可再拓印的目标灵器</div><div class="d">${hostsAll.length} 件带妖灵的灵器都已拓印过或秘技已满（拓印要占 1 个秘技名额，同一件只取第 1 个生效）。</div></div>${noteHtml}`;
  // 勾了「只显示有材料」时，再按「至少有 1 件能刻的料」过滤
  const hostsShow = YP.tuoOnlyMat ? hosts.filter(h => ypTuoHostHasMat(h, all)) : hosts;
  // 过滤后一件不剩：保留勾选框，方便直接取消过滤
  if (!hostsShow.length) return `<div class="box"><div class="t">没有有材料的目标灵器</div><div class="d">当前背包里没有能刻到这些灵器上的料。</div>
    <label class="hint" style="display:inline-flex;align-items:center;gap:4px;cursor:pointer"><input type="checkbox" data-yp="tuoonlymat" checked>只显示有材料</label></div>${noteHtml}`;
  // 当前目标（记住的目标被过滤掉就落回第一件可选）
  let host = hostsShow.find(x => x.id === YP.tuoHost);
  // 兜底第一件
  if (!host) { host = hostsShow[0]; YP.tuoHost = host.id; }
  // 目标灵器是否已装备（只有已装备才可能生效）
  const hostEq = !!ypTuoEquipped(host);
  // 目标灵器的总条数
  const hostTotal = (host.ling.sk || []).length;
  // 秘技数
  const hostMi = typeof yaoMiCount === 'function' ? yaoMiCount(host.ling) : (host.ling.sk || []).filter(x => ypIsMi(x.k)).length;
  // 灵技数
  const hostLing = Math.max(0, hostTotal - hostMi);
  // 灵技上限
  const hostCap = typeof yaoLineCap === 'function' ? yaoLineCap(host.ling) : 16;
  // 当前筛选/排序后的行
  const rows = ypTuoRows(host);
  // 已隐藏的灵器数（已拓印过 / 秘技已满）
  const hostHideN = hostsAll.length - hosts.length;
  // 勾了「只显示有材料」时，再隐藏没有可刻料的灵器数
  const matHideN = YP.tuoOnlyMat ? hosts.length - hostsShow.length : 0;
  // 选中的料不在当前筛选里就清掉，避免详情指向看不见的料
  if (YP.tuoPick && !rows.some(r => r.lg.id === YP.tuoPick)) { YP.tuoPick = ''; YP.tuoArm = ''; }
  // 选中的行
  const sel = rows.find(r => r.lg.id === YP.tuoPick) || null;
  // 能刻的件数（游戏 yaoTuoCheck 通过）
  const fitN = all.reduce((n, lg) => n + ((typeof yaoTuoCheck === 'function' && !yaoTuoCheck(host.id, lg.id)) ? 1 : 0), 0);
  // 能刻且会生效的件数（职业 / 路线 / 装备栏 / 同名 / 占位都通过）
  const liveN = all.reduce((n, lg) => n + ((typeof yaoTuoCheck === 'function' && !yaoTuoCheck(host.id, lg.id) && !ypTuoLiveWhy(host, lg)) ? 1 : 0), 0);
  // 秘技上限
  const miCap = (typeof YAO_MI_MAX !== 'undefined') ? YAO_MI_MAX : 4;
  // 目标灵器下拉：灵技按游戏口径 = 总条数 - 秘技数，秘技单独显示（只列还能拓印的）
  const hostOpt = hostsShow.map(h => {
    // 总条数
    const total = (h.ling.sk || []).length;
    // 秘技数
    const mi = typeof yaoMiCount === 'function' ? yaoMiCount(h.ling) : (h.ling.sk || []).filter(x => ypIsMi(x.k)).length;
    // 灵技数（游戏卡片口径）
    const ling = Math.max(0, total - mi);
    // 灵技上限
    const cap = typeof yaoLineCap === 'function' ? yaoLineCap(h.ling) : 16;
    // 是否已装备
    const eq = ypTuoEquipped(h) ? '已装备' : '背包';
    // 返回
    return `<option value="${ypEsc(h.id)}"${h.id === host.id ? ' selected' : ''}>${ypEsc(ypItemLabel(h))} · ${eq} · 灵技 ${ling}/${cap} · 秘技 ${mi}/${miCap}</option>`;
  }).join('');
  // 分段按钮（档位 / 状态 / 排序共用；第三项可选 title）
  const seg = (arr, cur, act) => arr.map(([v, n, t]) => `<button class="btn${cur === v ? ' pri' : ''}" data-yp="${act}" data-v="${v}"${t ? ` title="${ypEsc(t)}"` : ''}>${n}</button>`).join('');
  // 料卡片网格：整卡只负责选中，执行统一放到底部详情
  const cards = rows.map(r => {
    // 料
    const lg = r.lg;
    // 是否是当前选中
    const picked = YP.tuoPick === lg.id;
    // 将获得的词条名 / 描述
    const an = ypTuoAffName(lg), ad = ypTuoAffDesc(lg);
    // L1：能不能刻（游戏 yaoTuoCheck 的结论）
    const l1 = r.ok ? '' : ypTuoWhyTag(r.why);
    // L2：能刻的前提下会不会生效
    const l2 = r.ok ? (r.liveWhy || '') : '';
    // 状态行以 L1 为准；L1 不通过时不显示 L2 原因
    const stat = l1 ? `不能刻：${l1}` : (l2 ? `能刻 · ${l2}` : '能刻 · 会生效');
    // 卡片左侧色条：会生效 good，能刻但不生效 warn，不能刻 bad
    const cls = r.live ? ' good' : (r.ok ? ' warn' : ' bad');
    // 悬停提示：状态 + 完整词条（卡片里描述会被省略号截断）
    const tip = stat + '｜获得：' + an + (ad ? ' · ' + ad : '');
    // 返回
    return `<div class="tuocard${cls}${picked ? ' sel' : ''}" data-yp="tuosel" data-v="${ypEsc(lg.id)}" title="${ypEsc(tip)}">
      <div class="t">${ypEsc(ypItemLabel(lg))}<span class="tag">${ypTuoTier(lg)}</span></div>
      <div class="d">获得：<b>${ypEsc(an)}</b>${ad ? ' · ' + ypEsc(ad) : ''}</div>
      <div class="f"><span class="tag ${r.live ? 'ok' : (r.ok ? 'warn' : 'miss')}">${ypEsc(stat)}</span><span class="tag">魂玉 ${ypTuoJade(lg)}</span></div>
    </div>`;
  }).join('');
  // 待确认倒计时（只对当前选中的料有效）
  const leftTuo = sel && YP.tuoArm === sel.lg.id ? ypArmLeft() : 0;
  // 底部详情 / 确认区
  const detail = sel ? (() => {
    // 料
    const lg = sel.lg;
    // 词条预览
    const an = ypTuoAffName(lg), ad = ypTuoAffDesc(lg);
    // 是否已进入 3 秒确认
    const armed = YP.tuoArm === lg.id;
    // L1：不能刻的原因（空 = 能刻）
    const l1 = sel.ok ? '' : ypTuoWhyTag(sel.why);
    // L2：能刻但不生效的原因（空 = 会生效）
    const l2 = sel.ok ? (sel.liveWhy || '') : '';
    // 详情配色
    const cls = sel.live ? 'good' : (sel.ok ? 'warn' : 'bad');
    // 返回
    return `<div class="box ${cls}">
      <div class="t">已选：${ypEsc(ypItemLabel(lg))}<span class="tag">${ypTuoTier(lg)}</span></div>
      <div class="d">获得词条：<b>${ypEsc(an)}</b>${ad ? ' —— ' + ypEsc(ad) : ''}</div>
      <div class="d">消耗：魂玉 ${ypTuoJade(lg)} · 吞掉这件料 · 占 1 个秘技名额 + 1 条词条位。</div>
      <div class="d">不能刻：<b>${ypEsc(l1 || '无')}</b></div>
      <div class="d">能刻但不生效：<b>${sel.ok ? ypEsc(l2 || '无') : '—（当前不能刻）'}</b></div>
      ${armed ? `<div class="row"><span class="hint" style="flex:1">确认后会立即写入游戏，无法撤销</span><button class="btn" data-yp="tuocancel">取消</button><button class="btn pri" data-yp="tuo" data-yp-confirm="tuo" data-v="${ypEsc(lg.id)}"${leftTuo ? ' disabled' : ''}>${leftTuo ? `确认（${leftTuo}s）` : '点击确认拓印'}</button></div>`
        : (sel.live ? `<div class="row"><span class="hint" style="flex:1">第一次点只进入确认，不会执行</span><button class="btn pri" data-yp="tuo" data-v="${ypEsc(lg.id)}">拓印到「${ypEsc(ypItemLabel(host))}」</button></div>` : '')}
    </div>`;
  })() : `<div class="box"><div class="d">点上方卡片选择要拓印的料；只有「会生效」的料才显示执行按钮。</div></div>`;
  // 组合完整页面（紧凑版：目标 + 过滤同一行，说明压成一行小字）
  return `<div class="tuohead">
    <div class="row"><span class="nm">目标灵器</span><select data-yp="tuohost">${hostOpt}</select>
      <label class="hint tuoopt"><input type="checkbox" data-yp="tuoonlymat"${YP.tuoOnlyMat ? ' checked' : ''}>只显示有材料</label></div>
    <div class="hint">当前：<b>${ypEsc(ypItemLabel(host))}</b> · ${hostEq ? '已装备（可生效）' : '未装备（不会生效）'} · 灵技 ${hostLing}/${hostCap} · 秘技 ${hostMi}/${miCap}${hostHideN || matHideN ? ` · 已隐藏 ${hostHideN} 件已拓印/满秘技${matHideN ? `、${matHideN} 件无材料` : ''}` : ''}</div>
    <div class="hint tuo-rule">拓印会吞料并占 1 个秘技名额 + 1 条词条位；同一件只取第 1 个生效，未生效也会扣魂玉。</div>
    ${noteHtml}
  </div>
  <div class="tuobar">
    <span class="nm">档位</span>${seg([['all', '全部'], ['anc', '上古'], ['primal', '太古']], YP.tuoTier, 'tuotier')}
    <span class="nm">状态</span>${seg([['all', '全部'], ['ok', '可拓印'], ['no', '不可']], YP.tuoState, 'tuostate')}
    <span class="nm">排序</span>${seg([['jade', '魂玉↑', '按魂玉消耗从低到高（默认）'], ['tier', '档位', '太古在前'], ['name', '按词条名', '按获得的词条名排序；再点一次恢复魂玉排序']], YP.tuoSort, 'tuosort')}
  </div>
  <div class="hint">共 ${all.length} 件料：能刻 <b>${fitN}</b>，会生效 <b>${liveN}</b>；点卡片看详情。</div>
  ${ypTuoCubeBad() ? '<div class="hint" style="color:#f0d070">⚠ 魔盒里有无法识别的部件，魔盒内的同名拓印冲突可能无法判断；请以游戏原生拓印界面为准。</div>' : ''}
  ${cards ? `<div class="tuogrid">${cards}</div>` : `<div class="box"><div class="d">${all.length ? '当前筛选下没有符合条件的料。' : '背包里没有可拓印的上古 / 太古传奇。'}</div></div>`}
  ${detail}`;
}
// 整窗渲染
function ypRender() {
  // 上膛态与确认态不一致（切页 / 换底子 / 换料 / 重算过）：作废确认，避免过期状态被执行
  if (YP.confirm) {
    // 这次确认是否仍然对应当前上膛目标
    const still = YP.confirm.act === 'tuo' ? (YP.tuoArm === YP.confirm.id) : (YP.arm === YP.confirm.act);
    // 对不上就清
    if (!still) ypArmClear();
  }
  // 面板外的卖 / 超度 / 领取 / 读档会改壶：浅比较变了才让指纹失效（保住兜底语义，不每次重画都清缓存）
  ypPotTouch();
  // 根节点
  const root = document.getElementById('yfp');
  // 没建
  if (!root) return;
  // 悬浮条模式：只留一条，不挡游戏
  if (YP.mini && YP.running) {
    // 根节点标记为 mini：整层点击穿透，只让悬浮条可点
    root.classList.add('mini');
    // 只画悬浮条
    root.innerHTML = `<div class="minibar"><span>炼妖</span><b data-yp-mm></b><span data-yp-pg></span><span class="p" data-yp-progress></span>
      <button class="btn" data-yp="mini">展开</button>
      <button class="btn" data-yp="pause">暂停</button>
      <button class="btn danger" data-yp="stop">停止</button></div>`;
    // 换成悬浮条后旧的 ? 固定浮层已脱离 DOM，收起，避免悬在游戏画面上
    if (YP.tipPin && !document.contains(YP.tipPin)) { YP.tipPin = null; ypTipHide(); }
    // 刷一次进度
    ypProgress();
    // 结束
    return;
  }
  // 回到完整面板：去掉 mini 的点击穿透
  root.classList.remove('mini');
  // 记录正文滚动位置
  const body = root.querySelector('.body');
  // 位置
  const top = body ? body.scrollTop : 0;
  // 顶栏右侧只留刷新 / 关闭，不再放提示文字
  // 步骤按钮（拓印模式只留返回炼妖；炼妖模式四步 + 拓印入口，执行中不显示避免打断）
  const steps = YP.tuoMode
    ? `<button class="btn" data-yp="mode" data-v="lian">← 返回炼妖</button>`
    : [[1, '目标'], [2, '方案'], [3, '过程'], [4, '结果']].map(([v, n]) => `<button class="btn${YP.step === v ? ' on' : ''}${YP.step !== v && YP.reached >= v ? ' done' : ''}" data-yp="go" data-v="${v}" title="切到第 ${v} 步">${v} ${n}</button>`).join('') + (YP.running ? '' : `<button class="btn" data-yp="mode" data-v="tuo" title="打开拓印清单">拓印</button>`) + ((!YP.tuoMode && YP.running && YP.step !== 3) ? '<button class="btn pri" data-yp="go" data-v="3" title="执行在后台继续，过程页只是停止刷新">执行中 · 回过程页</button>' : '') + ((!YP.tuoMode && YP.running) ? '<button class="btn" data-yp="mini">收起</button>' : '');
  // 计算阶段：先画一帧进度条，再让出事件循环做实际重算
  const busyPage = `<div class="box"><div class="t">计算中…</div><div class="pbar"><i style="width:${Math.max(8, YP.calcP || 10)}%"></i></div><div class="d">正在重算选材 / 批命 / 合成 / 胜率</div></div>`;
  // 方案数据：方案 / 过程 / 结果页共用一份，避免同帧重复重算（拓印模式不需要）
  const pd = (!YP.tuoMode && (YP.step === 2 || YP.step === 3 || YP.step === 4)) ? ypPlanData() : null;
  // 页面（拓印模式走拓印页；计算中只画进度条，避免同步重算时没有反馈）
  const page = YP.tuoMode ? ypTuoPage() : (YP.step === 2 && YP.calcBusy ? busyPage : YP.step === 1 ? ypStepTarget() : YP.step === 2 ? ypStepPlan(pd) : YP.step === 3 ? ypStepRun(pd) : ypStepResult(pd));
  // 内容
  root.innerHTML = `<div class="mask" data-yp="close"></div><div class="win">
    <header><b>${YP.tuoMode ? '拓印清单' : '炼妖方案'}</b><div class="steps">${steps}</div>
      <button class="btn" data-yp="refresh" style="margin-left:auto" title="重新读取魂玉 / 金币 / 朱砂 / 壶与残页，清掉旧缓存">刷新</button>
      <button class="btn" data-yp="close" title="关闭">关闭</button></header>
    ${(!YP.tuoMode && YP.mi.on) ? `<div class="box" style="margin:6px 10px 0"><div class="row" style="align-items:center"><span style="flex:1">自动凑秘技：${ypEsc(YP.mi.status || '运行中')} · 已尝试 ${YP.mi.runs}/${YP.mi.cap} 次</span><button class="btn danger" data-yp="mifarmstop">停止</button></div><div class="hint">只补秘技页 / 带鸣的魂；关面板会停止。</div></div>` : ''}
    ${(!YP.tuoMode && !YP.running && !YP.mi.on) ? ypResumeBar() : ''}
    <div class="body">${YP.tuoMode ? '' : (YP.step === 2 ? '' : ypSelfLine() + ypSelfList())}${page}</div>
    ${YP.tuoMode ? '' : ypFoot(pd)}
    ${YP.picker.open && !YP.tuoMode ? ypPickerHtml() : ''}
  </div>`;
  // 整页重画会换掉旧节点：固定住的 ? 浮层若指向已脱离的节点就收起，避免悬在新界面上
  if (YP.tipPin && !document.contains(YP.tipPin)) { YP.tipPin = null; ypTipHide(); }
  // 恢复正文滚动
  const b2 = root.querySelector('.body');
  // 有就还原
  if (b2 && top) b2.scrollTop = top;
}
// 节流重画：80ms 内的多次调用合并成一次，避免档位连点时整页反复重画
function ypRenderSoon() {
  // 已经排队就复用，不重复排
  if (ypRTimer) return;
  // 排队一次
  ypRTimer = setTimeout(() => {
    // 清标记
    ypRTimer = 0;
    // 面板还开着才重画
    if (YP.open) ypRender();
  }, 80);
}
// 清掉节流重画的排队
function ypRenderSoonClear() {
  // 没有排队就返回
  if (!ypRTimer) return;
  // 取消并清零
  clearTimeout(ypRTimer); ypRTimer = 0;
}
// 打开
function ypOpen() {
  // DLC 没加载
  if (typeof yaoActive !== 'function' || !yaoActive()) return;
  // 没账号
  if (typeof A === 'undefined' || !A || !A.yao) return;
  // 样式
  ypStyle();
  // 根节点
  let root = document.getElementById('yfp');
  // 没有就建
  if (!root) {
    // 建
    root = document.createElement('div');
    // id
    root.id = 'yfp';
    // 挂到 body
    document.body.appendChild(root);
  }
  // 打开
  YP.open = true;
  // 显示
  root.classList.add('on');
  // 面板打开：终焉浮动条压到面板之下，避免盖住面板底部按钮
  if (typeof ypUltraFloatZ === 'function') ypUltraFloatZ();
  // 重画
  ypRender();
  // 滚到结果
  ypScroll();
}
// 关闭
function ypClose(keepGrad) {
  // 关面板顺手收起 ? 浮层
  YP.tipPin = null; ypTipHide();
  // 关面板时收起词条选择器
  YP.picker.open = false; YP.picker.draft = new Set();
  // 关面板后自检记录转为「上次」，下次打开仍能看到
  if (YP.selfCheck.downgrades.length) YP.selfCheck.live = false;
  // 关面板只暂停，不结束本轮（停止必须由用户点「停止」）
  if (YP.running) ypPauseNow();
  // 一键毕业默认随面板暂停；keepGrad=true 时（开终焉循环）保留后台继续跑
  if (YP.grad.on && !keepGrad) ypGradPause('关闭面板');
  // 自动凑秘技随面板关闭停止（内部启动终焉时用 busyClose 跳过）
  if (YP.mi.on && !YP.mi.busyClose) ypMiStop('面板已关闭', false, true);
  // 取消还没执行的搜索防抖，避免关面板后又重画
  if (ypQTimer) { clearTimeout(ypQTimer); ypQTimer = 0; }
  // 取消排队中的档位合并重画
  ypRenderSoonClear();
  // 关面板时若还在拼音合成，标记一并清掉，避免下次打开搜索被卡住
  ypImeOn = false;
  // 兜底：没在跑但有未落盘的改动，关面板前补存一次
  if (YP.dirty) {
    // 存档
    ypSaveGame();
    // 清脏
    YP.dirty = false;
  }
  // 关面板后不保留内存里的本轮：重开只走续跑入口，避免内存状态和存档状态打架
  YP.result = null;
  YP.last = null;
  YP.attempts = 0;
  YP.segDone = 0;
  YP.t0 = 0;
  YP.a0 = 0;
  YP.pages0 = 0;
  YP.jade0 = 0;
  YP.gold0 = 0;
  // 回到目标页
  YP.step = 1;
  // 一键毕业暂停中：重开直接落到过程页，方便点「继续毕业」
  if (YP.grad.paused) YP.step = 3;
  // 退出拓印模式，下次打开回到炼妖
  YP.tuoMode = false;
  // 清拓印选中、待确认与提示
  YP.tuoPick = ''; YP.tuoArm = ''; YP.tuoNote = '';
  // 状态
  YP.open = false;
  // 悬浮关掉
  YP.mini = false;
  // 批命直写进度兜底归零：关面板即停止写入，重开后不该再有进度条
  YP.bw = 0; YP.bwN = 0;
  // 作废已排队的批写作业（含预算 90% 暂停态），确保关面板后绝不会再写一张
  ypBookTok++;
  // 预算询问态一并作废：重开面板不自动恢复本轮
  YP.bwAsk = false; ypBookJob = null;
  // 不可逆确认态与倒计时定时器一起清掉
  ypArmClear();
  // 根节点
  const root = document.getElementById('yfp');
  // 隐藏
  if (root) root.classList.remove('on');
  // 悬浮条标记一并清掉，避免下次打开残留点击穿透
  if (root) root.classList.remove('mini');
  // 面板关闭：终焉浮动条恢复高于游戏 UI
  if (typeof ypUltraFloatZ === 'function') ypUltraFloatZ();
  // 重画（停止后的说明要落下来）
  if (root) ypRender();
}
// 切换
function ypToggle() {
  // 开着就关
  if (YP.open) ypClose();
  // 否则开
  else ypOpen();
}
// 滚到结果卡片
function ypScroll() {
  // 找卡片
  const el = document.querySelector('#yfp [data-yp-result]');
  // 没有
  if (!el) return;
  // 滚进视野
  if (el.scrollIntoView) el.scrollIntoView({ block: 'nearest' });
}
// 单步炼一次
function ypStepOnce() {
  // 炼妖在跑时不接单步：事件委托可能绕过按钮 disabled
  if (YP.running) { YP.note = '炼妖进行中，先暂停再单步'; YP.noteKind = 'bad'; ypRender(); return; }
  // 底子
  const base = ypBase();
  // 没勾炼妖
  if (!YP.plans.has('fuse')) { YP.note = '「炼妖」方案没勾选'; YP.noteKind = 'bad'; ypRender(); return; }
  // 没底子 / 目标
  if (!base || !ypT().length) return;
  // 挑材料
  const pick = ypBestMate(ypBestCfg(base));
  // 单步凑不齐时的推进材料
  const prog = (!pick || !(pick.p > 0)) ? ypProgressMate(ypProgCfg(base)) : null;
  // 优先用能一次命中的材料
  const mate = (pick && pick.p > 0 && pick.mate) ? pick.mate : (prog ? prog.mate : null);
  // 没材料
  if (!mate) { YP.note = '没有可用材料'; YP.noteKind = 'bad'; ypRender(); return; }
  // 条数超过单次上限：单步也救不了
  if ((!pick || !(pick.p > 0)) && ypT().length > ypFuseLimit(base).nEff) {
    // 说明
    YP.note = `目标 ${ypT().length} 条超过单次保留上限 ${ypFuseLimit(base).nEff} 条，先压目标`;
    // 颜色
    YP.noteKind = 'bad';
    // 重画
    ypRender();
    // 结束
    return;
  }
  // 费用
  const cost = ypFuseCostSafe();
  // 不够
  if (A.yao.jade < cost.jade || S.gold < cost.gold) { YP.note = '魂玉或金币不够'; YP.noteKind = 'bad'; ypRender(); return; }
  // 首次单步要建基线
  if (!YP.attempts) { YP.jade0 = A.yao.jade; YP.gold0 = S.gold; YP.baseId = base.id; YP.serial = 0; }
  // 炼
  const r = yaoFuse(base.id, mate.id);
  // 出错
  if (!r || r.err) { YP.note = (r && r.err) || '炼妖失败'; YP.noteKind = 'bad'; ypRender(); return; }
  // 记录
  YP.last = r;
  // 次数 / 序号
  YP.attempts++; YP.serial++;
  // 底子
  YP.baseId = r.child.id;
  // 壶内容变了
  ypPotDirty();
  // 命中
  if (ypMatch(r.child, YP.onlyHi, ypSpReq())) {
    // 说明
    YP.note = `命中目标 · 共炼 ${YP.attempts} 次`; YP.noteKind = 'good';
    // 卡片
    ypSetResult(ypMakeResult(r.child, '命中目标', true));
    // 记产出
    ypTrace(r.child, true);
    // 收藏
    if (YP.autoKeep) ypKeep(r.child);
    // 音效
    if (typeof sfx === 'function') sfx('legend');
    // 进结果页
    YP.step = 4;
  } else {
    // 说明
    YP.note = ''; YP.noteKind = '';
    // 卡片
    ypSetResult(ypMakeResult(r.child, '单步', false));
    // 记产出
    ypTrace(r.child, false);
  }
  // 存档（单步本来就少见，直接存）
  ypSaveGame();
  // 重画
  ypRender();
  // 滚到结果
  ypScroll();
}

