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


/* ---- 底子卡片与选择弹窗 ---- */

// 单张底子卡片：选底弹窗与第 1 步产物列表共用同一套数值和事件契约
function ypBaseCardHtml(row) {
  // 妖灵对象与毕业评级
  const s = row.s;
  const rating = row.rating;
  // 当前已选标记、本批新产物与当前主灵标记
  const cur = s.id === YP.baseId;
  // 本批新产物标记：outputs 现在存记录，取 id 比对
  const isNew = (YP.quality.outputs || []).some(o => o && o.id === s.id);
  const isSeed = (YP.quality.seedIds || []).includes(s.id);
  // 三维资质与成长只做展示，不再按已删除的成品门槛标红
  const apt = Array.isArray(s.apt) ? s.apt : [0, 0, 0];
  const g = Number(s.g) || 0;
  // 当前没有额外品质缺口；保留变量兼容卡片 title 的既有结构
  const qualityGap = '';
  // 状态短标签：当前选作毕业底子的优先，其次标出本批主灵，最后才是评级
  const tag = cur ? '当前底子' : (isSeed ? '本批主灵' : (rating.ok ? '可毕业' : '需处理'));
  // 只在第 1 步给主灵打标，全壶选底弹窗不打扰
  const showSeedTag = YP.step === 1 && isSeed;
  // 命中与杂词条摘要
  const progress = YP.targets.size ? `命中 ${row.hit}/${YP.targets.size}` : `已带 ${(s.sk || []).length} 条词条`;
  const junk = `杂灵技 ${row.junk.ling} · 杂秘技 ${row.junk.mi}`;
  // 完整原因放在 title，卡片正文只保留短说明，避免长文本撑高每一行
  const reason = rating.reason || (qualityGap ? `品质缺口：${qualityGap}` : '容量与词条检查通过');
  // 模板所需的简短状态和操作文案
  const action = cur ? '已选为底子' : '用这只当底子';
  // 只有质检页及其全壶选底允许整理本批产物；其他步骤的选底弹窗只保留整卡选用
  const canManageOutput = YP.step === 1;
  // 本批产物需要手动收藏；模组不会在合成成功时自动收藏
  const canManualKeep = canManageOutput && !!isNew;
  // 本批产物可勾选「下批次继续」加入 / 移出并行主灵；其他步骤的选底弹窗不提供该操作
  const canSetCore = canManageOutput && (!!isNew || isSeed);
  // 第 1 步候选卡使用分离入口：卡片主体只展示，详情按钮展开属性 / 技能 / 来源，选底走独立按钮
  const separateEntry = canManageOutput;
  // 当前展开详情的卡片 id
  const detailOpen = separateEntry && YP.baseDetail === s.id;
  // 技能与来源摘要（详情展开时展示）
  const skList = (s.sk || []).map(x => ypEsc(ypKn(x && x.k ? x.k : x))).join(' · ');
  const srcTxt = isNew ? '本批合成产出' : (isSeed ? '本批主灵' : (s.keep ? '已收藏' : '壶中原有'));
  // 渲染整张卡片；分离入口下卡片主体不可点选底，操作按钮通过事件委托处理
  return __YP_HTML__('targets/rows-1');
}

// 底子显示排序：弹窗和第 1 步候选共用，只改变展示顺序，不影响材料与方案
function ypSortBaseRows(rows, sort) {
  // 毕业 / 命中优先沿用统一比较器，调用方已预排序时直接返回
  if (sort === 'grad') return rows;
  // 原地排序当前展示数组
  return rows.sort((a, b) => {
    // 成长优先，同成长再比较资质
    if (sort === 'growth') return (Number(b.s.g) || 0) - (Number(a.s.g) || 0) || ypQualityScore(b.s, 'apt') - ypQualityScore(a.s, 'apt');
    // 资质总和优先，同资质再比较成长
    if (sort === 'apt') return ypQualityScore(b.s, 'apt') - ypQualityScore(a.s, 'apt') || (Number(b.s.g) || 0) - (Number(a.s.g) || 0);
    // 命中优先，同命中再比较可毕业状态与综合品质
    return b.hit - a.hit || (b.rating.ok ? 1 : 0) - (a.rating.ok ? 1 : 0) || ypQualityScore(b.s, 'overall') - ypQualityScore(a.s, 'overall');
  });
}

