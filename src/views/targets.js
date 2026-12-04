/* targets.js：由业务状态生成 HTML 的视图函数；事件绑定与计算留在业务分片。 */


/* ---- ypHostOption（原 94-paste.js） ---- */

// 宿主选项
function ypHostOption() {
  // 全部宿主
  const hosts = ypHosts();
  // 没有
  if (!hosts.length) return __YP_HTML__('targets/ypHostOption-1');
  // 当前选中
  const cur = (YP.hostId && hosts.find(x => x.id === YP.hostId)) || hosts[0];
  // 返回
  return hosts.slice(0, 40).map(it => __YP_HTML__('targets/ypHostOption-2')).join('');
}


/* ---- ypFavPickerHtml（原 94-paste.js） ---- */

// 收藏底子选择弹窗：只列出候选，由玩家明确点选，不自动替选也不滚动背景
function ypFavPickerHtml() {
  // 收藏候选按毕业评级排序；默认隐藏问题底子，当前已选的问题底子例外保留
  const favAll = ypFavBases();
  // 当前底子 id，用于标记与例外保留
  const curId = YP.baseId;
  // 是否显示被阻断的其他底子
  const showBad = !!YP.showUnfitBases;
  // 过滤收藏：可毕业 / 当前对象 / 明确要求显示全部
  const list = favAll.filter(s => showBad || s.id === curId || ypBaseGradRating(s).ok);
  // 目标总数
  const total = YP.targets.size;
  // 逐只生成按钮
  const rows = list.map(s => {
    // 统一毕业评级
    const rating = ypBaseGradRating(s);
    // 命中数
    const hit = rating.hit;
    // 杂词条
    const junk = ypBaseJunk(s);
    // 当前选中标记
    const cur = s.id === curId;
    // 右侧状态：可毕业优先，不可行时显示简短原因
    const tag = cur ? '当前' : (rating.ok ? '可毕业' : '需处理');
    // 第二行直接说明为什么卡住，而不是只显示命中数
    const meta = `命中 ${hit}/${total} · 杂灵技 ${junk.ling} / 杂秘技 ${junk.mi} · ${rating.reason}`;
    // 生成整行按钮，data-v 是真实底子 id
    return __YP_HTML__('targets/rows-1');
  }).join('');
  // 全壶可直接执行的推荐候选
  const recommends = ypRecommendBases(6);
  // 当前已在收藏列表中的 id，避免推荐区重复
  const favIds = new Set(list.map(s => s.id));
  // 推荐行
  const recRows = recommends.filter(x => !favIds.has(x.s.id)).map(x => {
    // 候选与评级
    const s = x.s;
    const r = x.rating;
    // 生成可点击行
    return __YP_HTML__('targets/recRows-1');
  }).join('');
  // 空列表提示：区分没有收藏与收藏都有冲突
  const empty = __YP_HTML__('targets/empty-1');
  // 返回弹窗
  return __YP_HTML__('targets/ypFavPickerHtml-1');
}


/* ---- ypResumeBar（原 94-paste.js） ---- */

