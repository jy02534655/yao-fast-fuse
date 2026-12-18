/* ---------- 事件 ---------- */
// 目标 / 底子 / 只认高级任一变化：后续步骤的 done 作废，方案需要重算
function ypTargetChanged() {
  // 自动凑秘技正在跑：旧计划与尝试上限已失效，直接停，避免按旧额度继续消耗
  if (YP.mi && YP.mi.on) ypMiStop('目标或底子已修改', false, true);
  // 目标或底子变化时，批量提质也不能继续按旧保护集合消耗材料
  if (YP.quality && YP.quality.on) ypQualityStop('目标或底子已修改，批量提质已停止', false, 'config_changed');
  // 运行 / 暂停中的旧毕业计划不能沿用到新目标或新底子
  ypGradCancelForConfig();
  // 目标 / 底子改变后，上一轮毕业汇总不再代表当前方案；保留快照但移出结果页
  ypGradInvalidateResult();
  // 第 3/4 步的绿色 done 标记清掉（方案仍算配置过）
  YP.reached = 2;
  // 方案页顶部提示「目标已改，方案已重算」
  YP.replan = true;
  // 清掉已不在目标里的档位标记
  for (const k of [...YP.loSet]) if (!YP.targets.has(k)) YP.loSet.delete(k);
  for (const k of [...YP.hiSet]) if (!YP.targets.has(k)) YP.hiSet.delete(k);
  // 旧模拟与二次确认态一并作废
  YP.mc = null; YP.mcKey = ''; YP.arm = '';
  // 一键毕业的资源确认也不能沿用到新目标 / 新底子
  if (YP.grad) { YP.grad.gradAsk = false; YP.grad.gradAskKey = ''; }
}
// 把选择器草稿写回目标：新增项不写档位集，让它跟随全局默认；删除时清掉残留
function ypTargetApply(next) {
  // 硬裁：普通 / 秘技上限（配置）
  const clip = ypTgtClip(next);
  // 裁后的目标
  const nset = new Set(clip.keep);
  // 旧目标
  const prev = YP.targets;
  // 被删掉的清档位
  for (const k of prev) if (!nset.has(k)) { YP.loSet.delete(k); YP.hiSet.delete(k); }
  // 新增项：只清残留，不写 hiSet/loSet，避免和 ypHiReq 的「全局默认」语义打架
  for (const k of nset) {
    // 已存在不动
    if (prev.has(k)) continue;
    // 清掉同名 key 可能残留的旧例外
    YP.loSet.delete(k);
    // 清掉同名 key 可能残留的旧例外
    YP.hiSet.delete(k);
  }
  // 写回一份新集合，避免外部引用旧集合
  YP.targets = nset;
  // 有被裁掉的：明确提示，不静默
  if (clip.skip.length) {
    // 说明
    YP.note = `目标上限：普通 ${clip.limits.basic} 条 / 秘技 ${clip.limits.mi} 条，已忽略超出的 ${clip.skip.length} 条（${clip.skip.slice(0, 3).map(k => ypKn(k)).join('、')}${clip.skip.length > 3 ? ' 等' : ''}）`;
    // 颜色
    YP.noteKind = 'warn';
  }
  // 目标变更：后续步骤作废、模拟缓存清空
  ypTargetChanged();
  // 目标变了，残页预算确认态失效
  YP.grad.gradAsk = false; YP.grad.gradAskKey = '';
  // 手选覆盖导入来源
  YP.src = 'manual';
}
// 暂停：不算停止，不进结果页、不触发收藏
function ypPauseNow() {
  // 停
  YP.running = false;
  // 清定时器
  ypClearTimer();
  // 有改动先存
  if (YP.dirty) {
    // 存档
    ypSaveGame();
    // 清脏
    YP.dirty = false;
  }
  // 说明
  YP.note = '已暂停'; YP.noteKind = '';
  // 收起悬浮就没必要了
  YP.mini = false;
}
// 回到配置页：清本轮运行状态，但保留目标、方案与最近产出
function ypBackToConfig() {
  // 正在跑先停
  if (YP.running) ypPauseNow();
  // 清本轮与手动置顶底子，避免重配后仍引用上一轮对象
  YP.result = null; YP.baseId = null; YP.basePinnedId = ''; YP.mateId = null;
  // 「重新配置」后旧毕业汇总不再属于新配置；快照仍保留供诊断
  ypGradInvalidateResult();
  // 计数
  YP.attempts = 0; YP.segDone = 0; YP.dirty = false;
  // 上一条
  YP.last = null;
  // 说明
  YP.note = ''; YP.noteKind = '';
  // 悬浮关掉
  YP.mini = false;
  // 回目标页：重新配置先设目标，再去 1 提质选底子
  YP.step = 0;
}
// 方案名
const YP_PLAN_NAME = { sp: '魂玉兑换', book: '批命直写', lock: '画押保底', synth: '定向合成', fuse: '炼妖' };
// 已勾方案名列表
function ypPlanNames(set) {
  // 逐项
  return [...(set || [])].map(x => YP_PLAN_NAME[x] || x);
}
// 按推荐执行：只勾首选；首选不可用时不乱勾，直接说明原因和次优
function ypApplyRec() {
  // 推荐
  const r = ypRecommend();
  // 首选
  const p = r.pick;
  // 没有可行首选
  if (!p || !p.ok) {
    // 次优可执行的
    const alt = (r.opts || []).find(o => o.ok && o !== p);
    // 原因
    const why = p ? (p.reason || r.why || '资源不足') : '当前没有任何可行路线';
    // 提示
    YP.note = `推荐项当前不可用：${why}${alt ? `；可先走「${alt.name}」` : '；没有可自动执行的路线，先补残页 / 换底子 / 改目标'}`;
    // 警告色
    YP.noteKind = 'bad';
    // 没执行
    return false;
  }
  // 只勾首选，避免勾一堆不可行项
  YP.plans = new Set([p.id]);
  // 清模拟
  YP.mc = null;
  // 提示
  YP.note = `已按推荐勾选：${p.name}`;
  // 好
  YP.noteKind = 'good';
  // 成功
  return true;
}
// 带进度条的重算：先画进度，再分两帧做实际计算
function ypCalcThenRender() {
  // 第一帧
  YP.calcBusy = true; YP.calcP = 15;
  // 画进度
  ypRender();
  // 让出一次事件循环
  setTimeout(() => {
    // 第二帧
    YP.calcP = 70;
    // 画进度
    ypRender();
    // 再让一帧后真正计算
    setTimeout(() => {
      // 关闭占位
      YP.calcBusy = false; YP.calcP = 100;
      // 实算
      ypRender();
    }, 24);
  }, 24);
}
// 初始化 ? 浮层（挂在 body 上，不受 .body overflow 与 --ypz 缩放影响）
function ypTipInit() {
  // 已经建过
  if (document.getElementById('ypht')) return;
  // 浮层
  const t = document.createElement('div');
  // id
  t.id = 'ypht';
  // 固定定位 + 视口坐标；pointer-events 关掉避免挡住点击
  t.style.cssText = 'position:fixed;z-index:2147483000;display:none;padding:8px 10px;border-radius:8px;background:#252232;border:1px solid #4a455e;color:#ddd9e8;font-family:inherit;font-size:11px;line-height:1.45;max-width:380px;box-shadow:0 6px 18px rgba(0,0,0,.45);white-space:pre-line;word-break:break-word;pointer-events:none';
  // 挂到 body
  document.body.appendChild(t);
}
// 显示浮层
function ypTipShow(el) {
  // 文案
  const txt = el.getAttribute('data-tip');
  // 没有就不显示
  if (!txt) return;
  // 确保存在
  ypTipInit();
  // 元素
  const t = document.getElementById('ypht');
  // 写内容
  t.textContent = txt;
  // 先显示再量尺寸
  t.style.display = 'block';
  // 最大宽度：给特殊技能的多行机制说明留出空间
  t.style.maxWidth = Math.min(380, window.innerWidth - 16) + 'px';
  // 尺寸
  const tw = t.offsetWidth, th = t.offsetHeight;
  // 锚点（视口坐标，已包含 zoom 后的实际位置）
  const r = el.getBoundingClientRect();
  // 左边界
  let l = r.left;
  // 右边界防溢出
  if (l + tw > window.innerWidth - 8) l = window.innerWidth - tw - 8;
  // 左边界
  if (l < 8) l = 8;
  // 默认在下方
  let top = r.bottom + 6;
  // 下方放不下就翻到上方
  if (top + th > window.innerHeight - 8) top = r.top - th - 6;
  // 上边界
  if (top < 8) top = 8;
  // 定位
  t.style.left = l + 'px'; t.style.top = top + 'px';
}
// 隐藏浮层
function ypTipHide() {
  // 元素
  const t = document.getElementById('ypht');
  // 藏起来
  if (t) t.style.display = 'none';
}
// 点击
function ypClick(e) {
  // 找带动作的祖先
  const el = e.target && e.target.closest ? e.target.closest('[data-yp]') : null;
  // 折叠类容器（summary 点击）交给浏览器原生展开；没有动作属性的 summary 直接放行
  if (!el && e.target && e.target.closest && e.target.closest('summary')) return;
  // 没动作
  if (!el) return;
  // 动作
  const act = el.getAttribute('data-yp');
  // 值
  const v = el.getAttribute('data-v') || '';
  // 输入 / 下拉交给 input / change
  if (act === 'q' || act === 'pickq' || act === 'baseq' || act === 'basesort' || act === 'qualitygoal' || act === 'qualityparallel' || act === 'qualitymode' || act === 'apt' || act === 'gmin' || act === 'spq' || act === 'spgoalq' || act === 'kind' || act === 'sp' || act === 'spgoal' || act === 'limit' || act === 'base' || act === 'host' || act === 'plan' || act === 'preset' || act === 'presetname' || act === 'guardon' || act === 'guard' || act === 'paste' || act === 'tuohost') return;
  // 实验执行中：只允许收起 / 展开面板（关面板会在下一帧中止实验并还原快照）
  if (YP.expBusy && act !== 'expprobe' && act !== 'mini' && act !== 'close') return;
  // 目标组：选择器 / 目标 / 自检 / 预设，命中即结束
  if (ypClickTarget(act, v, el)) return;
  // 方案组：配置 / 概率 / 实验，命中即结束
  if (ypClickPlan(act, v, el, e)) return;
  // 执行组：开跑 / 停止 / 结果操作，命中即结束
  if (ypClickRun(act, v, el)) return;
  // 一键毕业组，命中即结束
  if (ypClickGrad(act, v, el)) return;
  // 拓印组，命中即结束
  if (ypClickTuo(act, v, el)) return;
}
// 勾选类配置：动作名 → 运行时字段，统一走「写回 + 存档 + 重画」
const YP_CLICK_BOOL = new Map([['autobookup', 'autoBookUp'], ['autosoul', 'autoSoul'], ['autopagebuy', 'autoPageBuy'], ['estplus', 'estPlus'], ['estabyss', 'estAbyss'], ['autobookwrite', 'autoBookWrite']]);

