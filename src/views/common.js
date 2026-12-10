/* common.js：由业务状态生成 HTML 的视图函数；事件绑定与计算留在业务分片。 */


/* ---- ypAptSpans（原 10-utils.js） ---- */

// 资质分段渲染：每维一个不可断行的小块，块间用竖线分隔，外层可整块换行
function ypAptSpans(parts) {
  // 逐段包 span
  return (parts || []).map(p => __YP_HTML__('common/ypAptSpans-1')).join(__YP_HTML__('common/ypAptSpans-2'));
}


/* ---- ypPlanRow（原 90-render.js） ---- */

// 方案行
function ypPlanRow(id, name, badge, desc) {
  // 是否勾选
  const on = YP.plans.has(id);
  // 返回
  return __YP_HTML__('common/ypPlanRow-1');
}


/* ---- ypHist（原 90-render.js） ---- */

// 最近产出表
function ypHist() {
  // 没记录
  if (!YP.history.length) return '';
  // 倒序
  const list = YP.history.slice().reverse();
  // 行
  const rows = list.map(h => {
    // 摘要
    const sum = h.sk.slice(0, 4).map(x => ypEsc(ypKn(x.k)) + (x.hi ? '↑' : '')).join('、') + (h.sk.length > 4 ? ' …' : '');
    // 返回
    return __YP_HTML__('common/rows-1');
  }).join('');
  // 返回
  return __YP_HTML__('common/ypHist-1');
}


/* ---- ypCard（原 90-render.js） ---- */

// 结果卡片
function ypCard(res) {
  // 没结果
  if (!res) return '';
  // 词条
  let tags = '';
  // 遍历全部词条
  for (const x of res.child.sk) {
    // 是否目标
    const tgt = res.targets.indexOf(x.k) >= 0;
    // 拼
    tags += ypTag(x.k, [tgt ? 'tgt' : '', x.hi ? 'hi' : ''].filter(Boolean).join(' '));
  }
  // 缺失
  const miss = res.missing.length ? __YP_HTML__('common/miss-1') : '';
  // 品阶
  const kind = ypKind(res.child.kind);
  // 预览
  const host = ypHosts().find(x => x.id === YP.hostId) || ypHosts()[0];
  // 预览值
  const pv = ypPreview(yaoFind(res.child.id) || res.child, host);
  // 预览行
  const pvLine = pv.length && host ? __YP_HTML__('common/pvLine-1') : '';
  // 返回
  return __YP_HTML__('common/ypCard-1');
}


/* ---- ypTag（原 90-render.js） ---- */

// 词条名 + 高级标记
function ypTag(k, cls) {  // 高级标记
  const hi = cls && cls.indexOf('hi') >= 0;
  // 返回
  return __YP_HTML__('common/ypTag-1');
}


/* ---- ypSelfList（原 75-exec.js） ---- */

// 自检清单
function ypSelfList() {
  // 当前问题
  const list = YP.selfIssues || [];
  // 收起
  if (!YP.selfOpen || !list.length) return '';
  // 逐条
  const rows = list.map(it => {
    // 动作
    let act = '';
    // 第 2 类：逐条移除
    if (it.level === 'block' && it.key && it.id.indexOf('dead:') === 0) act = __YP_HTML__('common/rows-2');
    // 第 3 类：按真实原因给动作，避免「取消种族过滤」治不了收藏 / 魂 / 画押
    if (it.level === 'block' && it.key && it.id.indexOf('cover:') === 0) {
      // 种族 / 五行过滤：一键取消
      if (it.why === 'race') act = __YP_HTML__('common/rows-3');
      // 收藏：不能自动改，提示手动取消
      else if (it.why === 'keep') act = __YP_HTML__('common/rows-4');
      // 画押
      else if (it.why === 'lock') act = __YP_HTML__('common/rows-5');
      // 誓约
      else if (it.why === 'bind') act = __YP_HTML__('common/rows-6');
      // 魂
      else if (it.why === 'soul') act = __YP_HTML__('common/rows-7');
      // 真的没有
      else if (it.why === 'none') act = __YP_HTML__('common/rows-8');
      // 品阶 / 资质 / 成长
      else act = __YP_HTML__('common/rows-9');
    }
    // 第 1 类：只降这一行
    if (it.level === 'fix') act = __YP_HTML__('common/rows-10');
    // 第 4 类：放宽门槛
    if (it.id === 'nomate') act = __YP_HTML__('common/rows-11');
    // 行
    return __YP_HTML__('common/rows-12');
  }).join('');
  // 有阻断、且存在可自动修的部分：给一个「只降档」的批量按钮
  const anyFix = list.some(x => x.level === 'fix');
  const anyBlock = list.some(x => x.level === 'block');
  const bulk = anyFix && anyBlock ? __YP_HTML__('common/bulk-1') : '';
  // 输出
  return __YP_HTML__('common/ypSelfList-1');
}