// 续跑条：进度按读档后妖灵的实际状态算
function ypResumeBar() {
  // 换底子指引：底子下拉只在「方案」页，停在目标页时不能再说「下方」
  const swapHint = YP.step === 1
    ? '想换一只：点上方「2 方案」，在「底子与目标装备」下拉里换，或点「从收藏中选择」。'
    : '想换一只：用下方「底子」下拉的「收藏（优先）」分组，或点「从收藏中选择」。';
  // 续跑文案里的短句：目标页指向方案页，方案页才指向下方
  const swapShort = YP.step === 1
    ? '点上方「2 方案」在「底子与目标装备」里换'
    : '用下方「底子」下拉（收藏分组置顶）手动换';
  // 壶里最接近完成的半成品
  const best = ypResumeBest();
  // 玩家手动指定的收藏底子：直接按这只显示，不再被「最接近完成」盖掉
  const curFav = YP.baseId ? yaoFind(YP.baseId) : null;
  // 指定的是收藏底子
  if (curFav && curFav.keep) {
    // 当前目标
    const T = ypT();
    // 已命中
    const hit = T.filter(k => ypHit(curFav, k, YP.onlyHi)).length;
    // 还缺的名字
    const miss = T.filter(k => !ypHit(curFav, k, YP.onlyHi)).slice(0, 5).map(ypKn).join('、');
    // 放不放得下（保留旧文案变量）
    const fit = ypBaseFits(curFav, T);
    // 完整毕业评级：收藏不等于可达，问题底子必须显示阻断原因而不是“继续这只”
    const rating = typeof ypBaseGradRating === 'function' ? ypBaseGradRating(curFav) : { ok: fit, reason: '' };
    // 上次跑过的那只
    const rec = ypCfg().lastRun;
    // 是否是上次那只
    const isLast = !!(rec && rec.baseId === curFav.id);
    // 可达时才使用主按钮；不可达时按钮降级为普通样式，并明确这是“仍要处理当前底子”而非推荐
    const action = rating.ok
      ? __YP_HTML__('targets/action-1')
      : __YP_HTML__('targets/action-2');
    // 返回
    return __YP_HTML__('targets/ypResumeBar-1');
  }
  // 尚未选底时只推荐可继续的半成品，不自动写入 YP.baseId
  if (best && !YP.baseId) {
    // 上次跑过的那只
    const rec = ypCfg().lastRun;
    // 是否就是上次那只
    const isLast = !!(rec && rec.baseId === best.s.id);
    // 还缺的名字
    const miss = best.miss.slice(0, 5).map(ypKn).join('、') + (best.miss.length > 5 ? '…' : '');
    // 是否收藏
    const fav = !!best.s.keep;
    // 来源标题：明确是建议，不是已选状态
    const lead = isLast ? '发现上次的半成品' : (fav ? '发现收藏里可继续的半成品' : '发现壶里最接近完成的半成品');
    // 收藏标注
    const favTag = fav ? '（收藏）' : '';
    // 续跑文案：点击按钮后才选定并开始
    const tx = __YP_HTML__('targets/tx-1');
    // 返回
    return __YP_HTML__('targets/ypResumeBar-2');
  }
  // 续跑信息
  const r = ypResumeInfo();
  // 没有（妖灵不在 / 已补齐）：连同入口一起隐藏
  if (!r) return '';
  // 当前实际选中的底子
  const cur = ypBase();
  // 底子还在，但当前选的是另一只
  const other = !!cur && cur.id !== r.rec.baseId;
  // 目标变化的两种文案：条数变了 vs 只改档位
  const changeTx = !r.changed ? '' : ((r.addN + r.delN) > 0
    ? __YP_HTML__('targets/changeTx-1')
    : __YP_HTML__('targets/changeTx-2'));
  // 标题：目标变过 / 底子换成另一只，都要问清楚
  const head = other
    ? `上次的底子「${ypEsc(yaoName(r.s))}」还在，当前选的是「${ypEsc(yaoName(cur))}」${changeTx ? `；${changeTx}` : ''}，是否用「${ypEsc(yaoName(r.s))}」继续？`
    : (r.changed
      ? `${changeTx}，是否继续？`
      : __YP_HTML__('targets/head-1'));
  // 画押提示：失败不会顶掉画押位
  const lock = r.s.lock ? __YP_HTML__('targets/lock-1') : '';
  // 返回
  return __YP_HTML__('targets/ypResumeBar-3');
}


/* ---- ypGapBtn（原 94-paste.js） ---- */

// 可行结论 + 可展开原因
// 缺口对应的下一步：能跳到对应块就跳，跳不过去给操作指引
function ypGapBtn(g) {
  // 高级残页 / 朱批 / 只有普通版 → 跳到方案页的批命块看缺口与获取途径
  if (/高级残页|朱批|只有普通|升成高级/.test(g)) return __YP_HTML__('targets/ypGapBtn-1');
  // 普通残页 → 秘境 / 幽冥守护者必掉，也可用魂玉换
  if (/普通残页|残页/.test(g)) return __YP_HTML__('targets/ypGapBtn-2');
  // 魂玉 → 幽冥 / 秘境通关、分解灵器
  if (/魂玉/.test(g)) return __YP_HTML__('targets/ypGapBtn-3');
  // 材料 / 来源
  if (/材料|来源/.test(g)) return __YP_HTML__('targets/ypGapBtn-4');
  // 其他
  return __YP_HTML__('targets/ypGapBtn-5');
}


