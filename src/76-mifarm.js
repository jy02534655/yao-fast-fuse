/* ============================================================
   自动凑秘技：只补目标里缺的秘技（秘技页 / 带鸣的魂）。
   · 现有普通残页、高级残页、入器魂玉不消耗，只刷目标缺页；
   · 全流程只有一条 setTimeout 链：排下一拍前先 clear，停止 / 达标 / 关面板 / 读档都清理；
   · 秘技页：幽冥逢十层区域首领 100% 掉本区秘技页；
   · 鸣：秘境刷对应神兽（8%/次，12 次保底）、终焉刷对应首领（25%/次，4 次保底）、
         森罗殿饕餮（50%/次，5 次保底）。
   ============================================================ */

// 资源目标：四条鸣作为连续夺魂步骤，整体至少 90% 全部成功
const YP_MI_SOUL_TARGET = .9;
// 王庭 / 终焉 / 秘境连续 busy 超过 N 拍时触发熔断（15 拍 × 6s = 90s，足够识别结算卡住）
const YP_MI_BUSY_CAP = 15;
// 单条鸣至少需要多少只可用魂，才能让该条成功率达到目标
function ypMiSoulNeed(k) {
  // 当前底子已经拥有这条鸣：不再需要准备魂
  const self = ypBase();
  if (self && ypHit(self, k, YP.onlyHi)) return 0;
  // 游戏实际夺魂概率优先，缺少官方函数时沿用毕业体检的 25% 兜底
  const p = typeof ypStealP === 'function' ? Math.max(.01, Math.min(1, ypStealP())) : .25;
  // 只统计当前底子仍缺的鸣；已夺魂成功的目标不再重复备魂
  const base = self;
  // 待夺魂条数：没有底子时按全部目标鸣计算；单条补资源也保留整体 90% 所需份额
  const n = Math.max(1, ypT().filter(x => ypIsMing(x) && (!base || !ypHit(base, x, YP.onlyHi))).length);
  // 整体成功率 = 每条成功率^n ≥ 0.9，因此每条允许失败 q 满足 (1-q)^n=0.9
  const allowedFail = 1 - Math.pow(YP_MI_SOUL_TARGET, 1 / n);
  // 1-p 的幂次降到 q 以下即可；向上取整保证整体成功率不低于 90%
  return Math.max(1, Math.ceil(Math.log(allowedFail) / Math.log(1 - p)));
}
// 某条鸣还能分到多少只可用魂；一只魂只补一条鸣，避免多鸣魂被重复计入
function ypMiSoulCount(k) {
  // 壶缺失时为 0
  if (!A || !A.yao || !Array.isArray(A.yao.pot)) return 0;
  // 本条鸣需要的命数；不需要时直接 0
  const need = ypMiSoulNeed(k);
  // 需要的魂数；已够或不需要时不再占用
  if (need <= 0) return 0;
  // 当前底子，用于排除已写入的鸣
  const base = ypBase();
  // 剩余待夺鸣按目标的固定顺序排队，先满足排在前面的鸣
  const order = ypT().filter(x => ypIsMing(x) && (!base || !ypHit(base, x, YP.onlyHi)));
  // 每条鸣已分配到的魂数
  const got = new Map();
  // 本条鸣分配到的魂数
  let mine = 0;
  // 逐只可用魂按顺序分配
  for (const s of A.yao.pot) {
    // 受保护 / 不是魂直接跳过
    if (!ypIsSoul(s) || s.bind || s.keep || s.lock) continue;
    // 这只魂能补的鸣，只取仍在待夺队列里的
    const ks = (s.sk || []).map(x => x.k).filter(x => order.indexOf(x) >= 0);
    // 没有可用目标跳过
    if (!ks.length) continue;
    // 优先分给队列里最靠前且仍缺的鸣；本条鸣本身不在队列时也允许先用前面几条
    const pick = ks.sort((a, b) => order.indexOf(a) - order.indexOf(b)).find(x => (got.get(x) || 0) < ypMiSoulNeed(x));
    // 全部已够，跳过
    if (!pick) continue;
    // 记入分配
    got.set(pick, (got.get(pick) || 0) + 1);
    // 分到本条才计入
    if (pick === k) mine++;
  }
  // 返回本条实际可用魂数
  return mine;
}
// 某条鸣还需刷多少只：达到整体 90% 目标后停止
function ypMiSoulShort(k) {
  // 现有数量与整体方案要求数量之差
  return Math.max(0, ypMiSoulNeed(k) - ypMiSoulCount(k));
}
// 兼容旧调用：仍有可用魂但未达到数量时，不再视为“已凑齐”
function ypMiHasSoul(k) {
  // 至少达到本次高成功率资源目标
  return ypMiSoulShort(k) === 0;
}
// 页家族对应的中文
function ypMiFamName(fam) {
  // 契
  if (fam === 'qi') return '契页';
  // 变
  if (fam === 'bian') return '变页';
  // 诀
  if (fam === 'jue') return '诀页';
  // 化
  return '化页';
}
// 页 key 的家族：jt / js 走诀页；其余按游戏 yaoMiFam
function ypMiPageFam(pk) {
  // 转字符串
  const s = String(pk);
  // 诀页 / 术页
  if (s.indexOf('jt:') === 0 || s.indexOf('js:') === 0) return 'jue';
  // 游戏判定优先
  return (typeof yaoMiFam === 'function' ? yaoMiFam(pk) : '') || 'hua';
}
// 能掉某家族秘技页的幽冥首领层（区域循环，每 10 层一个首领）
function ypMiYinFloors(fam) {
  // 结果
  const out = [];
  // 幽冥每区层数
  const per = (typeof YIN_BAL === 'object' && YIN_BAL && YIN_BAL.per) || 10;
  // 区域表
  const zones = (typeof YIN_ZONES !== 'undefined' && Array.isArray(YIN_ZONES)) ? YIN_ZONES : [];
  // 逐区找
  for (let z = 0; z < zones.length; z++) {
    // 这一区掉的页家族
    const pg = zones[z] && zones[z].page;
    // 匹配；契页只在最后一区首领额外 50% 掉
    if (pg === fam || (fam === 'qi' && z === zones.length - 1)) out.push((z + 1) * per);
  }
  // 游戏表缺失时给最低兜底层
  if (!out.length) {
    // 兜底：化 10 / 变 20 / 诀 40 / 契 50
    if (fam === 'bian') out.push(20);
    else if (fam === 'jue') out.push(40);
    else if (fam === 'qi') out.push(50);
    else out.push(10);
  }
  // 返回
  return out;
}
// 选一个最稳的幽冥首领层：优先已通关过的最深匹配层，否则取最低匹配层
function ypMiPickYinFloor(fam) {
  // 当前幽冥最高层
  const best = (typeof S !== 'undefined' && S && S.yin && S.yin.best) || 0;
  // 全部匹配层
  const all = ypMiYinFloors(fam);
  // 已通关过的匹配层
  const safe = all.filter(f => f <= best);
  // 有就取最深，否则取最低
  return safe.length ? Math.max.apply(null, safe) : all[0];
}
// 鸣的来源：myth / ultra / core / court / vow
function ypMiMingInfo(k) {
  // 去掉 x:m. 前缀
  const mk = String(k).indexOf('x:m.') === 0 ? String(k).slice(4) : String(k);
  // 游戏表优先
  return (typeof YAO_MING !== 'undefined' && YAO_MING && YAO_MING[mk]) || null;
}
// 自动凑资源的完整复查间隔：普通局累计 25 次后重算缺口；预计保底完成时还会提前
const YP_MI_RECHECK_RUNS = 25;
// 把可自动获取的资源项按“还差数量”统一排序，数量少的先凑；同数量保持原目标顺序
function ypMiSortFarmItems(p) {
  // 目标原始顺序用于稳定排序，避免每次扫描对象键导致路线跳动
  const order = new Map((p.lack || []).map((k, i) => [k, i]));
  // 来源顺序只在缺数和目标顺序都相同时兜底
  const sourceRank = { page: 0, myth: 1, core: 2, ultra: 3, court: 4 };
  // 统一构造待执行项；每项记录来源、目标 key、缺数和原始来源下标
  const items = [];
  // 残页按页 key / 档位拆分；同一目标的诀页和术页可能是两个待获取项
  (p.pageShort || []).forEach((x, i) => {
    // 找到使用这张页的第一个未完成目标，用于显示名称和稳定排序
    const key = (p.lack || []).find(k => !ypIsMing(k) && ypPageShort([k]).some(row => row.pk === x.pk && row.tier === x.tier)) || (p.lack || [])[0] || '';
    items.push({ route: 'page', key, index: i, short: Math.max(1, x.lack), data: x });
  });
  // 神兽鸣使用还差的可用魂数量，而不是只看“缺这一条秘技”
  (p.myth || []).forEach((it, i) => {
    // 读取该鸣的实际缺魂数；旧测试计划没有 soulRows 时按 1 处理
    const row = (p.soulRows || []).find(x => x.k === it.k);
    items.push({ route: 'myth', key: it.k, index: i, short: Math.max(1, Number(row && row.short) || 1), data: it });
  });
  // 饕餮核心鸣同样按缺魂数量排序
  (p.core || []).forEach((it, i) => {
    // 当前鸣的缺魂数
    const row = (p.soulRows || []).find(x => x.k === it.k);
    items.push({ route: 'core', key: it.k, index: i, short: Math.max(1, Number(row && row.short) || 1), data: it });
  });
  // 终焉鸣同样按还差多少只魂排序
  (p.ultra || []).forEach((it, i) => {
    // 当前鸣的缺魂数
    const row = (p.soulRows || []).find(x => x.k === it.k);
    items.push({ route: 'ultra', key: it.k, index: i, short: Math.max(1, Number(row && row.short) || 1), data: it });
  });
  // 王庭鸣同样按还差多少只魂排序
  (p.court || []).forEach((it, i) => {
    // 当前鸣的缺魂数
    const row = (p.soulRows || []).find(x => x.k === it.k);
    items.push({ route: 'court', key: it.k, index: i, short: Math.max(1, Number(row && row.short) || 1), data: it });
  });
  // 稳定比较：缺数 → 目标顺序 → 来源 → 原来源内下标
  items.sort((a, b) => (a.short - b.short)
    || ((order.get(a.key) ?? 9999) - (order.get(b.key) ?? 9999))
    || (sourceRank[a.route] - sourceRank[b.route])
    || (a.index - b.index));
  // 返回统一队列，执行时按 route 找到对应数据
  return items;
}
// 当前缺口：目标里的秘技 - 底子已有；scopeKey 只收窄本次执行范围，不影响列表展示
function ypMiLack(scopeKey) {
  // 目标里的秘技
  const T = ypT().filter(k => ypIsMi(k));
  // 当前底子
  const base = ypBase();
  // 底子还缺的；单条执行时只检查指定目标，其他目标仍保留在 T 中供界面列表使用
  const lack = T.filter(k => (!scopeKey || k === scopeKey) && (!base || !ypHit(base, k, YP.onlyHi)));
  return { T, base, lack };
}
// 缺口拆成：缺页 / 缺魂 / 只能手动；传 scopeKey 时只规划这一条
function ypMiPlan(scopeKey) {
  // 基础缺口
  const g = ypMiLack(scopeKey || '');
  // 缺页（诀会展开成诀页 + 术页，按两档分别算）
  const pageShort = ypPageShort(g.lack);
  // 缺带鸣的魂：数量必须足以让剩余鸣的整体夺魂成功率达到 90%
  const mingNeed = g.lack.filter(k => ypIsMing(k) && ypMiSoulShort(k) > 0);
  // 每条鸣的现有 / 目标 / 还差数量，供界面明确展示
  const soulRows = g.lack.filter(k => ypIsMing(k)).map(k => ({ k, have: ypMiSoulCount(k), need: ypMiSoulNeed(k), short: ypMiSoulShort(k) }));
  // 缺页家族
  const pageFams = [];
  // 逐项拆家族
  for (const x of pageShort) {
    // 这一页的家族
    const f = ypMiPageFam(x.pk);
    // 去重
    if (pageFams.indexOf(f) < 0) pageFams.push(f);
  }
  // 来源分桶
  const myth = [], ultra = [], core = [], court = [], manual = [];
  // 逐条缺鸣
  for (const k of mingNeed) {
    // 来源
    const info = ypMiMingInfo(k);
    // 神兽
    if (info && info.src === 'myth' && typeof MYTH !== 'undefined' && MYTH && MYTH[info.key]) myth.push({ k, key: info.key });
    // 终焉
    else if (info && info.src === 'ultra') ultra.push({ k, key: info.key });
    // 饕餮核心
    else if (info && info.src === 'core') core.push({ k, key: info.key });
    // 王庭残魂：单人挑战对应首领收魂
    else if (info && info.src === 'court') court.push({ k, key: info.key });
    // 誓约等没有安全自动路线
    else manual.push(k);
  }
  // 初始估算只用于界面展示和诊断，不再作为整批任务的硬停止次数
  const soulRuns = it => Math.max(1, ypMiSoulShort(it.k)) * (it.src === 'myth' ? 48 : it.src === 'ultra' ? 8 : it.src === 'court' ? 5 : 10);
  // 各来源的初始估算次数
  const cap = Math.max(8, pageShort.length * 20 + myth.reduce((n, it) => n + soulRuns(it), 0) + ultra.reduce((n, it) => n + soulRuns(it), 0) + core.reduce((n, it) => n + soulRuns(it), 0) + court.reduce((n, it) => n + soulRuns(it), 0));
  // 可自动刷的条目数
  const farmN = pageShort.length + myth.length + ultra.length + core.length + court.length;
  // 返回
  return { T: g.T, base: g.base, lack: g.lack, pageShort, mingNeed, soulRows, pageFams, myth, ultra, core, court, manual, cap, farmN };
}
// 官方钥匙单价：优先读游戏函数，其次读熔炉平衡表，兜底 3
function ypMiKeyCost() {
  // 游戏函数
  if (typeof riftKeyCost === 'function') return Math.max(1, Math.floor(riftKeyCost() || 3));
  // 熔炉平衡表
  if (typeof FURNACE_BAL === 'object' && FURNACE_BAL && FURNACE_BAL.keySouls) return Math.max(1, Math.floor(FURNACE_BAL.keySouls));
  // 兜底
  return 3;
}
// 自动买钥匙：只走官方 riftBuyKey，补到 need 把；受本次流程上限约束
function ypMiBuyKeys(need) {
  // 状态
  const M = YP.mi;
  // 官方入口
  if (typeof riftBuyKey !== 'function') return { ok: false, why: '当前游戏版本没有 riftBuyKey 入口' };
  // 存档
  if (typeof S === 'undefined' || !S || !S.rift) return { ok: false, why: '读不到秘境存档' };
  // 单价
  const cost = ypMiKeyCost();
  // 本次新买数量
  let bought = 0;
  // 补到 need 把
  while ((S.rift.keys || 0) < need) {
    // 把数上限：防止单次流程无限买
    if (M.buyKeys >= M.buyCap) return { ok: false, bought, why: `本次已自动买 ${M.buyKeys}/${M.buyCap} 把，达到单次上限` };
    // 魂上限：即使单价变化也不超预算
    if (M.buySouls + cost > M.buySoulCap) return { ok: false, bought, why: `本次已花 ${M.buySouls}/${M.buySoulCap} 余烬之魂，达到单次上限` };
    // 余烬之魂不足
    if ((S.souls || 0) < cost) return { ok: false, bought, why: `余烬之魂不够（每把 ${cost}，持有 ${S.souls || 0}）` };
    // 官方手动买一把（不看自动购买开关）
    if (!riftBuyKey()) return { ok: false, bought, why: '官方买钥匙失败（可能钥匙已满或资源不足）' };
    // 计数
    bought++; M.buyKeys++; M.buySouls += cost;
  }
  // 买过就落盘，避免意外退出丢钥匙
  if (bought) ypSaveGame();
  // 成功
  return { ok: true, bought, cost };
}
// 临时关掉自动幽冥 / 自动秘境：否则打完一层会自己续层，停不到首领
function ypMiLockAuto() {
  // 状态
  const M = YP.mi;
  // 自动幽冥
  if (M.yinAuto === null && typeof S !== 'undefined' && S && S.yin) { M.yinAuto = S.yin.auto || 0; S.yin.auto = 0; }
  // 自动秘境
  if (M.riftAuto === null && typeof S !== 'undefined' && S && S.rift) { M.riftAuto = S.rift.auto || 0; S.rift.auto = 0; }
  // 不关官方「钥匙用完自动买」：模组买钥匙走 riftBuyKey，不受该开关影响；
  // 且关掉自动续层后该开关已无触发场景，保留用户原设置避免直接结束游戏丢配置
}
// 恢复被临时关掉的自动设置
function ypMiRestoreAuto() {
  // 状态
  const M = YP.mi;
  // 自动幽冥
  if (M.yinAuto !== null && typeof S !== 'undefined' && S && S.yin) { S.yin.auto = M.yinAuto; M.yinAuto = null; }
  // 自动秘境
  if (M.riftAuto !== null && typeof S !== 'undefined' && S && S.rift) { S.rift.auto = M.riftAuto; M.riftAuto = null; }
}
// 关掉上一局留下的结算弹窗（剧情 / 刻名不在这里关）
function ypMiCloseModal() {
  // 没有官方关闭函数就不做
  if (typeof closeModal !== 'function' || typeof document === 'undefined') return;
  // 弹窗节点
  const m = document.getElementById('modal');
  // 开着才关
  if (m && m.classList.contains('on')) closeModal();
}
// 更新凑秘技状态：面板日志、顶部进度条、卡片共用同一句话，并立即重画
function ypMiStatus(txt) {
  // 状态
  const M = YP.mi;
  // 等待类文案也带上当前具体资源；进本类文案已经带前缀，避免重复拼接
  const currentTx = M.currentKey ? `当前资源「${ypKn(M.currentKey)}」｜` : '';
  const fullTxt = /^(当前资源|正在凑)/.test(txt) ? txt : currentTx + txt;
  // 卡片 / 进度条
  M.status = fullTxt;
  // 面板日志（与进度条保持同一句话）
  YP.note = fullTxt;
  // 颜色
  YP.noteKind = 'good';
  // 面板开着或已收成浮层时立刻重画，避免状态停在上一条
  if (YP.open || M.mini) ypRender();
}
// 排下一拍：全流程只有这一个定时器
function ypMiSchedule(ms) {
  // 状态
  const M = YP.mi;
  // 没在跑就不排
  if (!M.on) return;
  // 先清旧定时器，避免叠加
  if (M.timer) { clearTimeout(M.timer); M.timer = 0; }
  // 排新的一拍
  M.timer = setTimeout(ypMiTick, Math.max(1000, ms || 2000));
}
// 刷新秘境资源读取：只清模组缓存，不调用游戏重绘 / 存档，避免干扰战斗或结算
function ypMiRefreshResources() {
  // 壶指纹与底子候选缓存必须失效，否则战斗后可能继续使用旧魂列表
  ypPotDirty();
  ypBasesCk = ''; ypBasesOut = null;
  // 残页直接读取 A.yao.pages，无需清页缓存；再清毕业 / 进度相关缓存供下一次渲染使用
  ypResumeCk = '';
}
// 当前路线的可量化进度：残页库存 + 每条鸣的可用魂数 + 已写入目标
function ypMiInvSig(p) {
  // 只序列化本次计划实际涉及的页与鸣，避免无关道具变化误判为进展
  const pages = (p.pageShort || []).map(x => {
    // 当前页库存；即使已经凑齐，也要在下次重算前保留最后一次读数用于比较
    const row = (A && A.yao && A.yao.pages && A.yao.pages[x.pk]) || [];
    return `${x.pk}:${x.tier}:${row[x.tier] || 0}`;
  });
  // 鸣魂按当前仍缺的目标统计；没有魂缺口时为空
  const souls = (p.soulRows || []).map(x => `${x.k}:${x.have}`);
  // 已写入目标变化也属于进展（例如毕业流程刚完成一次夺魂）
  const written = (p.lack || []).length;
  // 返回稳定字符串
  return `${written}|${pages.join(',')}|${souls.join(',')}`;
}
// 识别下一条自动路线、具体目标和连续无进展熔断局数
function ypMiRouteInfo(p) {
  // 状态
  const M = YP.mi;
  // 所有可自动获取项按缺数统一排序，最少的先凑
  const item = ypMiSortFarmItems(p)[0] || null;
  // 没有自动路线时保留当前名称，供手动路线提示使用
  if (!item) return { route: '', key: M.currentKey || '', cap: 20, item: null, estimate: YP_MI_RECHECK_RUNS };
  // 不同来源使用不同保底容错；神兽保底 12 次，给两倍窗口再加余量
  const cap = item.route === 'page'
    ? Math.max(20, (p.pageShort || []).length * 20)
    : item.route === 'myth' ? 30 : item.route === 'core' ? 16 : item.route === 'court' ? 20 : 20;
  // 按当前缺数和各来源保底次数估算接近完成所需局数，到这个“小轮次”结束时提前复查
  const perRun = item.route === 'myth' ? 12 : item.route === 'core' ? 5 : item.route === 'ultra' ? 4 : item.route === 'court' ? 5 : 20;
  // 残页没有稳定的单项目保底，按 20 局窗口；鸣魂按缺数 × 保底局数估算，且最迟 25 局复查
  const estimate = item.route === 'page' ? 20 : Math.max(1, item.short * perRun);
  // 返回路线、具体目标、熔断阈值和执行项
  return { route: item.route, key: item.key, cap, item, estimate };
}
// 当前是否必须重新扫描全部缺口：首次、手动刷新、到累计局数或终焉路线刚结束
function ypMiNeedFullPlan() {
  // 状态
  const M = YP.mi;
  // 没有缓存计划、手动刷新或终焉刚退出时必须完整复查
  if (!M.plan || M.forceCheck || M.ultraExitPending) return true;
  // 到达下一次复查局数后必须重算
  return M.runs >= (M.recheckAt || 0);
}
// 记录一次完整计划，并安排下一次复查；间隔不超过 25 局，也不晚于保底估算 / 熔断窗口
function ypMiArmRecheck(p, info) {
  // 状态
  const M = YP.mi;
  // 保存可复用计划和本次计划的局数基线
  M.plan = p;
  M.planRuns = M.runs;
  // 路线信息缺省时重新计算
  const now = info || ypMiRouteInfo(p);
  // 距离无进展上限还剩多少局；越接近越提前复查，及时确认库存
  const capLeft = Math.max(1, (M.noProgressCap || now.cap || 20) - M.noProgress);
  // 取 25 局、保底估算和剩余熔断窗口中的最小值
  const gap = Math.max(1, Math.min(YP_MI_RECHECK_RUNS, now.estimate || YP_MI_RECHECK_RUNS, capLeft));
  // 下一次完整复查的累计局数
  M.recheckAt = M.runs + gap;
  // 完整计划已响应手动刷新 / 终焉退出
  M.forceCheck = false;
  M.ultraExitPending = false;
}
// 切换当前路线时重置连续无进展计数；同一路线保留计数
function ypMiSetProgress(p) {
  // 状态
  const M = YP.mi;
  // 下一条路线
  const info = ypMiRouteInfo(p);
  // 当前具体资源同步到状态，保证总流程切换后浮层 / 卡片显示新条目
  if (info.key) M.currentKey = info.key;
  // 路线由具体目标和来源组成，避免页 / 魂之间互相重置
  const key = `${info.route}|${info.key}`;
  // 新路线：记录并重置；上一条的待复查计数不能算到新目标头上
  if (M.progressKey !== key) { M.progressKey = key; M.noProgress = 0; M.invSig = ypMiInvSig(p); M.pendingAttempt = false; M.settle = 0; M.ultraRoundKey = ''; }
  // 保存当前路线的熔断阈值
  M.noProgressCap = info.cap;
  // 返回路线信息
  return info;
}
// 成功提交一局后标记：战斗结束需要等待奖励入库并复查
function ypMiMarkAttempt() {
  // 状态
  const M = YP.mi;
  // 等待结束后复查两拍，避免旧库存导致重复刷同一条
  M.pendingAttempt = true;
  M.settle = 0;
}
// 完整复查后结算这一批局数：库存有变化则清零，否则累计上次复查至今的空轮数
function ypMiCheckProgress(p, rounds, routeChanged) {
  // 状态
  const M = YP.mi;
  // 当前库存签名
  const sig = ypMiInvSig(p);
  // 新路线的基线刚刚建立，旧路线的空轮不能算到新目标上
  if (routeChanged) { M.invSig = sig; }
  // 与上一拍不同：可能是新页 / 新魂 / 已写入，视为有进展
  else if (sig !== M.invSig) { M.noProgress = 0; M.invSig = sig; }
  // 没有变化：累加距上次完整复查以来完成的局数
  else if (rounds > 0) M.noProgress += rounds;
  // 已完成复查，清除等待标记
  M.pendingAttempt = false;
  // 不同来源使用不同保底容错；神兽保底 12 次，给两倍窗口再加余量
  const cap = M.noProgressCap || 16;
  // 连续无进展只用于提前复查，不能因为运气差就停掉整个自动流程
  if (M.noProgress >= cap) {
    // 到达阈值后清零重新累计，避免接下来每局都触发完整复查
    M.noProgress = 0;
  }
  // 继续自动凑，不因一段时间没掉货而停止
  return true;
}
// 自动凑秘技一拍：等待占用结束 → 重算缺口 → 开下一局
function ypMiTick() {
  // 状态
  const M = YP.mi;
  // 清掉自己这一拍的定时器
  if (M.timer) { clearTimeout(M.timer); M.timer = 0; }
  // 没在跑
  if (!M.on) return;
  // 每拍只清壶缓存，不扫描全部缺口；完整库存计划仅在复查节点读取
  ypMiRefreshResources();
  // 底子被销毁 / 被当材料吃掉 / 被别的流程换掉：不能继续拿旧计划刷
  if (M.baseId) {
    // 当前实际底子
    const bNow = ypBase();
    // 不见了或换了
    if (!bNow || bNow.id !== M.baseId) { ypMiStop('底子已不在壶里或已被更换', false, true); return; }
  }
  // 一键毕业在消耗资源：等它结束
  if (YP.grad.on) { ypMiStatus('一键毕业进行中，等它结束再补'); ypMiSchedule(30000); return; }
  // 普通炼妖 / 批命写入也会改壶：等当前段停下，避免底子 id 与材料同时变化
  if (YP.running || YP.bw > 0) { ypMiStatus('普通炼妖 / 批命写入进行中，等它暂停或结束再补'); ypMiSchedule(8000); return; }
  // 无论终焉仍在运行还是刚刚退出，都按 done 增量计入实际完成局数，避免漏掉最后一局
  const ultraDone = (YP.ultra && YP.ultra.done) || 0;
  const ultraDelta = Math.max(0, ultraDone - (M.lastUltraDone || 0));
  M.runs += ultraDelta;
  M.lastUltraDone = ultraDone;
  // 终焉循环（可能是本流程启动的）
  if (YP.ultra.on) {
    // 到计划复查点才重算全部缺口；缓存期间继续等待当前终焉目标
    const needUltraPlan = ypMiNeedFullPlan();
    // 未到复查点：只更新等待状态，不读取全部页 / 魂库存
    if (!needUltraPlan && M.plan) {
      ypMiStatus(`正在凑「${M.currentKey ? ypKn(M.currentKey) : '终焉鸣魂'}」｜终焉自动循环：${YP.ultra.state || '进行中'}｜第 ${M.runs} 局后复查`);
      ypMiSchedule(8000);
      return;
    }
    // 到复查点：重新读取全部资源，确认是否已凑齐或需要切换来源
    const p0 = ypMiPlan(M.scopeKey);
    // 本次复查距上次计划的新增局数
    const ultraRounds = M.plan ? Math.max(0, M.runs - (M.planRuns || 0)) : 0;
    // 旧路线用于避免把上一种资源的空轮算到新资源上
    const oldUltraRoute = M.progressKey;
    const ultraRoute = ypMiSetProgress(p0);
    const ultraRouteChanged = oldUltraRoute !== M.progressKey;
    // 已无自动缺口：停止终焉并结束；若只剩手动路线，也明确报告
    if (!p0.farmN) { ypMiStop(p0.manual.length ? ('剩下的秘技没有自动路线：' + p0.manual.map(ypKn).join('、')) : '秘技页与夺魂魂资源已备齐，回一键毕业写入 / 夺魂', !p0.manual.length); return; }
    // 终焉资源已经备齐，但还有其他来源：停掉终焉循环后切换；外部启动的也请求退出，避免永久等待
    if (!p0.ultra.length) {
      // 只有官方停止入口能安全收尾
      if (typeof ypUltraStop === 'function') {
        // 只请求打完当前局后退出，不强行中断战斗
        ypUltraStop('当前终焉鸣已凑齐，继续补其他秘技资源');
        // 标记终焉退出后强制复查最终库存，再选择其他资源
        M.ultraExitPending = true;
        M.plan = null; M.recheckAt = 0;
        // 本流程启动的直接等待切换；外部运行的提示玩家由终焉自行退出
        if (M.startedUltra) {
          M.startedUltra = false;
          ypMiStatus('终焉目标已完成，等待当前局结束后切换到下一条');
          ypMiSchedule(5000);
          return;
        }
        ypMiStatus('终焉目标已完成：已请求外部终焉循环退出，等待最后一局结束后继续');
        ypMiSchedule(5000);
        return;
      }
      // 没有停止入口：明确停止并提示玩家手动关闭终焉
      if (!M.startedUltra) { ypMiStop('终焉目标已完成，但当前游戏版本无法自动停止外部终焉循环，请手动关闭终焉后重试'); return; }
    }
    // 结算这一批终焉局数：有新魂清零，否则累计实际空轮
    if (!ypMiCheckProgress(p0, ultraRounds, ultraRouteChanged)) return;
    // 保存新计划并安排下一次复查
    ypMiArmRecheck(p0, ultraRoute);
    // 等待终焉打完，并保留当前具体资源名和复查进度
    ypMiStatus(`正在凑「${M.currentKey ? ypKn(M.currentKey) : '终焉鸣魂'}」｜终焉自动循环：${YP.ultra.state || '进行中'}｜下次第 ${M.recheckAt} 局复查`);
    ypMiSchedule(8000);
    return;
  } else if (M.startedUltra) {
    // 终焉已退出：下一拍必须重新完整扫描，不能继续使用旧终焉计划
    M.plan = null; M.recheckAt = 0;
    // 标记只消费一次；否则后续普通路线每拍都会清空计划，恢复成逐局全量复查
    M.startedUltra = false;
    // 没有主动请求切换时，终焉自行退出也要强制复查；已置位时保持不变
    M.ultraExitPending = true;
  }
  // 首通结局剧情：保留给玩家看，不当成卡死
  if (typeof storySession !== 'undefined' && storySession) { ypMiStatus('等待终焉结局剧情结束'); ypMiSchedule(3000); return; }
  // 刻名输入必须玩家自己写：停下并提示
  if (typeof document !== 'undefined' && document.getElementById('ultraName')) { ypMiStop('终焉刻名：请先写完名字再继续'); return; }
  // 战斗 / 秘境 / 团本占用：等待
  const busy = ypFarmBusy();
  // 有占用就等
  if (busy) {
    // 累计连续 busy 次数；空闲后清零
    M.busyCount = (M.busyCount || 0) + 1;
    // 超过熔断阈值：尝试退出王庭 / 终焉 / 秘境，再不行就停止让用户手动处理
    if (M.busyCount >= YP_MI_BUSY_CAP) {
      // 状态写明熔断
      ypMiStatus(`${busy}（已等待 ${M.busyCount * 6}s，尝试强制退出）`);
      // 尝试逐个调用游戏原生退出接口
      const left = ypMiForceLeaveBusy();
      // 成功退出：清计数、下一拍再检查一次是否真的清掉
      if (left === 'ok') {
        M.busyCount = 0;
        ypMiStatus(`${busy} 已强制退出，等待结算清理`);
        ypMiSchedule(3000);
        return;
      }
      // 游戏没有可用退出入口：停止并提示用户手动退出
      ypMiStop(`${busy} 持续 ${M.busyCount * 6}s 没结束，模组无法自动退出；请手动点右上退出按钮 / 关闭结算弹窗后重试`);
      return;
    }
    // 状态写进已等待的秒数，让用户知道不是卡死
    ypMiStatus(`等待当前战斗结束（已等 ${M.busyCount * 6}s）：${busy}`);
    // 继续等
    ypMiSchedule(6000);
    return;
  }
  // 空闲：清掉连续 busy 计数
  if (M.busyCount) M.busyCount = 0;
  // 空闲：关掉上一局结算弹窗
  ypMiCloseModal();
  // 是否到达完整复查节点：首次 / 手动刷新 / 每 25 局 / 预计保底完成 / 熔断前
  const needPlan = ypMiNeedFullPlan();
  // 只有复查节点才等待奖励入库；普通局结束后直接沿用上一次计划继续
  if (needPlan && M.pendingAttempt && M.settle < 2) {
    // 累加等待拍数
    M.settle++;
    // 提示正在复查最新资源
    ypMiStatus(`已到第 ${M.runs} 局，正在复查资源入库（${M.settle}/2）`);
    // 短间隔后重算
    ypMiSchedule(2500);
    return;
  }
  // 本次完整复查距上次计划新增的局数；首次计划不累计空轮
  const rounds = needPlan && M.plan ? Math.max(0, M.runs - (M.planRuns || 0)) : 0;
  // 复查时重新扫描；否则复用缓存计划，避免每局读取全部页 / 魂 / 目标
  const p = needPlan ? ypMiPlan(M.scopeKey) : M.plan;
  // 理论上不会发生；缓存缺失时强制下一拍重建，避免使用空计划误报完成
  if (!p) { M.plan = null; M.recheckAt = 0; ypMiSchedule(1000); return; }
  // 记录旧路线，用于判断是否刚切换到另一条资源
  const oldRouteKey = M.progressKey;
  // 识别下一条路线并同步 currentKey；总流程因此会在条目完成后自动切到下一条
  const route = ypMiSetProgress(p);
  // 路线变化时不能把旧路线的空轮算到新路线上
  const routeChanged = oldRouteKey !== M.progressKey;
  // 自动路线所需的页和魂已备齐，但尚未批命 / 夺魂，不能说成秘技已经拿到
  if (!p.farmN) {
    // 最后一次库存复查，确认是否真的没有可自动补的缺口
    if (needPlan && !ypMiCheckProgress(p, rounds, routeChanged)) return;
    // 单条完成只报告当前条目；全部完成才使用总目标文案
    const doneName = M.scopeKey ? ypKn(M.scopeKey) : '';
    const reason = p.manual.length
      ? (M.scopeKey ? `「${doneName}」只能手动获取` : ('剩下的秘技没有自动路线：' + p.manual.map(ypKn).join('、')))
      : (M.scopeKey ? `「${doneName}」所需资源已备齐，可继续写下一条或回毕业流程` : '秘技页与夺魂魂资源已备齐，回一键毕业写入 / 夺魂');
    ypMiStop(reason, !p.manual.length);
    return;
  }
  // 到复查节点才比较库存；普通局不扫描、不增加无进展计数
  if (needPlan && !ypMiCheckProgress(p, rounds, routeChanged)) return;
  // 保存计划并安排下一次复查；普通局复用时不重复推迟节点
  if (needPlan) ypMiArmRecheck(p, route);
  // 普通局已经结束，清除待复查等待；到点复查时也一并清除，下一局重新计数
  if (!needPlan || M.pendingAttempt) { M.pendingAttempt = false; M.settle = 0; }
  // 按缺数最少的资源项执行；Run 函数内部仍保留各自的官方入口和保护
  if (route.item && route.item.route === 'page') { ypMiRunPage(p, route.item); return; }
  if (route.item && route.item.route === 'myth') { ypMiRunMyth(p, route.item); return; }
  if (route.item && route.item.route === 'core') { ypMiRunCore(p, route.item); return; }
  if (route.item && route.item.route === 'ultra') { ypMiRunUltra(p, route.item); return; }
  if (route.item && route.item.route === 'court') { ypMiRunCourt(p, route.item); return; }
  // 只剩手动
  ypMiStop('剩下的秘技没有自动路线：' + p.manual.map(ypKn).join('、'));
}
// 刷秘技页：进幽冥对应区域的首领层
function ypMiRunPage(p, item) {
  // 状态
  const M = YP.mi;
  // 未传 item 时保持旧调用兼容，使用第一个缺页家族
  const selected = item || null;
  // 选中页所在家族，避免仍固定刷 pageFams[0]
  const fam = selected && selected.data ? ypMiPageFam(selected.data.pk) : p.pageFams[0];
  // 当前具体目标：优先使用统一队列给出的目标，避免同家族前一条已备页时显示错误名称
  const currentKey = (selected && selected.key)
    || p.lack.find(k => !ypIsMing(k) && ypPageShort([k]).length)
    || p.lack.find(k => !ypIsMing(k))
    || '';
  M.currentKey = currentKey;
  // 首领层
  const floor = ypMiPickYinFloor(fam);
  // 没有入口
  if (typeof yinStart !== 'function') { ypMiStop('这个版本没有幽冥入口：先确认模组加载完整'); return; }
  // 当前幽冥最高纪录
  const yinBest = (typeof S !== 'undefined' && S && S.yin && +S.yin.best) || 0;
  // 目标层超过纪录：先说明差多少层，不靠 yinStart 失败后再猜原因
  if (floor > yinBest) {
    // 停止并给出明确层数
    ypMiStop(`幽冥${yinBest ? `最高纪录 ${yinBest} 层` : '还没通关'}，${ypMiFamName(fam)}首领在 ${floor} 层；先手动打到第 ${floor} 层，再点「一键凑秘技」`);
    // 结束本次
    return;
  }
  // 临时关自动续层
  ypMiLockAuto();
  // 记状态
  M.mode = 'yin'; M.runs++;
  M.status = `当前资源「${ypKn(currentKey)}」｜进幽冥第 ${floor} 层打区域首领，拿${ypMiFamName(fam)}（本区随机，首领层 100%）`;
  YP.note = M.status; YP.noteKind = 'good';
  // 进本
  const ok = yinStart(floor);
  // 进不去
  if (!ok) { M.runs--; ypMiStop(`进不去幽冥第 ${floor} 层：可能正在战斗 / 幽冥未解锁 / 已到层数上限。先清掉当前战斗，或手动进一次幽冥确认能进，再点「一键凑秘技」`); return; }
  // 记录已提交一局，战斗结束后强制复查库存
  ypMiMarkAttempt();
  // 面板开着就刷一次状态
  if (YP.open) ypRender();
  // 下一拍探活
  ypMiSchedule(8000);
}
// 刷神兽鸣：秘境许愿 + 对应层数
function ypMiRunMyth(p, item) {
  // 状态
  const M = YP.mi;
  // 统一队列选中的鸣优先；旧调用未传 item 时刷第一只
  const it = (item && item.data) || p.myth[0];
  // 记录当前具体鸣，供卡片、顶部进度条和浮层共用
  M.currentKey = it.k;
  // 神兽数据
  const T = (typeof MYTH !== 'undefined' && MYTH) ? MYTH[it.key] : null;
  // 没数据
  if (!T) { ypMiStop('神兽表里找不到「' + it.key + '」：当前游戏版本可能没有这只，先手动确认'); return; }
  // 没有入口
  if (typeof riftStart !== 'function') { ypMiStop('这个版本没有秘境入口：先确认模组加载完整'); return; }
  // 统一选层：按全部目标鸣里最高的起始层进本，不只看向还缺魂的那几只
  let topGate = 0;
  // 最高起始层对应的神兽名，用于选层阻断提示
  let topName = T.n;
  // 候选神兽 key：本次缺魂项 + 全部目标鸣（目标已备够魂也参与抬层）
  const mythKeys = ((p.myth && p.myth.length) ? p.myth : []).map(x => x.key);
  // 遍历全部目标鸣，补上未进入缺魂列表的高层目标
  for (const k of ypT()) {
    // 只看神兽来源的鸣
    const info = ypIsMing(k) ? ypMiMingInfo(k) : null;
    // 非秘境来源跳过
    if (!info || info.src !== 'myth') continue;
    // 记录这只神兽
    mythKeys.push(info.key);
  }
  // 一只候选都没有时至少包含当前目标
  if (!mythKeys.length) mythKeys.push(it.key);
  // 逐个比较起始层
  for (const key of mythKeys) {
    // 这一只的起始层
    const f = ypMythFloorOf(key);
    // 更高就替换，提示名同步
    if (f > topGate) { topGate = f; topName = (typeof MYTH !== 'undefined' && MYTH[key] && MYTH[key].n) || topName; }
  }
  // 目标界起始层
  const gate = topGate;
  // 统一选层：自动凑魂也读取手动默认层，并应用可挑战层与自定义上限
  const plan = ypRiftFloorPlan(it.key, gate);
  // 挑战进度或自定义上限低于起始层：停止，不购买钥匙、不许愿、不进本
  if (plan.blocked) { ypMiStop(ypRiftFloorBlockText(plan, topName)); return; }
  // 存档缺失
  if (!S || !S.rift) { ypMiStop('读不到秘境存档：先确认角色存档正常加载后再试'); return; }
  // 钥匙为 0：先走本流程的限额自动购买
  if ((S.rift.keys || 0) <= 0) {
    // 买一把够进本次
    const bk = ypMiBuyKeys(1);
    // 没买到：停并说明原因与恢复方式
    if (!bk.ok) { ypMiStop(`秘境钥匙不足，自动购买已停：${bk.why}；重新点「一键凑秘技」会重置本次购买额度`); return; }
  }
  // 本次已自动购买的说明
  const keyBuyTx = M.buyKeys ? `｜本次已自动买 ${M.buyKeys} 把 / ${M.buySouls} 余烬之魂` : '';
  // 最终层：与「设心愿并前往」共用同一规则，不会绕过手动层或上限
  const lv = plan.floor;
  // 层数来源与抬高 / 截取原因，直接显示在自动进度里
  const floorWhy = (plan.manual > 0 ? '手动默认层' : '推荐层') + ypRiftFloorAdjustText(plan);
  // 本次层数高于当前目标起始层时，说明其他待刷神兽也会在这一层出现
  const shareTx = topGate > ypMythFloorOf(it.key) ? `｜按待刷神兽最高起始层 ${topGate} 选层，低界目标也有概率顺带刷出` : '';
  // 临时关自动续层
  ypMiLockAuto();
  // 先许愿：没击败过会失败，失败也继续随机刷（首次击败后下一拍会自动补许愿）
  const wished = typeof mythSetWish === 'function' ? mythSetWish(it.key) : false;
  // 把层数调到目标层
  if (S.rift) S.rift.pick = lv;
  // 记状态
  M.mode = 'rift'; M.runs++;
  M.status = wished
    ? `当前资源「${ypKn(it.k)}」｜进秘境第 ${lv} 层（${floorWhy}）许愿刷「${T.n}」之魂：8%/次，12 次保底${shareTx}${keyBuyTx}`
    : `当前资源「${ypKn(it.k)}」｜进秘境第 ${lv} 层（${floorWhy}）随机遇「${T.n}」：还没击败过，不能许愿；击败一次后会自动补心愿${shareTx}${keyBuyTx}`;
  YP.note = M.status; YP.noteKind = 'good';
  // 进本
  const ok = riftStart(lv, {});
  // 进不去
  if (!ok) { M.runs--; ypMiStop(`进不去秘境第 ${lv} 层：可能正在战斗 / 团本占用 / 刚补的钥匙不够本次消耗。先清掉当前战斗，再点「一键凑秘技」`); return; }
  // 记录已提交一局，战斗结束后强制复查库存
  ypMiMarkAttempt();
  // 面板开着就刷一次状态
  if (YP.open) ypRender();
  // 下一拍探活
  ypMiSchedule(8000);
}
// 刷饕餮核心：幽冥森罗殿首领
function ypMiRunCore(p, item) {
  // 状态
  const M = YP.mi;
  // 统一队列选中的鸣优先；旧调用未传 item 时取第一只
  const selected = (item && item.data) || (p.core && p.core[0]) || null;
  // 森罗殿首领层
  const floor = ypMiPickYinFloor('qi');
  // 记录当前饕餮鸣；兼容只提供 lack 的直接调用
  M.currentKey = (selected && selected.k) || (p.lack && p.lack[0]) || M.scopeKey || '';
  // 没有入口
  if (typeof yinStart !== 'function') { ypMiStop('这个版本没有幽冥入口：先确认模组加载完整'); return; }
  // 临时关自动续层
  ypMiLockAuto();
  // 记状态
  M.mode = 'yin'; M.runs++;
  M.status = `当前资源「${ypKn(M.currentKey)}」｜进幽冥第 ${floor} 层打饕餮，收核心鸣：50%/次，5 次保底`;
  YP.note = M.status; YP.noteKind = 'good';
  // 进本
  const ok = yinStart(floor);
  // 进不去
  if (!ok) { M.runs--; ypMiStop(`进不去幽冥第 ${floor} 层：可能正在战斗 / 幽冥未解锁。先清掉当前战斗，或手动进一次幽冥确认能进，再点「一键凑秘技」`); return; }
  // 记录已提交一局，战斗结束后强制复查库存
  ypMiMarkAttempt();
  // 面板开着就刷一次状态
  if (YP.open) ypRender();
  // 下一拍探活
  ypMiSchedule(8000);
}
// 强制退出当前忙碌场景（王庭 / 终焉 / 秘境 / 幽冥）：逐个尝试游戏原生退出入口，只要有一个把 busy 清了就算成功
function ypMiForceLeaveBusy() {
  // 可能的退出接口清单：按优先级逐个尝试，用 try-catch 包裹避免任何一个抛错就中断
  const tries = [
    // 王庭：常见命名
    () => { if (typeof RD !== 'undefined' && RD && typeof RD.end === 'function') { RD.end(); return true; } return false; },
    () => { if (typeof RD !== 'undefined' && RD && typeof RD.close === 'function') { RD.close(); return true; } return false; },
    () => { if (typeof raidLeave === 'function') { raidLeave(); return true; } return false; },
    () => { if (typeof raidExit === 'function') { raidExit(); return true; } return false; },
    () => { if (typeof raidBack === 'function') { raidBack(); return true; } return false; },
    // 终焉
    () => { if (typeof ULTRA !== 'undefined' && ULTRA && typeof ULTRA.stop === 'function') { ULTRA.stop(); return true; } return false; },
    () => { if (typeof ULTRA !== 'undefined' && ULTRA && typeof ULTRA.end === 'function') { ULTRA.end(); return true; } return false; },
    () => { if (typeof ypUltraStop === 'function') { ypUltraStop('模组超时熔断强制退出'); return true; } return false; },
    // 秘境 / 幽冥
    () => { if (typeof RF !== 'undefined' && RF && typeof RF.end === 'function') { RF.end(); return true; } return false; },
    () => { if (typeof RF !== 'undefined' && RF && typeof RF.close === 'function') { RF.close(); return true; } return false; },
    () => { if (typeof riftLeave === 'function') { riftLeave(); return true; } return false; },
    () => { if (typeof ypLeaveRift === 'function') { ypLeaveRift(); return true; } return false; },
    () => { if (typeof yinLeave === 'function') { yinLeave(); return true; } return false; },
    // 通用：关闭任何结算弹窗
    () => { if (typeof closeModal === 'function') { closeModal(); return true; } return false; },
  ];
  // 逐个尝试；只要有一个成功调用后 busy 清掉了，就返回 ok
  for (const f of tries) {
    // 先记调用前 busy 状态
    const before = ypFarmBusy();
    try {
      // 调
      const called = f();
      // 真有接口被调用了（返回 true），就等一帧让游戏内部状态同步再检查
      if (called) {
        // 让出一帧让游戏状态同步（用同步的 setTimeout 0 不行，这里用同步检查两次）
        if (!ypFarmBusy()) return 'ok';
        // 再试一次：有些游戏退出是异步的，多等一拍
        if (typeof setTimeout === 'function') {
          // 手动让出一次事件循环
          const busy0 = ypFarmBusy();
          // 同步循环让出不行，直接再调一次 closeModal 兜底
          if (typeof closeModal === 'function') closeModal();
          if (!ypFarmBusy()) return 'ok';
        }
        // 还是 busy：继续试下一个接口
      }
    } catch (e) {
      // 某个接口抛错：记一下但不中断，继续试下一个
      try { console && console.warn && console.warn('[ypMiForceLeaveBusy]', e && e.message); } catch (_) {}
    }
  }
  // 全部试完还 busy
  return '';
}
// 刷王庭鸣：单人挑战对应首领收残魂（20%/次，5 次保底）
function ypMiRunCourt(p, item) {
  // 状态
  const M = YP.mi;
  // 统一队列选中的鸣优先；旧调用未传 item 时取第一只
  const it = (item && item.data) || (p.court && p.court[0]) || null;
  // 没有可选目标
  if (!it) { ypMiStop('王庭路线没有可刷的目标'); return; }
  // 游戏还在上一局王庭里没清（结算卡住或刚结束还在弹窗）：先强制退出，再开新一局
  const preBusy = ypFarmBusy();
  if (preBusy) {
    // 试退出
    const left = ypMiForceLeaveBusy();
    // 退出成功：清掉连续 busy 计数再继续
    if (left === 'ok') {
      M.busyCount = 0;
      ypMiStatus('上一局王庭已强制退出，准备开新一局');
    } else {
      // 还是 busy：直接停止，别在已经卡住的状态上再叠一局
      ypMiStop(`王庭还没清掉（${preBusy}），强制退出也无效；请手动点右上退出 / 关闭结算弹窗后重试`);
      return;
    }
  }
  // 记录当前具体鸣，供卡片、顶部进度条和浮层共用
  M.currentKey = it.k;
  // 没有入口：这个游戏版本没有团本模块
  if (typeof raidStart !== 'function') { ypMiStop('这个版本没有王庭单人入口：先确认游戏已更新到带王庭的版本'); return; }
  // 首领表读不到
  if (typeof raidBosses !== 'function') { ypMiStop('读不到王庭首领表：先确认游戏已更新到带王庭的版本'); return; }
  // 在首领表里找目标首领下标：YAO_MING 的 court 条目 key 即首领 id
  const idx = raidBosses().findIndex(b => b && b.id === it.key);
  // 找不到首领
  if (idx < 0) { ypMiStop('王庭首领表里找不到「' + it.key + '」：当前游戏版本可能没有这个首领'); return; }
  // 选难度：单人允许的难度里挑一个能进的；优先普通，其次按表顺序
  const diffs = (typeof RAID_BAL !== 'undefined' && RAID_BAL && RAID_BAL.solo && Array.isArray(RAID_BAL.solo.diffs)) ? RAID_BAL.solo.diffs : ['n'];
  // 先放普通，再放表里其余难度，保证最低门槛优先
  const order = ['n'].concat(diffs.filter(d => d !== 'n'));
  // 逐个难度探测能否进入
  let diff = '';
  // 逐个尝试
  for (const d of order) {
    // 没有官方探测函数时直接选普通难度
    if (typeof raidCanEnter !== 'function') { diff = 'n'; break; }
    // 探测
    const r = raidCanEnter(d);
    // 能进就选它
    if (r && r.ok) { diff = d; break; }
  }
  // 全部难度都进不去
  if (!diff) { ypMiStop('王庭单人挑战进不去：可能等级 / 装备未达标，或本周资格未开放；先手动进一次王庭确认条件'); return; }
  // 单人队伍照官方 raidSoloStart 构造：只有自己，战力取当前底子总效能
  const team = [{
    // 固定 self
    id: 'self',
    // 当前职业
    cls: S.cls,
    // 职业名
    name: (typeof CLASSES !== 'undefined' && CLASSES && CLASSES[S.cls] && CLASSES[S.cls].hero) || '',
    // 总效能：官方底子对象读不到就按 1 兜底，避免引用未加载的模块抛错
    eff: Math.max(1, Math.round((typeof R !== 'undefined' && R && R.st && (R.st.effAll || R.st.eff)) || 1)),
    // 不是打工队友
    worker: false,
  }];
  // 临时关自动幽冥 / 秘境，避免王庭期间其它自动流程抢着开本
  ypMiLockAuto();
  // 记状态
  M.mode = 'court';
  // 局数 +1
  M.runs++;
  // 状态文案：带目标首领短名，方便确认是哪个首领
  const boss = raidBosses()[idx] || {};
  // 短名表读不到时用全名
  const bossName = boss.name || it.key;
  // 写入状态
  M.status = `当前资源「${ypKn(it.k)}」｜单人王庭打「${bossName}」收残魂：20%/次，5 次保底`;
  // 面板日志
  YP.note = M.status;
  // 颜色
  YP.noteKind = 'good';
  // 进本：从目标首领开始打，失败则回收局数并停止
  const ok = raidStart(diff, team, { solo: true, startIdx: idx });
  // 进不去
  if (!ok) {
    // 回收局数
    M.runs--;
    // 停止并说明原因
    ypMiStop(`进不去王庭：可能正在战斗 / 本周资格未开放 / 团本模块未加载。先清掉当前战斗，或手动进一次王庭确认能进，再点「一键凑秘技」`);
    // 结束
    return;
  }
  // 记录已提交一局，战斗结束后强制复查库存
  ypMiMarkAttempt();
  // 面板开着就刷一次状态
  if (YP.open) ypRender();
  // 下一拍探活
  ypMiSchedule(8000);
}
// 刷终焉残魂：启动现有终焉自动循环，凑齐后叫停
function ypMiRunUltra(p, item) {
  // 状态
  const M = YP.mi;
  // 没有入口
  if (typeof ypUltraStart !== 'function') { ypMiStop('这个版本没有终焉自动循环'); return; }
  // 统一队列选中的鸣优先；旧调用未传 item 时取第一只
  const selected = (item && item.data) || (p.ultra && p.ultra[0]) || null;
  // 记录当前终焉鸣；直接调用或测试桩只给 lack 时也能从当前缺口取到名称
  M.currentKey = (selected && selected.k) || (p.lack && p.lack[0]) || M.scopeKey || '';
  // 记下用户原来的轮数与失败策略，结束后恢复
  if (M.ultraCount === null || M.ultraCount === undefined) M.ultraCount = YP.ultra.count;
  // 只在首次接管时保存失败策略，避免重复进入时把临时 true 当成用户设置
  if (M.ultraContFail === null || M.ultraContFail === undefined) M.ultraContFail = !!YP.ultra.contFail;
  // 本流程让终焉持续跑，凑齐再叫停
  YP.ultra.count = 0;
  // 失败也继续，避免一局失败就断
  YP.ultra.contFail = true;
  // 记状态
  M.mode = 'ultra'; M.startedUltra = true;
  // 终焉按实际 done 增量计局；已在运行时以当前 done 为基准，避免历史局数算进本批
  M.lastUltraDone = YP.ultra.on ? ((YP.ultra && YP.ultra.done) || 0) : 0;
  M.status = `当前资源「${ypKn(M.currentKey)}」｜启动终焉自动循环：打对应首领收残魂（25%/次，4 次保底）`;
  YP.note = M.status; YP.noteKind = 'good';
  // 内部启动会关面板，别让 ypClose 把本流程停掉
  M.busyClose = true;
  // 启动
  ypUltraStart();
  // 复位
  M.busyClose = false;
  // 没启动起来
  if (!YP.ultra.on) {
    // 恢复轮数与失败策略
    if (M.ultraCount !== null && M.ultraCount !== undefined) { YP.ultra.count = M.ultraCount; M.ultraCount = null; }
    if (M.ultraContFail !== null && M.ultraContFail !== undefined) { YP.ultra.contFail = M.ultraContFail; M.ultraContFail = null; }
    // 复位
    M.startedUltra = false;
    // 停
    ypMiStop('终焉循环开不起来：需要①已首通终焉本 ②4 个可用角色 ③当前不在秘境 / 团本；满足后再点「一键凑秘技」');
    return;
  }
  // 面板开着就刷一次状态
  if (YP.open) ypRender();
  // 下一拍探活
  ypMiSchedule(8000);
}
// 开始自动凑秘技：scopeKey 为空表示全部，否则只补指定的一条目标；先清旧定时器，只保留一条链
function ypMiStart(scopeKey) {
  // 状态
  const M = YP.mi;
  // 统一转字符串，防止 data-v / 测试调用传入非字符串
  const onlyKey = scopeKey ? String(scopeKey) : '';
  // 僵死自愈：on=true 且 timer=true 还挂着，但 FarmBusy() 仍返回占用（上次部署前的卡王庭状态没超时）
  if (M.on && M.timer) {
    // 真有忙占用：尝试强制退出 + 彻底 stop + 清状态，让本次点击干净重启
    const busyNow = ypFarmBusy();
    if (busyNow) {
      // 先强制退出再停
      ypMiForceLeaveBusy();
      ypMiStop(`上次流程卡在「${busyNow}」，已强制清理`);
      // 清掉 on 和 timer，让本次继续往下走
      M.on = false;
      M.timer = 0;
    }
  }
  // 已在跑：正常情况下不重复注册；若 on=true 却没有定时器，说明上一次异常退出留下僵死锁，允许本次点击接管重启
  if (M.on) {
    // 有下一拍定时器：重复点击给状态；想切换到另一条时明确告知先停止，不能让按钮无响应
    if (M.timer) {
      // 当前资源名
      const currentTx = M.currentKey ? `「${ypKn(M.currentKey)}」` : '当前资源';
      // 单条切换与重复启动分别提示
      M.status = onlyKey && onlyKey !== M.currentKey
        ? `正在凑${currentTx}；如需改凑「${ypKn(onlyKey)}」，请先点「停止」再选这一条`
        : `已在自动凑${currentTx}中`;
      YP.note = M.status;
      YP.noteKind = onlyKey && onlyKey !== M.currentKey ? 'warn' : 'good';
      if (YP.open || M.mini) ypRender();
      return;
    }
    // 没有定时器：先清旧运行态与临时设置，下面按一次全新启动处理
    ypMiStop('检测到流程已中断，重新启动');
    M.on = false;
  }
  // 普通炼妖 / 批命写入正在运行：不新增副本流程，避免两套动作同时改壶
  if (YP.running || YP.bw > 0) {
    // 给出可见提示；不停止用户当前的普通流程
    YP.note = '普通炼妖或批命写入仍在运行：请先暂停 / 停止，再开始自动凑秘技';
    // 警告色
    YP.noteKind = 'warn';
    // 面板开着时立即重画
    if (YP.open) ypRender();
    // 结束本次启动
    return;
  }
  // 批量提质正在运行：两条自动流程不能同时消耗壶，提示先停止对方
  if (YP.quality.on) {
    // 给出可见提示；不自动停掉提质
    YP.note = '批量提质正在运行，请先停止再凑秘技';
    // 警告色
    YP.noteKind = 'warn';
    // 面板开着时立即重画
    if (YP.open) ypRender();
    // 结束本次启动
    return;
  }
  // 每次主动点击都清除旧报告，避免“再试一次”仍显示上一次失败原因
  M.report = null;
  // 新流程尚无未读结束报告
  M.reportSeen = false;
  // 缺口：单条入口只规划当前目标
  const p = ypMiPlan(onlyKey);
  // 单条 key 必须属于当前已选秘技 / 鸣，避免旧按钮或伪造事件启动不存在的目标
  if (onlyKey && p.T.indexOf(onlyKey) < 0) {
    YP.note = '这条秘技已不在当前目标中，请刷新列表后重新选择';
    YP.noteKind = 'warn';
    if (YP.open) ypRender();
    return;
  }
  // 没选秘技目标
  if (!p.T.length) { YP.note = '没有选秘技目标：先去「0 目标」勾选要补的秘技（缺十三 / 何时等），再回来点「一键凑秘技」'; YP.noteKind = 'warn'; if (YP.open) ypRender(); return; }
  // 没有底子也允许先刷秘技页 / 鸣魂；写入进度等选底后再判断，运行期间只在已选底子时校验 id
  // 一键毕业正在跑：先别抢资源，并回到过程页让玩家看到毕业状态
  if (YP.grad.on) { YP.note = '一键毕业正在跑，等它结束或先暂停毕业，再点「一键凑秘技」'; YP.noteKind = 'warn'; YP.step = 3; if (YP.open) ypRender(); return; }
  // 终焉循环正在跑，但缺口里没有终焉鸣：先让终焉停，避免两条自动流程互相等
  if (YP.ultra.on && !p.ultra.length) { YP.note = '终焉循环正在跑；先点浮动条「打完退出」或「马上退出」，等它结束后再一键凑秘技'; YP.noteKind = 'warn'; if (YP.open) ypRender(); return; }
  // 没有可自动补的：仍由点击进入并解释，不能用禁用按钮吞掉反馈
  if (!p.farmN) {
    // 单条按钮即使已备齐也保留可点击入口，点击后明确告诉用户无需重复刷取
    const oneName = onlyKey ? ypKn(onlyKey) : '';
    // 说明是已齐还是只能手动；没有缺页 / 缺魂但仍有 lack 时，通常是已有魂但数量达到 90% 目标，或只能手动
    YP.note = p.manual.length
      ? (onlyKey ? `「${oneName}」没有自动获取路线，请按该行提示手动获取` : ('缺的秘技没有自动路线：' + p.manual.map(ypKn).join('、')))
      : (onlyKey
        ? `「${oneName}」${p.lack.length ? '所需魂 / 页已达到本次准备数量，无需重复刷取' : '已经写入当前底子，无需再准备'}；请继续处理其他目标或回毕业流程`
        : (p.lack.length ? '当前缺口已有足够魂 / 页面，无需继续刷；回一键毕业执行写入 / 夺魂。若按钮无反应，请导出诊断查看 mi 状态' : '秘技页与夺魂魂资源已备齐：回一键毕业执行写入 / 夺魂，资源齐不代表秘技已经获得'));
    // 颜色
    YP.noteKind = p.manual.length ? 'warn' : 'good';
    // 重画
    if (YP.open) ypRender();
    // 结束
    return;
  }
  // 清旧定时器（重复开始也不会叠加）
  if (M.timer) { clearTimeout(M.timer); M.timer = 0; }
  // 初始化
  M.on = true; M.mini = false; M.startAt = Date.now(); M.runs = 0; M.cap = p.cap; M.mode = '';
  // 记录本次执行范围；第一条具体资源在真正进本时写入 currentKey
  M.scopeKey = onlyKey;
  // 总流程先显示统一队列中缺数最少的资源，与第一拍实际执行顺序一致
  const firstItem = ypMiSortFarmItems(p)[0] || null;
  M.currentKey = onlyKey || (firstItem && firstItem.key) || p.lack[0] || '';
  M.status = M.currentKey ? `当前资源「${ypKn(M.currentKey)}」｜准备` : '准备优先补还差数量最少的资源';
  // 记下本次工作的底子：中途被销毁 / 被吃掉 / 被换掉时立即停
  M.baseId = (p.base && p.base.id) || '';
  // 再清本轮的临时状态（不恢复自动买钥匙：模组买钥匙走 riftBuyKey，不依赖该开关）
  M.report = null; M.yinAuto = null; M.riftAuto = null; M.startedUltra = false;
  // 重置库存进展、计划缓存与结算等待，新一轮不受上次停止时的计数影响
  M.progressKey = ''; M.invSig = ''; M.noProgress = 0; M.noProgressCap = 0;
  M.plan = null; M.planRuns = 0; M.recheckAt = 0; M.forceCheck = false;
  // 外部已在跑的终焉按当前 done 作基准；本轮尚未启动终焉
  M.lastUltraDone = (YP.ultra && YP.ultra.done) || 0;
  M.settle = 0; M.pendingAttempt = false; M.ultraRoundKey = '';
  // 本次自动买钥匙额度重置：最多 10 把 / 30 余烬之魂
  M.buyKeys = 0; M.buySouls = 0; M.buyCap = 10; M.buySoulCap = 30;
  // 魂数量目标摘要
  const soulTx = p.soulRows.length ? `；鸣魂按剩余鸣整体 ${Math.round(YP_MI_SOUL_TARGET * 100)}% 准备：${p.soulRows.map(x => `${ypKn(x.k)} ${x.have}/${x.need}${x.short ? `（还差 ${x.short}）` : ''}`).join('、')}` : '';
  // 提示：资源齐不代表已经夺魂或写好秘技
  YP.note = `开始${onlyKey ? `单独凑「${ypKn(onlyKey)}」` : '自动凑全部秘技'}：${p.farmN} 项缺口，预计上限 ${p.cap} 次；只补秘技页和未受保护的鸣魂，不自动夺魂${soulTx}${p.myth.length ? '；缺钥匙会按官方价自动购买（单次上限 10 把 / 30 余烬之魂）' : ''}`;
  // 颜色
  YP.noteKind = 'good';
  // 重画
  if (YP.open) ypRender();
  // 立即拍第一拍
  ypMiSchedule(600);
}
// 停止自动凑秘技：清定时器 + 恢复临时设置 + 生成报告
function ypMiStop(reason, met, quiet) {
  // 状态
  const M = YP.mi;
  // 先清定时器（唯一清理点之一）
  if (M.timer) { clearTimeout(M.timer); M.timer = 0; }
  // 即使流程未进入运行态，也要恢复已经临时修改的轮数与失败策略
  if (M.ultraCount !== null && M.ultraCount !== undefined) { YP.ultra.count = M.ultraCount; M.ultraCount = null; }
  if (M.ultraContFail !== null && M.ultraContFail !== undefined) { YP.ultra.contFail = M.ultraContFail; M.ultraContFail = null; }
  // 没在跑也没报告
  if (!M.on && !M.report) return;
  // 时长
  const ms = M.startAt ? (Date.now() - M.startAt) : 0;
  // 恢复自动幽冥 / 自动秘境
  ypMiRestoreAuto();
  // 本流程启动的终焉循环：打完当前局后停
  if (M.startedUltra && typeof YP.ultra === 'object' && YP.ultra.on && typeof ypUltraStop === 'function') ypUltraStop('秘技凑齐流程结束');
  // 关运行态
  M.on = false; M.busyClose = false; M.mode = ''; M.startedUltra = false;
  // 复位熔断计数，下次启动干净起跑
  M.busyCount = 0;
  // currentKey 保留到下次启动，供结束状态查看；scopeKey 清空，避免停止后的重算继续沿用旧范围
  M.scopeKey = '';
  // 报告：标记为未读，展开浮层后仍保留内容供查看
  M.report = { reason: reason || '', met: !!met, ms, runs: M.runs, buyKeys: M.buyKeys, buySouls: M.buySouls };
  // 新结束报告尚未被玩家展开查看
  M.reportSeen = false;
  // 自动买钥匙的汇总（买过才显示）
  const buyTx = M.buyKeys ? `；自动买钥匙 ${M.buyKeys} 把 / ${M.buySouls} 余烬之魂` : '';
  // 状态
  M.status = reason || (met ? '秘技已凑齐' : '已停止');
  // 提示
  YP.note = met
    ? `自动凑秘技完成：${M.status}；共 ${M.runs} 次、${Math.round(ms / 1000)} 秒${buyTx}。回方案页点「下一步：执行」`
    : `自动凑秘技结束：${M.status}；共 ${M.runs} 次${buyTx}`;
  // 颜色
  YP.noteKind = met ? 'good' : 'warn';
  // 面板开着或浮层仍在时重画；quiet 用于关闭流程内部，避免递归
  if (!quiet && (YP.open || M.mini)) ypRender();
}
