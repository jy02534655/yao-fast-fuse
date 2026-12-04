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