/* ---- ypPickSpecialHtml（原 94-paste.js） ---- */

// 特殊词条选择区：全部 / 化 / 契 / 变 / 诀 / 鸣 / 秘技
function ypPickSpecialHtml() {
  // 状态
  const p = YP.picker;
  // 候选池
  const pool = ypTargetPool();
  // 当前底子只取一次，避免每个候选都扫壶
  const base = ypBase();
  // 子类：秘技是化 / 契 / 变 / 诀 / 鸣等所有特殊词条的统称，不能再作为并列筛选；other 只兜底未分类条目
  const subs = [['all', '全部'], ['hua', '化'], ['qi', '契'], ['bian', '变'], ['jue', '诀'], ['ming', '鸣'], ['other', '其他']];
  // 当前子类
  const sub = p.sub && p.sub !== '' ? p.sub : 'all';
  // 搜索词
  const q = p.q.trim();
  // 已列出的具体类型；其余特殊条目统一归入「其他」，不再显示不存在的「秘技」数据源
  const knownKinds = ['hua', 'qi', 'bian', 'jue', 'ming'];
  // 候选：全部 = 所有特殊词条；点了子类才缩小范围
  let list = sub === 'all'
    ? pool.special.slice()
    : pool.special.filter(k => sub === 'other' ? !knownKinds.includes(ypTargetKind(k)) : ypTargetKind(k) === sub);
  // 搜索：名字 / key / 类型名（搜「契」= 全部契）
  if (q) list = list.filter(k => ypKn(k).indexOf(q) >= 0 || String(k).indexOf(q) >= 0 || ypKindLabel(k).indexOf(q) >= 0);
  // 鸣 -> 魂只数只扫一遍壶，排序与行渲染共用
  const mingMap = ypMingCountMap(base);
  // 逐条预计算来源状态：排序比较器里只读结果，不再扫壶
  const avMap = new Map();
  // 逐条候选
  for (const k of list) avMap.set(k, ypPickAvail(k, base, mingMap));
  // 排序：默认按来源、类型、名字；只有开启「已选置顶」才把选中的排最前
  list.sort((a, b) => {
    // 开启时才按选中状态前置，避免点选后列表跳动
    if (p.pinSel) {
      // 已选优先
      const sa = p.draft.has(a) ? 0 : 1, sb = p.draft.has(b) ? 0 : 1;
      // 选中状态不同
      if (sa !== sb) return sa - sb;
    }
    // 来源状态：直接读预计算结果
    const oa = avMap.get(a), ob = avMap.get(b);
    // 有来源优先
    if (oa.ok !== ob.ok) return oa.ok ? -1 : 1;
    // 同状态按类型名、再按词条名
    return String(ypKindLabel(a)).localeCompare(String(ypKindLabel(b))) || String(ypKn(a)).localeCompare(String(ypKn(b)));
  });
  // 子类按钮
  const tabs = subs.map(([v, n]) => {
    // 该子类数量；other 统计未归入具体类型的特殊词条
    const cnt = v === 'all'
      ? pool.special.length
      : pool.special.filter(k => v === 'other' ? !knownKinds.includes(ypTargetKind(k)) : ypTargetKind(k) === v).length;
    // 返回
    return __YP_HTML__('targets/tabs-1');
  }).join('');
  // 行：缺来源的整行标红，默认就列出来
  const rows = list.map(k => {
    // 来源状态：直接读预计算结果
    const av = avMap.get(k);
    // 统一计算选中、禁用和操作提示
    const st = ypPickCardState(k);
    // 类型
    const kd = ypKindLabel(k);
    // 特殊机制 / 实际效果说明
    const effect = ypEntryEffect(k, base);
    // 悬停预览：机制效果 + 残页 / 魂来源 + 操作状态
    const tip = `${ypKn(k)}（${kd}）\n${effect}\n${av.tip || av.text}\n${st.reason}`;
    // 返回
    return __YP_HTML__('targets/rows-2');
  }).join('');
  // 返回
  return __YP_HTML__('targets/ypPickSpecialHtml-1');
}


