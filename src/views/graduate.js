/* graduate.js：由业务状态生成 HTML 的视图函数；事件绑定与计算留在业务分片。 */


/* ---- ypGradResultBox（原 80-graduate.js） ---- */

// 结果页的毕业汇总
function ypGradResultBox() {
  // 状态
  const G = YP.grad;
  // 没有汇总
  if (!G.result) return '';
  // 汇总
  const r = G.result;
  // 返回
  return __YP_HTML__('graduate/ypGradResultBox-1');
}


/* ---- ypGradProgressBox（原 80-graduate.js） ---- */

// 过程页的毕业进度
function ypGradProgressBox() {
  // 状态
  const G = YP.grad;
  // 没跑过
  if (!G.phase) return '';
  // 底子
  const base = G.baseId ? ypSoulById(G.baseId) : null;
  // 当前词条：入器后用入器前快照
  const sk = base ? base.sk : (G.finalSk || []);
  // 灵技
  const ling = sk.filter(x => !ypIsMi(x.k));
  // 秘技
  const mi = sk.filter(x => ypIsMi(x.k));
  // 鸣
  const mings = mi.filter(x => ypIsMing(x.k));
  // 已上身的灵技目标数
  const lingDone = G.ling.filter(k => sk.some(x => x.k === k)).length;
  // 已升高级的目标数
  const hiN = G.ling.filter(k => sk.some(x => x.k === k && x.hi)).length;
  // 契是否在
  const qiOk = !!(G.qi && sk.some(x => x.k === G.qi));
  // 已拿到的鸣数
  const mingOk = G.mings.filter(k => sk.some(x => x.k === k)).length;
  // 返回
  return __YP_HTML__('graduate/ypGradProgressBox-1');
}


/* ---- ypGradBox（原 80-graduate.js） ---- */

// 方案页的一键毕业入口：唯一主入口，条件不足只列卡点，不执行
function ypGradBox() {
  // 运行 / 暂停中不显示入口（过程页有进度）
  if (YP.grad.on || YP.grad.paused) return '';
  // 统一体检：与开始按钮共用同一份判定
  const R = ypGradReady();
  // 没底子：不显示入口（第一步先选底子）
  if (!R.base) return '';
  // 底子
  const base = R.base;
  // 计划
  const plan = R.plan;
  // 硬卡点
  const hard = R.items.filter(x => x.hard);
  // 软提醒
  const soft = R.items.filter(x => !x.hard);
  // 夺魂成功率
  const odds = R.odds;
  // 已选的鸣条数（目标里勾了但格子放不下的要明说）
  const selMingN = [...YP.targets].filter(k => ypIsMing(k)).length;
  // 底子杂技
  const bj = ypBaseJunk(base);
  // 更干净的底子建议
  const ca = ypBaseCleanAdvice();
  // 容量不足：明确列出不会执行“少写 remaining”，避免玩家误以为还能完整毕业
  const capTx = plan.mingShort > 0
    ? `已选 ${selMingN} 条鸣，但按当前底子只有 ${Math.max(0, selMingN - plan.mingShort)} 个鸣位；缺少 ${plan.mingShort} 个位置。未选旧秘技 ${plan.foreignMi.length ? plan.foreignMi.map(ypKn).join('、') : '无'}；请减少目标或换底子，不会静默跳过鸣`
    : '';
  // 更干净的底子建议（只给一次，两个分支复用）
  const cleanHint = ca ? __YP_HTML__('graduate/cleanHint-1') : '';
  // 每条鸣对应的可用魂数与整体 90% 目标；已在底子上的鸣标记 done，不再要求补魂
  const ms = plan.mings.map(k => {
    // 已拥有该鸣：无需再准备魂
    const done = base.sk.some(x => x.k === k);
    // 返回展示与按钮共用状态
    return { k, done, n: done ? 0 : ypMingSouls(k, base).length, need: done ? 0 : ypMiSoulNeed(k), short: done ? 0 : ypMiSoulShort(k) };
  });
  // 仍缺少、需要继续准备魂的鸣；全部已拥有时不显示凑资源按钮
  const soulMissing = ms.filter(x => !x.done && x.short > 0);
  // 卡点阶段名
  const ph = { ling: '写灵技', qi: '写契', up: '升高级', soul: '夺魂', imbue: '入器' };
  // 一条卡点：阶段 + 缺什么 + 来源 + 一键开刷
  const row = it => __YP_HTML__('graduate/row-1');
  // 灵技摘要
  const lingTx = plan.ling.map(k => ypKn(k)).join('、');
  // 鸣摘要
  const mingTx = ms.length ? ms.map(x => x.done
    ? `${ypEsc(ypKn(x.k))}（已夺魂 / 已拥有）`
    : `${ypEsc(ypKn(x.k))}（可用 ${x.n} / 目标 ${x.need} 只${x.short ? `，还差 ${x.short}` : ''}）`).join(' · ') : '未配置';
  // 自动凑秘技常驻条放在毕业资源缺口清单上方，两个分支都保留
  const miBox = ypMiBox();
  // 有硬卡点：只列卡点，底部「下一步」不可点
  if (hard.length) return miBox + __YP_HTML__('graduate/ypGradBox-1');
  // 条件齐：唯一主入口（按钮在底部操作行）
  return miBox + __YP_HTML__('graduate/ypGradBox-2');
}