// 选底弹窗数据：合并收藏、高进度推荐、高品质候选和当前底子，再搜索 / 排序 / 筛选
function ypBasePickerRows() {
  // 收藏保证所有已保护对象都能找到；推荐补充高命中底子
  const favAll = ypFavBases();
  const recommends = ypRecommendBases(20);
  // 高品质列表让搜索和排序不局限于高命中候选
  const qualityAll = ypQualityPickerBases();
  // 搜索时扫描全壶，保证按名字或 id 能找到未进入品质前 300 的对象
  const searchAll = String(YP.basePicker.q || '').trim() ? ypQualityPickerBases(0) : [];
  // 当前底子即使不在推荐切片里也必须保留
  const current = YP.baseId ? yaoFind(YP.baseId) : null;
  // 本批产物即使因排序或扫描上限未进入高品质列表，也要出现在候选中
  const outputs = (YP.quality.outputs || []).map(o => yaoFind(o && o.id)).filter(Boolean);
  // 统一去重、评级和排序
  const allRows = ypBaseChoiceRows(favAll.concat(recommends.map(x => x.s), qualityAll, searchAll, outputs, current ? [current] : []));
  // 弹窗本地状态
  const p = YP.basePicker;
  // 搜索词去除首尾空格并转小写，兼容名称和 id
  const q = String(p.q || '').trim().toLowerCase();
  // 成品品质筛选已随资质 / 成长门槛一起移除
  const qualityOnly = false;
  // 先做文本过滤，再处理默认隐藏问题项
  const filtered = allRows.filter(row => {
    // 当前对象始终保留，避免正在培养的底子凭空消失
    const isCurrent = row.s.id === YP.baseId;
    // 默认只显示可毕业与当前对象；普通搜索保留名字匹配项
    if (!YP.showUnfitBases && !isCurrent && !row.rating.ok && !q) return false;
    // 搜索名称或真实 id；没有搜索词时全部通过
    if (q) {
      // 名称与 id 都转成小写
      const hay = `${yaoName(row.s)} ${row.s.id}`.toLowerCase();
      // 不包含搜索词则排除
      if (!hay.includes(q)) return false;
    }
    // 通过全部筛选
    return true;
  });
  // 排序模式；grad 沿用毕业 / 命中的统一比较器
  const sort = ['grad', 'growth', 'apt', 'hit'].includes(p.sort) ? p.sort : 'grad';
  // 非默认模式按玩家关注的数值重新排序
  ypSortBaseRows(filtered, sort);
  // 返回视图需要的全部统计与列表
  return { allRows, list: filtered, q, hiddenN: allRows.length - filtered.length };
}

// 收藏底子选择弹窗：只列出候选，由玩家明确点选，不自动替选也不滚动背景
function ypFavPickerHtml() {
  // 过滤、排序后的候选
  const data = ypBasePickerRows();
  const list = data.list;
  // 是否显示被毕业评级阻断的其他底子
  const showBad = !!YP.showUnfitBases;
  // 目标总数仅用于空状态文案
  const total = YP.targets.size;
  // 逐只生成竖向卡片
  const rows = list.map(ypBaseCardHtml).join('');
  // 空列表提示区分“没有数据”和“筛选后无结果”
  const empty = list.length ? '' : __YP_HTML__('targets/empty-1');
  // 返回弹窗；模板需要的数据统一挂在局部变量上
  const allN = data.allRows.length;
  const hiddenN = data.hiddenN;
  return __YP_HTML__('targets/ypFavPickerHtml-1');
}

