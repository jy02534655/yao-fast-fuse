/* ---------- 结果 ---------- */
// 快照，后面还会继续炼，必须复制
function ypSnap(s) {
  // 只留卡片需要的
  return { id: s.id, sp: s.sp, kind: s.kind, apt: s.apt.slice(), g: s.g, sk: s.sk.map(x => ({ k: x.k, hi: x.hi })), lock: s.lock };
}
// 生成结果数据
function ypMakeResult(child, reason, matched) {
  // 单次费用
  const cost = ypFuseCostSafe();
  // 目标快照
  const targets = ypT();
  // 返回
  return {
    child: ypSnap(child),
    serial: YP.serial,
    attempts: YP.attempts,
    jadeSpent: Math.max(0, YP.jade0 - A.yao.jade),
    goldSpent: Math.max(0, YP.gold0 - S.gold),
    matched,
    reason,
    targets,
    missing: targets.filter(k => !ypHit(child, k, YP.onlyHi)),
    cost,
  };
}
// 设置结果并记进最近产出
function ypSetResult(res) {
  // 存卡片
  YP.result = res;
  // 达成目标后不再提供续跑
  if (res && res.matched) ypRunClear();
  // 上一条
  const last = YP.history[YP.history.length - 1];
  // 同一只不重复记
  if (last && last.childId === res.child.id && last.serial === res.serial) return;
  // 记一条
  YP.history.push({ serial: res.serial, childId: res.child.id, kind: res.child.kind, matched: res.matched, sk: res.child.sk.map(x => ({ k: x.k, hi: x.hi })) });
  // 只留 8 条
  if (YP.history.length > 8) YP.history.shift();
}
// 能否继续炼
function ypCanContinue() {
  // 没有结果 / 已命中 / 没目标 / 没勾炼妖
  if (!YP.result || YP.result.matched || !ypT().length || !YP.plans.has('fuse')) return false;
  // 到上限
  if (YP.attempts >= YP.limit) return false;
  // 孩子还在
  const child = yaoFind(YP.result.child.id);
  // 不在了
  if (!child || (typeof yaoFuseOk === 'function' && !yaoFuseOk(child))) return false;
  // 资源
  const cost = ypFuseCostSafe();
  // 不够
  if (A.yao.jade < cost.jade || S.gold < cost.gold) return false;
  // 至少一只材料
  return ypMats(child).length > 0;
}
// 自动收藏
function ypKeep(s) {
  // 没这只
  if (!s) return;
  // 已经收藏
  if (s.keep) return;
  // 走游戏接口（内部会 save）
  if (typeof yaoKeep === 'function') yaoKeep(s.id);
  // 兜底
  else s.keep = 1;
  // 收藏状态变了：指纹缓存失效
  ypPotDirty();
}

