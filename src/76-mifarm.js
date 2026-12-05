/* ============================================================
   自动凑秘技：只补目标里缺的秘技（秘技页 / 带鸣的魂）。
   · 普通残页、高级残页、入器魂玉一律不碰；
   · 全流程只有一条 setTimeout 链：排下一拍前先 clear，停止 / 达标 / 关面板 / 读档都清理；
   · 秘技页：幽冥逢十层区域首领 100% 掉本区秘技页；
   · 鸣：秘境刷对应神兽（8%/次，12 次保底）、终焉刷对应首领（25%/次，4 次保底）、
         森罗殿饕餮（50%/次，5 次保底）。
   ============================================================ */

// 资源目标：四条鸣作为连续夺魂步骤，整体至少 90% 全部成功
const YP_MI_SOUL_TARGET = .9;
// 单条鸣至少需要多少只可用魂，才能让该条成功率达到目标
function ypMiSoulNeed(k) {
  // 当前底子已经拥有这条鸣：不再需要准备魂
  const self = ypBase();
  if (self && ypHit(self, k, YP.onlyHi)) return 0;
  // 游戏实际夺魂概率优先，缺少官方函数时沿用毕业体检的 25% 兜底
  const p = typeof ypStealP === 'function' ? Math.max(.01, Math.min(1, ypStealP())) : .25;
  // 只统计当前底子仍缺的鸣；已夺魂成功的目标不再重复备魂
  const base = self;
  // 待夺魂条数：没有底子时按全部目标鸣计算
  const n = Math.max(1, ypT().filter(x => ypIsMing(x) && (!base || !ypHit(base, x, YP.onlyHi))).length);
  // 整体成功率 = 每条成功率^n ≥ 0.9，因此每条允许失败 q 满足 (1-q)^n=0.9
  const allowedFail = 1 - Math.pow(YP_MI_SOUL_TARGET, 1 / n);
  // 1-p 的幂次降到 q 以下即可；向上取整保证整体成功率不低于 90%
  return Math.max(1, Math.ceil(Math.log(allowedFail) / Math.log(1 - p)));
}
// 带某条鸣且未受保护的魂数量；收藏 / 画押 / 誓约与毕业夺魂口径一致，不计入资源
function ypMiSoulCount(k) {
  // 壶缺失时为 0
  if (!A || !A.yao || !Array.isArray(A.yao.pot)) return 0;
  // 逐只统计可用魂
  return A.yao.pot.filter(s => ypIsSoul(s) && !s.bind && !s.keep && !s.lock && s.sk && s.sk.some(x => x.k === k)).length;
}
// 某条鸣还需刷多少只：达到整体 90% 目标后停止
function ypMiSoulShort(k) {
  // 现有数量与目标数量之差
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
// 当前缺口：目标里的秘技 - 底子已有
function ypMiLack() {
  // 目标里的秘技
  const T = ypT().filter(k => ypIsMi(k));
  // 当前底子
  const base = ypBase();
  // 底子还缺的
  return { T, base, lack: T.filter(k => !base || !ypHit(base, k, YP.onlyHi)) };
}
// 缺口拆成：缺页 / 缺魂 / 只能手动
function ypMiPlan() {
  // 基础缺口
  const g = ypMiLack();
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
  const myth = [], ultra = [], core = [], manual = [];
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
    // 王庭 / 誓约等没有安全自动路线
    else manual.push(k);
  }
  // 尝试上限按每只鸣还差的魂数放大；神兽每次 8% 按 48 次保底 + 容错，终焉按 8 次 / 只，饕餮按 10 次 / 只
  const soulRuns = it => Math.max(1, ypMiSoulShort(it.k)) * (it.src === 'myth' ? 48 : it.src === 'ultra' ? 8 : 10);
  // 各来源的总尝试预算
  const cap = Math.max(8, pageShort.length * 20 + myth.reduce((n, it) => n + soulRuns(it), 0) + ultra.reduce((n, it) => n + soulRuns(it), 0) + core.reduce((n, it) => n + soulRuns(it), 0));
  // 可自动刷的条目数
  const farmN = pageShort.length + myth.length + ultra.length + core.length;
  // 返回
  return { T: g.T, base: g.base, lack: g.lack, pageShort, mingNeed, soulRows, pageFams, myth, ultra, core, manual, cap, farmN };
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
// 临时关掉自动幽冥 / 自动秘境 / 官方自动买钥匙：否则打完一层会自己续层，停不到首领
function ypMiLockAuto() {
  // 状态
  const M = YP.mi;
  // 自动幽冥
  if (M.yinAuto === null && typeof S !== 'undefined' && S && S.yin) { M.yinAuto = S.yin.auto || 0; S.yin.auto = 0; }
  // 自动秘境
  if (M.riftAuto === null && typeof S !== 'undefined' && S && S.rift) { M.riftAuto = S.rift.auto || 0; S.rift.auto = 0; }
  // 官方「钥匙用完自动买」交给本流程统一控额
  if (M.riftBuy === null && typeof S !== 'undefined' && S && S.rift) { M.riftBuy = S.rift.buy ? 1 : 0; S.rift.buy = 0; }
}
// 恢复被临时关掉的自动设置
function ypMiRestoreAuto() {
  // 状态
  const M = YP.mi;
  // 自动幽冥
  if (M.yinAuto !== null && typeof S !== 'undefined' && S && S.yin) { S.yin.auto = M.yinAuto; M.yinAuto = null; }
  // 自动秘境
  if (M.riftAuto !== null && typeof S !== 'undefined' && S && S.rift) { S.rift.auto = M.riftAuto; M.riftAuto = null; }
  // 官方自动买钥匙
  if (M.riftBuy !== null && typeof S !== 'undefined' && S && S.rift) { S.rift.buy = M.riftBuy; M.riftBuy = null; }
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
  // 卡片 / 进度条
  M.status = txt;
  // 面板日志（与进度条保持同一句话）
  YP.note = txt;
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
// 自动凑秘技一拍：等待占用结束 → 重算缺口 → 开下一局
function ypMiTick() {
  // 状态
  const M = YP.mi;
  // 清掉自己这一拍的定时器
  if (M.timer) { clearTimeout(M.timer); M.timer = 0; }
  // 没在跑
  if (!M.on) return;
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
  // 终焉循环（可能是本流程启动的）
  if (YP.ultra.on) {
    // 每拍都重算，凑齐立刻收
    const p0 = ypMiPlan();
    // 已无缺口
    if (!p0.farmN) { ypMiStop(p0.manual.length ? ('剩下的秘技没有自动路线：' + p0.manual.map(ypKn).join('、')) : '秘技页与夺魂魂资源已备齐，回一键毕业写入 / 夺魂', !p0.manual.length); return; }
    // 等待终焉打完
    ypMiStatus(`终焉自动循环中：${YP.ultra.state || '进行中'}`);
    ypMiSchedule(8000);
    return;
  }
  // 首通结局剧情：保留给玩家看，不当成卡死
  if (typeof storySession !== 'undefined' && storySession) { ypMiStatus('等待终焉结局剧情结束'); ypMiSchedule(3000); return; }
  // 刻名输入必须玩家自己写：停下并提示
  if (typeof document !== 'undefined' && document.getElementById('ultraName')) { ypMiStop('终焉刻名：请先写完名字再继续'); return; }
  // 战斗 / 秘境 / 团本占用：等待
  const busy = ypFarmBusy();
  // 有占用就等
  if (busy) { ypMiStatus('等待当前战斗结束：' + busy); ypMiSchedule(6000); return; }
  // 空闲：关掉上一局结算弹窗
  ypMiCloseModal();
  // 重算缺口
  const p = ypMiPlan();
  // 自动路线所需的页和魂已备齐，但尚未批命 / 夺魂，不能说成秘技已经拿到
  if (!p.farmN) { ypMiStop(p.manual.length ? ('剩下的秘技没有自动路线：' + p.manual.map(ypKn).join('、')) : '秘技页与夺魂魂资源已备齐，回一键毕业写入 / 夺魂', !p.manual.length); return; }
  // 次数上限：防空转，并说清先检查什么
  if (M.runs >= M.cap) { ypMiStop(`已尝试 ${M.runs} 次仍未凑齐：先检查①秘境最高层是否够 ②队伍能否稳定击杀 ③秘境钥匙是否充足；调整后再点「一键凑秘技」`); return; }
  // 1) 秘技页
  if (p.pageShort.length) { ypMiRunPage(p); return; }
  // 2) 神兽鸣
  if (p.myth.length) { ypMiRunMyth(p); return; }
  // 3) 饕餮核心
  if (p.core.length) { ypMiRunCore(p); return; }
  // 4) 终焉残魂
  if (p.ultra.length) { ypMiRunUltra(p); return; }
  // 只剩手动
  ypMiStop('剩下的秘技没有自动路线：' + p.manual.map(ypKn).join('、'));
}
// 刷秘技页：进幽冥对应区域的首领层
function ypMiRunPage(p) {
  // 状态
  const M = YP.mi;
  // 先补第一个缺页家族
  const fam = p.pageFams[0];
  // 首领层
  const floor = ypMiPickYinFloor(fam);
  // 没有入口
  if (typeof yinStart !== 'function') { ypMiStop('这个版本没有幽冥入口：先确认模组加载完整'); return; }
  // 临时关自动续层
  ypMiLockAuto();
  // 记状态
  M.mode = 'yin'; M.runs++;
  M.status = `进幽冥第 ${floor} 层打区域首领，拿${ypMiFamName(fam)}（本区随机，首领层 100%）`;
  YP.note = M.status; YP.noteKind = 'good';
  // 进本
  const ok = yinStart(floor);
  // 进不去
  if (!ok) { M.runs--; ypMiStop(`进不去幽冥第 ${floor} 层：可能正在战斗 / 幽冥未解锁 / 已到层数上限。先清掉当前战斗，或手动进一次幽冥确认能进，再点「一键凑秘技」`); return; }
  // 面板开着就刷一次状态
  if (YP.open) ypRender();
  // 下一拍探活
  ypMiSchedule(8000);
}
// 刷神兽鸣：秘境许愿 + 对应层数
function ypMiRunMyth(p) {
  // 状态
  const M = YP.mi;
  // 先刷第一只
  const it = p.myth[0];
  // 神兽数据
  const T = (typeof MYTH !== 'undefined' && MYTH) ? MYTH[it.key] : null;
  // 没数据
  if (!T) { ypMiStop('神兽表里找不到「' + it.key + '」：当前游戏版本可能没有这只，先手动确认'); return; }
  // 没有入口
  if (typeof riftStart !== 'function') { ypMiStop('这个版本没有秘境入口：先确认模组加载完整'); return; }
  // 当前能进的最高层
  const max = typeof ypRiftMaxNow === 'function' ? ypRiftMaxNow() : 0;
  // 目标界起始层
  const gate = typeof ypMythFloorOf === 'function' ? ypMythFloorOf(it.key) : 0;
  // 上限不够
  if (!max || max < gate) { ypMiStop(`「${T.n}」需要秘境 ${gate} 层，你现在最高只能进 ${max} 层：先把秘境最高纪录打到 ${Math.max(gate - 1, 1)} 层，再回来一键凑`); return; }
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
  // 推荐层
  const rec = typeof ypOptimalRiftFloor === 'function' ? ypOptimalRiftFloor(it.key) : gate;
  // 最终层
  const lv = Math.min(max, Math.max(gate, rec || gate));
  // 临时关自动续层
  ypMiLockAuto();
  // 先许愿：没击败过会失败，失败也继续随机刷（首次击败后下一拍会自动补许愿）
  const wished = typeof mythSetWish === 'function' ? mythSetWish(it.key) : false;
  // 把层数调到目标层
  if (S.rift) S.rift.pick = lv;
  // 记状态
  M.mode = 'rift'; M.runs++;
  M.status = wished
    ? `进秘境第 ${lv} 层许愿刷「${T.n}」之魂：8%/次，12 次保底${keyBuyTx}`
    : `进秘境第 ${lv} 层随机遇「${T.n}」：还没击败过，不能许愿；击败一次后会自动补心愿${keyBuyTx}`;
  YP.note = M.status; YP.noteKind = 'good';
  // 进本
  const ok = riftStart(lv, {});
  // 进不去
  if (!ok) { M.runs--; ypMiStop(`进不去秘境第 ${lv} 层：可能正在战斗 / 团本占用 / 刚补的钥匙不够本次消耗。先清掉当前战斗，再点「一键凑秘技」`); return; }
  // 面板开着就刷一次状态
  if (YP.open) ypRender();
  // 下一拍探活
  ypMiSchedule(8000);
}
// 刷饕餮核心：幽冥森罗殿首领
function ypMiRunCore(p) {
  // 状态
  const M = YP.mi;
  // 森罗殿首领层
  const floor = ypMiPickYinFloor('qi');
  // 没有入口
  if (typeof yinStart !== 'function') { ypMiStop('这个版本没有幽冥入口：先确认模组加载完整'); return; }
  // 临时关自动续层
  ypMiLockAuto();
  // 记状态
  M.mode = 'yin'; M.runs++;
  M.status = `进幽冥第 ${floor} 层打饕餮，收核心鸣：50%/次，5 次保底`;
  YP.note = M.status; YP.noteKind = 'good';
  // 进本
  const ok = yinStart(floor);
  // 进不去
  if (!ok) { M.runs--; ypMiStop(`进不去幽冥第 ${floor} 层：可能正在战斗 / 幽冥未解锁。先清掉当前战斗，或手动进一次幽冥确认能进，再点「一键凑秘技」`); return; }
  // 面板开着就刷一次状态
  if (YP.open) ypRender();
  // 下一拍探活
  ypMiSchedule(8000);
}
// 刷终焉残魂：启动现有终焉自动循环，凑齐后叫停
function ypMiRunUltra(p) {
  // 状态
  const M = YP.mi;
  // 没有入口
  if (typeof ypUltraStart !== 'function') { ypMiStop('这个版本没有终焉自动循环'); return; }
  // 记下用户原来的轮数与失败策略，结束后恢复
  if (M.ultraCount === null || M.ultraCount === undefined) M.ultraCount = YP.ultra.count;
  // 只在首次接管时保存失败策略，避免重复进入时把临时 true 当成用户设置
  if (M.ultraContFail === null || M.ultraContFail === undefined) M.ultraContFail = !!YP.ultra.contFail;
  // 本流程让终焉持续跑，凑齐再叫停
  YP.ultra.count = 0;
  // 失败也继续，避免一局失败就断
  YP.ultra.contFail = true;
  // 记状态
  M.mode = 'ultra'; M.runs++; M.startedUltra = true;
  M.status = '启动终焉自动循环：打对应首领收残魂（25%/次，4 次保底）';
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
// 开始自动凑秘技：先清旧定时器，只保留一条链
function ypMiStart() {
  // 状态
  const M = YP.mi;
  // 已在跑：正常情况下不重复注册；若 on=true 却没有定时器，说明上一次异常退出留下僵死锁，允许本次点击接管重启
  if (M.on) {
    // 有下一拍定时器：只是重复点击，给出状态即可
    if (M.timer) { M.status = '已在自动凑秘技中'; YP.note = M.status; YP.noteKind = 'good'; if (YP.open || M.mini) ypRender(); return; }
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
  // 每次主动点击都清除旧报告，避免“再试一次”仍显示上一次失败原因
  M.report = null;
  // 新流程尚无未读结束报告
  M.reportSeen = false;
  // 缺口
  const p = ypMiPlan();
  // 没选秘技目标
  if (!p.T.length) { YP.note = '没有选秘技目标：先去「1 目标」勾选要补的秘技（缺十三 / 何时等），再回来点「一键凑秘技」'; YP.noteKind = 'warn'; if (YP.open) ypRender(); return; }
  // 没底子：先选底子，否则凑到资源也没地方写；主动点击必须给出可见反馈
  if (!p.base) {
    // 明确说明毕业后旧底子已消耗时该怎么办
    YP.note = '还没选底子：请在「2 方案」的「底子」下拉或「从收藏中选择」指定一只未绑定的普通妖灵。刚毕业 / 入器的底子已消耗，需要重新选下一只；仅收集魂时也必须先有当前底子作为进度依据';
    YP.noteKind = 'warn';
    // 回到方案页，确保用户能看到底子选择器
    YP.step = 2;
    // 重绘
    if (YP.open) ypRender();
    return;
  }
  // 一键毕业正在跑：先别抢资源，并回到过程页让玩家看到毕业状态
  if (YP.grad.on) { YP.note = '一键毕业正在跑，等它结束或先暂停毕业，再点「一键凑秘技」'; YP.noteKind = 'warn'; YP.step = 3; if (YP.open) ypRender(); return; }
  // 终焉循环正在跑，但缺口里没有终焉鸣：先让终焉停，避免两条自动流程互相等
  if (YP.ultra.on && !p.ultra.length) { YP.note = '终焉循环正在跑；先点浮动条「打完退出」或「马上退出」，等它结束后再一键凑秘技'; YP.noteKind = 'warn'; if (YP.open) ypRender(); return; }
  // 没有可自动补的：仍由点击进入并解释，不能用禁用按钮吞掉反馈
  if (!p.farmN) {
    // 说明是已齐还是只能手动；没有缺页 / 缺魂但仍有 lack 时，通常是已有魂但数量达到 90% 目标，或只能手动
    YP.note = p.manual.length ? ('缺的秘技没有自动路线：' + p.manual.map(ypKn).join('、')) : (p.lack.length ? '当前缺口已有足够魂 / 页面，无需继续刷；回一键毕业执行写入 / 夺魂。若按钮无反应，请导出诊断查看 mi 状态' : '秘技页与夺魂魂资源已备齐：回一键毕业执行写入 / 夺魂，资源齐不代表秘技已经获得');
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
  M.on = true; M.mini = false; M.startAt = Date.now(); M.runs = 0; M.cap = p.cap; M.mode = ''; M.status = '准备';
  // 记下本次工作的底子：中途被销毁 / 被吃掉 / 被换掉时立即停
  M.baseId = (p.base && p.base.id) || '';
  M.report = null; M.yinAuto = null; M.riftAuto = null; M.riftBuy = null; M.startedUltra = false;
  // 本次自动买钥匙额度重置：最多 10 把 / 30 余烬之魂
  M.buyKeys = 0; M.buySouls = 0; M.buyCap = 10; M.buySoulCap = 30;
  // 魂数量目标摘要
  const soulTx = p.soulRows.length ? `；鸣魂按剩余鸣整体 ${Math.round(YP_MI_SOUL_TARGET * 100)}% 准备：${p.soulRows.map(x => `${ypKn(x.k)} ${x.have}/${x.need}${x.short ? `（还差 ${x.short}）` : ''}`).join('、')}` : '';
  // 提示：资源齐不代表已经夺魂或写好秘技
  YP.note = `开始自动凑秘技：${p.farmN} 项缺口，预计上限 ${p.cap} 次；只补秘技页和未受保护的鸣魂，不自动夺魂${soulTx}${p.myth.length ? '；缺钥匙会按官方价自动购买（单次上限 10 把 / 30 余烬之魂）' : ''}`;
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