/* ---- ypPickBasicHtml（原 94-paste.js） ---- */

// 基础词条选择区
function ypPickBasicHtml() {
  // 状态
  const p = YP.picker;
  // 候选池
  const pool = ypTargetPool();
  // 当前底子只用于预计数值，不影响词条是否可选择
  const base = ypBase();
  // 搜索词
  const q = p.q.trim();
  // 过滤：名字 / key / 类型名（搜「攻击」= 整类攻击词条）
  let list = pool.basic.filter(k => !q || ypKn(k).indexOf(q) >= 0 || String(k).indexOf(q) >= 0 || ypCatLabel(k).indexOf(q) >= 0);
  // 当前候选池是否真的存在旧分类里的 fx 条目；没有就不显示这个筛选项
  const hasFx = pool.basic.some(k => ypCat(k) === 'fx');
  // 旧会话可能停留在已移除的 fx 分类，此时自动按全部处理，避免空列表
  const cat = p.cat === 'fx' && !hasFx ? 'all' : p.cat;
  // 分类过滤（点了小分类才细化）
  if (cat !== 'all') list = list.filter(k => ypCat(k) === cat);
  // 排序：默认按持有数、名字；只有开启「已选置顶」才把选中的排最前
  list.sort((a, b) => {
    // 开启时才按选中状态前置，避免点选后列表跳动
    if (p.pinSel) {
      // 已选优先
      const sa = p.draft.has(a) ? 0 : 1, sb = p.draft.has(b) ? 0 : 1;
      // 选中状态不同
      if (sa !== sb) return sa - sb;
    }
    // 持有数
    const x = pool.stat.get(a) || { n: 0 }, y = pool.stat.get(b) || { n: 0 };
    // 数量降序，再按名字
    return y.n - x.n || String(ypKn(a)).localeCompare(String(ypKn(b)));
  });
  // 行
  const rows = list.map(k => {
    // 壶内统计
    const o = pool.stat.get(k) || { n: 0, hi: 0 };
    // 统一计算选中、禁用和操作提示
    const st = ypPickCardState(k);
    // 类型
    const cat = ypCatLabel(k);
    // 词条效果与按当前底子估算的数值
    const effect = ypEntryEffect(k, base);
    // 悬停预览：实际效果 / 预计数值 + 持有数量
    const tip = `${ypKn(k)}（${cat}）\n${effect}\n${o.n ? `壶里持有 ${o.n} 条${o.hi ? `，其中高级 ${o.hi} 条` : ''}` : '壶里没有带这条的妖灵'}\n${st.reason}`;
    // 返回
    return __YP_HTML__('targets/rows-3');
  }).join('');
  // 返回
  return __YP_HTML__('targets/ypPickBasicHtml-1');
}


/* ---- ypPinPill（原 94-paste.js） ---- */

// 选择器「已选置顶」开关：默认关闭，点选不跳位；开启后已选排到最前
function ypPinPill() {
  // 当前是否开启
  const on = !!YP.picker.pinSel;
  // 返回按钮
  return __YP_HTML__('targets/ypPinPill-1');
}


/* ---- ypPickerHtml（原 94-paste.js） ---- */

// 词条选择器：标题栏放 Tab 与已选摘要，列表一行一条
function ypPickerHtml() {
  // 状态
  const p = YP.picker;
  // 草稿总数
  const n = p.draft.size;
  // 当前 Tab
  const basic = p.tab === 'basic';
  // 返回
  return __YP_HTML__('targets/ypPickerHtml-1');
}


/* ---- ypSrcHelpHtml（原 94-paste.js） ---- */

// 特殊词条来源说明（可折叠）
function ypSrcHelpHtml() {
  // 展开状态
  const open = !!YP.picker.help;
  // 入口
  const line = __YP_HTML__('targets/line-1');
  // 收起只留一行
  if (!open) return line;
  // 展开
  return line + __YP_HTML__('targets/ypSrcHelpHtml-1');
}


/* ---- ypPickSelTx（原 94-paste.js） ---- */