/* ---- ypDropInfoBox（原 80-graduate.js） ---- */

// 词条产出条件说明：难度 / 层数不决定词条
function ypDropInfoBox() {
  // 返回
  return __YP_HTML__('graduate/ypDropInfoBox-1');
}


/* ---- ypRiftBox（原 80-graduate.js） ---- */

// 秘境层数设置 + 每个神兽起始层（许愿生效层）固定表
function ypRiftBox() {
  // 分组
  const groups = ypMythFloorGroups();
  // 表行
  const rows = groups.map(g => __YP_HTML__('graduate/rows-1')).join('');
  // 当前手动默认层设置
  const cur = YP.riftFloor || 0;
  // 当前自定义上限
  const maxFloor = YP.riftMaxFloor || 0;
  // 进度、推荐与最终生效层
  const info = ypRiftInfo();
  // 实际用于自动凑魂 / 前往的层；配置不足时仍显示计算出的上限层，但会阻断启动
  const effective = info.final || info.rec;
  // 手动默认层是否逢十（统一走 ypRiftGate）
  const gate = ypRiftGate(cur);
  // 实际生效层是否逢十
  const effectiveGate = ypRiftGate(effective);
  // 手动层被抬高 / 截取的原因
  const adjustTx = info.plan ? ypRiftFloorAdjustText(info.plan) : '';
  // 当前层说明：手动值保留原样，同时补充最终生效层
  const curTx = cur
    ? (gate ? `手动默认 ${cur} 层是逢十层：神兽刷新率 25%（普通层 8%）` : `手动默认 ${cur} 层是普通层：神兽刷新率 8%；逢十层才是 25%`) + (cur >= 150 ? '；150 层起 30% 真身（收魂 16%、双倍神话掉落）' : '；150 层起才有 30% 真身') + (adjustTx || `；本次实际仍选 ${effective} 层`)
    : `自动推荐 ${info.rec} 层；本次实际选 ${effective} 层：${info.why}${adjustTx}`;
  // 最近的下方逢十层按实际生效层计算，避免上限截取后仍提示无关的原始输入层
  const gateLo = Math.floor(effective / 10) * 10;
  // 最近的上方逢十层；实际层本身逢十时就取它自己
  const gateHi = effectiveGate ? effective : gateLo + 10;
  // 提示用的最近逢十层（10 层以下没有下方逢十层）
  const gateNear = gateLo > 0 ? `${gateLo} / ${gateHi}` : `${gateHi}`;
  // 实际生效层为非逢十层：明确提示，不静默取整
  const offGate = effective > 0 && !effectiveGate && !info.blocked;
  // 挑战进度或自定义上限不足
  const low = !!info.blocked;
  // 仅自定义上限低于目标起始层
  const capLow = !!info.capLow;
  // 建议层取整说明：有目标神兽时自动推荐已向下取整到逢十层
  const recRuleTx = info.gate
    ? '深层推荐向下取到 10 的倍数（646 → 640，不足 10 取 10，且不低于目标界起始层）；低界目标默认停在起始层'
    : '当前没有目标神兽：推荐层按普通掉落封顶层取，不强制逢十';
  // 返回
  return __YP_HTML__('graduate/ypRiftBox-1');
}