// 第 0 步：选择目标词条（原目标区从质检页拆出的独立页面）
function ypTargetPage() {
  // 候选池（入口按钮只显示数量，完整列表在弹窗里）
  const pool = ypTargetPool();
  // 词条统计复用候选池
  const stat = pool.stat;
  // 已选目标
  const sel = [...YP.targets];
  // 目标上限
  const L = ypTgtLimits();
  // 已选普通 / 秘技计数
  const sn = ypTgtCount(YP.targets);
  // 基础 / 特殊分组
  const selBasic = sel.filter(k => !ypIsSpecial(k));
  const selSpecial = sel.filter(k => ypIsSpecial(k));
  // 鸣 -> 魂只数只扫一遍壶，供芯片与可写数量复用
  const mingMap = ypMingCountMap(ypBase());
  // 可写的特殊词条数量
  const spOk = pool.special.filter(k => ypPickAvail(k, ypBase(), mingMap).ok).length;
  // 种族表补 id 后排除魂族
  const species = typeof yaoSpecies === 'function' ? yaoSpecies() : {};
  // 逐个把表键合并进展示对象
  const sps = Object.keys(species).map(key => {
    // 当前种族配置
    const s = species[key];
    // 跳过空值、非对象与魂族
    if (!s || typeof s !== 'object' || s.ming) return null;
    // 缺 id 时回退表键
    const id = s.id === undefined || s.id === null ? key : s.id;
    // 只复制展示字段
    return { id: String(id), n: s.n, wx: s.wx };
  }).filter(Boolean);
  // 材料种族选项：只做一次集合过滤，不在编辑回调里引用同名 s
  const spOpt = ypRaceSearchRows(sps, YP.spQ, YP.sp).map(s => __YP_HTML__('targets/spOpt-1')).join('');
  // 目标成品种族选项
  const spGoalOpt = ypRaceSearchRows(sps, YP.spGoalQ, YP.spGoal).map(s => __YP_HTML__('targets/spGoalOpt-1')).join('');
  // 预设选项
  const preOpt = ypPresets().map((p, i) => __YP_HTML__('targets/preOpt-1')).join('');
  // 目标词条芯片：目标区与后续步骤共用同一套名称 / 档位读取
  const chipHtml = k => ypTargetChip(k, stat, ypBase(), mingMap);
  // 每个分组的芯片 HTML 由模板包一层，避免视图 JS 内嵌结构
  const basicChips = selBasic.map(chipHtml).join('');
  // 特殊组芯片
  const specialChips = selSpecial.map(chipHtml).join('');
  // 按组拼装：组标题与容器结构都在模板里
  const TGT_GROUPS = [
    selBasic.length ? __YP_HTML__('targets/tgtGroup-1') : '',
    selSpecial.length ? __YP_HTML__('targets/tgtGroup-2') : '',
  ].join('');
  // 可达性提示
  const rh = ypReachHtml();
  // 返回第 0 步目标页
  return __YP_HTML__('targets/ypTargetPage-1');
}