// 已选摘要（标题栏右侧）：最多列 4 个名字，剩下的用「等 N 条」收掉
function ypPickSelTx() {
  // 草稿
  const pd = YP.picker.draft;
  // 上限
  const L = ypTgtLimits();
  // 计数
  const n = ypTgtCount(pd);
  // 名字
  const names = [...pd].map(k => ypEsc(ypKn(k)));
  // 摘要
  const sum = names.length ? `${names.slice(0, 4).join('、')}${names.length > 4 ? ` 等 ${names.length} 条` : ''}` : '还没选';
  // 返回（普通 / 秘技分别显示上限，超了标红）
  const lim = __YP_HTML__('targets/lim-1');
  // 返回
  return __YP_HTML__('targets/ypPickSelTx-1');
}


/* ---- ypTargetChip（原 94-paste.js） ---- */

// 已选目标的一个标签：基础可切档位，特殊显示类型与缺页状态，右侧删除
function ypTargetChip(k, stat, base, mingMap) {
  // 是否基础词条
  const basic = ypTargetKind(k) === 'basic';
  // 壶内统计
  const o = stat.get(k) || { n: 0, hi: 0 };
  // 特殊词条的可写状态：复用外部底子与鸣统计，避免每颗标签重复扫壶
  const av = basic ? null : ypPickAvail(k, base, mingMap);
  // 词条本身的效果 / 预计数值；沿用当前底子的资质与成长
  const effect = ypEntryEffect(k, base);
  // 悬停说明：效果 + 持有量 / 残页来源，不再只显示数量
  const tip = [
    effect,
    basic ? `${o.n ? `壶里持有 ${o.n} 条` : '壶里未持有'}${o.hi ? `，其中高级 ${o.hi} 条` : ''}` : av.text,
  ].filter(Boolean).join('\n');
  // 档位：基础可点切换，特殊只显示类型
  const tier = basic
    ? __YP_HTML__('targets/tier-1')
    : __YP_HTML__('targets/tier-2');
  // 缺页的特殊词条描红
  const miss = !basic && !av.ok ? ' miss' : '';
  // 返回
  return __YP_HTML__('targets/ypTargetChip-1');
}


/* ---- ypStepTarget（原 94-paste.js） ---- */

// 第一步：目标
function ypStepTarget() {
  // 数据
  const d = ypPlanData();
  // 候选池（入口按钮只显示数量，完整列表在弹窗里）
  const pool = ypTargetPool();
  // 词条统计（复用候选池已经算好的结果）
  const stat = pool.stat;
  // 已选目标
  const sel = [...YP.targets];
  // 目标上限（配置）
  const L = ypTgtLimits();
  // 已选普通 / 秘技计数
  const sn = ypTgtCount(YP.targets);
  // 基础 / 特殊分组
  const selBasic = sel.filter(k => !ypIsSpecial(k));
  const selSpecial = sel.filter(k => ypIsSpecial(k));
  // 当前底子只取一次，避免批量判断重复扫壶
  const baseNow = ypBase();
  // 鸣 -> 魂只数只扫一遍壶，供可写数量与已选标签复用
  const mingMap = ypMingCountMap(baseNow);
  // 可写的特殊词条数量
  const spOk = pool.special.filter(k => ypPickAvail(k, baseNow, mingMap).ok).length;
  // 种族列表
  const sps = typeof yaoSpecies === 'function' ? Object.values(yaoSpecies()).filter(s => !s.ming) : [];
  // 种族选项
  const spOpt = sps.map(s => __YP_HTML__('targets/spOpt-1')).join('');
  // 目标成品种族选项（驱动底子 / 材料筛选）
  const spGoalOpt = sps.map(s => __YP_HTML__('targets/spGoalOpt-1')).join('');
  // 预设
  const pre = ypPresets();
  // 预设选项
  const preOpt = pre.map((p, i) => __YP_HTML__('targets/preOpt-1')).join('');
  // 可达目标数
  const reachN = [...YP.targets].filter(k => d.cov.union.has(k)).length;
  // 可达性提示（只算一次，模板里复用）
  const rh = ypReachHtml();
  // 返回
  return __YP_HTML__('targets/ypStepTarget-1');
}


