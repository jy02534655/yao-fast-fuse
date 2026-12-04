/* tuo.js：由业务状态生成 HTML 的视图函数；事件绑定与计算留在业务分片。 */


/* ---- ypTuoPage（原 97-tuo.js） ---- */

// 拓印页：顶部选目标灵器，中间卡片网格选料，底部固定详情与确认
function ypTuoPage() {
  // 操作提示（拓印成功 / 失败都靠它反馈）
  const noteHtml = YP.tuoNote ? __YP_HTML__('tuo/noteHtml-1') : '';
  // 全部目标灵器（身上 + 背包里带妖灵的装备）
  const hostsAll = ypTuoHosts();
  // 没有灵器
  if (!hostsAll.length) return __YP_HTML__('tuo/ypTuoPage-1');
  // 全部料（先算出来，目标过滤要用）
  const all = ypTuoMats();
  // 至少还有一件灵器没拓印过、秘技也没满
  const hosts = hostsAll.filter(h => !ypTuoHostDone(h));
  // 全都被排除：说明原因，不再显示空下拉（保留刚才的拓印提示）
  if (!hosts.length) return __YP_HTML__('tuo/ypTuoPage-2');
  // 勾了「只显示有材料」时，再按「至少有 1 件能刻的料」过滤
  const hostsShow = YP.tuoOnlyMat ? hosts.filter(h => ypTuoHostHasMat(h, all)) : hosts;
  // 过滤后一件不剩：保留勾选框，方便直接取消过滤
  if (!hostsShow.length) return __YP_HTML__('tuo/ypTuoPage-3');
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
    return __YP_HTML__('tuo/hostOpt-1');
  }).join('');
  // 分段按钮（档位 / 状态 / 排序共用；第三项可选 title）
  const seg = (arr, cur, act) => arr.map(([v, n, t]) => __YP_HTML__('tuo/seg-1')).join('');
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
    return __YP_HTML__('tuo/cards-1');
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
    return __YP_HTML__('tuo/detail-1');
  })() : __YP_HTML__('tuo/detail-2');
  // 组合完整页面（紧凑版：目标 + 过滤同一行，说明压成一行小字）
  return __YP_HTML__('tuo/ypTuoPage-4');
}
