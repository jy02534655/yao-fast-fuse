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
// 正文滚动位置按页面分别记忆；busy 占位页较短时不能用它的 0 覆盖原位置
const ypBodyScrollMem = { key: '', top: 0, busy: false };
// 当前正文所属页面：步骤页与拓印页分开，切换页面时回到顶部
function ypBodyViewKey() {
  // 拓印使用独立键，其余按步骤区分
  return YP.tuoMode ? 'tuo' : `step${YP.step}`;
}
// 记录当前正文位置；定向滚动结束后也调用它同步记忆
function ypRememberBodyTop() {
  // 根节点与正文容器
  const root = document.getElementById('yfp');
  const body = root && root.querySelector('.body');
  // 容器存在才记录
  if (body) ypBodyScrollMem.top = body.scrollTop;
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
  // 从浮层重新展开完整面板：清除浮层标记，任务本身继续运行
  YP.mi.mini = false;
  // 展开后保留“上次”报告供查看，只标记已读；以后关闭面板不再被旧报告强制拉回方案页
  if (!YP.mi.on && YP.mi.report) YP.mi.reportSeen = true;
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
  // 关面板时收起词条与底子选择器，避免下次打开仍停留在旧弹窗
  YP.picker.open = false; YP.picker.draft = new Set();
  YP.favOpen = false;
  // 批量提质随面板关闭而停止，并清掉本轮内存中的产物 id；已收藏妖灵仍在壶中
  // 关闭前记录旧产物数量，给玩家明确「还能按 ID 找回」的说明
  const closedOutputs = (YP.quality.outputs || []).length;
  ypQualityReset(true);
  // 关面板时本批有产物：提示保护已解除，可凭复制出的 ID 回壶查找
  if (closedOutputs) {
    // 说明文案按 §6.2 口径
    YP.note = `关闭面板已停止批量提质，本批 ${closedOutputs} 只产物的记录与保护已解除；妖灵仍在壶中，可凭之前复制的 ID 查找`;
    // 提示颜色
    YP.noteKind = 'warn';
  }
  // 关面板后自检记录转为「上次」，下次打开仍能看到
  if (YP.selfCheck.downgrades.length) YP.selfCheck.live = false;
  // 关面板只暂停，不结束本轮（停止必须由用户点「停止」）
  if (YP.running) ypPauseNow();
  // 一键毕业默认随面板暂停；keepGrad=true 时（开终焉循环）保留后台继续跑
  if (YP.grad.on && !keepGrad) ypGradPause('关闭面板');
  // 凑资源运行中关闭面板：收为独立浮层并继续执行；只有内部启动终焉的 busyClose 才直接关窗且不显示浮层
  const miKeepRunning = YP.mi.on && !YP.mi.busyClose;
  if (miKeepRunning) YP.mi.mini = true;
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
  // 下次打开从第 0 步目标开始；已有毕业 / 凑资源任务时会在下面覆盖落点
  YP.step = 0;
  // 一键毕业暂停中：重开直接落到过程页，方便点「继续毕业」
  if (YP.grad.paused) YP.step = 3;
  // 凑资源运行中，或还有未读结束报告：重开回到方案页；已读的旧报告不再改变落点
  if (YP.mi.mini || YP.mi.on || (YP.mi.report && !YP.mi.reportSeen)) YP.step = 2;
  // 退出拓印模式，下次打开回到炼妖
  YP.tuoMode = false;
  // 清拓印选中、待确认与提示
  YP.tuoPick = ''; YP.tuoArm = ''; YP.tuoNote = '';
  // 状态
  YP.open = false;
  // 普通炼妖悬浮标记关掉；凑资源自己的 mi.mini 保留，用于后台进度与结果入口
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
  // 普通关闭隐藏；保留凑资源浮层时继续显示根节点
  if (root && !YP.mi.mini) root.classList.remove('on');
  // 普通关闭移除点击穿透；保留凑资源浮层时维持 mini 类
  if (root) root.classList.toggle('mini', !!YP.mi.mini);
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
  // 没底子 / 目标：明确提示并跳回方案页，不能静默无反应
  if (!base) { YP.note = '请先选择一只底子，再单步执行'; YP.noteKind = 'bad'; YP.step = 2; ypRender(); return; }
  // 没有目标
  if (!ypT().length) { YP.note = '请先选择目标词条'; YP.noteKind = 'bad'; YP.step = 2; ypRender(); return; }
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
  // 即将执行单步炼妖：旧毕业汇总退出本次结果页
  ypGradInvalidateResult();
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

