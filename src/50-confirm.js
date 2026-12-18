/* ---------- 不可逆操作的 3 秒倒计时确认 ---------- */
// 记录一次批命写入前后被顶掉 / 新加的词条（结果页据此展示）
function ypTrackWriteDiff(snap, base) {
  // 写之后的词条 key
  const now = base.sk.map(x => x.k);
  // 被顶掉的
  YP.lastEvict = snap.filter(k => now.indexOf(k) < 0);
  // 新加的
  YP.lastAdd = now.filter(k => snap.indexOf(k) < 0);
}
// 第二击必须等满 3 秒：防止误决策时手快连点
const YP_CONFIRM_MS = 3000;
// 确认令牌：作废过期状态
let ypConfirmTok = 0;
// 倒计时刷新定时器
let ypArmTimer = 0;
// 进入待确认（id：拓印料 id / 主灵 id；其他操作为空）；确认态键为 act 或 act:id
function ypArmSet(act, id) {
  // 组合键：带 id 时用 act:id，不带时保持原 act 语义
  const key = id ? act + ':' + id : act;
  // 记下动作、目标 id、组合键、时间与令牌
  YP.confirm = { act, id: id || '', key, at: Date.now(), token: ++ypConfirmTok };
  // 启动倒计时刷新
  ypArmTick();
}
// 清除待确认
function ypArmClear() {
  // 清对象
  YP.confirm = null;
  // 清定时器
  if (ypArmTimer) { clearInterval(ypArmTimer); ypArmTimer = 0; }
}
// 剩余秒数：0 表示可以确认
function ypArmLeft() {
  // 没在确认
  if (!YP.confirm) return 0;
  // 剩余毫秒
  const ms = YP_CONFIRM_MS - (Date.now() - YP.confirm.at);
  // 向上取整到秒，最少 0
  return Math.max(0, Math.ceil(ms / 1000));
}
// 倒计时刷新：只改按钮文字与禁用态，不整页重画
function ypArmTick() {
  // 先清旧定时器
  if (ypArmTimer) { clearInterval(ypArmTimer); ypArmTimer = 0; }
  // 没在确认
  if (!YP.confirm || typeof document === 'undefined') return;
  // 每 250ms 刷一次
  ypArmTimer = setInterval(() => {
    // 确认态没了就收摊
    if (!YP.confirm) { clearInterval(ypArmTimer); ypArmTimer = 0; return; }
    // 剩余秒
    const left = ypArmLeft();
    // 到点：不再改文案，交给整页重绘按模板恢复原本的按钮文案，避免覆盖模板写好的说明
    if (!left) {
      // 停掉定时器
      clearInterval(ypArmTimer); ypArmTimer = 0;
      // 重画一次：模板会按确认态渲染出正确文案与禁用态
      if (typeof ypRender === 'function') ypRender();
      // 结束
      return;
    }
    // 倒计时文案
    const txt = `确认（${left}s）`;
    // 按组合键查找所有带确认态的元素
    for (const el of document.querySelectorAll(`#yfp [data-yp-confirm="${YP.confirm.key}"]`)) {
      // 标签元素：更新内部 em 文本，并禁用内部 input
      if (el.tagName === 'LABEL') {
        // 内部 em 文本
        const em = el.querySelector('em');
        // 写入倒计时文案
        if (em) em.textContent = txt;
        // 内部 input 禁用
        const input = el.querySelector('input');
        // 倒计时期间不可点
        if (input) input.disabled = true;
      } else {
        // 按钮元素：直接改文本与禁用态
        el.textContent = txt;
        // 倒计时期间不可点
        el.disabled = true;
      }
    }
  }, 250);
}
// 执行：按批命直写把缺口补齐（只走 yaoBook，单步，自带存档）
function ypBookWriteRun() {
  // 概率实验会回滚残页与壶，禁止批写与其并发
  if (YP.expBusy) { YP.note = '概率对照实验运行中，请先等待实验结束'; YP.noteKind = 'bad'; ypRender(); return; }
  // 已经在写：不允许再开一条循环（否则两条循环会同时写同一只底子）
  if (YP.bw > 0) { YP.note = '正在批命写入，等它结束或先点「停止写入」'; YP.noteKind = ''; ypRender(); return; }
  // 炼妖在跑时先别写：两个流程会同时改同一只底子（先判断，避免自动升高级已经动了底子）
  if (YP.running) { YP.note = '先暂停炼妖再批命直写'; YP.noteKind = 'bad'; ypRender(); return; }
  // 一键毕业（含暂停）也在用批命 / 夺魂改同一只底子，不能同时开第二条循环
  if (YP.grad.on || YP.grad.paused) { YP.note = '一键毕业进行中，先停止毕业再批命直写'; YP.noteKind = 'bad'; ypRender(); return; }
  // 直接点开写时重置本轮兑换计数；由「开始」转入时保留（soulKeep）
  if (!YP.soulKeep) { YP.soulBuy = { n: 0, soul: 0 }; YP.pageBuy = { n: 0, jade: 0 }; }
  // 底子
  const base = ypBase();
  // 预估（开了自动升高级就先升，再按升完的档位重算）
  let r = ypBookRatchet(base);
  // 普通残页不足：按需用魂玉换，换完重算
  if (r && !r.ok && ypAutoPageBuy(base, r)) r = ypBookRatchet(base);
  // 自动升高级
  if (base && r && r.ok && YP.autoBookUp) {
    // 升
    const n = ypBookUpSilent();
    // 有升成就重算
    if (n) r = ypBookRatchet(base);
  }
  // 不可行
  if (!base || !r || !r.ok) { YP.note = r ? r.why : '没有底子'; YP.noteKind = 'bad'; ypRender(); return; }
  // 开写前按需用妖魄补该族妖灵（补到 3 只；不足 / 壶满 / 失败都不拦开写）
  ypAutoSoul(base);
  // 预算：期望 × 4，并覆盖两类残页里较紧的那个 p90 长尾（下限 20）
  const budget = ypBookBudget(r);
  // 本轮基线：残页总量与计时（过程页三数用实际差值）
  YP.pages0 = ypPageStock(); YP.t0 = Date.now(); YP.a0 = 0; YP.attempts = 0;
  // 作业状态：预算、已用、起点条数；目标与档位在开工时快照，写入中途改目标不影响本批
  const T0 = ypT();
  // 逐条档位快照
  const hi0 = new Map(T0.map(k => [k, ypHiReq(k)]));
  // 作业对象（tok：停止时用来作废已排队的下一批）
  const job = { id: base.id, budget, used: 0, added: 0, before: r.start, T: T0, hi: hi0, tok: ++ypBookTok, stop: '', asked: false };
  // 记下当前作业：预算 90% 暂停时恢复用
  ypBookJob = job;
  // 新作业开始：清掉上一轮遗留的询问态
  YP.bwAsk = false;
  // 进度态：总量进 YP，过程页据此画进度条、禁用操作按钮
  YP.bw = budget; YP.bwN = 0;
  // 切到过程页，让进度条可见
  YP.step = 3;
  // 记到过的最远步骤
  if (YP.reached < 3) YP.reached = 3;
  // 先刷一句
  YP.note = `写入中 0 / ${budget} 张 · 目标 ${r.start} → ${r.start} 条`; YP.noteKind = '';
  // 先重画：挂上进度条与按钮置灰，再开始写
  ypRender();
  // 逐批推进
  ypBookWriteTick(job);
}
// 按开工快照统计已写条数（不受中途改目标影响）
function ypJobHit(base, job) {
  // 逐条判定
  return job.T.filter(k => base.sk.some(x => x.k === k && (!job.hi.get(k) || x.hi))).length;
}
// 给底子写一条诀目标 k（x:j.时机.术）：无诀时用 jt/js 页建一条（另一半随机），有诀时改选中那条诀的一半；返回 yaoJuePage 结果 / {done:true} 已带 / {err}
function ypJueWriteOne(base, k) {
  // 已带目标诀：不用再写
  if (base.sk.some(x => x.k === k)) return { done: true };
  // 解析目标的时机 / 术
  const p = ypJueParts(k);
  // 不是诀词条
  if (!p) return { err: '不是诀词条' };
  // 两种页 key
  const jt = 'jt:' + p.tr, js = 'js:' + p.sp;
  // 残页表
  const P = A.yao.pages || {};
  // 身上现有的诀
  const jues = base.sk.filter(x => ypIsJue(x.k));
  // 无诀：用一张页建一条新诀，另一半随机；选有货的页，两张都有选存量多的
  if (!jues.length) {
    // jt 有没有普通档
    const haveJt = !!(P[jt] && P[jt][0] > 0);
    // js 有没有普通档
    const haveJs = !!(P[js] && P[js][0] > 0);
    // 都没有
    if (!haveJt && !haveJs) return { err: '没有诀页或术页' };
    // 选页：两张都有时选存量多的那张
    const pk = haveJt && (!haveJs || (P[jt][0] || 0) >= (P[js][0] || 0)) ? jt : js;
    // 调游戏建诀（code 为空 = 身上无诀分支，走随机加格）
    return yaoJuePage(base.id, pk, '');
  }
  // 有诀：选一条诀改它的一半，优先一步到位（时机已对只差改术 / 术已对只差改时机）
  let code = null, pk = null;
  // 逐诀找一步到位的
  for (const j of jues) {
    // 解析这条诀
    const jp = ypJueParts(j.k);
    // 无效跳过
    if (!jp) continue;
    // 时机已对、术不同：用 js 改术
    if (jp.tr === p.tr && jp.sp !== p.sp && P[js] && P[js][0] > 0) { code = j.k; pk = js; break; }
    // 术已对、时机不同：用 jt 改时机
    if (jp.sp === p.sp && jp.tr !== p.tr && P[jt] && P[jt][0] > 0) { code = j.k; pk = jt; break; }
  }
  // 没有一步到位的：选第一条诀，能改时机就改时机，否则改术
  if (!code) {
    // 取第一条诀
    code = jues[0].k;
    // 有 jt 页就改时机
    if (P[jt] && P[jt][0] > 0) pk = jt;
    // 否则有 js 页就改术
    else if (P[js] && P[js][0] > 0) pk = js;
    // 都没有
    else return { err: '没有诀页或术页' };
  }
  // 改出的新 key 若与身上另一条诀重复，yaoJueCheck 会拒；换一条不冲突的诀
  const c0 = ypJueParts(code);
  // 算出改完的新 key
  const newK = pk === jt ? ('x:j.' + p.tr + '.' + c0.sp) : ('x:j.' + c0.tr + '.' + p.sp);
  // 冲突则找备选
  if (base.sk.some(x => x.k === newK)) {
    // 另一条诀
    const alt = jues.find(j => j.k !== code);
    // 有备选且不冲突就换
    if (alt) {
      const ap = ypJueParts(alt.k);
      const altK = pk === jt ? ('x:j.' + p.tr + '.' + ap.sp) : ('x:j.' + ap.tr + '.' + p.sp);
      if (!base.sk.some(x => x.k === altK)) code = alt.k;
    }
  }
  // 调游戏改诀（原地换内容，必中，不占新格）
  return yaoJuePage(base.id, pk, code);
}
// 写一张：返回 false 表示停止（齐了 / 没残页 / 出错误）
function ypBookStep(job) {
  // 实时取底子（写词条只改这只，不换 id）
  const base = yaoFind(job.id);
  // 不在了
  if (!base) { job.stop = '底子已不在壶中'; return false; }
  // 还缺（按开工快照）
  const miss = job.T.filter(k => !base.sk.some(x => x.k === k && (!job.hi.get(k) || x.hi)));
  // 齐了
  if (!miss.length) return false;
  // 诀优先：改诀原地换内容必中、不占新格、不会顶掉别的词条，先把诀写完再写普通灵技
  const jueMiss = miss.filter(k => ypIsJue(k));
  // 有缺的诀
  if (jueMiss.length) {
    // 写之前快照
    const snap = base.sk.map(x => x.k);
    // 逐条试写，取第一条能推进的（已带的跳过）
    let res = null;
    // 逐诀
    for (const k of jueMiss) {
      // 写一条
      res = ypJueWriteOne(base, k);
      // 已带则继续找下一条
      if (res && res.done) { res = null; continue; }
      // 有结果（成功或错误）就停
      break;
    }
    // 一条都没写成：诀页 / 术页用完了
    if (!res) { job.stop = '诀所需的诀页 / 术页已用完'; return false; }
    // 游戏拒绝
    if (res.err) { job.stop = res.err; return false; }
    // 记录被顶掉 / 新加的词条
    ypTrackWriteDiff(snap, base);
    // 计数
    job.used++;
    // 改诀 / 加诀 / 顶诀 都算成功推进一步
    if (res.kind === 'mod' || res.kind === 'add' || res.kind === 'over') job.added++;
    // 继续
    return true;
  }
  // 有「该条所需档位」残页的缺口（普通 / 高级分开判断）
  const P = A.yao.pages || {};
  const ok = miss.filter(k => { const p = P[k]; const need = ypHiReq(k) ? 1 : 0; return p && (p[need] || 0) > 0; });
  // 没有
  if (!ok.length) { job.stop = '该条所需档位的残页已用完'; return false; }
  // 排序：升级优先；其余按该条所需档位的残页存量降序（失败风险对每条相同，不需要额外加权）
  ok.sort((a, b) => {
    // 已有普通版、只差升高级的：写上去是原地升级，0 风险，优先做
    const ua = base.sk.some(x => x.k === a) ? 1 : 0;
    const ub = base.sk.some(x => x.k === b) ? 1 : 0;
    // 升级优先
    if (ua !== ub) return ub - ua;
    // 该条所需档位的存量
    const sa = (P[a][ypHiReq(a) ? 1 : 0] || 0);
    const sb = (P[b][ypHiReq(b) ? 1 : 0] || 0);
    // 存量多的先写
    return sb - sa;
  });
  // 写之前快照
  const snap = base.sk.map(x => x.k);
  // 这条需要的残页档位：0 普通 / 1 高级（按开工快照）
  const tier = job.hi.get(ok[0]) ? 1 : 0;
  // 写
  const res = yaoBook(base.id, ok[0], tier);
  // 游戏拒绝（没这张残页 / 已满）：立刻停，避免空转
  if (res && res.err) { job.stop = '游戏拒绝写入（残页不足或灵技已满）'; return false; }
  // 写之后
  const now = base.sk.map(x => x.k);
  // 被顶掉的
  YP.lastEvict = snap.filter(k => now.indexOf(k) < 0);
  // 新加的
  YP.lastAdd = now.filter(k => snap.indexOf(k) < 0);
  // 计数
  job.used++;
  // 成功
  if (res && (res.kind === 'add' || res.kind === 'over')) job.added++;
  // 继续
  return true;
}
// 一批一批写：每批之间让出事件循环并刷新文字
function ypBookWriteTick(job) {
  // 已被用户停止（或又开了新作业）：排队的这一批直接作废，不写、不改状态
  if (job.tok !== ypBookTok) return;
  // 面板已关：写入不像炼妖那样可以无损续跑，停了就是停了，直接收尾
  if (!YP.open) {
    // 清进度态，避免重开面板时进度条残留
    YP.bw = 0; YP.bwN = 0; YP.bwAsk = false; ypBookJob = null;
    // 实时底子
    const cur0 = yaoFind(job.id);
    // 已写条数（按开工快照）
    const hit0 = cur0 ? ypJobHit(cur0, job) : job.before;
    // 收尾说明
    YP.note = `写入已停止（面板已关闭）：用了 ${job.used} 张残页，目标 ${job.before} → ${hit0} 条`;
    // 有进展算好，否则中性
    YP.noteKind = hit0 > job.before ? 'good' : '';
    // 清缓存
    YP.mc = null; YP.mcKey = ''; YP.why = false;
    // 重画（面板已隐藏，只把状态落下来）
    ypRender();
    // 结束本批，不再写、不再消耗残页
    return;
  }
  // 本批异常原因（空 = 没有异常）
  let err = '';
  // 写前实时底子
  const curPre = yaoFind(job.id);
  // 已达条数（按开工快照）
  const hitPre = curPre ? ypJobHit(curPre, job) : job.before;
  // 目标已齐就不问预算，直接走收尾；预算用掉 90% 且还没问过时暂停询问
  if (!job.asked && hitPre < job.T.length && job.budget > 0 && job.used >= job.budget * 0.9) {
    // 记下已问过，加预算后到下一个 90% 才会再问
    job.asked = true;
    // 进入询问态：过程页显示「继续加 50% 预算」
    YP.bwAsk = true;
    // 说明
    YP.note = `已用 ${job.used} / ${job.budget} 张（${Math.round(job.used / job.budget * 100)}%），目标 ${job.before} → ${hitPre} 条：继续加 50% 预算，还是停止？`;
    // 警示色
    YP.noteKind = 'warn';
    // 重画
    ypRender();
    // 暂停，等用户决定
    return;
  }
  // 批循环兜底：任何异常都必须走收尾，避免三个按钮被永久置灰
  try {
    // 本批
    for (let i = 0; i < YP_BOOK_STEP; i++) {
      // 到预算就停
      if (job.used >= job.budget) break;
      // 写一张，失败 / 齐了就停
      if (!ypBookStep(job)) break;
    }
  } catch (e) {
    // 原因（太长就截断）
    err = String((e && e.message) || e || '未知错误').slice(0, 40);
    // 写进状态，不静默吞掉
    YP.note = '写入中断：' + err;
    // 标记失败
    YP.noteKind = 'bad';
  }
  // 当前条数，用于进度文案
  const cur = yaoFind(job.id);
  // 已写条数（按开工快照）
  const hit = cur ? ypJobHit(cur, job) : job.before;
  // 已写张数回写进度态
  YP.bwN = job.used;
  // 没有异常才更新进度文案（异常时保留中断原因）
  if (!err) {
    // 进度文案
    YP.note = `写入中 ${job.used} / ${job.budget} 张 · 目标 ${job.before} → ${hit} 条`;
    // 正常色
    YP.noteKind = '';
  }
  // 只改文字节点，不整页重画
  // DOM 更新兜底：这里抛错也不能断掉收尾，否则会留下静止的「写入中」和未清的进度态
  try {
    // 说明文字
    for (const el of document.querySelectorAll('#yfp footer .note')) el.textContent = YP.note;
    // 进度条宽度：只改这一处 style，不碰其他节点
    const pct = job.budget > 0 ? Math.min(100, job.used / job.budget * 100) : 0;
    for (const el of document.querySelectorAll('#yfp [data-yp-bookbar]')) el.style.width = pct.toFixed(1) + '%';
  } catch (e) {
    // 写入本身没出错时，才把 DOM 失败作为中断原因（写入异常更值得保留）
    if (!err) {
      // 原因（太长就截断）
      err = String((e && e.message) || e || '未知错误').slice(0, 40);
      // 写进状态
      YP.note = '写入中断：' + err;
      // 标记失败
      YP.noteKind = 'bad';
    }
  }
  // 没有明确停止原因、没齐且没到预算才继续；缺页 / 底子消失 / 游戏拒绝必须立刻收尾
  const canContinue = !err && !job.stop && job.used < job.budget && hit < job.T.length;
  // 中间批若命中数变化，只更新底栏文字会让技能卡和缺口停留旧值；这里同步失效缓存并整页重画
  if (canContinue && hit !== hitPre) {
    // 同一只妖灵的 id 不变，必须主动清掉底子候选与壶指纹缓存
    ypPotDirty();
    // 重绘当前过程页，滚动位置由外壳保留
    ypRender();
  }
  // 满足续跑条件时安排下一批；即使命中数没变也保持原有零延迟推进
  if (canContinue) { setTimeout(() => ypBookWriteTick(job), 0); return; }
  // 收尾：清进度态，过程页隐藏进度条并恢复按钮
  YP.bw = 0; YP.bwN = 0; YP.bwAsk = false; ypBookJob = null;
  // 收尾后的条数（按开工快照）
  const after = cur ? ypJobHit(cur, job) : job.before;
  // 没有异常才写正常结束说明
  if (!err) {
    // 有明确停止原因（底子没了 / 残页用完 / 游戏拒绝）：写清原因，别伪装成「正常结束」
    if (job.stop) {
      // 说明
      YP.note = `批命直写停止：${job.stop}（已用 ${job.used} 张，目标 ${job.before} → ${after} 条）`;
      // 异常色
      YP.noteKind = 'bad';
    } else {
      // 正常写完
      YP.note = `批命直写结束：用了 ${job.used} 张残页，目标 ${job.before} → ${after} 条（${job.T.length} 条为满）`;
      // 有进展算好
      YP.noteKind = after > job.before ? 'good' : 'bad';
    }
  }
  // 清缓存
  YP.mc = null; YP.mcKey = ''; YP.why = false; ypPotDirty();
  // 重画
  ypRender();
}
// 批命预算 90% 询问的回答：withMore = true 加 50% 预算继续，false 停止
function ypBookResume(withMore) {
  // 当前作业
  const job = ypBookJob;
  // 没有在等决定：清掉可能残留的询问态
  if (!YP.bwAsk || !job || job.tok !== ypBookTok) { YP.bwAsk = false; ypRender(); return; }
  // 退出询问态
  YP.bwAsk = false;
  // 选择停止：走统一停止（作废令牌、清进度、恢复按钮）
  if (!withMore) { ypBookStop(); return; }
  // 加 50% 预算（至少再多 1 张，避免预算为 0 时原地打转）
  job.budget = Math.max(job.used + 1, Math.ceil(job.budget * 1.5));
  // 同步进度总量
  YP.bw = job.budget;
  // 允许下一档 90% 再问一次
  job.asked = false;
  // 说明
  YP.note = `预算加到 ${job.budget} 张，继续写入`;
  // 正常色
  YP.noteKind = '';
  // 重画
  ypRender();
  // 继续写
  ypBookWriteTick(job);
}
// 停止批命直写：作废当前作业（已排队的下一批会立刻退出），清进度并恢复按钮
function ypBookStop() {
  // 没在写
  if (!(YP.bw > 0)) return false;
  // 记下进度
  const n = YP.bwN, total = YP.bw;
  // 作废作业：令牌一变，已排队的 ypBookWriteTick 直接 return
  ypBookTok++;
  // 清进度态：进度条消失、按钮恢复可点
  YP.bw = 0; YP.bwN = 0;
  // 清询问态与作业引用
  YP.bwAsk = false; ypBookJob = null;
  // 说明（写清停在哪，不伪装成正常结束）
  YP.note = `已停止批命直写：本次写到 ${n} / ${total} 张`; YP.noteKind = '';
  // 重画
  ypRender();
  // 已处理
  return true;
}