// 第 1 步：批量定向合成提质与候选选择
function ypQualityPage() {
  // 实时材料、费用和下一组期望
  const plan = ypQualityPlan();
  const q = YP.quality;
  // 第 1 步还没开始培养，不展示当前底子及其体检；这里只列保留种子与本批产物
  // 本批候选区同时展示保留种子与仍在壶里的本批产物，避免玩家只能看到新孩子而忘了原种子
  const candidateIds = (q.seedIds || []).concat((q.outputs || []).map(o => o && o.id).filter(Boolean));
  const candidateRows = ypBaseChoiceRows(candidateIds.map(id => yaoFind(id)).filter(Boolean));
  // 带杂灵技的本批产物不进入候选列表；当前主灵始终保留，便于移出或更换
  const cleanRows = candidateRows.filter(row => (row.junk.ling || 0) <= 0 || (q.seedIds || []).includes(row.s.id));
  // 被过滤掉的杂灵技产物：不进主列表，单独折叠展示，仍受 outputs 保护
  const junkRows = candidateRows.filter(row => (row.junk.ling || 0) > 0 && !(q.seedIds || []).includes(row.s.id));
  // 本批候选与弹窗共用四种排序，默认毕业 / 命中优先
  const candidateSort = ['grad', 'growth', 'apt', 'hit'].includes(q.sort) ? q.sort : 'grad';
  ypSortBaseRows(cleanRows, candidateSort);
  // 候选卡片与全壶选底共用同一模板
  const outputCards = cleanRows.map(ypBaseCardHtml).join('');
  // 杂灵技产物数量（用于折叠入口文案）
  const junkN = junkRows.length;
  // 杂灵技产物卡片，同样复用候选卡模板，保留收藏 / 下批次继续等操作
  const junkCards = junkRows.map(ypBaseCardHtml).join('');
  // 当前主灵链：有效主灵与失效行合并展示，槽位编号与替换入口保持一致
  const seedRows = [];
  // 失效行按槽位号索引
  const invByIdx = {};
  // 建立失效行索引
  (q.invalidSeeds || []).forEach(v => { invByIdx[v.idx] = v; });
  // 有效主灵按顺序填入未失效槽位
  let slot = 0;
  // 遍历当前主灵
  (plan.seed || []).forEach(s => {
    // 跳过失效槽位，找到下一个可用槽位号
    while (invByIdx[slot + 1]) slot++;
    // 槽位号加一
    slot++;
    // 该主灵名下的本批产物数（按 parentMainId 归属）
    const childN = (q.outputs || []).filter(o => o && o.parentMainId === s.id).length;
    // 有效主灵行
    seedRows.push({ idx: slot, s, childN, invalid: null });
  });
  // 失效行保持原槽位编号，名下产物归属按原主灵 id 统计
  Object.keys(invByIdx).forEach(k => {
    // 当前失效行
    const v = invByIdx[k];
    // 失效主灵名下的本批产物数
    const childN = (q.outputs || []).filter(o => o && o.parentMainId === v.id).length;
    // 失效行
    seedRows.push({ idx: Number(k), s: null, childN, invalid: v });
  });
  // 按槽位号排序展示
  seedRows.sort((a, b) => a.idx - b.idx);
  // 已完成全部并行轮次时允许一键重置计数并再来一批，历史产物仍继续保护
  const canRestart = plan.totalGoal > 0 && q.done >= plan.totalGoal;
  // 进度百分比按总合成次数计算，最多 100
  const pct = plan.totalGoal > 0 ? Math.min(100, Math.round(q.done / plan.totalGoal * 100)) : 0;
  // 本次预计总消耗：实际资源会逐轮复核，这里只按当前可执行轮数估算
  const runN = plan.runN;
  // 预计魂玉
  const totalJade = runN * plan.roundJade;
  // 预计金币
  const totalGold = runN * plan.roundGold;
  // 启动按钮文案与不可用原因
  const startText = q.on ? '批量合成中' : (q.done > 0 && q.done < plan.totalGoal ? '继续批量合成' : '开始批量合成');
  const startTip = plan.reason || `每轮每只主灵消耗 3 只未保护妖灵（当前并行 ${plan.seed.length} 只）；开始前需要再次确认`;
  // 下一组目标继承预览：没有目标时明确提示先选目标，避免盲目消耗材料
  const nt = plan.next;
  // 自动继承与手选条目名称，供模板直接展示
  const autoTx = nt && nt.auto.length ? nt.auto.map(ypKn).join('、') : '无';
  // 手选目标名称
  const manualTx = nt && nt.manual.length ? nt.manual.map(ypKn).join('、') : '无';
  // 缺少材料来源的目标名称
  const missingTx = nt && nt.missing.length ? nt.missing.map(ypKn).join('、') : '';
  // 超过手选上限的目标名称
  const overflowTx = nt && nt.overflow.length ? nt.overflow.map(ypKn).join('、') : '';
  // 缺少所需高级来源的目标名称
  const hiMissTx = nt && nt.hiMiss.length ? nt.hiMiss.map(ypKn).join('、') : '';
  // 停止原因代码与处理建议：固定展示在动作区下方，让玩家知道停在哪、怎么继续
  const STOP_ADVICE = {
    // 主灵已不在壶中：替换主灵或启用空链
    core_gone: '主灵已不在壶中。点「当前主灵链」里失效行右侧的「替换」选新主灵，或调整配置后重新选主灵。',
    // 主灵被收藏 / 画押 / 绑定 / 毕业占用：解除占用或替换
    core_protected: '主灵已被收藏、画押、绑定或毕业占用。解除占用，或点失效行的「替换」换一只主灵。',
    // 运行中主灵数量或 ID 变化：避免误消耗而停止
    core_changed: '主灵数量或 ID 已变化。重新确认主灵链后再开始，避免误消耗材料。',
    // 全部主灵被手动移出且无新补入：调整勾选或并行数
    excluded_all: '所有主灵都被手动移出。至少保留一只主灵，或调整并行数后重新开始。',
    // 并行链已满且添加了新主灵：旧主灵被挤出
    parallel_full: '主灵链并行数已满，新加入的主灵挤掉了最早的一只。如需保留，先提高并行数。',
    // 用户手动停止
    user: '已手动停止。已产出的候选全部保留，可调整配置后重新开始。',
    // 离开提质页 / 切换拓印
    left_page: '已离开提质页。回到第 1 步可继续，本批产物与保护仍保留（关闭面板才解除）。',
    // 目标或底子被修改
    config_changed: '目标或底子已修改。改回原配置或确认新目标后重新开始，保护与产物保留。',
    // 没有可继续合成的组合
    no_mate: '没有可继续合成的组合。补齐符合筛选的副灵后重新开始，已执行次数不清零。',
    // 魂玉不足
    no_jade: '魂玉不足。补齐魂玉后重新开始，已执行次数不清零。',
    // 金币不足
    no_gold: '金币不足。补齐金币后重新开始，已执行次数不清零。',
    // 合成接口失败
    synth_fail: '合成调用失败。查看错误信息后重试；已消耗的副灵与产物保护保留。',
    // 计划全部完成
    plan_done: '本批计划已全部执行完成。可开启新一批或前往下一步。',
  };
  // 当前停止码对应的建议
  const stopAdvice = (q.stopCode && STOP_ADVICE[q.stopCode]) ? STOP_ADVICE[q.stopCode] : '';
  // 停止原因代码与建议的展示数据
  const stopInfo = q.stopCode && !q.on ? { code: q.stopCode, advice: stopAdvice } : null;
  // 返回合并后的第 1 步提质页
  return __YP_HTML__('targets/ypQualityPage-1');
}