/* ---- ypSelfLine（原 75-exec.js） ---- */

// 自检清单的一行提示：四个页面共用
function ypSelfLine() {
  // 记录
  const dg = YP.selfCheck.downgrades;
  // 没有记录
  if (!dg.length) return '';
  // 本轮 / 上次
  const when = YP.selfCheck.live ? '本轮' : '上次';
  // 摘要
  const brief = dg.slice(0, 3).map(x => `${ypKn(x.k)} ${x.from}→${x.to}`).join('、') + (dg.length > 3 ? ` 等 ${dg.length} 条` : '');
  // 本轮：黄色横幅 + 撤销全部（上次只给查看 / 清除）
  if (YP.selfCheck.live) {
    // 横幅
    return __YP_HTML__('common/ypSelfLine-1');
  }
  // 输出
  return __YP_HTML__('common/ypSelfLine-2');
}


/* ---- ypMiBox（原 76-mifarm.js） ---- */

// 自动凑秘技的数据构建：常驻条和独立弹窗共用，避免两处缺口口径不一致
function ypMiData() {
  // 状态
  const M = YP.mi;
  // 当前缺口
  const p = ypMiPlan();
  // 每条已选秘技 / 鸣都保留独立入口，已写入或已备齐也不隐藏；空目标时只显示总入口和引导
  const rows = [];
  // 遍历全部目标，而不是只遍历当前缺口
  for (const k of p.T) {
    // 底子是否已经写入这条目标
    const written = !!(p.base && ypHit(p.base, k, YP.onlyHi));
    // 当前这条是否正在执行
    const current = !!(M.on && M.currentKey === k);
    // 状态与获取路线
    let state = '';
    let how = '';
    // 是否还有可自动刷的缺口
    let canFarm = false;
    if (ypIsMing(k)) {
      // 鸣魂库存与整体 90% 方案要求
      const have = ypMiSoulCount(k);
      const need = ypMiSoulNeed(k);
      const short = ypMiSoulShort(k);
      // 来源
      const info = ypMiMingInfo(k);
      // 路线默认手动
      how = '只能手动（誓约等）；点右侧查看具体说明';
      // 神兽
      if (info && info.src === 'myth' && typeof MYTH !== 'undefined' && MYTH && MYTH[info.key]) how = `秘境 ${ypMythFloorOf(info.key)} 层起（8%/次，12 次保底）`;
      // 终焉
      else if (info && info.src === 'ultra') how = '终焉对应首领（25%/次，4 次保底）';
      // 饕餮
      else if (info && info.src === 'core') how = '幽冥森罗殿饕餮（50%/次，5 次保底）';
      // 王庭
      else if (info && info.src === 'court') how = '王庭对应首领单人挑战（20%/次，5 次保底）';
      // 已写入时不再要求备魂；否则显示实际魂数与缺口
      state = written ? '已写入底子' : `可用魂 ${have}/${need}${short ? ` · 还差 ${short} 只` : ' · 已达准备量'}`;
      // 是否可自动刷取以总计划的真实来源分桶为准；来源表缺失时仍显示手动状态
      canFarm = !written && p.myth.concat(p.ultra, p.core, p.court).some(it => it.k === k);
    } else {
      // 每条目标单独计算残页缺口，诀会拆成诀页和术页
      const ownShort = ypPageShort([k]);
      // 缺口明细
      const pageTx = ownShort.map(x => `${x.tier ? '高级' : '普通'}·${ypPageName(x.pk)}缺 ${x.lack}`).join('、');
      // 已写入优先显示完成；没有底子时不能判断写入状态
      state = written ? '已写入底子' : (ownShort.length ? `残页不足：${pageTx}` : '残页已备，可直接写入');
      how = '幽冥逢十层区域首领掉对应秘技页；普通 / 高级页不能互相替代';
      // 未写入且确实缺页时可自动刷
      canFarm = !written && ownShort.length > 0;
    }
    // 没有底子时给出明确状态，避免把全部目标误报为已齐
    if (!p.base) state = '未选底子 · ' + state;
    // 按钮文案：可刷取时显示只凑这条；已写入 / 已备齐 / 手动条目仍保留入口，点击查看具体原因
    const actTx = current ? '正在凑这条' : (canFarm ? '只凑这条' : '查看状态');
    // 当前行使用独立命名空间，避免影响其他列表
    rows.push(__YP_HTML__('common/ypMiRow-1'));
  }
  // 页缺口细目（诀会拆成诀页 + 术页）
  const pageLine = p.pageShort.length
    ? __YP_HTML__('common/pageLine-1')
    : '';
  // 缺口是否已经全齐（底子已有目标秘技）
  const done = !!(p.T.length && !p.lack.length);
  // 秘境钥匙：只有缺神兽鸣时才需要，单独提示，避免玩家以为所有路线都被卡
  const keys = (typeof S !== 'undefined' && S && S.rift) ? (S.rift.keys || 0) : 0;
  // 自动买钥匙说明：买过显示实际消耗，没买过说明单次上限
  const keyBuyTx = M.buyKeys
    ? `本次已自动买 ${M.buyKeys} 把（${M.buySouls} 余烬之魂，上限 ${M.buyCap} 把 / ${M.buySoulCap} 魂）`
    : `缺钥匙会按官方价自动购买（单次上限 ${M.buyCap} 把 / ${M.buySoulCap} 余烬之魂）`;
  // 钥匙行：没有神兽鸣缺口就不占地方
  const keyLine = p.myth.length
    ? __YP_HTML__('common/keyLine-1')
    : '';
  // 上次是否因连续无进展 / 资源不足而中断：保留“重新尝试”入口，但不再宣称总次数有硬上限
  const capHit = !!(M.report && !M.report.met && /连续|上限|不足|失败/.test(M.report.reason || ''));
  // 上次失败报告：已齐时不再显示旧的未凑齐，避免误导
  const rep = (M.report && !done) ? __YP_HTML__('common/rep-1') : '';
  // 总按钮始终保留；没有可刷缺口时点击会解释已备齐或只能手动，不用禁用状态吞掉反馈
  const btnTx = M.on ? '自动凑秘技中' : (capHit || (M.report && !M.report.met) ? '重新尝试一键凑' : '一键凑秘技');
  // 已齐状态使用绿色文字标签，避免“灰色禁用按钮”被误解为下一步仍不可执行
  const doneTag = done && !M.on ? __YP_HTML__('common/miDoneTag-1') : '';
  // 帮助说明默认折叠，只有玩家点击后才展开
  const helpOpen = !!M.helpOpen;
  // 返回模板需要的全部数据；rows 已经是逐条目 HTML
  return { M, p, rows, pageLine, done, keys, keyBuyTx, keyLine, capHit, rep, btnTx, doneTag, helpOpen };
}
// 常驻资源条：配置和主操作一直显示，详细缺口收进弹窗
function ypMiBox() {
  // 解构模板所需字段，保持与完整弹窗相同的数据口径
  const { M, p, rows, pageLine, done, keys, keyBuyTx, keyLine, capHit, rep, btnTx, doneTag, helpOpen } = ypMiData();
  // 渲染常驻摘要条
  return __YP_HTML__('common/ypMiCompact-1');
}
// 独立资源弹窗：只有点击「自动凑秘技」或查看详情时才挂载
function ypMiModalHtml() {
  // 关闭时不产生遮罩
  if (!YP.mi.modalOpen) return '';
  // 解构弹窗所需全部字段
  const { M, p, rows, pageLine, done, keys, keyBuyTx, keyLine, capHit, rep, btnTx, doneTag, helpOpen } = ypMiData();
  // 渲染独立弹窗
  return __YP_HTML__('common/ypMiModal-1');
}