/* ---- ypUltraBox（原 80-graduate.js） ---- */

// 终焉自动循环设置框
function ypUltraBox() {
  // 没解锁就不显示
  if (typeof ultraUnlocked === 'function' && !ultraUnlocked()) return '';
  // 状态
  const U = YP.ultra;
  // 队伍预览
  const pick = ypUltraPick();
  // 队友文案
  const team = pick.party.length ? pick.party.map(c => `${ypEsc(c.name)}（${typeof fmtBig === 'function' ? fmtBig(c.eff || 0) : Math.round(c.eff || 0)}）`).join(' + ') : '没有可用队友';
  // 状态行：与浮动条共用同一句话
  const st = ypUltraStateText();
  // 返回
  return __YP_HTML__('graduate/ypUltraBox-1');
}


/* ---- ypUltraFloat（原 80-graduate.js） ---- */

function ypUltraFloat() {
  // 没有 DOM
  if (typeof document === 'undefined') return;
  // 状态
  const U = YP.ultra;
  // 根节点
  let el = document.getElementById('yp-ultra-float');
  // 循环已停：短暂显示「已停止」再隐藏
  if (!U.on) {
    // 没有节点就不需要显示
    if (!el) return;
    // 清旧隐藏定时器
    if (U.floatT) { clearTimeout(U.floatT); U.floatT = 0; }
    // 停止原因
    const why = U.stop ? `：${U.stop}` : '';
    // 显示已停止
    el.style.display = 'flex';
    // 停止提示同样遵守层级：面板开着时不盖住面板
    ypUltraFloatZ();
    el.innerHTML = __YP_HTML__('graduate/ypUltraFloat-1');
    // 5 秒后隐藏
    U.floatT = setTimeout(() => {
      // 这期间又开始了就不隐藏
      if (YP.ultra.on) return;
      // 节点还在就隐藏
      const e2 = document.getElementById('yp-ultra-float');
      if (e2) e2.style.display = 'none';
    }, 5000);
    // 结束
    return;
  }
  // 运行中：清掉旧的隐藏定时器
  if (U.floatT) { clearTimeout(U.floatT); U.floatT = 0; }
  // 没有节点就建
  if (!el) {
    // 建容器
    el = document.createElement('div');
    // id
    el.id = 'yp-ultra-float';
    // 固定右下、层级高于面板与游戏 UI
    el.style.cssText = 'position:fixed;right:12px;bottom:64px;z-index:2147483600;display:flex;flex-direction:column;gap:6px;min-width:190px;max-width:290px;padding:8px 10px;background:rgba(21,20,28,.97);border:1px solid #c9a227;border-radius:10px;box-shadow:0 8px 24px rgba(0,0,0,.65);font:12px/1.45 -apple-system,"Segoe UI","Microsoft YaHei",sans-serif;color:#e6e3ee;pointer-events:auto';
    // 点按钮：打完退出 / 马上退出
    el.addEventListener('click', e => {
      // 按钮
      const b = e.target && e.target.closest ? e.target.closest('button') : null;
      // 没点到按钮
      if (!b) return;
      // 打完退出：本局结束后停（与面板按钮共用同一入口）
      if (b.dataset.ultraStop) ypUltraStopByUi();
      // 马上退出：官方 ultraLeave 立即退出
      else if (b.dataset.ultraLeave) ypUltraForceLeave();
    });
    // 挂到 body
    document.body.appendChild(el);
  }
  // 显示
  el.style.display = 'flex';
  // 层级随手：面板开着时压到面板之下
  ypUltraFloatZ();
  // 主状态：与面板共用同一句话
  const main = ypUltraStateText();
  // 毕业并行状态
  const grad = (YP.grad.on || YP.grad.paused) ? `毕业：${YP.grad.paused ? '已暂停' : (YP.grad.phase || '进行中')}` : '';
  // 跳过统计
  const skip = U.skipped ? `已自动跳过剧情 ${U.skipped} 次` : '';
  // 打完退出按钮文案（与官方一致）
  const stopTx = U.stopReq ? '已请求打完退出' : '打完退出';
  // 打完退出按钮禁用态
  const stopDis = U.stopReq ? ' disabled' : '';
  // 渲染
  el.innerHTML = __YP_HTML__('graduate/ypUltraFloat-2');
}
