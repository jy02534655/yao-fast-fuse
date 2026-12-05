/* ---------- 单步操作 ---------- */
// 批命一条
function ypDoBook(k) {
  // 没勾批命方案
  if (!YP.plans.has('book')) { YP.note = '批命方案没勾选'; YP.noteKind = 'bad'; ypRender(); return; }
  // 底子
  const s = YP.result ? yaoFind(YP.result.child.id) : ypBase();
  // 底子已不在壶中：明确提示，不静默返回（与 ypDoLock 对齐）
  if (!s) { YP.note = '底子已不在壶中'; YP.noteKind = 'bad'; ypRender(); return; }
  // 判断该不该朱批
  const cur = s.sk.find(x => x.k === k);
  // 已有普通就想升高级（逐条判断）
  const hi = cur && !cur.hi && ypHiReq(k) ? 1 : 0;
  // 执行
  const r = typeof yaoBook === 'function' ? yaoBook(s.id, k, hi) : { err: '不可用' };
  // 结果
  YP.note = r && r.err ? r.err : r.kind === 'up' ? `${ypKn(k)} 升为高级` : r.kind === 'add' ? `加出新格：${ypKn(k)}` : `顶掉了：${ypKn(r.lost)} → ${ypKn(k)}`;
  // 颜色
  YP.noteKind = r && r.err ? 'bad' : 'good';
  // 重画
  ypRender();
}
// 画押
function ypDoLock() {
  // 没勾画押方案
  if (!YP.plans.has('lock')) { YP.note = '画押方案没勾选'; YP.noteKind = 'bad'; ypRender(); return; }
  // 底子
  const s = YP.result ? yaoFind(YP.result.child.id) : ypBase();
  // 用户明确选了不画押
  if (YP.lockPick === 'none') { YP.note = '已选择不画押（方案页可改回「自动」）'; YP.noteKind = ''; ypRender(); return; }
  // 建议
  const k = ypLockPlan(s);
  // 没有
  if (!k) { YP.note = '现在没有可画押的目标'; YP.noteKind = 'bad'; ypRender(); return; }
  // 执行
  const r = typeof yaoLock === 'function' ? yaoLock(s.id, k) : { err: '不可用' };
  // 说明
  YP.note = r && r.err ? r.err : `画押：${ypKn(k)}`;
  // 颜色
  YP.noteKind = r && r.err ? 'bad' : 'good';
  // 画押改变了底子状态（lock 进最优材料缓存键），显式让壶指纹失效，不只依赖 ypRender 兜底
  if (!(r && r.err)) ypPotDirty();
  // 重画
  ypRender();
}
// 定向合成
function ypDoSynth() {
  // 没勾合成方案
  if (!YP.plans.has('synth')) { YP.note = '合成方案没勾选'; YP.noteKind = 'bad'; ypRender(); return; }
  // 方案
  const plan = ypSynthPlan();
  // 不可行
  if (!plan.ok) { YP.note = '合成不可行：' + plan.reason; YP.noteKind = 'bad'; ypRender(); return; }
  // 具体组合
  const best = plan.best;
  // 执行前按当前全局门槛复核期望品质，避免界面缓存或事件绕过合成计划检查
  const expectedApt = ypSynthApt(best.trio);
  const expectedG = ypSynthG(best.trio);
  const qualityText = ypQualityText({ g: expectedG }, expectedApt);
  if (qualityText || (YP.gHard && YP.gMin > 0 && expectedG < YP.gMin - 1e-9)) { YP.note = `这组三只材料的期望品质未达标：${qualityText || `成长 ${expectedG.toFixed(3)}/${YP.gMin.toFixed(2)}（材料成长硬排除）`}。请换更高资质 / 成长的材料，或降低目标下限`; YP.noteKind = 'bad'; ypRender(); return; }
  // 费用
  const c = typeof yaoSynthCost === 'function' ? yaoSynthCost() : { jade: 20, gold: 0 };
  // 不够
  if (A.yao.jade < c.jade || S.gold < c.gold) { YP.note = '魂玉或金币不够'; YP.noteKind = 'bad'; ypRender(); return; }
  // 即将执行新合成：旧毕业汇总不再属于本次结果
  ypGradInvalidateResult();
  // 执行
  const r = typeof yaoSynth === 'function' ? yaoSynth(best.trio.map(m => m.id), best.spId, best.manual) : { err: '不可用' };
  // 出错
  if (!r || r.err) { YP.note = (r && r.err) || '合成失败'; YP.noteKind = 'bad'; ypRender(); return; }
  // 记结果
  YP.last = null;
  // 底子
  YP.baseId = r.child.id;
  // 壶内容变了
  ypPotDirty();
  // 卡片
  ypSetResult(ypMakeResult(r.child, '定向合成', ypMatch(r.child, YP.onlyHi, ypSpReq())));
  // 记一条产出摘要
  ypTrace(r.child, YP.result.matched);
  // 命中就收藏
  if (YP.autoKeep && YP.result.matched) ypKeep(r.child);
  // 说明
  YP.note = '合成完成'; YP.noteKind = 'good';
  // 进结果页
  YP.step = 4;
  // 音效
  if (typeof sfx === 'function') sfx('legend');
  // 重画
  ypRender();
}
// 入器
function ypDoImbue() {
  // 妖灵
  const s = YP.result ? yaoFind(YP.result.child.id) : ypBase();
  // 宿主
  const hosts = ypHosts();
  // 指定的或第一件
  const host = (YP.hostId && hosts.find(x => x.id === YP.hostId)) || hosts[0];
  // 缺东西
  if (!s || !host) { YP.note = '没有可用的白色宿主装备'; YP.noteKind = 'bad'; ypRender(); return; }
  // 手动入器同样不能绕过当前成品品质门槛
  const qualityText = ypQualityText(s);
  if (qualityText) { YP.note = `入器已拦截：${qualityText}。批命 / 升级 / 夺魂 / 入器不会提高成长或资质，请先炼妖、合成或换一只底子`; YP.noteKind = 'bad'; ypRender(); return; }
  // 执行
  const r = typeof yaoImbue === 'function' ? yaoImbue(s.id, host.id) : { err: '不可用' };
  // 出错
  if (!r || r.err) { YP.note = (r && r.err) || '入器失败'; YP.noteKind = 'bad'; ypRender(); return; }
  // 说明
  YP.note = `已入器：${r.it.name || ''}`; YP.noteKind = 'good';
  // 清结果
  YP.result = null; YP.last = null; YP.baseId = null;
  // 音效
  if (typeof sfx === 'function') sfx('legend');
  // 重画
  ypRender();
}

