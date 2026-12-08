/* caff.js：深渊蚀刻页的腐化洗练视图。 */

// 当前装备没有可洗练词条时的占位内容
function ypCaffEmptyHtml() {
  // 单独走模板，避免业务分片内嵌 HTML
  return __YP_HTML__('caff/empty-1');
}

// 浮动面板外壳；只放内容容器，具体词条由 ypCaffFloatDraw 填充
function ypCaffFloatHtml() {
  // 使用模板避免业务分片内嵌 HTML
  return __YP_HTML__('caff/float-1');
}

// 生成锁定区与洗练目标列表；词条池缺失时不渲染
function ypCaffPanelHtml(note) {
  // 没有游戏词条表时无法列出目标
  const defs = typeof ABYSS_CAFF !== 'undefined' && ABYSS_CAFF ? ABYSS_CAFF : null;
  // 词条池为空时不显示
  if (!defs) return '';
  // 已选洗练目标
  const picks = typeof YP_CAFF_PICK !== 'undefined' ? YP_CAFF_PICK : [];
  // 洗练是否运行中
  const running = !!(typeof YP_CAFF_WASH !== 'undefined' && YP_CAFF_WASH && YP_CAFF_WASH.on);
  // 当前蚀刻装备；用于列出可以直接锁定的现有词条
  const it = ypCaffSmithItem(null);
  // 当前装备词条去重并过滤非法 id，避免其他模组写入异常值时渲染出错
  const current = it && it.abyss && Array.isArray(it.abyss.caff) ? ypCaffValidList(it.abyss.caff, 99) : [];
  // 当前已锁定的词条
  const locks = it ? ypCaffLocks(it) : [];
  // 逐条生成锁定按钮；on 表示已经锁定，再次点击解锁
  const lockRows = current.map(k => {
    // 当前词条是否已锁
    const on = locks.includes(k);
    // 词条显示名
    const name = ypCaffName(k);
    // 输出按钮
    return __YP_HTML__('caff/lock-1');
  }).join('');
  // 没有装备与没有词条分别给出提示
  const lockHint = !it ? __YP_HTML__('caff/lock-empty-1') : (!current.length ? __YP_HTML__('caff/lock-empty-2') : '');
  // 目标已满时其余按钮禁用
  // 目标上限与锁定上限共用同一个常量，避免两处写死后不一致
  const full = picks.length >= YP_CAFF_LOCK_MAX;
  // 按中文名排序，便于查找
  const keys = Object.keys(defs).sort((a, b) => ypCaffName(a).localeCompare(ypCaffName(b), 'zh'));
  // 逐条生成选择行
  const rows = keys.map(k => {
    // 当前词条是否已被选为目标
    const sel = picks.includes(k);
    // 词条名称
    const name = ypCaffName(k);
    // 输出该行
    return __YP_HTML__('caff/row-1');
  }).join('');
  // 运行中优先显示进度，否则显示操作提示
  const status = running
    ? `洗练中…第 ${YP_CAFF_WASH.n} 次`
    : ((typeof YP_CAFF_WASH !== 'undefined' && YP_CAFF_WASH && YP_CAFF_WASH.msg) || '选好目标后自动反复腐化直到命中');
  // 输出完整区块
  return __YP_HTML__('caff/panel-1');
}