// 按当前「只认高级」开关重刷全部已勾词条档位
function ypRetier() {
  // 清空逐条例外
  YP.loSet.clear(); YP.hiSet.clear();
  // 逐条按开关写死
  for (const k of YP.targets) {
    // 秘技没有高级
    if (ypIsMi(k)) continue;
    // 开关开 = 需高级；关 = 普通即可
    if (YP.onlyHi) YP.hiSet.add(k); else YP.loSet.add(k);
  }
  // 清缓存
  YP.mc = null; YP.mcKey = '';
  // 说明
  YP.note = `已按当前开关重刷档位：全部${YP.onlyHi ? '需高级' : '普通即可'}`;
  // 好
  YP.noteKind = 'good';
  // 目标变了：清 done、提示重算
  ypTargetChanged();
  // 重画
  ypRender();
}
// 目标组：选择器 / 目标 / 自检 / 预设 / 底子
function ypClickTarget(act, v, el) {
  // 分发
  switch (act) {
    // 按当前开关重刷档位（按钮，必须走 click；change 不会从 button 触发）
    case 'retier': ypRetier(); return true;
    // 打开词条选择器
    case 'pickopen': {
      // 打开
      YP.picker.open = true;
      // 入口决定 Tab
      YP.picker.tab = v === 'special' ? 'special' : 'basic';
      // 清搜索与筛选：子类回到「全部」，进来先看整个大分类
      YP.picker.q = ''; YP.picker.cat = 'all'; YP.picker.sub = 'all'; YP.picker.help = false; YP.picker.limit = false;
      // 草稿 = 当前目标
      YP.picker.draft = new Set(YP.targets);
      // 重画
      ypRender();
      // 结束
      return true;
    }
    // 关闭选择器（不保存草稿）
    case 'pickclose':
    case 'pickcancel': {
      // 关闭
      YP.picker.open = false;
      // 清草稿
      YP.picker.draft = new Set();
      // 重画
      ypRender();
      // 结束
      return true;
    }
    // 弹窗内部点击：阻止冒泡到遮罩关闭
    case 'pickstop': return true;
    // 切基础 / 特殊
    case 'picktab': {
      // Tab
      YP.picker.tab = v === 'special' ? 'special' : 'basic';
      // 换 Tab 清搜索与子类，回到「全部」，搜索时先在整个大分类里找
      YP.picker.q = '';
      // 子类回到全部
      YP.picker.sub = 'all';
      // 重画
      ypRender();
      // 结束
      return true;
    }
    // 切特殊子类：只缩小范围，不清搜索词（搜索→点小分类 = 继续细化）
    case 'picksub': {
      // 子类
      YP.picker.sub = v || 'all';
      // 重画
      ypRender();
      // 结束
      return true;
    }
    // 展开 / 收起「这些特殊词条怎么获得」
    case 'pickhelp': {
      // 切换
      YP.picker.help = !YP.picker.help;
      // 重画
      ypRender();
      // 结束
      return true;
    }
    // 清空搜索
    case 'pickclear': {
      // 清搜索词
      YP.picker.q = '';
      // 取消待执行的重画
      if (ypQTimer) { clearTimeout(ypQTimer); ypQTimer = 0; }
      // 清掉搜索框的超限提示
      YP.picker.limit = false;
      // 重画
      ypRender();
      // 焦点回到搜索框
      const pi = document.querySelector('[data-yp="pickq"]');
      // 聚焦
      if (pi) pi.focus();
      // 结束
      return true;
    }
    // 基础分类筛选
    case 'pickcat': {
      // 分类
      YP.picker.cat = v || 'all';
      // 重画
      ypRender();
      // 结束
      return true;
    }
    // 已选置顶开关：默认开启，点一下可关闭
    case 'pickpin': {
      // 切换
      YP.picker.pinSel = !YP.picker.pinSel;
      // 重画
      ypRender();
      // 结束
      return true;
    }
    // 多选：只改草稿，就地更新避免丢滚动位置
    case 'picktoggle': {
      // 草稿
      const pd = YP.picker.draft;
      // 已选中的卡片始终允许取消；未选中且名额已满时真实拦截点击
      if (!pd.has(v) && !ypTgtCanAdd(pd, v)) return true;
      // 切换选中状态
      if (pd.has(v)) pd.delete(v); else pd.add(v);
      // 同步整个列表的 on / dis / aria-disabled / data-tip，避免灰化与实际可点不一致
      ypPickRefreshCards();
      // 更新标题栏的已选摘要
      const cnt = document.querySelector('[data-yp-pickn]');
      // 有就更新
      if (cnt) cnt.innerHTML = ypPickSelTx();
      // 保存按钮文案跟随数量变化，语义始终明确
      const btn = document.querySelector('[data-yp-pickbtn]');
      // 有就更新
      if (btn) btn.textContent = pd.size ? `保存目标（${pd.size} 条）` : '清空目标';
      // 结束
      return true;
    }
    // 确认写回目标
    case 'pickconfirm': {
      // 写回
      ypTargetApply(YP.picker.draft);
      // 关闭
      YP.picker.open = false;
      // 清草稿
      YP.picker.draft = new Set();
      // 重画
      ypRender();
      // 结束
      return true;
    }
    // 已选清单删除
    case 'targetdel': {
      // 删目标
      YP.targets.delete(v);
      // 清档位
      YP.loSet.delete(v); YP.hiSet.delete(v);
      // 目标变更
      ypTargetChanged();
      // 草稿同步
      YP.picker.draft.delete(v);
      // 重画
      ypRender();
      // 结束
      return true;
    }
    // 关闭
    case 'close': ypClose(); return true;
    // 切换炼妖 / 拓印模式
    case 'mode': {
      // 切到拓印会离开提质页和毕业过程页：先停止对应任务，避免不可见地继续消耗
      if (v === 'tuo' && YP.quality.on) ypQualityStop('已切换到拓印，批量合成停止', false, 'left_page');
      // 毕业流程离开过程页时立即暂停
      if (YP.grad.on && !YP.tuoMode && v === 'tuo') ypGradPause('离开过程页');
      // 目标模式（tuo = 拓印，其余回炼妖）
      YP.tuoMode = v === 'tuo';
      // 切模式时收起选择器，避免弹窗留在拓印页上
      YP.picker.open = false; YP.picker.draft = new Set();
      // 清选中、待确认与提示
      YP.tuoPick = ''; YP.tuoArm = ''; YP.tuoArmAt = 0; YP.tuoNote = '';
      // 重画
      ypRender();
      // 结束
      return true;
    }
    // 切换步骤（不重置状态，回退只看不丢）
    case 'go': {
      // 第 0 步是目标页；只有空值 / 非数字才回退到目标页，不能用 || 把合法的 0 吃掉
      const parsedStep = v === null || v === undefined || v === '' ? null : Number(v);
      // 限制在 0–4 步；缺失或非法编号回退到目标页
      const n = Math.max(0, Math.min(4, Number.isFinite(parsedStep) ? parsedStep : 0));
      // 离开提质页前停止批量合成（含回目标页），避免后台继续消耗材料
      if (YP.quality.on && (n !== 1 || YP.tuoMode)) ypQualityStop('已离开提质页，批量合成停止', false, 'left_page');
      // 空目标不进过程 / 结果页：回到目标页先设目标
      if (n >= 3 && !YP.targets.size) { YP.step = 0; YP.note = '还没有选目标：先在「0 目标」里勾选词条，或粘贴装备文本导入'; YP.noteKind = 'warn'; ypRender(); return true; }
      // 毕业尚未结束时没有可查看的毕业结果：顶部「结果」回到过程页，避免露出普通炼妖操作
      if (n === 4 && (YP.grad.on || YP.grad.paused)) { YP.step = 3; ypRender(); return true; }
      // 一键毕业会在离开过程页时暂停；切页时立即处理，避免等下一拍才停或用户误以为仍在后台执行
      if (YP.grad.on && n !== 3 && !YP.tuoMode) ypGradPause('离开过程页');
      // 清确认
      YP.arm = '';
      // 记到过的最远步骤
      const from = YP.step;
      if (n > YP.reached) YP.reached = n;
      // 切页
      YP.step = n;
      // 从配置页回到过程页：所有概率/方案都是这一帧重算的，给个明确提示
      if (n === 3 && from !== 3) { YP.note = '方案已重算'; YP.noteKind = 'good'; ypCalcThenRender(); return true; }
      // 重画
      ypRender();
      return true;
    }
    // 重新配置：清掉本轮，回目标页
    case 'reconfig': ypBackToConfig(); ypRender(); return true;
    // 单条档位：在「只认高级」和「普通即可」之间切换
    case 'tier': {
      // 当前要高级 → 改成普通即可
      if (ypHiReq(v)) { YP.loSet.add(v); YP.hiSet.delete(v); }
      // 当前普通 → 改成要高级
      else { YP.hiSet.add(v); YP.loSet.delete(v); }
      // 目标档位变了，方案要重算
      ypTargetChanged();
      // 手动改档位后清掉自检降档记录（避免下次误以为是自检改的）
      YP.selfCheck = { downgrades: [], live: false };
      // 档位现在会持久化，手动改也要落盘
      ypExecSave();
      // 就地更新这颗标签的档位文字，先给即时反馈
      if (el) el.textContent = ypHiReq(v) ? '高' : '普';
      // 预算 / 汇总等依赖项合并到 80ms 后重画一次，不再每次整页重画
      ypRenderSoon();
      return true;
    }
    // 不可行原因里就地降这一条为普通
    case 'reasonlo': {
      // 要降的词条
      const rk = el.getAttribute('data-k');
      // 降不了（不需要降 / 降了也帮不上）就不动
      if (!ypDownOne(rk)) { YP.note = '这条不需要降档，或降了也帮不上'; YP.noteKind = 'warn'; ypRender(); return true; }
      // 立即重算方案与可行性
      const nd = ypPlanData();
      // 按重算结果决定文案：可行 / 仍不可行
      const msg = ypDownNote(rk, nd);
      // 保持原因展开，原地重绘，不跳页
      YP.why = true;
      // 底栏结论
      YP.note = msg.note; YP.noteKind = msg.kind;
      // 原地重绘
      ypRender();
      return true;
    }
    // 展开 / 收起自检清单
    case 'selfopen': YP.selfOpen = !YP.selfOpen; YP.selfIssues = ypSelfQuick(); ypRender(); return true;
    // 清除降档记录
    case 'selfclear': YP.selfCheck = { downgrades: [], live: false }; ypRender(); return true;
    // 撤销本轮全部自动降档（恢复高级后复检，不自动再降）
    case 'selfundo': ypSelfUndo(); return true;
    // 应用可自动修的部分（只降档）
    case 'selfapply':
    case 'selfdown': {
      // 逐条或按行：只降指定的 key / 指定那一行
      const one = el.getAttribute && el.getAttribute('data-k');
      // 指定行 id
      const row = el.getAttribute && el.getAttribute('data-i');
      // 当前清单
      const cur = YP.selfIssues.length ? YP.selfIssues : ypSelfQuick();
      // 要降的 key
      let keys = [];
      // 单条
      if (one) keys = [one];
      // 指定行
      else if (row) { const it = cur.find(x => x.id === row); if (it) keys = it.keys; }
      // 全部可修项
      else keys = cur.filter(x => x.level === 'fix').flatMap(x => x.keys);
      // 应用
      if (keys.length) ypSelfApply(keys);
      // 复检
      YP.selfIssues = ypSelfQuick();
      // 重算
      ypTargetChanged();
      // 重画
      ypRender();
      // 结束
      return true;
    }
    // 逐条移除目标
    case 'selfrm': {
      // 词条 key
      const k = el.getAttribute('data-k');
      // 移除
      if (k) { YP.targets.delete(k); YP.loSet.delete(k); YP.hiSet.delete(k); }
      // 复检
      YP.selfIssues = ypSelfQuick();
      // 重算
      ypTargetChanged();
      // 重画
      ypRender();
      // 结束
      return true;
    }
    // 取消种族过滤
    case 'selfrace': {
      // 关掉种族过滤
      YP.useSp = false; YP.sp = '';
      // 复检
      YP.selfIssues = ypSelfQuick();
      // 重算
      ypTargetChanged();
      // 重画
      ypRender();
      // 结束
      return true;
    }
    // 展开 / 收起推荐卡
    case 'card': YP.cardOpen = !YP.cardOpen; ypRender(); return true;
    // 按推荐执行：只有勾上首选才继续开始
    case 'cardgo': {
      // 勾选失败（首选不可用）
      if (!ypApplyRec()) { YP.step = 2; ypRender(); return true; }
      // 勾上了再开始
      ypStart();
      // 结束
      return true;
    }
    // 切换是否显示有毕业阻断的其他底子；当前问题底子不受开关影响
    case 'showunfit': {
      // 取反并重算下拉选项
      YP.showUnfitBases = !YP.showUnfitBases;
      // 重画方案页
      ypRender();
      // 结束
      return true;
    }
    // 定位到下方底子详细块（不整页回顶）
    case 'basedetail': {
      // 目标块
      const elb = document.getElementById('yp-base-block');
      // 滚到视野中间
      if (elb && elb.scrollIntoView) elb.scrollIntoView({ block: 'center' });
      // 结束
      return true;
    }
    // 展开 / 收起「还差哪几条」
    case 'miss': YP.missOpen = !YP.missOpen; ypRender(); return true;
    // 按数值系数切到最高的底子
    case 'basepick': YP.baseId = v; YP.basePinnedId = v; YP.mateId = null; YP.arm = ''; ypTargetChanged(); ypRender(); return true;
    // 展开 / 收起不可行原因
    case 'why': YP.why = !YP.why; ypRender(); return true;
    // 不能开始：切到方案页并定位到不满足的那一项
    case 'gotofix':
      // 方案页
      YP.step = 2;
      // 原因类定位顺便展开逐条原因
      if (v === 'why') YP.why = true;
      // 重画
      ypRender();
      // 滚到定位点
      ypScrollFix(v);
      return true;
    // 粘贴装备文本导入
    case 'pastego': ypPasteImport(); return true;
    // 把误剔的固有加回目标
    case 'cutadd': {
      // 上限检查：普通 / 秘技已满就不再加
      if (!ypTgtCanAdd(YP.targets, v)) {
        // 上限
        const L = ypTgtLimits();
        // 说明
        YP.note = `目标上限：普通 ${L.basic} 条 / 秘技 ${L.mi} 条，先取消一条再加`;
        // 颜色
        YP.noteKind = 'warn';
        // 重画
        ypRender();
        // 结束
        return true;
      }
      // 加回目标
      YP.targets.add(v);
      // 按当前全局默认取初始档位
      if (YP.onlyHi) YP.hiSet.add(v); else YP.loSet.add(v);
      // 移除误剔提醒
      YP.pasteCut = (YP.pasteCut || []).filter(x => x.k !== v);
      ypTargetChanged();
      ypRender();
      return true;
    }
    // 待确认：确认为目标（默认已在目标里，只是移除提醒）
    case 'susadd': YP.pasteSuspect = (YP.pasteSuspect || []).filter(x => x.k !== v); ypRender(); return true;
    // 待确认：确认要排除
    case 'susdrop': YP.targets.delete(v); YP.pasteSuspect = (YP.pasteSuspect || []).filter(x => x.k !== v); ypTargetChanged(); ypRender(); return true;
    // 载入预设
    case 'presetload': ypPresetLoad(); return true;
    // 保存预设
    case 'presetsave': ypPresetAdd(YP.presetName); return true;
    // 删除预设
    case 'presetdel': ypPresetDel(); return true;
    // 压到 N 条（保留补缺口数最少的）
    case 'trim': {
      // 上限
      const cap = +v || 5;
      // 建议
      const s = ypTrimSuggest(ypBase());
      // 有建议就按建议裁
      if (s && s.keep && s.keep.length) YP.targets = new Set(ypTgtClip(s.keep.slice(0, cap)).keep);
      // 清缓存
      ypTargetChanged();
      // 重画
      ypRender();
      return true;
    }
    // 选底子（旧的点击行）
    case 'base': {
      // 新底子
      const nb = yaoFind(v);
      // 设为当前底子
      YP.baseId = v; YP.basePinnedId = v; YP.mateId = null; YP.arm = '';
      // 当前目标
      const T = ypT();
      // 已带多少条
      const hit = nb ? T.filter(k => ypHit(nb, k, YP.onlyHi)).length : 0;
      // 放不放得下
      const fit = nb ? ypBaseFits(nb, T) : false;
      // 反馈：选了什么、带了几条、放不放得下一眼看懂
      YP.note = !nb
        ? '底子已不在壶里：重新选一只'
        : (fit
          ? `已切到底子「${yaoName(nb)}」${nb.keep ? '（收藏）' : ''}：已带 ${hit}/${T.length} 条`
          : `已切到收藏底子「${yaoName(nb)}」，但它放不下全部目标：请减少秘技 / 鸣目标，或换一只更干净的底子`);
      // 颜色
      YP.noteKind = !nb ? 'bad' : (fit ? 'good' : 'warn');
      // 重画
      ypRender();
      // 结束
      return true;
    }
    // 选材料
    case 'mate': YP.mateId = YP.mateId === v ? null : v; ypRender(); return true;
    // 清空目标
    case 'cleartgt': YP.targets.clear(); ypTargetChanged(); ypReset(); return true;
    // 未命中
    default: return false;
  }
}

