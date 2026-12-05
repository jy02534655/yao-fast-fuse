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

// 自动凑秘技卡：缺口 / 获取路线 / 进度 / 开始与停止
function ypMiBox() {
  // 状态
  const M = YP.mi;
  // 当前缺口
  const p = ypMiPlan();
  // 没有缺口、没在跑、也没报告：不占地方
  if (!M.on && !M.report && (!p.T.length || !p.lack.length)) return '';
  // 逐条缺口说明
  const rows = [];
  // 逐条缺
  for (const k of p.lack) {
    // 鸣：看壶里有没有带这条鸣的魂
    if (ypIsMing(k)) {
      // 来源
      const info = ypMiMingInfo(k);
      // 是否已有魂
      const done = ypMiHasSoul(k);
      // 路线
      let how = '只能手动（王庭 / 誓约等）';
      // 神兽
      if (info && info.src === 'myth' && typeof MYTH !== 'undefined' && MYTH && MYTH[info.key]) how = `秘境 ${ypMythFloorOf(info.key)} 层起（8%/次，12 次保底）`;
      // 终焉
      else if (info && info.src === 'ultra') how = '终焉对应首领（25%/次，4 次保底）';
      // 饕餮
      else if (info && info.src === 'core') how = '幽冥森罗殿饕餮（50%/次，5 次保底）';
      // 加一行
      rows.push(__YP_HTML__('common/ypMiBox-1'));
    } else {
      // 页类：看残页库存
      const has = ypKeyHasPage(k);
      // 加一行
      rows.push(__YP_HTML__('common/ypMiBox-2'));
    }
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
  // 上次是否撞到尝试上限：撞到后按钮改成「重新尝试」，并说明次数会重置
  const capHit = !!(M.report && !M.report.met && M.cap && M.report.runs >= M.cap);
  // 上次失败报告：已齐时不再显示旧的未凑齐，避免误导
  const rep = (M.report && !done) ? __YP_HTML__('common/rep-1') : '';
  // 按钮文案：运行中 / 撞上限重试 / 再试一次 / 一键凑；已齐时不渲染禁用按钮
  const btnTx = M.on ? '自动凑秘技中' : (!p.base ? '先选底子' : (p.farmN ? (capHit ? '重新尝试' : (M.report && !M.report.met ? '再试一次' : '一键凑秘技')) : '查看原因'));
  // 已齐状态使用绿色文字标签，避免“灰色禁用按钮”被误解为下一步仍不可执行
  const doneTag = done && !M.on ? __YP_HTML__('common/miDoneTag-1') : '';
  // 返回
  return __YP_HTML__('common/ypMiBox-3');
}