/* ---- ypOutBox（原 94-paste.js） ---- */

// 灵力 / 强化 / 试穿：入器后实际生效值，而不是词条裸值
function ypOutBox(host, spirit) {
  // 没有器灵
  if (!spirit) return '';
  // 灵力：每条灵技自带，普通 1、高级 2、秘技 1.5，× 成长 ×10；lingF = 1 + pow/100
  const pow = ypLingPow(spirit);
  // 伤害乘区
  const lingF = 1 + pow / 100;
  // 词条数
  const hi = spirit.sk.filter(x => x.hi).length;
  // 普通条数
  const lo = spirit.sk.length - hi;
  // 预览装备（入器后 aff 由器灵重建）
  let peek = null;
  if (host && typeof yaoItemFix === 'function') {
    try {
      // 深拷贝
      peek = ypClone(host);
      // 塞器灵
      peek.ling = ypClone(spirit);
      // 武器带基伤
      if (peek.t === 'weapon') peek.ling.base = { min: host.min || 0, max: host.max || 0 };
      // 重算
      yaoItemFix(peek);
    } catch (e) {
      // 失败就退回裸值
      peek = null;
    }
  }
  // 词条在 +15 后的值
  const rows = ypAffAt(peek ? peek.aff : spirit.sk.map(x => ({ k: x.k, v: 0 })), 15).filter(x => x.raw);
  // 试穿（游戏自算：伤害 / 坚韧 倍率）
  const tryRows = ypTryRows(host, spirit);
  // 试穿结论
  const allGreen = tryRows.length > 0 && tryRows.every(r => r.dmg >= 1.0005 && r.ehp >= .9995);
  const anyRed = tryRows.some(r => r.dmg <= .9995 || r.ehp <= .9995);
  // 强化：从当前 +plus 到 +15
  const plusNow = (host && host.plus) || 0;
  const shard = ypEnhExpect(plusNow, 15, (host && host.r) || 0);
  // 五行只读一行（游戏全量统计里已经算过，这里只展示）
  const wxLine = ypWxLine(host, spirit);
  // 返回
  return __YP_HTML__('targets/ypOutBox-1');
}


/* ---- ypSlotBox（原 94-paste.js） ---- */

function ypSlotBox() {
  // 宿主
  const hs = ypHostSlots();
  // 占位
  const sb = ypSlotBudget();
  // 返回
  return __YP_HTML__('targets/ypSlotBox-1');
}


/* ---- ypReachHtml（原 94-paste.js） ---- */

// 可达性框（局部更新复用）
function ypReachHtml() {
  // 条数
  const n = YP.targets.size;
  // 有来源的条数
  const reachN = ypT().filter(k => ypReach(k)).length;
  // 单次保留上限
  const lim = ypFuseLimit(ypBase());
  // 颜色
  const cls = n && reachN === n && n <= lim.nEff ? 'good' : (n ? 'warn' : '');
  // 说明
  const d = !n ? '先勾目标，或从上面的妖灵一键导入'
    : (reachN < n ? '还有目标没有可用来源，方案页可展开原因与补足建议'
      : (n > lim.nEff ? `有来源，但 ${n} 条超过单次能稳定保留的 ${lim.nEff} 条，方案页会给可压到的条数`
        : '目标都能凑出来，去「方案」选执行方式'));
  // 返回
  return { cls, t: `可达性：${reachN}/${n} 条在壶里有来源`, d };
}


/* ---- ypCutBox（原 94-paste.js） ---- */

// 导入后：被剔除的宿主固有 + 待确认条目
function ypCutBox() {
  // 剔除
  const cut = YP.pasteCut || [];
  // 待确认
  const sus = YP.pasteSuspect || [];
  // 都没有
  if (!cut.length && !sus.length) return '';
  // 上限体检
  const cc = ypCapCheck([...YP.targets]);
  // 返回
  return (cut.length ? __YP_HTML__('targets/ypCutBox-1') : '')
    + (sus.length ? __YP_HTML__('targets/ypCutBox-2') : '')
    + (cc.warn ? __YP_HTML__('targets/ypCutBox-3') : '');
}