// 方案组：配置开关 / 概率 / 实验
function ypClickPlan(act, v, el, event) {
  // 凑秘技运行状态
  const M = YP.mi;
  // 自动凑秘技：全部目标依次补
  if (act === 'mifarmstart') { ypMiStart(); return true; }
  // 自动凑秘技：只补 data-v 指定的一条目标；运行中按钮禁用，避免并发切换范围
  if (act === 'mifarmone') { ypMiStart(v); return true; }
  // 打开独立资源详情弹窗：不切换步骤、不停止后台任务；浮层入口也只打开弹窗
  if (act === 'miopen') {
    // 若面板处于关闭 / 浮层状态，先恢复主面板，但保留当前步骤
    if (!YP.open) ypOpen();
    // 清除浮层折叠标记；ypOpen 已负责重绘，这里只补开弹窗，避免重复渲染
    M.mini = false;
    M.modalOpen = true;
    if (YP.open) ypRender();
    return true;
  }
  // 关闭资源详情：只隐藏弹窗，不停止凑资源任务
  if (act === 'miclose' || act === 'miclosedialog') {
    // 遮罩自身的点击只在 target === el 时关闭；内部点击由事件冒泡判断排除
    if (el && el.classList && el.classList.contains('yp-mi-mask') && event && event.target !== el) return true;
    // 关闭弹窗
    M.modalOpen = false;
    ypRender();
    return true;
  }
  // 帮助说明折叠：只切换展开状态，不触发 <details> 的默认跳转
  if (act === 'mihelp') {
    // 切换为相反状态；浏览器原生 details 也会切换，这里 preventDefault 后由 open 属性统一控制
    M.helpOpen = !M.helpOpen;
    if (event && event.preventDefault) event.preventDefault();
    ypRender();
    return true;
  }
  // 自动凑秘技：手动停止；浮层模式下停止后保留“查看结果”入口
  if (act === 'mifarmstop') {
    // 停止任务
    ypMiStop('手动停止');
    // 浮层仍在时重绘为结果状态
    if (YP.mi.mini) ypRender();
    return true;
  }
  // 打开收藏列表：不自动选第一只，也不滚动背景
  if (act === 'favpick') {
    // 记录展开状态；每次打开只重置搜索，保留玩家习惯的排序和筛选
    YP.favOpen = true;
    // 清空上一轮名字搜索，避免打开后列表莫名为空
    YP.basePicker.q = '';
    // 重画弹窗；ypRender 会保留正文滚动位置
    if (YP.open) ypRender();
    // 结束
    return true;
  }
  // 关闭收藏列表：保留当前底子；替换态下同时退出替换
  if (act === 'favpickclose') {
    // 退出主灵替换态
    YP.quality.replaceSeedIdx = 0;
    // 收起弹窗
    YP.favOpen = false;
    // 重画
    if (YP.open) ypRender();
    // 结束
    return true;
  }
  // 玩家在收藏 / 全壶 / 本批产物卡片里明确点了某一只：替换态下写入槽位，否则切换底子
  if (act === 'favpickone') {
    // 正在替换主灵时，点卡片写入该槽位而不是选作毕业底子
    if (YP.quality.replaceSeedIdx) return ypQualityApplySeed(YP.quality.replaceSeedIdx, v);
    // 普通选底
    return ypChooseBase(v);
  }
  // 第 1 步候选卡详情展开 / 收起：只切换 baseDetail，不做任何选择动作
  if (act === 'qualitydetail') {
    // 再次点击同一只收起，点击其他只切换展开
    YP.baseDetail = YP.baseDetail === v ? '' : v;
    // 重画
    if (YP.open) ypRender();
    // 结束
    return true;
  }
  // 第 1 步候选卡独立「选作毕业底子」按钮：与卡片主体分离的显式选底入口
  if (act === 'qualitychoosebase') {
    // 替换态下该按钮改为写入主灵槽位，避免误改毕业底子
    if (YP.quality.replaceSeedIdx) return ypQualityApplySeed(YP.quality.replaceSeedIdx, v);
    // 普通选底
    return ypChooseBase(v);
  }
  // 主灵链失效行的替换按钮：打开全壶选底弹窗为该槽位选新主灵
  if (act === 'qualityreplaceseed') return ypQualityReplaceSeed(parseInt(v, 10) || 0);
  // 第 1 步本批产物：只有玩家明确点击收藏按钮才写入收藏，合成成功不自动收藏
  if (act === 'qualitykeep') {
    // 只允许收藏本批产物列表中的 id，不能借这个动作收藏任意对象
    if (!(YP.quality.outputs || []).some(o => o.id === v)) return true;
    // 重新从壶里找对象，已消耗或不存在时不执行
    const target = typeof yaoFind === 'function' ? yaoFind(v) : null;
    // 对象无效则提示并重画
    if (!target) { YP.note = '这只产物已不在壶中'; YP.noteKind = 'bad'; ypRender(); return true; }
    // 已收藏时不重复调用游戏接口
    if (!target.keep) ypKeep(target);
    // 明确反馈手动收藏结果
    YP.note = `已收藏「${typeof yaoName === 'function' ? yaoName(target) : v}」`;
    // 提示颜色
    YP.noteKind = 'good';
    ypRender();
    // 事件已处理
    return true;
  }
  // 复制产物 ID：关闭面板后凭 ID 去全壶查找；不改变任何状态
  if (act === 'qualitycopyid') {
    // 只有本批产物才提供复制，避免复制任意对象造成混淆
    if (!(YP.quality.outputs || []).some(o => o.id === v)) return true;
    // 写入剪贴板优先；失败时用隐藏输入框兜底
    if (typeof navigator !== 'undefined' && navigator.clipboard && navigator.clipboard.writeText) {
      // 复制成功与失败都给反馈，链式处理不抛错
      navigator.clipboard.writeText(v).then(() => {
        // 复制成功
        YP.note = `已复制产物 ID：${v}`;
        // 提示颜色
        YP.noteKind = 'good';
        // 面板开着才重画
        if (YP.open) ypRender();
      }).catch(() => {
        // 兜底：临时输入框选中后复制
        const ta = document.createElement('textarea');
        // 内容设为 id
        ta.value = v;
        // 不显示在页面上
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        // 加入页面
        document.body.appendChild(ta);
        // 选中内容
        ta.select();
        // 执行复制命令
        const ok = document.execCommand('copy');
        // 移除临时元素
        document.body.removeChild(ta);
        // 反馈
        YP.note = ok ? `已复制产物 ID：${v}` : `复制失败，ID 为：${v}`;
        // 提示颜色
        YP.noteKind = ok ? 'good' : 'warn';
        // 面板开着才重画
        if (YP.open) ypRender();
      });
    } else {
      // 无剪贴板接口时直接在提示里给出 ID
      YP.note = `产物 ID：${v}`;
      // 提示颜色
      YP.noteKind = 'warn';
      // 面板开着才重画
      if (YP.open) ypRender();
    }
    // 事件已处理
    return true;
  }
  // 勾选 / 取消「下批次继续」：加入或移出并行主灵；运行中先停止，避免替换已提交组合
  if (act === 'qualitycore') {
    // 允许本批产物或当前种子；其他 id 不接受
    const allowed = (YP.quality.outputs || []).some(o => o.id === v) || (YP.quality.seedIds || []).includes(v);
    if (!allowed) return true;
    // 对象必须仍在壶里且未被收藏 / 画押 / 绑定
    const target = typeof yaoFind === 'function' ? yaoFind(v) : null;
    if (!target) { YP.note = '这只妖灵已不在壶中，不能下批次继续'; YP.noteKind = 'bad'; ypRender(); return true; }
    // 收藏、绑定、画押、魂仍然不能绕过；种族只认手动「限制材料种族 / 五行」，目标成品种族仅用于排序
    if (target.keep || target.bind || target.lock || ypIsSoul(target) || !ypBaseRaceOk(target)) {
      YP.note = '这只已被收藏、绑定 / 誓约、画押、属于魂或不符合当前种族筛选，不能下批次继续';
      YP.noteKind = 'bad';
      ypRender();
      return true;
    }
    // 正在执行 / 暂停的毕业底子不能夺来合成，避免破坏另一项流程
    if (YP.grad && (YP.grad.on || YP.grad.paused) && YP.grad.baseId === v) {
      YP.note = '这只仍是未结束的毕业流程底子；请先结束或继续完成毕业，再让它下批次继续';
      YP.noteKind = 'bad';
      ypRender();
      return true;
    }
    // 普通炼妖、批命或实验占用当前对象时也不允许切换
    if (YP.running || YP.bw > 0 || YP.expBusy) {
      YP.note = '请先停止普通炼妖、批命写入或概率实验，再调整下批次继续';
      YP.noteKind = 'bad';
      ypRender();
      return true;
    }
    // 记录这次操作是否真的改动当前方案底子或手动材料
    const affectsPlan = YP.baseId === v || YP.basePinnedId === v || YP.mateId === v;
    // 记录勾选前是否已经在并行主灵里，决定本次是加入还是移出
    const wasSeed = (YP.quality.seedIds || []).includes(v);
    // 并行数上限
    const cap = Math.max(1, Math.min(4, Math.floor(YP.quality.parallel) || 1));
    // 加入且已满时会挤出最早链
    const overCap = !wasSeed && (YP.quality.seedIds || []).length >= cap;
    // 需要二次确认：运行中、会解除占用、或并行已满会挤出其他主灵
    const needConfirm = YP.quality.on || affectsPlan || overCap;
    // 已在确认态且 id 匹配
    const inConfirm = YP.confirm && YP.confirm.act === 'qualitycore' && YP.confirm.id === v;
    // 需要确认但尚未进入确认态：先上膛，列出后果，等第二次点击
    if (needConfirm && !inConfirm) {
      // 核心名称
      const coreName = yaoName(target);
      // 后果列表
      const conseq = ['清零执行次数'];
      // 运行中：停止当前任务
      if (YP.quality.on) conseq.push('停止当前任务');
      // 解除占用
      if (affectsPlan) conseq.push('解除它作为当前底子 / 材料的占用');
      // 挤出其他主灵
      if (overCap) {
        // 被挤出的最早链
        const evictedId = (YP.quality.seedIds || [])[0];
        // 取名称，找不到就用 id
        const evicted = yaoFind(evictedId);
        conseq.push(`并行已满，将挤出「${evicted ? yaoName(evicted) : evictedId}」`);
      }
      // 提示文案
      YP.note = `将「${coreName}」${wasSeed ? '移出' : '加入'}主灵链。这会：${conseq.join('、')}。`;
      // 警告色
      YP.noteKind = 'warn';
      // 进入确认态，携带具体妖灵 id
      YP.arm = 'qualitycore';
      ypArmSet('qualitycore', v);
      ypRender();
      return true;
    }
    // 需要确认且倒计时已结束：清确认并执行
    if (needConfirm && inConfirm) {
      // 未满 3 秒直接忽略
      if (ypArmLeft() > 0) return true;
      // 清确认态
      YP.arm = '';
      ypArmClear();
    }
    // 不需要确认：清掉可能残留的确认态
    if (!needConfirm) {
      // 清确认
      YP.arm = '';
      if (typeof ypArmClear === 'function') ypArmClear();
    }
    // 运行中先停止并作废旧定时器；已经提交的一局不会被撤销
    if (YP.quality.on) ypQualityStop('已调整主灵链，原连续任务停止；确认后可重新开始', false, 'user');
    // 当前底子 / 手动材料变化时，复用统一失效逻辑，作废旧方案、毕业计划、结果和确认态
    if (affectsPlan) ypTargetChanged();
    // 显式指定本批主灵：解除它当前的方案底子 / 手动置顶 / 普通结果占用
    if (YP.baseId === v) YP.baseId = null;
    if (YP.basePinnedId === v) YP.basePinnedId = '';
    if (YP.result && YP.result.child && YP.result.child.id === v) YP.result = null;
    // 当前手动材料若正好是它也一并解除，避免留下失效引用
    if (YP.mateId === v) YP.mateId = null;
    // 已停止 / 已结束的毕业会话不再占用这只妖灵；运行或暂停中的情况已在上面拒绝
    if (YP.grad && YP.grad.baseId === v && !YP.grad.on && !YP.grad.paused) YP.grad.baseId = '';
    // 取消勾选只移出主灵；勾选时去重并最多保留并行数只
    YP.quality.seedIds = wasSeed
      ? (YP.quality.seedIds || []).filter(id => id !== v)
      : (YP.quality.seedIds || []).filter(id => id !== v).concat(v).slice(-cap);
    // 取消勾选时记入排除表，自动补足主灵时不会再把它塞回来
    if (wasSeed) {
      // 排除表去重
      YP.quality.excluded = (YP.quality.excluded || []).filter(id => id !== v).concat(v);
    } else {
      // 勾选加入时解除排除
      YP.quality.excluded = (YP.quality.excluded || []).filter(id => id !== v);
    }
    // 主灵集合或数量变化后执行计数按新计划重算
    YP.quality.done = 0; YP.quality.ok = 0; YP.quality.fail = 0;
    // 目标签名失效，下一轮按新主灵重算
    YP.quality.targetSig = '';
    // 明确反馈本次是加入还是移出并行主灵
    const coreName = yaoName(target);
    YP.note = wasSeed ? `已将「${coreName}」移出主灵链，妖灵仍留在本批候选；执行计数已重置` : `已将「${coreName}」加入主灵链（最多 ${cap} 只）；执行计数已重置`;
    YP.noteKind = 'good';
    ypRender();
    return true;
  }
  // 批量提质：首次点击进入 3 秒确认，第二次点击才真正开始
  if (act === 'qualitystart') {
    // 运行中不接受重复启动
    if (YP.quality.on) return true;
    // 已有确认态时，倒计时结束后执行
    if (YP.confirm && YP.confirm.act === 'quality') {
      // 未满 3 秒直接忽略
      if (ypArmLeft() > 0) return true;
      // 清确认并启动
      YP.arm = '';
      ypArmClear();
      ypQualityStart();
      return true;
    }
    // 第一次点击只上膛，不消耗材料
    YP.arm = 'quality';
    ypArmSet('quality');
    ypRender();
    return true;
  }
  // 手动停止：保留已经产出的候选
  if (act === 'qualitystop') {
    // 停止并显示原因
    ypQualityStop('已手动停止，已产出的候选全部保留', false, 'user');
    // 同步底栏说明
    YP.note = '批量提质已停止；已产出的候选不会被后续合成消耗';
    YP.noteKind = 'warn';
    // 重画
    ypRender();
    return true;
  }
  // 完成后重置计数与产出保护：新一批可继续选择上一批产物作为主灵
  if (act === 'qualityagain') {
    // 运行中禁止重置
    if (YP.quality.on) return true;
    // 已在确认态：倒计时结束才执行
    if (YP.confirm && YP.confirm.act === 'qualityagain') {
      // 未满 3 秒直接忽略
      if (ypArmLeft() > 0) return true;
      // 清确认并执行重置
      YP.arm = '';
      ypArmClear();
    } else {
      // 首次点击：进入 3 秒确认，列出对产物保护的真实后果
      const outN = (YP.quality.outputs || []).length;
      const usedN = (YP.quality.usedIds || []).length;
      // 后果文案按 §6.1 口径
      YP.note = `将清零执行次数，并取消本批 ${outN} 只产物、${usedN} 个已用 ID 的记录与保护。妖灵仍在壶中；未被收藏、画押或当前流程占用的旧产物可能重新参与合成。`;
      // 提示颜色
      YP.noteKind = 'warn';
      // 上膛：组合键不带 id
      ypArmSet('qualityagain');
      // 重画显示确认倒计时
      ypRender();
      return true;
    }
    // 旧产物迁移到「上一批」供找回：只记录 id 与归属，不再受保护，也不会被自动消耗
    YP.quality.lastBatchOutputs = (YP.quality.outputs || []).slice();
    // 重置计数；done 归零后 goalLeft 会按当前目标重新计算
    YP.quality.done = 0;
    YP.quality.ok = 0;
    YP.quality.fail = 0;
    // 历史产物与已提交 id 全清，避免旧产物被永久保护而无法当主灵
    YP.quality.outputs = [];
    YP.quality.usedIds = [];
    // 保留种子：上一批产物若仍可用，应作为新一批并行主灵继续培养
    // 存在失效槽位时不能截断，否则失效槽位的编号会与主灵链错位
    if (!(YP.quality.invalidSeeds || []).length) {
      YP.quality.seedIds = (YP.quality.seedIds || []).slice(0, Math.max(1, Math.floor(YP.quality.parallel) || 1));
    }
    // 停止原因与结构化停止码清空
    YP.quality.stop = '';
    YP.quality.stopCode = '';
    // 清掉旧确认态
    YP.arm = '';
    ypArmClear();
    // 重画
    ypRender();
    return true;
  }
  // 勾选类配置：查出对应字段
  const f = YP_CLICK_BOOL.get(act);
  // 命中配置开关就写回字段、存档、重画
  if (f) {
    // 写回勾选值
    YP[f] = !!el.checked;
    // 持久化
    ypExecSave();
    // 重画
    ypRender();
    // 已处理
    return true;
  }
  // 分发
  switch (act) {
    // 刷新当前资源：清缓存后按存档重读
    case 'refresh': ypRefresh(); return true;
    // 提高蒙特卡洛精度：清抽样缓存与最优材料缓存后重算
    case 'mchi': {
      // 提到 4000 次
      ypMCRuns = 4000;
      // 清抽样缓存（旧精度结果不能复用）
      YP_PMC.clear();
      // 最优材料缓存里存的是旧精度的概率
      ypBestCk = ''; ypBestVal = null;
      // 清目标模拟结果
      YP.mc = null;
      // 提示
      YP.note = '已把蒙特卡洛抽样提高到 4000 次'; YP.noteKind = 'good';
      // 重画
      ypRender();
      // 结束
      return true;
    }
    // 展开 / 收起高级设置
    case 'matopen': YP.matOpen = !YP.matOpen; ypRender(); return true;
    // 恢复推荐默认
    case 'resetdefaults': {
      // 执行类（魂默认保护，恢复默认不开启）
      YP.onlyHi = true; YP.allowSoul = false; YP.allowCoverLoss = true;
      // 自动执行
      YP.autoBookUp = true; YP.autoBookWrite = true; YP.autoSoul = true; YP.autoPageBuy = false; YP.estPlus = true; YP.estAbyss = true; YP.autoDown = true;
      // 选材
      YP.scoreMode = 'growth'; YP.gMin = 0; YP.gHard = false; YP.growDone = false;
      // 秘境层数与终焉循环
      YP.riftFloor = 0; YP.riftMaxFloor = 0; YP.ultra.count = YP_ULTRA_DEF; YP.ultra.contFail = true; YP.ultra.skipStory = true;
      // 持久化
      ypExecSave(); ypScoreSave();
      // 清缓存
      YP.mc = null;
      // 提示
      YP.note = '已恢复推荐默认'; YP.noteKind = 'good';
      // 重画
      ypRender();
      // 结束
      return true;
    }
    // 概率对照实验：展开 / 收起
    case 'expprobe': YP.expOpen = !YP.expOpen; ypRender(); return true;
    // 收起实验面板
    case 'expclose': if (YP.expBusy) return true; YP.expOpen = false; ypRender(); return true;
    // 炼妖对照
    case 'expfuse': ypExpFuse(); return true;
    // 批命对照
    case 'expbook': ypExpBook(); return true;
    // 缺口 → 下一步动作
    case 'gapgo': {
      // 高级残页：去方案页的批命直写块
      if (v === 'book') { YP.step = 2; YP.why = false; YP.note = '高级残页（朱批）没有兑换，只能靠精英 / 秘境 / 幽冥掉落；朱批可把已有的普通灵技升成高级，把这条降为普通也能继续写；缺的是秘技页时直接点「一键凑秘技」'; YP.noteKind = ''; ypRender(); ypScrollFix('book'); return true; }
      // 普通残页：秘境 / 幽冥守护者必掉，也可用魂玉换
      if (v === 'pages') { YP.step = 2; YP.why = false; YP.note = '普通残页：秘境 / 幽冥守护者每只必掉 2 张（15% 朱批），也可用魂玉换随机普通残页；只缺秘技页 / 带鸣的魂时，直接点「一键凑秘技」，不用刷普通页'; YP.noteKind = ''; ypRender(); ypScrollFix('book'); return true; }
      // 魂玉：去方案页的宿主行
      if (v === 'host') { YP.step = 2; YP.why = false; YP.note = '入器魂玉固定消耗 10：来源是幽冥 / 秘境通关、分解灵器；不够就先刷这些，或减少入器目标'; YP.noteKind = ''; ypRender(); ypScrollFix('host'); return true; }
      // 材料 / 目标：回第 0 步（目标页）
      YP.step = 0;
      YP.note = '按缺口调整目标，或去壶里补材料'; YP.noteKind = '';
      ypRender();
      return true;
    }
    // 按推荐勾选
    case 'planrec': ypApplyRec(); ypRender(); return true;
    // 展开 / 收起批命直写块（一键毕业是主入口，这块只是高级用法）
    case 'bookfold': YP.bookFold = !YP.bookFold; ypRender(); return true;
    // 未命中
    default: return false;
  }
}

