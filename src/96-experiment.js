/* ---------- 概率对照实验（仅供测试存档，结束时全部还原） ---------- */
// 实验快照：壶数组浅拷贝 + 资源 + RNG + 图鉴 / 日志
function ypExpSnap() {
  // 返回快照（壶里元素会被批命原地改，必须深拷贝，不能只拷贝数组）
  return {
    // 游戏随机数状态
    rng: A.yao.rng,
    // 壶：深拷贝，保证批命改过 sk 的个体也能还原
    pot: ypClone(A.yao.pot || []),
    // 残页表
    pages: ypClone(A.yao.pages || {}),
    // 魂玉
    jade: A.yao.jade,
    // 金币
    gold: S.gold,
    // 图鉴
    seen: ypClone(A.yao.seen || {}),
    // 熔炼日志
    log: ypClone(A.yao.log || {}),
  };
}
// 还原快照：壶、资源、RNG、图鉴、日志全部回到实验前
// 返回 true 表示还原并校验通过；false 表示异常或校验不过，调用方必须停止实验
function ypExpRestore(s) {
  // 异常保护：还原失败不能静默，否则中间态可能被下一次存档写进正式档
  try {
    // 壶
    A.yao.pot = ypClone(s.pot);
    // 残页
    A.yao.pages = ypClone(s.pages);
    // 资源
    A.yao.jade = s.jade; S.gold = s.gold;
    // 随机数状态：不推进正式存档的随机序列
    A.yao.rng = s.rng;
    // 图鉴与日志
    A.yao.seen = ypClone(s.seen);
    A.yao.log = ypClone(s.log);
  } catch (e) {
    // 标记还原失败
    YP.expRestoreFail = true;
    // 返回失败
    return false;
  }
  // 校验：壶大小与资源必须回到快照值
  const ok = Array.isArray(A.yao.pot) && A.yao.pot.length === s.pot.length && A.yao.jade === s.jade && S.gold === s.gold;
  // 校验不过也算失败
  if (!ok) YP.expRestoreFail = true;
  // 返回
  return ok;
}
// 实验面板
function ypExpHtml() {
  // 执行中
  const busy = YP.expBusy;
  // 返回
  return `<div class="box" style="margin:6px 0;border-color:#a06a20">
    <div class="d"><b>概率对照实验（仅测试存档）</b>：在内存快照上跑真实 <code>yaoFuse</code> / <code>yaoBook</code>，结束还原壶、资源与 RNG。中途关闭面板会中止并还原。</div>
    <div class="row"><button class="btn" data-yp="expfuse"${busy ? ' disabled' : ''}>炼妖 500 次对照</button><button class="btn" data-yp="expbook"${busy ? ' disabled' : ''}>批命 40 轮对照</button><button class="btn" data-yp="expclose"${busy ? ' disabled' : ''}>收起</button></div>
    ${YP.expOut ? `<div class="d" style="margin-top:6px">${YP.expOut}</div>` : ''}
  </div>`;
}
// 炼妖对照：500 次真实 yaoFuse 的命中率 vs 模型解析值 / MC 值
function ypExpFuse() {
  // 执行中
  if (YP.expBusy) return;
  // 上次还原失败的保护态：禁止再开实验
  if (YP.expRestoreFail) { YP.expOpen = true; YP.expOut = '上次快照还原失败：请先重开游戏，再运行对照实验'; ypRender(); return; }
  // 底子（优先当前方案底子，其次上膛的底子）
  const base = yaoFind(YP.baseId || YP.arm);
  // 材料：取当前推荐第一名
  const mate = base ? ypMats(base)[0] : null;
  // 检查
  if (!base || !mate) { YP.expOpen = true; YP.expOut = '需要先在第 1 步选定底子，且壶里至少有一件可用材料'; ypRender(); return; }
  // 目标与种族要求（与模型同口径）
  const T0 = ypT(), spReq = ypSpReq();
  // 模型：当前精度
  const pm = ypFuseP(base, mate, YP.onlyHi, spReq);
  // 算法名
  const method = ypProbMethod(base, mate);
  // 临时提高精度再算一次
  const runs0 = ypMCRuns; ypMCRuns = 4000;
  // 高精度
  const pm4 = ypFuseP(base, mate, YP.onlyHi, spReq);
  // 还原精度
  ypMCRuns = runs0;
  // 快照
  const snap = ypExpSnap();
  // 总次数
  const N = 500;
  // 已完成 / 命中
  let done = 0, hit = 0;
  // 忙
  YP.expBusy = true;
  // 一批
  const step = () => {
    // 面板关了：中止并还原
    if (!YP.open) {
      // 还原
      const ok = ypExpRestore(snap);
      // 忙结束
      YP.expBusy = false;
      // 提示：还原失败要给出停止与保护说明
      YP.expOut = ok ? '实验已中止（面板关闭），快照已还原' : '快照还原失败：实验已停止，本模组已暂停自动存档。请立即重开游戏，且不要手动保存。';
      // 结束
      return;
    }
    // 本批 25 次
    for (let i = 0; i < 25 && done < N; i++, done++) {
      // 抑制 yaoFuse 内部的逐次存档
      yaoNoSave++;
      // 单次炼妖（异常也必须恢复抑制计数，避免存档被永久关闭）
      try {
        // 真实炼妖
        const r = yaoFuse(base.id, mate.id);
        // 命中：种族 + 目标词条（含逐条高级要求），与模型同口径
        if (r && r.child && (!spReq || r.child.sp === spReq) && T0.every(k => ypHit(r.child, k, YP.onlyHi))) hit++;
      } finally {
        // 恢复存档抑制计数
        yaoNoSave--;
      }
      // 还原壶与资源（RNG 继续推进，保证每次都独立随机）
      try {
        // 壶：回到快照（元素是深拷贝，炼妖不会改元素本身）
        A.yao.pot = snap.pot.slice();
        // 资源
        A.yao.jade = snap.jade; S.gold = snap.gold;
      } catch (e) {
        // 还原异常：进入保护态、复位忙标记并停止
        YP.expRestoreFail = true; YP.expBusy = false;
        // 提示
        YP.expOut = '快照还原失败：实验已停止，本模组已暂停自动存档。请立即重开游戏，且不要手动保存。';
        // 重画
        ypRender();
        // 结束
        return;
      }
    }
    // 进度
    YP.expOut = `炼妖对照进行中 ${done} / ${N}，命中 ${hit}`;
    // 重画
    ypRender();
    // 没跑完就继续
    if (done < N) { setTimeout(step, 0); return; }
    // 结束：还原全部
    const okEnd = ypExpRestore(snap);
    // 还原失败：停止并给出保护提示，不再展示对照结论
    if (!okEnd) {
      // 忙结束
      YP.expBusy = false;
      // 提示
      YP.expOut = '快照还原失败：实验已停止，本模组已暂停自动存档。请立即重开游戏，且不要手动保存。';
      // 重画
      ypRender();
      // 结束
      return;
    }
    // 真实概率
    const p = hit / N;
    // 95% 半宽
    const ci = 1.96 * Math.sqrt(p * (1 - p) / N);
    // 偏差
    const d1 = pm - p, d4 = pm4 - p;
    // 判定
    const v1 = Math.abs(d1) <= ci ? '通过' : '超区间';
    // 高精度判定
    const v4 = Math.abs(d4) <= ci ? '通过' : '超区间';
    // 输出
    YP.expOut = `<div>真实 ${N} 次：<b>${(p * 100).toFixed(2)}%</b>（95% CI ±${(ci * 100).toFixed(2)}%）</div>
      <div>模型（${method}，${runs0} 次抽样）：${(pm * 100).toFixed(2)}% · 偏差 ${(d1 * 100).toFixed(2)}% · <b>${v1}</b></div>
      <div>模型（${method}，4000 次抽样）：${(pm4 * 100).toFixed(2)}% · 偏差 ${(d4 * 100).toFixed(2)}% · <b>${v4}</b></div>
      <div>注：真实判定与模型同口径（种族 + 目标词条），不含品阶 / 资质 / 五行门槛。</div>`;
    // 忙结束
    YP.expBusy = false;
    // 重画
    ypRender();
  };
  // 启动
  setTimeout(step, 0);
}
// 批命对照：40 轮真实 yaoBook 写满目标的消耗分布 vs 模型 p50 / p90
function ypExpBook() {
  // 执行中
  if (YP.expBusy) return;
  // 上次还原失败的保护态：禁止再开实验
  if (YP.expRestoreFail) { YP.expOpen = true; YP.expOut = '上次快照还原失败：请先重开游戏，再运行对照实验'; ypRender(); return; }
  // 底子（优先当前方案底子，其次上膛的底子）
  const base = yaoFind(YP.baseId || YP.arm);
  // 目标
  const T0 = ypT();
  // 检查
  if (!base || !T0.length) { YP.expOpen = true; YP.expOut = '需要先选定底子并勾选至少 1 条目标'; ypRender(); return; }
  // 模型
  const rat = ypBookRatchet(base);
  // 模型不可用
  if (!rat || !rat.ok) { YP.expOpen = true; YP.expOut = '模型不可用：' + ((rat && rat.why) || '缺少残页'); ypRender(); return; }
  // 底子原始词条
  const sk0 = base.sk.map(x => ({ ...x }));
  // 残页原始状态
  const pages0 = ypClone(A.yao.pages || {});
  // 档位映射
  const hiMap = new Map();
  // 逐条
  for (const k of T0) hiMap.set(k, ypHiReq(k) ? 1 : 0);
  // 轮数
  const R = 40;
  // 结果
  const out = [];
  // 已完成轮数
  let cur = 0;
  // 整体快照：批命会原地改壶内个体，必须深拷贝
  const snap = ypExpSnap();
  // 抑制实验期间的逐次存档：yaoBook 内部会 save()，不抑制会把中间态写进正式档
  yaoNoSave++;
  // 是否已收尾
  let finished = false;
  // 收尾时还原是否成功（失败时不再展示实验结论）
  let restoredOk = true;
  // 一次性收尾：还原快照、恢复存档抑制、按需落盘
  const finish = msg => {
    // 只收尾一次
    if (finished) return;
    // 标记
    finished = true;
    // 还原
    const ok = ypExpRestore(snap);
    // 记录还原结果
    restoredOk = ok;
    // 恢复存档抑制
    yaoNoSave--;
    // 还原成功才落盘（写回实验前状态）；失败进入保护态，不写
    if (ok) ypSaveGame();
    // 忙结束
    YP.expBusy = false;
    // 提示
    YP.expOut = ok ? msg : '快照还原失败：实验已停止，本模组已暂停自动存档。请立即重开游戏，且不要手动保存。';
    // 重画
    ypRender();
  };
  // 忙
  YP.expBusy = true;
  // 一轮
  const step = () => {
    // 面板关了：还原并中止
    if (!YP.open) { finish('实验已中止（面板关闭），快照已还原'); return; }
    // 跑一轮：用与执行层相同的选页顺序
    const job = { id: base.id, budget: 20000, used: 0, added: 0, before: base.sk.length, T: T0, hi: hiMap, tok: 0, stop: '', asked: true };
    // 安全阀
    let guard = 0;
    // 写满或失败就读停
    try {
      // 一直写到目标满或写不动
      while (guard++ < 20000 && ypBookStep(job)) { /* 继续写 */ }
    } catch (e) {
      // 异常：统一收尾（还原快照、恢复 yaoNoSave、复位 expBusy），不再继续跑
      finish('批命对照异常中止：' + (e && e.message ? e.message : e));
      // 结束
      return;
    }
    // 记录本轮消耗
    out.push(job.used);
    // 还原这一轮
    base.sk = sk0.map(x => ({ ...x }));
    // 残页
    A.yao.pages = ypClone(pages0);
    // 轮数 +1
    cur++;
    // 进度
    YP.expOut = `批命对照进行中 ${cur} / ${R} 轮，本批已用 ${out.reduce((a, b) => a + b, 0)} 张`;
    // 重画
    ypRender();
    // 没跑完
    if (cur < R) { setTimeout(step, 0); return; }
    // 结束：走统一收尾（还原 RNG / 日志 / 壶，并写回实验前状态）
    finish(`实验完成：${R} 轮`);
    // 还原失败：保留失败提示，不再展示对照结论
    if (!restoredOk) return;
    // 排序
    const sorted = out.slice().sort((a, b) => a - b);
    // 均值
    const mean = out.reduce((a, b) => a + b, 0) / out.length;
    // 中位
    const p50 = sorted[Math.floor(sorted.length * .5)];
    // 90%
    const p90 = sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * .9))];
    // 输出
    YP.expOut = `<div>真实 ${R} 轮：均值 <b>${mean.toFixed(1)}</b> 张 · 中位 <b>${p50}</b> · 90% <b>${p90}</b></div>
      <div>模型（1200 轮）：均值 ${rat.pages} 张 · 中位 ${rat.p50} · 90% ${rat.p90}</div>
      <div>偏差：中位 ${p50 - rat.p50 >= 0 ? '+' : ''}${p50 - rat.p50} 张 · 90% ${p90 - rat.p90 >= 0 ? '+' : ''}${p90 - rat.p90} 张（真实样本仅 ${R} 轮，p90 仅供参考）</div>`;
    // 忙结束
    YP.expBusy = false;
    // 重画
    ypRender();
  };
  // 启动
  setTimeout(step, 0);
}
// 底部操作行：按步骤给不同按钮
function ypFoot(d0) {
  // 是否运行
  const run = YP.running;
  // 阻断类问题数（只在过程页且非运行态算，其它页面不白扫全壶）
  const scN = !run && YP.step === 3 ? ypSelfQuick().filter(x => x.level === 'block').length : 0;
  // 当前步骤
  const step = YP.step;
  // 结果
  const res = YP.result;
  // 1 目标
  if (step === 1) return `<footer>
    <span class="note ${YP.noteKind}">${ypEsc(YP.note || '勾词条或粘贴装备文本导入，再点下一步')}</span>
    <div class="fbtns">
      <button class="btn" data-yp="cleartgt">清空目标</button>
      <button class="btn" data-yp="diag">保存日志</button>
      <button class="btn pri" data-yp="go" data-v="2">下一步：方案</button>
    </div>
  </footer>`;
  // 2 方案
  if (step === 2) {
    // 毕业流程已在跑 / 暂停：不重复启动，只回过程页
    if (YP.grad.on || YP.grad.paused) return `<footer>
    <span class="note">毕业流程${YP.grad.paused ? '已暂停' : '正在运行'}，回过程页查看进度</span>
    <div class="fbtns">
      <button class="btn" data-yp="go" data-v="1">上一步</button>
      <button class="btn pri" data-yp="go" data-v="3">回执行页</button>
    </div>
  </footer>`;
    // 统一体检：与页面上方清单、开始逻辑共用
    const R = ypGradReady();
    // 硬卡点
    const hard = R.hard ? R.items.filter(x => x.hard) : [];
    // 没有底子也不算可执行
    const ready = !!R.base && !hard.length;
    // 不可点的原因
    const why = !R.base ? '壶里没有可当主灵的妖灵' : hard.map(x => x.title).join('；');
    // 资源类卡点：残页 / 魂玉，只给真实获取途径，不再自动开刷
    const pageMiss = hard.filter(x => /^page/.test(x.id));
    // 缺鸣 / 缺魂：只能去对应玩法，单独提示
    const soulMiss = hard.filter(x => /^ming:/.test(x.id));
    // 需要先改目标 / 底子的卡点
    const setupMiss = hard.filter(x => /^(base|miover|ling0|qi0)$/.test(x.id));
    // 缺的资源名
    const missTx = pageMiss.map(x => x.title).join('；');
    // 底子上的秘技缺口（与顶栏同一口径）
    const footBase = R.base || ypBase();
    // 目标里的秘技
    const footMi = ypT().filter(k => ypIsMi(k));
    // 还缺的秘技
    const footMiMiss = footBase ? footMi.filter(k => !ypHit(footBase, k, YP.onlyHi)) : footMi;
    // 秘技缺口提示：缺哪几条 + 获取途径
    const miTx = footMiMiss.length ? `秘技还缺 ${footMiMiss.slice(0, 4).map(ypKn).join('、')}${footMiMiss.length > 4 ? '…' : ''}；可点「一键凑秘技」只补这些（秘技页＝幽冥逢十层首领；鸣＝秘境 / 终焉收魂）；` : '';
    // 下一步按钮：条件不齐时保持禁用，不再承诺一键刷资源
    const nextBtn = `<button class="btn pri" data-yp="gradnext"${ready ? '' : ' disabled'} title="${ypEsc(why || '开始一键毕业')}">下一步：执行</button>`;
    // 秘技缺口：直接给自动凑齐入口（只补秘技，不动普通资源）
    const miPlanNow = footMiMiss.length ? ypMiPlan() : null;
    // 只有确实有可自动补的缺口才出按钮
    const miBtn = (!ready && miPlanNow && miPlanNow.farmN) ? `<button class="btn pri" data-yp="mifarmstart"${YP.mi.on ? ' disabled' : ''}>${YP.mi.on ? '自动凑秘技中' : '一键凑秘技'}</button>` : '';
    // 资源不足时给一个真实的获取途径入口
    const viewBtn = (!ready && pageMiss.length) ? '<button class="btn" data-yp="gapgo" data-v="pages">看获取途径</button>' : '';
    // 收藏底子放不下全部目标：说清为什么不可点、能怎么办
    const fitNote = (R.base && R.base.keep && !ypBaseFits(R.base, ypT()))
      ? `当前收藏底子「${yaoName(R.base)}」放不下全部目标：减少秘技目标、换一只更干净的收藏底子，或接受少写 1 条。`
      : '';
    // 底部提示：不只报缺什么，还要说清楚去哪里拿
    const guideNote = ready
      ? '确认方案与安全阀，再点下一步执行'
      : (!R.base
        ? '先在下方「底子」下拉里选一只主灵，再点下一步'
        : (fitNote
          ? fitNote
          : (setupMiss.length
            ? `先按提示处理：${setupMiss.map(x => x.title).join('；')}；回「1 目标」调整后再来`
            : (pageMiss.length
            ? `还缺 ${missTx}；${miTx}获取途径：普通残页＝秘境 / 幽冥守护者每只必掉 2 张（15% 朱批）；秘技页＝幽冥逢十层首领；魂玉＝幽冥 / 秘境通关、分解灵器${soulMiss.length ? `；缺魂（${soulMiss.map(x => x.title).join('、')}）仍要按上方缺口按钮去对应玩法刷` : ''}`
            : (soulMiss.length
              ? `缺 ${soulMiss.map(x => x.title).join('、')}：可先点「一键凑秘技」自动去秘境 / 终焉收带鸣的魂；没有自动路线的会在上方列出`
              : '条件不足：按上方清单补齐后再点下一步')))));
    // 有错误提示时先保留错误，再接可操作指引
    const footNote = (!ready && YP.noteKind === 'bad' && YP.note) ? `${YP.note}；${guideNote}` : (ready ? (YP.note || guideNote) : guideNote);
    // 返回
    return `<footer>
    <span class="note ${YP.noteKind}">${ypEsc(footNote)}</span>
    <div class="fbtns">
      <button class="btn" data-yp="go" data-v="1">上一步</button>
      <button class="btn" data-yp="diag">保存日志</button>
      ${miBtn}
      ${viewBtn}
      ${nextBtn}
    </div>
  </footer>`;
  }
  // 3 过程
  if (step === 3) {
    // 一键毕业运行 / 暂停中：只给毕业相关按钮，避免和炼妖流程互相踩
    if (YP.grad.on || YP.grad.paused) return `<footer>
    ${YP.note ? `<span class="note ${YP.noteKind}" data-yp-progress>${ypEsc(YP.note)}</span>` : ''}
    <div class="fbtns">
      <button class="btn danger" data-yp="gradstop">停止毕业</button>
      ${YP.grad.paused ? '<button class="btn pri" data-yp="gradresume">继续毕业</button>' : ''}
      <button class="btn" data-yp="diag" title="只读快照：不改变运行状态">导出诊断</button>
    </div>
  </footer>`;
    // 批命直写进行中：进度条与按钮状态都看这个
    const bw = YP.bw > 0;
    // 写入进度百分比
    const bwPct = bw ? Math.min(100, YP.bwN / YP.bw * 100) : 0;
    // 暂停后还能接着炼
    const canCont = !run && YP.result && !YP.result.matched && YP.attempts && ypCanContinue();
    // 返回
    return `<footer>
    ${YP.expOpen ? ypExpHtml() : ''}
    ${YP.note ? `<span class="note ${YP.noteKind}" data-yp-progress>${ypEsc(YP.note)}</span>` : ''}
    <div class="fbtns">
      <button class="btn ${run ? 'danger' : 'pri'}" data-yp="${run ? 'pause' : 'start'}"${bw ? ' disabled' : ''}${!run && scN ? ` title="有 ${scN} 项问题，点击后展开清单"` : ''}>${!run && scN ? `<span style="color:#ffb0b0">⚠${scN}</span> ` : ''}${run ? '暂停' : (canCont ? '继续炼' : '开始')}</button>
      <button class="btn" data-yp="steponce" ${run || bw ? 'disabled' : ''}>单步 1 次</button>
      ${YP.bwAsk ? '<button class="btn pri" data-yp="bwmore" title="在当前进度上再加 50% 预算继续写入">继续加 50% 预算</button>' : ''}
      <button class="btn danger" data-yp="stop" ${(run || bw) ? '' : 'disabled'}>${bw ? '停止写入' : '停止'}</button>
      <button class="btn" data-yp="diag" title="只读快照：不改变运行状态、不打断写入">导出诊断</button>
      <button class="btn" data-yp="expprobe"${run || bw ? ' disabled' : ''} title="仅测试存档：跑真实炼妖 / 批命对照，结束还原资源与 RNG">概率对照实验</button>
      <button class="btn" data-yp="mini">收起为悬浮条</button>
      <span class="sp">上限
        <select data-yp="limit">${[50, 100, 200, 500].map(v => `<option value="${v}"${YP.limit === v ? ' selected' : ''}>${v}</option>`).join('')}</select>
      </span>
      <label class="sw"><input type="checkbox" data-yp="auto"${YP.autoKeep ? ' checked' : ''}>停止时自动收藏</label>
      ${bw ? `<span class="sp" style="flex:0 0 auto"><span class="prog" style="width:9em"><i data-yp-bookbar style="width:${bwPct.toFixed(1)}%"></i></span></span>` : ''}
    </div>
  </footer>`;
  }
  // 4 结果
  // 合成方案只算一次：按钮禁用态与原因共用
  const synp = ypSynthPlan();
  // 合成按钮是否不可用
  const synBad = !YP.plans.has('synth') || !synp.ok;
  // 不可用原因（悬浮提示）
  const synTip = !YP.plans.has('synth') ? '先勾选「合成」方案' : ('合成不可行：' + synp.reason);
  return `<footer>
    ${YP.note ? `<span class="note ${YP.noteKind}">${ypEsc(YP.note)}</span>` : ''}
    <div class="fbtns">
      <button class="btn" data-yp="reconfig" title="回到第 1 步重新选目标与底子，不沿用本轮设置">重新配置</button>
      <button class="btn pri" data-yp="redo" title="沿用当前目标、档位、底子、材料与方案，直接开下一轮">再来一轮</button>
      <button class="btn" data-yp="cont" ${ypCanContinue() ? '' : 'disabled'}>以此结果继续炼</button>
      <button class="btn" data-yp="keep" ${(!res || !yaoFind(res.child.id)) ? 'disabled title="还没有可收藏的产出"' : ''}>收藏产出</button>
      <button class="btn" data-yp="yaopen" title="去炼妖壶 → 壶中 → 筛选「收藏」找产物">打开炼妖壶</button>
      <button class="btn ${YP.confirm && YP.confirm.act === 'imbue' ? 'danger' : ''}" data-yp="imbue" data-yp-confirm="imbue" ${(!res || !ypHosts().length || (YP.confirm && YP.confirm.act === 'imbue' && ypArmLeft())) ? 'disabled' : ''}>${YP.confirm && YP.confirm.act === 'imbue' ? (ypArmLeft() ? `确认（${ypArmLeft()}s）` : '点击确认入器') : '入器'}</button>
      <button class="btn ${YP.confirm && YP.confirm.act === 'synth' ? 'danger' : ''}" data-yp="synth" data-yp-confirm="synth" ${(synBad || (YP.confirm && YP.confirm.act === 'synth' && ypArmLeft())) ? 'disabled' : ''}${synBad ? ` title="${ypEsc(synTip)}"` : ''}>${YP.confirm && YP.confirm.act === 'synth' ? (ypArmLeft() ? `确认（${ypArmLeft()}s）` : '点击确认合成') : '直接合成'}</button>
      <button class="btn" data-yp="diag">保存日志</button>
    </div>
  </footer>`;
}