/* ---- ypResumeBar（原 94-paste.js） ---- */

// 续跑条：进度按读档后妖灵的实际状态算
function ypResumeBar() {
  // 换底子指引：底子下拉只在「方案」页，停在目标页 / 质检页时不能再说「下方」
  const swapHint = YP.step <= 1
    ? '想换一只：点上方「2 方案」，在「底子与目标装备」下拉里换，或点「从收藏中选择」。'
    : '想换一只：用下方「底子」下拉的「收藏（优先）」分组，或点「从收藏中选择」。';
  // 续跑文案里的短句：目标页 / 质检页指向方案页，方案页及以后才指向下方
  const swapShort = YP.step <= 1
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
  // 子类只保留有明确来源的化 / 契 / 变 / 诀 / 鸣，不再显示没有实际筛选价值的「其他」
  const subs = [['all', '全部'], ['hua', '化'], ['qi', '契'], ['bian', '变'], ['jue', '诀'], ['ming', '鸣']];
  // 当前子类；旧会话停留在 other 时自动回全部，避免空列表
  const sub = p.sub && p.sub !== '' && subs.some(([v]) => v === p.sub) ? p.sub : 'all';
  // 搜索词
  const q = p.q.trim();
  // 候选：全部 = 所有特殊词条；点了子类才缩小范围
  let list = sub === 'all' ? pool.special.slice() : pool.special.filter(k => ypTargetKind(k) === sub);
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
    // 该子类数量
    const cnt = v === 'all' ? pool.special.length : pool.special.filter(k => ypTargetKind(k) === v).length;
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

// 选择器「已选置顶」开关：默认开启；关闭后点选不会改变列表顺序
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
  // 顶部只保留数量与普通 / 秘技上限，不再拼接已选词条名称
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

// 种族下拉搜索：匹配 id / 名称 / 五行，当前选中项始终保留，避免搜索后显示为空
function ypRaceSearchRows(list, q, selectedId) {
  // 归一化搜索词，去空格并忽略大小写
  const want = String(q || '').trim().toLowerCase();
  // 没有搜索词时返回原列表
  if (!want) return list;
  // 当前选中项若被过滤掉，需要额外保留
  const selected = list.find(s => s.id === selectedId);
  // 过滤候选
  const rows = list.filter(s => {
    // 当前选中项始终保留
    if (s.id === selectedId) return true;
    // 拼接可搜索文本：id、中文名、五行名
    const wx = Number.isFinite(s.wx) && typeof ypWxName === 'function' ? ypWxName(s.wx) : '';
    // 任一文本命中即可
    return `${s.id} ${s.n} ${wx}`.toLowerCase().includes(want);
  });
  // 若选中项不在列表中且确实存在，放到最前面，避免 select 显示“空白”
  if (selected && !rows.some(s => s.id === selectedId)) rows.unshift(selected);
  // 返回过滤结果
  return rows;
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