// 执行组：开跑 / 停止 / 结果操作
function ypClickRun(act, v, el) {
  // 分发
  switch (act) {
    // 导出诊断日志
    case 'diag': ypDiagSave(); return true;
    // 批命：一键把已有普通版升高级（100%）
    case 'bookup': ypBookUpRun(); return true;
    // 批命直写：点一次直接开写（预算 / 安全阀 / 目标达成时停）
    case 'bookwrite': ypBookWriteRun(); return true;
    // 续跑：按读档后的实际状态接上
    case 'resume': {
      // 先看壶里最接近完成的半成品（不依赖上次记录）
      const best = ypResumeBest();
      // 当前已经选中 / 手动指定的底子
      const cur = YP.baseId ? yaoFind(YP.baseId) : null;
      // 已经选好且可用（收藏允许放不下全部目标，尊重玩家指定）就继续当前这只，不再被「最接近完成」覆盖
      const pick = (cur && (cur.keep || ypBaseFits(cur, ypT()))) ? cur : (best ? best.s : null);
      // 有就直接接着用这只
      if (pick) {
        // 当前目标
        const T = ypT();
        // 已带多少条
        const hit = T.filter(k => ypHit(pick, k, YP.onlyHi)).length;
        // 玩家明确点击继续后才选定该底子，并记录为手动选择
        YP.baseId = pick.id;
        // 后续目标变化也不能偷偷换成其他底子
        YP.basePinnedId = pick.id;
        // 回过程页
        YP.step = 3; YP.why = false;
        // 提示
        YP.note = `续跑：接着用当前选中的「${yaoName(pick)}」，已带 ${hit}/${T.length} 条`;
        // 颜色
        YP.noteKind = 'good';
        // 开跑
        ypStart();
        // 结束
        return true;
      }
      // 重新取一次，防止面板停留期间妖灵被用掉
      const r = ypResumeInfo();
      // 实时校验失败的具体原因（底子没了 / 已补齐）
      const bad = ypResumeFail();
      // 校验失败：给出可见提示并清记录，不自动开跑
      if (!r || bad) {
        // 提示文案：优先用具体原因
        YP.note = bad || '当前状态无法续跑';
        // 红色提示
        YP.noteKind = 'bad';
        // 记录已不可用
        ypRunClear();
        // 重画
        ypRender();
        // 结束
        return true;
      }
      // 恢复逐条档位：当前目标用当前档位，退回上次目标时用记录档位
      YP.loSet = new Set(Array.isArray(r.lo) ? r.lo : []);
      YP.hiSet = new Set(Array.isArray(r.hi) ? r.hi : []);
      // 恢复目标与开关：目标改过就用当前这一套，并硬卡 12/4 上限
      YP.targets = new Set(ypTgtClip(r.use || r.rec.targets).keep);
      YP.onlyHi = !!r.onlyHi;
      // 玩家确认上次记录后恢复底子，并保留明确选择状态
      YP.baseId = r.rec.baseId;
      // 记录为手动指定，避免被当成自动候选
      YP.basePinnedId = r.rec.baseId;
      // 回过程页并开跑
      YP.step = 3; YP.why = false;
      YP.note = `续跑：当前已带 ${r.hit}/${r.total} 条`; YP.noteKind = 'good';
      ypStart();
      return true;
    }
    // 忽略续跑
    case 'resumex': ypRunClear(); ypRender(); return true;
    // 悬浮 / 展开
    case 'mini': {
      // 凑资源运行时，收起按钮进入独立资源浮层并保持后台执行
      if (YP.mi.on && !YP.running) {
        // 只切浮层，不调用会停止任务的 ypClose
        YP.mi.mini = true;
        YP.open = false;
        // 隐藏完整面板但保留根节点；渲染走 miMini 分支
        const miniRoot = document.getElementById('yfp');
        if (miniRoot) { miniRoot.classList.remove('on'); miniRoot.classList.add('mini'); }
        ypRender();
        return true;
      }
      // 普通炼妖切换
      YP.mini = !YP.mini;
      // 收起时如果还没跑且没有实验占用，直接开跑；实验中只切换悬浮显示
      if (YP.mini && !YP.running && !YP.expBusy) { ypStart(); return true; }
      // 重画
      ypRender();
      return true;
    }
    // 卡点一键开刷：按来源直达幽冥 / 秘境 / 王庭 / 终焉 / 深渊
    case 'farm': ypFarm(v); return true;
    // 开始
    case 'start': ypStart(); return true;
    // 暂停
    case 'pause': ypPauseNow(); ypRender(); return true;
    // 停止
    case 'stop': {
      // 写入中优先停写入：作废作业、清进度、恢复按钮，不动炼妖本轮
      if (ypBookStop()) return true;
      // 达成优先，否则普通停止；两种都进结果页
      ypStopManual();
      // 重画
      ypRender();
      // 结束
      return true;
    }
    // 单步
    case 'steponce': ypStepOnce(); return true;
    // 批命预算 90% 询问：继续加 50%
    case 'bwmore': ypBookResume(true); return true;
    // 继续
    case 'cont': ypContinue(); return true;
    // 清空
    case 'reset': ypReset(); return true;
    // 再来一轮：保留目标与底子，重置状态后重新开跑（不是沿用旧结果）
    case 'redo': ypRedo(); return true;
    // 收藏
    case 'keep': if (YP.result) { ypKeep(yaoFind(YP.result.child.id)); YP.note = '已收藏'; YP.noteKind = 'good'; ypRender(); } return true;
    // 批命
    case 'book': ypDoBook(v); return true;
    // 画押
    case 'lock': ypDoLock(); return true;
    // 合成（两步 + 3 秒倒计时）
    case 'synth': {
      // 已在确认态：必须先等满 3 秒
      if (YP.confirm && YP.confirm.act === 'synth') {
        // 倒计时未结束
        if (ypArmLeft() > 0) return true;
        // 执行并清确认
        YP.arm = ''; ypArmClear(); ypDoSynth(); return true;
      }
      // 第一次点：上膛并开始倒计时
      YP.arm = 'synth'; ypArmSet('synth'); ypRender(); return true;
    }
    // 入器（两步 + 3 秒倒计时）
    case 'imbue': {
      // 已在确认态：必须先等满 3 秒
      // 品质未达时不进入入器确认，避免倒计时结束后才被执行口拦截
      if (act === 'imbue' && YP.result && YP.result.child) {
        // 实时底子优先，结果对象可能是旧快照
        const qualityBase = yaoFind(YP.result.child.id) || YP.result.child;
        if (ypQualityMissing(qualityBase).length) {
          YP.note = `当前产物品质未达要求：${ypQualityText(qualityBase)}`;
          YP.noteKind = 'bad';
          ypRender();
          return true;
        }
      }
      if (YP.confirm && YP.confirm.act === 'imbue') {
        // 倒计时未结束
        if (ypArmLeft() > 0) return true;
        // 执行并清确认
        YP.arm = ''; ypArmClear(); ypDoImbue(); return true;
      }
      // 第一次点：上膛并开始倒计时
      YP.arm = 'imbue'; ypArmSet('imbue'); ypRender(); return true;
    }
    // 蒙特卡洛
    case 'mc': {
      // 跑
      const r = ypSimulate(300);
      // 记结果
      YP.mc = r; YP.mcKey = ypSig();
      // 重画
      ypRender();
      return true;
    }
    // 未命中
    default: return false;
  }
}

