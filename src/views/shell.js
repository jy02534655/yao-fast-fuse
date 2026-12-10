/* shell.js：由业务状态生成 HTML 的视图函数；事件绑定与计算留在业务分片。 */


/* ---- ypRender（原 97-tuo.js） ---- */

// 整窗渲染
function ypRender() {
  // 上膛态与确认态不一致（切页 / 换底子 / 换料 / 重算过）：作废确认，避免过期状态被执行
  if (YP.confirm) {
    // 这次确认是否仍然对应当前上膛目标
    const still = YP.confirm.act === 'tuo' ? (YP.tuoArm === YP.confirm.id) : (YP.arm === YP.confirm.act);
    // 对不上就清
    if (!still) ypArmClear();
  }
  // 面板外的卖 / 超度 / 领取 / 读档会改壶：浅比较变了才让指纹失效（保住兜底语义，不每次重画都清缓存）
  ypPotTouch();
  // 根节点
  const root = document.getElementById('yfp');
  // 没建
  if (!root) return;
  // 凑资源独立浮层：只在任务运行或刚结束且未展开时显示，不依赖普通炼妖 running
  if (YP.mi.mini) {
    // 根节点标记为 mini：整层点击穿透，只让浮层本身可点
    root.classList.add('mini');
    // 使用凑资源专用模板，避免访问普通炼妖的进度节点
    root.innerHTML = __YP_HTML__('shell/miMini-1');
    // 收起旧的词条提示
    if (YP.tipPin && !document.contains(YP.tipPin)) { YP.tipPin = null; ypTipHide(); }
    // 结束
    return;
  }
  // 普通炼妖悬浮条模式：只留一条，不挡游戏
  if (YP.mini && YP.running) {
    // 根节点标记为 mini：整层点击穿透，只让悬浮条可点
    root.classList.add('mini');
    // 只画悬浮条
    root.innerHTML = __YP_HTML__('shell/ypRender-1');
    // 换成悬浮条后旧的 ? 固定浮层已脱离 DOM，收起，避免悬在游戏画面上
    if (YP.tipPin && !document.contains(YP.tipPin)) { YP.tipPin = null; ypTipHide(); }
    // 刷一次进度
    ypProgress();
    // 结束
    return;
  }
  // 回到完整面板：去掉 mini 的点击穿透
  root.classList.remove('mini');
  // 当前页面 key；切换步骤 / 拓印模式时回到顶部
  const viewKey = ypBodyViewKey();
  // 旧正文容器
  const body = root.querySelector('.body');
  // 同一页面：优先采用实时位置；但若上一帧是 busy 占位，不能把被夹回的 0 当成用户主动回顶
  if (viewKey === ypBodyScrollMem.key && body && !ypBodyScrollMem.busy) ypBodyScrollMem.top = body.scrollTop;
  // 页面变化：清空旧位置
  if (viewKey !== ypBodyScrollMem.key) ypBodyScrollMem.top = 0;
  // 本次是否为短占位页
  const nextBusy = !YP.tuoMode && YP.step === 2 && YP.calcBusy;
  // 本次重绘应恢复的位置
  const restoreTop = ypBodyScrollMem.top;
  // 记录本次页面与 busy 状态，供下一次重绘判断
  ypBodyScrollMem.key = viewKey; ypBodyScrollMem.busy = nextBusy;
  // 顶栏右侧只留刷新 / 关闭，不再放提示文字
  // 步骤条只放 0–4 步与执行中返回；拓印放右侧操作区，避免顶部换行和文字裁切
  const steps = YP.tuoMode
    ? __YP_HTML__('shell/steps-1')
    : [[0, '目标'], [1, '提质'], [2, '方案'], [3, '过程'], [4, '结果']].map(([v, n]) => __YP_HTML__('shell/steps-2')).join('') + ((YP.running || YP.grad.on) && YP.step !== 3 ? __YP_HTML__('shell/steps-4') : '');
  // 顶部不再提供收起；运行中仍可关闭面板，进度浮层会保留
  const headExtra = YP.tuoMode ? '' : __YP_HTML__('shell/steps-3');
  // 计算阶段：先画一帧进度条，再让出事件循环做实际重算
  const busyPage = __YP_HTML__('shell/busyPage-1');
  // 方案数据：方案 / 过程 / 结果页共用一份，避免同帧重复重算（拓印模式不需要）
  const pd = (!YP.tuoMode && (YP.step === 2 || YP.step === 3 || YP.step === 4)) ? ypPlanData() : null;
  // 页面（拓印模式走拓印页；计算中只画进度条，避免同步重算时没有反馈）
  const page = YP.tuoMode ? ypTuoPage() : (YP.step === 2 && YP.calcBusy ? busyPage : YP.step === 0 ? ypTargetPage() : YP.step === 1 ? ypQualityPage() : YP.step === 2 ? ypStepPlan(pd) : YP.step === 3 ? ypStepRun(pd) : ypStepResult(pd));
  // 内容
  root.innerHTML = __YP_HTML__('shell/ypRender-2');
  // 整页重画会换掉旧节点：固定住的 ? 浮层若指向已脱离的节点就收起，避免悬在新界面上
  if (YP.tipPin && !document.contains(YP.tipPin)) { YP.tipPin = null; ypTipHide(); }
  // 恢复正文滚动；页面切换时为 0，不继承上一步位置
  const b2 = root.querySelector('.body');
  // 有容器就还原，包括显式回到顶部
  if (b2) b2.scrollTop = restoreTop;
}


/* ---- ypMountBtn（原 98-events.js） ---- */

// 顶栏按钮
function ypMountBtn() {
  // 没有顶栏锚点
  const host = document.getElementById('btnYao');
  // 没有
  if (!host || !host.parentNode) return;
  // 已经有
  if (document.getElementById('btnYaoPlan')) return;
  // 建按钮
  const b = document.createElement('button');
  // id
  b.id = 'btnYaoPlan';
  // 复用顶栏样式
  b.className = host.className;
  // 提示
  b.title = '炼妖方案 (Ctrl+Y)';
  // 文字图标
  b.innerHTML = __YP_HTML__('shell/ypMountBtn-1');
  // 和炼妖壶按钮同步显示状态
  const sync = () => { b.hidden = host.hidden; };
  // 先同步一次
  sync();
  // 之后跟着炼妖壶按钮变
  if (typeof MutationObserver === 'function') new MutationObserver(sync).observe(host, { attributes: true, attributeFilter: ['hidden'] });
  // 点击
  b.addEventListener('click', () => { if (typeof sfx === 'function') sfx('click'); ypToggle(); });
  // 插到炼妖壶按钮后面
  host.parentNode.insertBefore(b, host.nextSibling);
}