// 一键毕业组：开始 / 下一步 / 停止 / 继续
function ypClickGrad(act, v, el) {
  // 分发
  switch (act) {
    // 开始一键毕业
    case 'gradstart': ypGradStart(); return true;
    // 方案页「下一步：执行」：直接启动一键毕业（条件不足时按钮已禁用）
    case 'gradnext': {
      // 已在跑 / 暂停：只回过程页
      if (YP.grad.on || YP.grad.paused) { YP.step = 3; ypRender(); return true; }
      // 体检
      const R = ypGradReady();
      // 硬卡点：只说明，不执行
      if (!R.base || R.hard) {
        YP.note = '条件不足：' + (!R.base ? '壶里没有可当主灵的妖灵' : R.items.filter(x => x.hard).map(x => x.title).join('；'));
        YP.noteKind = 'bad';
        ypRender();
        return true;
      }
      // 启动（内部会切到第 3 步；软提醒会要求再点一次）
      ypGradStart();
      return true;
    }
    // 毕业完成后选择下一只底子：保留目标与方案，回方案页并清除上一轮毕业运行态
    case 'gradnextbase': {
      // 上一轮汇总仍需可查看，因此不清 G.result；只退出 done 状态，避免底部仍显示毕业暂停 / 完成按钮
      YP.grad.phase = '';
      YP.grad.stop = '';
      // 确保没有遗留定时器与运行锁
      YP.grad.on = false;
      YP.grad.paused = false;
      // 清掉失效选择；若产物仍在壶里（手动停止）则保留当前底子，让玩家决定是否继续
      if (YP.grad.result && !YP.grad.result.baseAlive) { YP.baseId = null; YP.basePinnedId = ''; YP.mateId = null; }
      // 回方案页并触发重算，等待玩家选择下一只
      YP.step = 2;
      YP.note = '上一轮毕业已结束：请选择下一只底子；目标、档位和方案已保留';
      YP.noteKind = 'good';
      ypCalcThenRender();
      return true;
    }
    // 停止一键毕业
    case 'gradstop': ypGradStop(); return true;
    // 继续一键毕业
    case 'gradresume': ypGradResume(); return true;
    // 收藏毕业产物：让用户能在炼妖壶 → 壶中 → 筛选「收藏」里找到
    case 'gradkeep': {
      // 汇总里的产物 id
      const r = YP.grad.result;
      // 实时从壶里取，避免拿旧对象
      const s = (r && r.baseId) ? ypSoulById(r.baseId) : null;
      // 还在就收藏
      if (s) {
        // 已收藏就不重复点（避免反而取消）
        if (!s.keep) ypKeep(s);
        // 回写汇总状态
        r.kept = !!s.keep;
        // 说明
        YP.note = '已收藏产物：炼妖壶 → 壶中 → 筛选「收藏」就能找到';
        // 颜色
        YP.noteKind = 'good';
      } else {
        // 产物已不在
        YP.note = '产物已不在壶里（可能已入器或被消耗）';
        // 颜色
        YP.noteKind = 'warn';
      }
      // 重画
      ypRender();
      // 结束
      return true;
    }
    // 开始终焉自动循环
    case 'ultrastart': ypUltraStart(); return true;
    // 打开炼妖壶，直接去壶中筛选「收藏」找产物
    case 'yaopen': {
      // 有官方入口就打开
      if (typeof openYao === 'function') { ypClose(); openYao(); }
      // 结束
      return true;
    }
    // 查看入器后的装备：成品不在炼妖壶，避免继续引导到收藏页
    case 'gradequip': {
      // 汇总中的核对位置；入器前暂停时 result 为空，使用当前阶段
      const r = YP.grad.result || {};
      // 尚未入器时是在准备宿主，优先尝试背包；完成后按实际位置选择入口
      const needHost = !r.imbued && YP.grad.phase === 'imbue';
      // 已知在背包或准备宿主时优先打开背包；已穿戴时优先打开角色 / 装备界面
      const fn = needHost || r.imbueWhere === 'bag'
        ? (typeof openBag === 'function' ? openBag : (typeof openInventory === 'function' ? openInventory : null))
        : (typeof openEquip === 'function' ? openEquip : (typeof openRole === 'function' ? openRole : (typeof openChar === 'function' ? openChar : null)));
      // 找到官方入口才关闭面板并打开
      if (fn) { ypClose(); fn(); }
      else if (needHost) { YP.note = '请手动打开背包或角色装备界面，准备一件未封器灵的白装（武器 / 戒指 / 护符 / 副手），再回毕业面板点继续'; YP.noteKind = 'warn'; ypRender(); }
      else { YP.note = `产物位置：${r.imbued || '对应装备'}；${r.imbueWhere === 'bag' ? '请打开背包查找对应装备' : `请打开角色装备界面的 ${r.hostSlot || '对应'} 槽位查看，不在炼妖壶收藏中`}`; YP.noteKind = 'warn'; ypRender(); }
      // 结束
      return true;
    }
    // 缺魂 / 低成功率 / 毕业中断后，继续按当前目标凑残页与高成功率魂资源
    case 'gradresources': {
      // 切到方案页，确保使用当前底子和已选目标
      YP.step = 2;
      // 只打开资源弹窗，不直接启动消耗钥匙 / 魂玉的自动流程
      YP.mi.modalOpen = true;
      ypRender();
      return true;
    }
    // 低成功率体检卡片也只打开同一资源弹窗
    case 'miresource': {
      // 打开前先进入方案页，保持目标与底子上下文一致
      YP.step = 2;
      YP.mi.modalOpen = true;
      ypRender();
      return true;
    }
    // 停止终焉自动循环（与浮动条共用 ypUltraStopByUi）
    case 'ultrastop': ypUltraStopByUi(); return true;
    // 马上退出本局：与浮动条同名按钮共用 ypUltraForceLeave
    case 'ultraleave': ypUltraForceLeave(); return true;
    // 打开官方墓墙手动选人（不想自动选人时用）
    case 'ultrapen': {
      // 没有入口
      if (typeof ultraOpen !== 'function') { YP.note = '这个版本没有终焉入口'; YP.noteKind = 'bad'; ypRender(); return true; }
      // 关面板
      ypClose();
      // 打开墓墙
      ultraOpen();
      // 结束
      return true;
    }
    // 未命中
    default: return false;
  }
}

// 拓印组：档位 / 状态 / 排序 / 选中 / 两段确认
function ypClickTuo(act, v, el) {
  // 分发
  switch (act) {
    // 拓印档位筛选
    case 'tuotier': YP.tuoTier = v || 'all'; YP.tuoArm = ''; YP.tuoArmAt = 0; ypRender(); return true;
    // 拓印状态筛选
    case 'tuostate': YP.tuoState = v || 'all'; YP.tuoArm = ''; YP.tuoArmAt = 0; ypRender(); return true;
    // 拓印排序：再点当前项回到默认（魂玉↑），避免「点了取消不掉」
    case 'tuosort': YP.tuoSort = (YP.tuoSort === v && v !== 'jade') ? 'jade' : (v || 'jade'); ypRender(); return true;
    // 选中 / 取消选中一件料：只改右侧详情，不触发执行
    case 'tuosel': {
      // 再点同一件就取消选中
      YP.tuoPick = YP.tuoPick === v ? '' : v;
      // 换选中要作废旧的待确认（确认只对当前这件有效）
      YP.tuoArm = ''; YP.tuoArmAt = 0; ypArmClear();
      // 重画
      ypRender();
      // 结束
      return true;
    }
    // 点拓印：第一次弹确认并开始 3 秒倒计时，倒计时结束后的第二击才执行
    case 'tuo': {
      // 执行中
      if (YP.tuoBusy) return true;
      // 料 id
      const tid = el.getAttribute('data-v') || '';
      // 已待确认这条 → 校验 3 秒倒计时后执行
      if (YP.tuoArm === tid && YP.confirm && YP.confirm.act === 'tuo' && YP.confirm.id === tid) {
        // 倒计时未结束
        if (ypArmLeft() > 0) return true;
        // 执行并清确认
        ypArmClear();
        ypTuoGo(tid);
        // 结束
        return true;
      }
      // 否则设成待确认，并开始 3 秒倒计时
      YP.tuoArm = tid;
      // 时间戳
      YP.tuoArmAt = Date.now();
      // 确认态
      ypArmSet('tuo', tid);
      // 重画
      ypRender();
      // 结束
      return true;
    }
    // 取消待确认
    case 'tuocancel': YP.tuoArm = ''; YP.tuoArmAt = 0; ypArmClear(); ypRender(); return true;
    // 未命中
    default: return false;
  }
}

// 输入
// 选择器搜索落地：重画列表，再把焦点与光标放回输入框末尾
function ypPickSearchFlush() {
  // 清标记
  ypQTimer = 0;
  // 拼音合成中不要重画（compositionend 会再调一次）
  if (ypImeOn) return;
  // 重画
  ypRender();
  // 根节点
  const root = document.getElementById('yfp');
  // 找回输入框
  const pi = root && root.querySelector('[data-yp="pickq"]');
  // 聚焦到末尾
  if (pi) { pi.focus(); pi.setSelectionRange(pi.value.length, pi.value.length); }
  // 列表回到顶部
  const pl = root && root.querySelector('.picklist');
  // 归零
  if (pl) pl.scrollTop = 0;
}
// 底子搜索防抖落地：只重画弹窗，并恢复搜索框焦点与列表顶部
function ypBaseSearchFlush() {
  // 清计时器标记
  ypQTimer = 0;
  // 中文组词尚未结束时不重画
  if (ypImeOn) return;
  // 整页重绘以复用统一模板
  ypRender();
  // 根节点
  const root = document.getElementById('yfp');
  // 找回底子搜索框
  const input = root && root.querySelector('[data-yp="baseq"]');
  // 恢复焦点与光标到末尾
  if (input) { input.focus(); input.setSelectionRange(input.value.length, input.value.length); }
  // 弹窗列表回到顶部，避免保留旧滚动位置
  const list = root && root.querySelector('.favpicklist');
  if (list) list.scrollTop = 0;
}
// 输入
function ypInput(e) {
  // 目标
  const el = e.target;
  // 没 data-yp
  if (!el || !el.getAttribute) return;
  // 动作
  const act = el.getAttribute('data-yp');
  // 根节点
  const root = document.getElementById('yfp');
  // 文本类输入统一兜底截断：maxlength 只能挡住正常输入，挡不住代码赋值 / 老浏览器
  let val = el.value || '';
  // 本次是否真的截断了
  let cut = false;
  // 需要限制的动作
  if (act === 'pickq' || act === 'baseq' || act === 'presetname' || act === 'paste') {
    // 截断后的值
    const lim = ypLimitText(val);
    // 超限：写回输入框并给出提示
    if (lim !== val) {
      el.value = lim;
      YP.note = `输入上限 ${YP_INPUT_MAX} 字，已截断`;
      YP.noteKind = 'warn';
      cut = true;
      // 粘贴框被程序截断：导入时也要按「文本过长」提示
      if (act === 'paste') YP.pasteOver = true;
    }
    // 用截断后的值
    val = lim;
  }
  // 选择器搜索：合并连续输入，重画后把焦点放回末尾
  if (act === 'pickq') {
    // 超限标记：搜索框底部常驻提示
    if (cut) YP.picker.limit = true;
    // 删回上限以内就清掉提示
    if (val.length < YP_INPUT_MAX) YP.picker.limit = false;
    // 记内容
    YP.picker.q = val;
    // 中文合成中：只记值不重画，等 compositionend 再落列表
    if (ypImeOn) { if (ypQTimer) { clearTimeout(ypQTimer); ypQTimer = 0; } return; }
    // 清旧防抖
    if (ypQTimer) clearTimeout(ypQTimer);
    // 防抖重画
    ypQTimer = setTimeout(ypPickSearchFlush, 80);
    // 结束
    return;
  }
  // 底子搜索：只更新弹窗本地筛选，不触碰目标、方案或品质门槛
  if (act === 'baseq') {
    // 记录搜索词
    YP.basePicker.q = val;
    // 中文组词期间只记值，等 compositionend 再刷新
    if (ypImeOn) { if (ypQTimer) { clearTimeout(ypQTimer); ypQTimer = 0; } return; }
    // 清旧防抖
    if (ypQTimer) clearTimeout(ypQTimer);
    // 80ms 后统一重画并恢复焦点
    ypQTimer = setTimeout(ypBaseSearchFlush, 80);
    return;
  }
  // 预设名字：只记下来，不重画（保住焦点）
  if (act === 'presetname') { YP.presetName = val; return; }
  // 粘贴文本：只记下来，不重画（否则光标会跳）
  if (act === 'paste') {
    // 记值
    YP.paste = val;
    // 删回上限以内：清掉上次的粘贴超限标记
    if (val.length < YP_INPUT_MAX) YP.pasteOver = false;
    // 就地更新字数提示（不重画，避免丢焦点 / 光标）
    const c = document.querySelector('[data-yp="pastecount"]');
    // 有提示就更新
    if (c) c.textContent = (cut || YP.pasteOver)
      ? `超出 ${YP_INPUT_MAX} 字，已截断为前 ${YP_INPUT_MAX} 字`
      : (val.length >= YP_INPUT_MAX ? `已输入 ${val.length} / ${YP_INPUT_MAX} 字（已达上限）` : `已输入 ${val.length} / ${YP_INPUT_MAX} 字`);
    // 结束
    return;
  }
  // 种族搜索只更新本地搜索词；停顿后只重绘当前步骤，不改变已选种族
  if (act === 'spq' || act === 'spgoalq') {
    // 材料种族与目标成品种族使用独立搜索词
    if (act === 'spq') YP.spQ = val;
    else YP.spGoalQ = val;
    // 中文输入法组词期间不刷新，避免打断拼音
    if (ypImeOn) return;
    // 复用搜索防抖计时器；该计时器只负责普通重绘与焦点恢复
    if (ypQTimer) clearTimeout(ypQTimer);
    ypQTimer = setTimeout(() => {
      // 清除计时器标记
      ypQTimer = 0;
      // 重新渲染并找回当前搜索框，保持连续输入焦点
      ypRender();
      // 根节点
      const root = document.getElementById('yfp');
      // 当前搜索框
      const input = root && root.querySelector(`[data-yp="${act}"]`);
      // 恢复焦点与光标到末尾
      if (input) { input.focus(); input.setSelectionRange(input.value.length, input.value.length); }
    }, 120);
  }
}
// 数字配置在失焦 / 回车时提交，避免输入小数或多位数时被整页重画打断
function ypNumberCommit(el, deferRender) {
  // 没有元素则忽略
  if (!el) return;
  // 动作与当前原始输入
  const act = el.getAttribute('data-yp');
  // 废弃的资质 / 成长输入事件：保持中性值，绝不恢复隐藏门槛
  if (act === 'apt' || act === 'gmin') {
    // 三项资质与成长统一视为不限
    YP.aptMin = [0, 0, 0];
    YP.gMin = 0;
    // 旧毕业会话继续使用当前目标，不因这些废弃字段取消
    return;
  }
}
// 下拉 / 勾选
function ypChange(e) {
  // 目标
  const el = e.target;
  // 没 data-yp
  if (!el || !el.getAttribute) return;
  // 动作
  const act = el.getAttribute('data-yp');
  // 选底弹窗排序：只影响候选展示顺序，不改变方案页的统一评级
  if (act === 'basesort') {
    // 白名单校验，旧值回退到毕业 / 命中优先
    YP.basePicker.sort = ['grad', 'growth', 'apt', 'hit'].includes(el.value) ? el.value : 'grad';
    // 重画弹窗
    ypRender();
    return;
  }
  // 第 1 步本批候选排序只影响显示，不改变材料分组和保护集合
  if (act === 'qualitysort') {
    // 复用弹窗的四种排序口径
    YP.quality.sort = ['grad', 'growth', 'apt', 'hit'].includes(el.value) ? el.value : 'grad';
    // 重画候选区
    ypRender();
    return;
  }
  // 批量计划组数：运行中已禁用，事件层也拒绝修改
  if (act === 'qualitygoal') {
    // 运行中忽略
    if (YP.quality.on) return;
    // 仅允许界面提供的 1 / 3 / 5 / 10 组
    YP.quality.goal = [1, 3, 5, 10].includes(+el.value) ? +el.value : 3;
    // 重置当前进度，避免把旧计划的 done 带到新目标
    YP.quality.done = 0; YP.quality.ok = 0; YP.quality.fail = 0; YP.quality.seedIds = [];
    // 清停止原因
    YP.quality.stop = '';
    // 重画
    ypRender();
    return;
  }
  // 并行主灵数：一次培养多只底子，各自独立成链
  if (act === 'qualityparallel') {
    // 运行中忽略
    if (YP.quality.on) return;
    // 仅允许界面提供的 1–4 只
    YP.quality.parallel = [1, 2, 3, 4].includes(+el.value) ? +el.value : 1;
    // 并行数变化后重新选择主灵，手动排除表随之失效
    YP.quality.done = 0; YP.quality.ok = 0; YP.quality.fail = 0; YP.quality.seedIds = [];
    // 清空手动移出表，让全部候选重新参与选择
    YP.quality.excluded = [];
    // 清停止原因
    YP.quality.stop = '';
    // 重画
    ypRender();
    return;
  }
  // 批量优先方向：决定保留种子与前三只材料的排序
  if (act === 'qualitymode') {
    // 运行中忽略
    if (YP.quality.on) return;
    // 白名单校验
    YP.quality.mode = ['overall', 'growth', 'apt'].includes(el.value) ? el.value : 'overall';
    // 方向变化后重新选择保留种子
    YP.quality.seedIds = [];
    // 重画
    ypRender();
    return;
  }
  // 秘境默认层数：0 = 按目标神兽推荐
  if (act === 'riftfloor') {
    // 0~999；非 10 的倍数也保留（普通层也会出神兽，界面给提示）
    YP.riftFloor = ypRiftFloorClamp(el.value);
    // 落盘
    ypExecSave();
    // 重画
    ypRender();
    // 结束
    return;
  }
  // 自动选层上限：0 = 不额外限制，只影响之后的秘境选择，不会强行退出当前战斗
  if (act === 'riftmaxfloor') {
    // 复用 0~999 夹取，避免非法值进入自动流程
    YP.riftMaxFloor = ypRiftFloorClamp(el.value);
    // 与默认层一起持久化
    ypExecSave();
    // 刷新上限与推荐说明
    ypRender();
    return;
  }
  // 终焉循环轮数：0 = 持续到手动停
  if (act === 'ultracount') {
    // 0~999
    YP.ultra.count = Math.min(999, Math.max(0, Math.floor(+el.value || 0)));
    // 落盘
    ypExecSave();
    // 重画
    ypRender();
    // 结束
    return;
  }
  // 终焉循环：失败也继续
  if (act === 'ultracontfail') {
    // 勾选值
    YP.ultra.contFail = !!el.checked;
    // 落盘
    ypExecSave();
    // 重画
    ypRender();
    // 结束
    return;
  }
  // 终焉循环：自动跳过剧情
  if (act === 'ultraskip') {
    // 勾选值
    YP.ultra.skipStory = !!el.checked;
    // 落盘
    ypExecSave();
    // 重画
    ypRender();
    // 结束
    return;
  }
  if (act === 'tuohost') {
    // 记住目标
    YP.tuoHost = el.value || '';
    // 换目标后清掉选中与待确认（原来是按旧目标判定的）
    YP.tuoPick = ''; YP.tuoArm = '';
    // 重画
    ypRender();
    // 结束
    return;
  }
  // 拓印：只显示有材料的目标灵器
  if (act === 'tuoonlymat') {
    // 记开关
    YP.tuoOnlyMat = !!el.checked;
    // 当前目标可能被过滤掉，让重画时自动落回第一件可选
    YP.tuoPick = ''; YP.tuoArm = '';
    // 重画
    ypRender();
    // 结束
    return;
  }
  // 只认高级开关：把未单独标档位的已勾词条固定为当前实际档位
  if (act === 'hi') {
    // 把未单独标档位的已勾词条固定为当前实际档位
    ypPinTiers();
    // 新勾选的词条从这里取默认值
    YP.onlyHi = !!el.checked;
    // 持久化：以后新勾选仍按这次的选择
    ypExecSave();
    // 已勾词条的档位没变，当前方案不变，不清 done、不触发重算提示
    ypRender();
    return;
  }
  // 启用种族
  if (act === 'usesp') { YP.useSp = !!el.checked; YP.mc = null; ypExecSave(); ypRender(); return; }
  // 自动收藏
  if (act === 'auto') { YP.autoKeep = !!el.checked; ypRender(); return; }
  // 成长硬门槛：与成长建议线一起持久化
  if (act === 'ghard' || act === 'growdone') {
    // 旧开关只接受关闭，不恢复材料硬排除或成品成长门禁
    YP.gHard = false;
    YP.growDone = false;
    return;
  }
  // 允许消耗魂：手动改开关即可
  if (act === 'allowsoul') { YP.allowSoul = !!el.checked; YP.mc = null; ypExecSave(); ypRender(); return; }
  // 选材策略：growth 成长优先 / legacy 旧口径
  if (act === 'scoremode') { YP.scoreMode = el.value === 'legacy' ? 'legacy' : 'growth'; YP.mc = null; YP.mcKey = ''; ypScoreSave(); ypRender(); return; }
  // 是否允许为成长少命中一条目标
  if (act === 'coverloss') { YP.allowCoverLoss = !!el.checked; YP.mc = null; YP.mcKey = ''; ypScoreSave(); ypRender(); return; }
  // 成长下限：change 时延迟重绘，范围 0~1.5
  if (act === 'gmin') { ypNumberCommit(el, true); return; }
  // 方案勾选
  if (act === 'plan') {
    // 方案 id
    const pv = el.getAttribute('data-v');
    // 勾上
    if (el.checked) YP.plans.add(pv);
    // 取消
    else YP.plans.delete(pv);
    // 反馈：勾了什么、当前一共勾了哪些
    YP.note = `${el.checked ? '已勾选' : '已取消'}「${YPM[pv] || pv}」方案；当前：${['sp', 'book', 'lock', 'synth', 'fuse'].filter(id => YP.plans.has(id)).map(id => YPM[id]).join(' → ') || '一个都没勾（下一步会不可点）'}`;
    // 颜色：一个都没勾时提醒
    YP.noteKind = YP.plans.size ? 'good' : 'warn';
    // 清模拟
    YP.mc = null; YP.mcKey = '';
    // 重画
    ypRender();
    return;
  }
  // 种族
  if (act === 'sp') { YP.sp = el.value || ''; YP.mc = null; ypExecSave(); ypRender(); return; }
  // 目标成品种族：硬筛选底子 / 材料 / 合成 / 兑换
  if (act === 'spgoal') {
    // 记值
    YP.spGoal = el.value || '';
    // 选材 / 合成 / 自检缓存全部作废，避免沿用旧种族方案或诊断
    YP.mc = null; YP.mcKey = ''; ypBestCk = ''; ypBestVal = null;
    ypSynthCk = ''; ypSynthVal = null; ypSelfCk = ''; ypSelfVal = null;
    // 旧的毕业资源确认也不能沿用到新种族要求
    YP.grad.gradAsk = false; YP.grad.gradAskKey = '';
    // 落盘
    ypExecSave();
    // 重画
    ypRender();
    return;
  }
  // 五行（只筛选，不影响炼妖判定）
  if (act === 'wx') { YP.wx = +el.value; YP.mc = null; ypBestCk = ''; ypBestVal = null; ypExecSave(); ypRender(); return; }
  // 画押选条
  if (act === 'lockpick') { YP.lockPick = el.value; ypRender(); return; }
  // 品阶
  if (act === 'kind') { YP.kindMin = +el.value; YP.mc = null; ypExecSave(); ypRender(); return; }
  // 上限
  if (act === 'limit') { YP.limit = +el.value || 200; ypRender(); return; }
  // 底子
  if (act === 'base') {
    // 空值表示玩家主动清空选择，不能继续保留旧的手动置顶标记
    YP.baseId = el.value || null;
    // 只有真实选中妖灵时才记录手动置顶
    YP.basePinnedId = el.value || '';
    // 清掉旧材料与二次确认状态
    YP.mateId = null;
    // 旧确认不能沿用到新底子
    YP.arm = '';
    // 重算目标相关缓存与毕业确认
    ypTargetChanged();
    // 重画
    ypRender();
    return;
  }
  // 宿主
  if (act === 'host') { YP.hostId = el.value; ypRender(); return; }
  // 预设下拉
  if (act === 'preset') { YP.presetSel = el.value; ypRender(); return; }
  // 安全阀开关
  if (act === 'guardon') { YP.guard.on = !!el.checked; ypGuardSave(); ypRender(); return; }
  // 安全阀数值
  if (act === 'guard') {
    // 哪一项
    const k = el.getAttribute('data-k');
    // 记值
    YP.guard[k] = Math.max(0, Math.floor(+el.value || 0));
    // 持久化
    ypGuardSave();
    // 重画
    ypRender();
    return;
  }
}
// 快捷键
function ypKey(e) {
  // 选择器打开时 Esc 只关选择器
  if (String(e.key || '') === 'Escape' && YP.picker.open) {
    // 拦下
    e.preventDefault();
    // 别让游戏也响应
    e.stopPropagation();
    // 关闭并丢弃草稿
    YP.picker.open = false; YP.picker.draft = new Set();
    // 重画
    ypRender();
    // 结束
    return;
  }
  // 配置输入框按回车立即提交，避免必须失焦后才能生效
  if (String(e.key || '') === 'Enter' && e.target && e.target.getAttribute) {
    // 当前动作
    const act = e.target.getAttribute('data-yp');
    // 数字配置直接提交并失焦，触发与 change 相同的规范值回写
    if (act === 'apt' || act === 'gmin') {
      // 阻止游戏把回车当成其他快捷键
      e.preventDefault();
      e.stopPropagation();
      // 提交当前值
      ypNumberCommit(e.target);
      // 让焦点离开输入框
      e.target.blur();
      return;
    }
    // 种族搜索回车立即刷新选项
    if (act === 'spq' || act === 'spgoalq') {
      // 取消防抖
      if (ypQTimer) { clearTimeout(ypQTimer); ypQTimer = 0; }
      // 立即重绘，不改变已选种族
      ypRender();
      return;
    }
  }
  // 只认 Ctrl+Y
  if (!e.ctrlKey || e.altKey || e.metaKey || e.shiftKey) return;
  // 键位
  if (String(e.key || '').toLowerCase() !== YP_KEY) return;
  // 输入框里不抢
  const tag = (e.target && e.target.tagName) || '';
  // 跳过输入控件
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
  // 拦下
  e.preventDefault();
  // 别让游戏也响应
  e.stopPropagation();
  // 切换
  ypToggle();
}
// 初始化
// 从配置恢复逐条档位（预设载入与续跑记录在此之后会显式覆盖）
function ypRestoreTiers(c) {
  // 普通档集合
  YP.loSet = new Set(Array.isArray(c && c.loSet) ? c.loSet : []);
  // 高级档集合
  YP.hiSet = new Set(Array.isArray(c && c.hiSet) ? c.hiSet : []);
}
function ypInit() {
  // 非浏览器环境直接退出（方便 node 里做静态检查）
  if (typeof document === 'undefined' || typeof window === 'undefined') return;
  // 腐化锁属于游戏蚀刻页，不依赖炼妖主面板是否打开
  ypCaffStyle();
  // 注册蚀刻页区块、腐化包装与读档恢复
  ypCaffInit();
  // 读持久化配置里的安全阀
  const cfg = ypCfg();
  // 有就用存下来的
  if (cfg.guard) YP.guard = Object.assign({ on: true, jade: 120, gold: 6000, cinnabar: 0, stall: 40 }, cfg.guard);
  // 选材策略：默认成长优先，存档里显式 legacy 才回退
  YP.scoreMode = cfg.scoreMode === 'legacy' ? 'legacy' : 'growth';
  // 是否允许为成长少命中一条
  YP.allowCoverLoss = !!cfg.allowCoverLoss;
  // 新勾选默认高级
  YP.onlyHi = cfg.onlyHi !== false;
  // 魂当材料：新默认保护，只有显式存过 true 才开启；老配置同样回落到保护
  YP.allowSoul = cfg.allowSoul === true && cfg.cfgVer >= 2;
  // 批命前自动升高级
  YP.autoBookUp = cfg.autoBookUp !== false;
  // 批命直写自动开写
  YP.autoBookWrite = cfg.autoBookWrite !== false;
  // 开跑前自动用妖魄补该族妖灵
  YP.autoSoul = cfg.autoSoul !== false;
  // 批命缺普通残页时自动用魂玉换（默认关，只有显式 true 才开）
  YP.autoPageBuy = cfg.autoPageBuy === true;
  // 入器预览的强化 / 深渊加成（默认都勾）
  YP.estPlus = cfg.estPlus !== false;
  YP.estAbyss = cfg.estAbyss !== false;
  // 开跑前自检自动降档
  YP.autoDown = cfg.autoDown !== false;
  // 逐条档位（预设载入与续跑记录会在此之后显式覆盖）
  ypRestoreTiers(cfg);
  // 目标成品种族：跨面板 / 跨启动保持
  YP.spGoal = cfg.spGoal || '';
  // 目标上限固定为 12 / 4；忽略并清理旧版本保存的较小上限
  delete cfg.tgtMaxBasic;
  delete cfg.tgtMaxMi;
  // 附加筛选恢复：旧配置缺失时使用不限品阶 / 资质 / 种族 / 五行的安全默认值
  YP.kindMin = Number.isFinite(+cfg.kindMin) ? Math.max(-1, Math.min(5, Math.floor(+cfg.kindMin))) : -1;
  // 成品资质下限已废弃，不恢复旧存档数值
  YP.aptMin = [0, 0, 0];
  // 种族限制开关与具体种族一起恢复，避免只存了值却没有启用
  YP.useSp = cfg.useSp === true;
  YP.sp = typeof cfg.sp === 'string' ? cfg.sp : '';
  YP.wx = Number.isFinite(+cfg.wx) ? +cfg.wx : -1;
  // 旧成长门槛不再恢复，避免隐藏条件阻断合成与毕业
  YP.gMin = 0;
  YP.gHard = false;
  YP.growDone = false;
  // 秘境默认层数：0 = 按目标神兽最佳层；旧配置里的非逢十层原样保留
  YP.riftFloor = ypRiftFloorClamp(cfg.riftFloor);
  // 自动选层上限：0 表示不额外限制
  YP.riftMaxFloor = ypRiftFloorClamp(cfg.riftMaxFloor);
  // 终焉循环轮数：老配置没存过就用默认轮数（与配置层同一来源）
  YP.ultra.count = ypUltraCount(cfg.ultraCount);
  // 终焉循环：失败也继续
  YP.ultra.contFail = cfg.ultraContFail !== false;
  // 终焉循环：自动跳过剧情（老配置默认开）
  YP.ultra.skipStory = cfg.ultraSkipStory !== false;
  // 顶栏按钮：脚本可能在账号加载前跑，重试几次（最多 60 秒）
  let tries = 0;
  // 定时补挂
  const t = setInterval(() => {
    // 次数到了就停
    if (++tries > 120) { clearInterval(t); return; }
    // 尝试挂
    ypMountBtn();
    // 挂上了就停
    if (document.getElementById('btnYaoPlan')) clearInterval(t);
  }, 500);
  // 加载特别慢时（>60 秒）靠 DOM 变化兜底：锚点一出现就挂，挂上即停
  if (typeof MutationObserver === 'function' && document.body) {
    // 监听整棵文档树
    const mo = new MutationObserver(() => {
      // 已经挂过
      if (document.getElementById('btnYaoPlan')) { mo.disconnect(); return; }
      // 锚点出现
      if (document.getElementById('btnYao')) { ypMountBtn(); mo.disconnect(); }
    });
    // 开始监听
    mo.observe(document.body, { childList: true, subtree: true });
  }
  // 快捷键
  window.addEventListener('keydown', ypKey, true);
  // 浮层先建好
  ypTipInit();
  // ? 徽标：点击固定 / 再点关闭；悬浮显示
  document.addEventListener('click', e => {
    // 命中的徽标
    const h = e.target && e.target.closest ? e.target.closest('#yfp .help') : null;
    // 点的是徽标
    if (h) {
      // 阻止冒泡到面板动作
      e.preventDefault(); e.stopPropagation();
      // 再点同一个就关
      if (YP.tipPin === h) { YP.tipPin = null; ypTipHide(); }
      // 否则固定显示
      else { YP.tipPin = h; ypTipShow(h); }
      // 结束
      return;
    }
    // 点别处关掉固定
    if (YP.tipPin) { YP.tipPin = null; ypTipHide(); }
  }, true);
  // 悬浮显示（捕获阶段优先于游戏自身的渲染 / 事件委托，避免目标被重绘后提示不出现）
  document.addEventListener('mouseover', e => {
    // 目标元素
    let h = e.target && e.target.closest ? (e.target.closest('#yfp .help') || e.target.closest('#yfp [data-tip]')) : null;
    // 原生 select 的 option 在部分系统不触发悬停：未选中的详细原因挂到 select 上，悬停时显示当前选中项
    if (!h && e.target && e.target.closest && e.target.closest('#yfp #ypfix-base select')) h = e.target.closest('#yfp #ypfix-base select');
    // 没被点击固定才跟随
    if (h && YP.tipPin !== h) {
      // 下拉框：读取当前选中 option 的完整提示，而不是 select 自身的短提示
      if (h.tagName === 'SELECT' && h.selectedOptions && h.selectedOptions[0]) {
        // 当前选项
        const opt = h.selectedOptions[0];
        // 临时把完整原因放到 select 的 data-tip；移开后保留也不影响功能
        if (opt.getAttribute('data-tip')) h.setAttribute('data-tip', opt.getAttribute('data-tip'));
      }
      // 显示
      ypTipShow(h);
    }
  }, true);
  // 移出隐藏（同样使用捕获阶段，保证游戏重绘卡片时旧浮层能及时收起）
  document.addEventListener('mouseout', e => {
    // 目标元素
    const h = e.target && e.target.closest ? (e.target.closest('#yfp .help') || e.target.closest('#yfp [data-tip]')) : null;
    // 没命中就不管
    if (!h) return;
    // 只在同一个元素内部移动（子元素之间）时不隐藏，避免闪烁
    const to = e.relatedTarget;
    // 还在同一个元素里
    if (to && h.contains(to)) return;
    // 固定的不隐藏
    if (YP.tipPin !== h) ypTipHide();
  }, true);
  // 事件委托
  document.addEventListener('click', e => { const r = document.getElementById('yfp'); if (r && r.contains(e.target)) ypClick(e); });
  // 输入
  document.addEventListener('input', e => { const r = document.getElementById('yfp'); if (r && r.contains(e.target)) ypInput(e); });
  // 粘贴：maxlength 会在插入前截断，拿不到原始长度，所以这里先判断一次
  document.addEventListener('paste', e => {
    // 目标
    const el = e.target;
    // 只看带 data-yp 的元素
    if (!el || !el.getAttribute) return;
    // 动作
    const act = el.getAttribute('data-yp');
    // 只处理文本入口
    if (act !== 'paste' && act !== 'pickq' && act !== 'presetname') return;
    // 剪贴板
    const cd = e.clipboardData || (typeof window !== 'undefined' && window.clipboardData);
    // 文本
    const txt = cd ? cd.getData('text') : '';
    // 空粘贴不处理
    if (!txt) return;
    // 当前内容与选区
    const cur = el.value || '';
    // 起点
    const a = typeof el.selectionStart === 'number' ? el.selectionStart : cur.length;
    // 终点
    const b = typeof el.selectionEnd === 'number' ? el.selectionEnd : cur.length;
    // 插入后的长度
    const next = cur.length - Math.max(0, b - a) + txt.length;
    // 不超限
    if (next <= YP_INPUT_MAX) return;
    // 粘贴框：记下超限，导入时提示「只解析前 N 字」
    if (act === 'paste') {
      // 标记
      YP.pasteOver = true;
      // 就地更新字数提示
      const c = document.querySelector('[data-yp="pastecount"]');
      // 有提示就更新
      if (c) c.textContent = `超出 ${YP_INPUT_MAX} 字，将截断为前 ${YP_INPUT_MAX} 字`;
    }
    // 搜索框：底部常驻提示
    if (act === 'pickq') YP.picker.limit = true;
    // 预设名：重画一次让底部提示可见（超限极少见，允许丢焦点）
    if (act === 'presetname') setTimeout(ypRenderSoon, 0);
    // 底部提示（搜索框会随防抖重画显示）
    YP.note = `输入上限 ${YP_INPUT_MAX} 字，超出部分已截断`;
    // 警告色
    YP.noteKind = 'warn';
  }, true);
  // 中文输入法开始合成：标记合成中并取消待执行的搜索重画
  document.addEventListener('compositionstart', e => {
    // 目标
    const el = e.target;
    // 目标选择器与种族搜索都需要避开组词期间重绘
    if (!el || !el.getAttribute || ['pickq', 'baseq', 'spq', 'spgoalq'].indexOf(el.getAttribute('data-yp')) < 0) return;
    // 合成中
    ypImeOn = true;
    // 清掉待执行的重画，避免合成途中断掉候选
    if (ypQTimer) { clearTimeout(ypQTimer); ypQTimer = 0; }
  }, true);
  // 中文输入法合成结束：落值后再重画一次（此时 value 才是最终文本）
  document.addEventListener('compositionend', e => {
    // 目标
    const el = e.target;
    // 处理目标选择器与种族搜索框
    if (!el || !el.getAttribute || ['pickq', 'baseq', 'spq', 'spgoalq'].indexOf(el.getAttribute('data-yp')) < 0) return;
    // 结束合成
    ypImeOn = false;
    // 底子与种族搜索：交给统一 input 逻辑更新搜索词并刷新
    if (el.getAttribute('data-yp') !== 'pickq') { ypInput(e); return; }
    // 最终内容（走统一上限，防止合成出超长文本）
    const raw = el.value || '';
    // 截断
    const lim = ypLimitText(raw);
    // 超限写回并提示
    if (lim !== raw) { el.value = lim; YP.note = `输入上限 ${YP_INPUT_MAX} 字，已截断`; YP.noteKind = 'warn'; YP.picker.limit = true; }
    // 删回上限以内
    if (lim.length < YP_INPUT_MAX) YP.picker.limit = false;
    // 记最终内容
    YP.picker.q = lim;
    // 清旧防抖
    if (ypQTimer) clearTimeout(ypQTimer);
    // 合成本身也会触发 input，这里留一拍再重画，保证拿到最终文本
    ypQTimer = setTimeout(ypPickSearchFlush, 80);
  }, true);
  // 下拉 / 数字框 change：统一走配置保存
  document.addEventListener('change', e => { const r = document.getElementById('yfp'); if (r && r.contains(e.target)) ypChange(e); });
  // 数字框失焦也提交：用户直接点下一步时，配置先保存，延迟重绘避免吞掉同一次点击
  document.addEventListener('focusout', e => {
    // 只处理面板内的资质 / 成长输入框
    const t = e.target;
    if (!t || !t.getAttribute) return;
    // 必须在当前面板内
    const root = document.getElementById('yfp');
    if (!root || !root.contains(t)) return;
    // 动作
    const act = t.getAttribute('data-yp');
    // 非本次数字配置不处理
    if (act !== 'apt' && act !== 'gmin') return;
    // 延迟到当前 click 完成后再重绘，防止按钮节点在 click 前被移除
    setTimeout(() => ypNumberCommit(t), 0);
  });
  // 读档后清状态，避免面板还指着旧 id
  if (typeof IAP !== 'undefined' && IAP && typeof IAP.on === 'function') {
    // 监听读档
    IAP.on('afterLoad', () => {
      // 停
      YP.running = false;
      // 清定时器
      ypClearTimer();
      // 读档后停掉自动凑秘技：旧档的自动设置 / 轮数不要套到新档
      YP.mi.yinAuto = null; YP.mi.riftAuto = null; YP.mi.ultraCount = null;
      // 先把临时改过的失败策略恢复为玩家原值，再丢弃旧档的轮数快照
      if (YP.mi.ultraContFail !== null && YP.mi.ultraContFail !== undefined) YP.ultra.contFail = YP.mi.ultraContFail;
      YP.mi.ultraContFail = null;
      if (YP.mi.on) ypMiStop('读档', false, true);
      // 旧角色的凑秘技报告 / 状态 / 次数不能带到新档
      YP.mi.report = null; YP.mi.reportSeen = false; YP.mi.status = ''; YP.mi.runs = 0; YP.mi.cap = 0;
      // 买钥匙计数属于旧档的本次流程，读档后归零
      YP.mi.buyKeys = 0; YP.mi.buySouls = 0;
      // 读档后停掉终焉循环，避免旧角色的循环在新档上继续开
      if (YP.ultra.on) ypUltraStop('读档', true);
      // 清结果
      YP.result = null; YP.history = []; YP.serial = 0; YP.attempts = 0;
      // 未存档计数归零：旧存档的批次进度不延续
      YP.unsaved = 0;
      // 清进展与产出摘要
      YP.best = 0; YP.stall = 0; YP.trace = [];
      // 清底子
      YP.baseId = null; YP.mateId = null; YP.hostId = null;
      // 旧角色的批量作业、保留种子与候选 id 一并作废
      ypQualityReset(true);
      // 上一批产物记录不能跨存档保留，读档时一并清空
      YP.quality.lastBatchOutputs = [];
      YP.basePicker = { q: '', sort: 'grad', qualityOnly: false };
      // 清模拟
      YP.mc = null; YP.mcKey = ''; YP.arm = '';
      // 清拓印状态：旧存档的灵器 / 料 id 都不能再用
      YP.tuoHost = ''; YP.tuoArm = ''; YP.tuoArmAt = 0; YP.tuoNote = ''; YP.tuoBusy = false; YP.tuoCool = 0;
      // 一键毕业会话态全部作废：底子 id、阶段与汇总都可能指向旧存档
      ypGradReset();
      // 选择器显式整体重置：旧存档的搜索 / Tab / 草稿不复用；已选置顶按默认开启
      YP.picker = { open: false, tab: 'basic', sub: 'all', q: '', cat: 'all', help: false, pinSel: true, limit: false, draft: new Set() };
      // 取消旧档排队中的搜索重画，避免读档后又按旧输入重画
      if (ypQTimer) { clearTimeout(ypQTimer); ypQTimer = 0; }
      // 读档时若还在拼音合成，标记一并清掉，避免新档搜索框被卡住
      ypImeOn = false;
      // 读档后作废排队中的档位合并重画
      ypRenderSoonClear();
      // 新档从目标页开始（第 0 步）：先设目标，再去第 1 步提质选底子，再进后续步骤；不继承旧档页面状态
      YP.step = 0; YP.reached = 0; YP.mini = false; YP.tuoMode = false;
      // 旧档的自检降档记录不能套到新角色上
      YP.selfCheck = { downgrades: [], live: false }; YP.selfIssues = []; YP.selfOpen = false;
      // 实验会话一并作废：旧快照不得还原到读档后的角色，忙状态留给新档
      YP.expTok++; YP.expBusy = false;
      // 批命直写作业显式作废：令牌 +1 让已排队的 tick 直接 return
      ypBookTok++;
      // 清进度与询问态
      YP.bw = 0; YP.bwN = 0; YP.bwAsk = false; ypBookJob = null;
      // 不可逆确认态与倒计时一起清掉
      ypArmClear();
      // 显式置脏：读档后壶整体换了，顺手清掉 ypPotTouch 的旧哈希，避免第一次渲染拿旧值做判断
      ypPotTouchFull = '';
      // 让壶指纹也失效
      ypPotDirty();
      // 读档后旧角色的提示（如「自动凑秘技结束：读档」）不再显示
      YP.note = ''; YP.noteKind = '';
      // 有面板就重画
      if (YP.open) ypRender();
    });
  }
  // 日志
  if (typeof log === 'function') log('yao_plan_fuse ' + YP_VER + ' 已加载');
}

// 启动
ypInit();
