'use strict';
/* ============================================================
   yao_plan_fuse — 炼妖壶「方案」：目标驱动的综合炼妖 + 入器方案

   最终目标是给装备做器灵，所以：
   · 目标以「词条组合」为主，种族只是可选过滤（默认不限）；
   · 材料默认不要求同族；池变大后 n 被 16 截断会降低单条概率，预测里如实反映；
   · 方案会综合 炼妖 / 定向合成 / 批命 / 画押 四条路径，炼妖只做兜底重掷。

   安全约束：
   · 不改 yaoFuse / yaoRender 本体，不劫持任何原界面；
   · 批量只走 yaoFuse，批内 yaoNoSave++，每 20 次一段，段末 save() 一次；
   · yaoBook / yaoLock / yaoSynth 内部直接 save()，只做单步；
   · 默认不消耗 收藏 / 誓约 / 魂 / 画押 材料；魂需在高级设置里显式开启并二次确认才会当炼妖材料；
   · 最终产出自送 yaoKeep。
   ============================================================ */

// 界面版本，方便在游戏日志里确认加载的是哪一版
const YP_VER = '2.8.70';
// 每次让出事件循环炼几次，保证「停止」能点到
const YP_STEP = 5;
// 每段炼多少次，跑满一段就停下展示结果
const YP_CHUNK = 20;
// 保留条数权重表兜底：优先读 YAO_BAL.fuse.r；这份对应 2.8.x 的 yao.js
const YP_R = [[.3, 30], [.4, 30], [.5, 24], [.65, 11], [.8, 4], [1, 1]];
// 神兽最佳层数固定表：界序号 → 该界最低的逢十层（2026-12-02 按 data_myth.js MYTH_REALMS 核对）
// 口径：逢十层神兽刷新率 25%（普通层 8%）；许愿也只在 ≥ 该层生效，所以最低层就是难度最低的定向刷法
const YP_MYTH_FLOOR = { 0: 100, 1: 110, 2: 120, 3: 130, 4: 140 };
// 开面板的快捷键
const YP_KEY = 'y';

// 运行时状态，全部只在内存里
const YP = {
  // 面板是否打开
  open: false,
  // 目标词条 key 集合
  targets: new Set(),
  // 是否只认高级灵技（默认开：新勾选词条默认高级）
  onlyHi: true,
  // 逐条例外：只认高级时「普通即可」的 key
  loSet: new Set(),
  // 不认高级时「仍要高级」的 key
  hiSet: new Set(),
  // 五行过滤：-1 不限 / 0 木 / 1 火 / 2 土 / 3 金 / 4 水（按种族固定）
  wx: -1,
  // 画押手动指定：'' 自动（按「最难补」建议）/ 'none' 不画押 / 词条 key
  lockPick: '',
  // 是否启用种族过滤（材料 / 底子一起筛）
  useSp: false,
  // 种族过滤值，空 = 不限
  sp: '',
  // 目标成品种族：成品必须是指定种族，同时作为底子 / 材料 / 合成 / 兑换的硬筛选（优先于「限制种族」）
  spGoal: '',
  // 品阶下限：-1 不限 / 1 幼灵以上 / 2 异色
  kindMin: -1,
  // 资质下限，[攻, 御, 灵]，0 = 不限
  aptMin: [0, 0, 0],
  // 目标上限：普通词条 / 秘技，走配置；默认 12 / 4
  tgtMaxBasic: 12,
  tgtMaxMi: 4,
  // 目标选择器：打开状态 / 当前 Tab / 特殊子类 / 搜索 / 分类 / 帮助 / 已选置顶 / 草稿
  picker: { open: false, tab: 'basic', sub: 'all', q: '', cat: 'all', help: false, pinSel: false, draft: new Set() },
  // 当前底子 id
  baseId: null,
  // 用户手动指定的材料 id
  mateId: null,
  // 选中的宿主装备 id
  hostId: null,
  // 是否正在自动炼
  running: false,
  // 下一步的定时器
  timer: 0,
  // 本段已炼次数
  segDone: 0,
  // 本段尚未存档的炼妖次数（过程页展示；段末存档后归零）
  unsaved: 0,
  // 有改动还没存档
  dirty: false,
  // 本轮累计次数
  attempts: 0,
  // 开局魂玉
  jade0: 0,
  // 开局金币
  gold0: 0,
  // 最后一次炼妖结果
  last: null,
  // 结果卡片数据
  result: null,
  // 最近产出
  history: [],
  // 产出序号
  serial: 0,
  // 次数上限
  limit: 200,
  // 命中后自动收藏
  autoKeep: true,
  // 状态说明
  note: '',
  // 说明颜色 good / bad
  noteKind: '',
  // 需要二次确认的动作
  arm: '',
  // 蒙特卡洛结果
  mc: null,
  // 蒙特卡洛对应的目标签名，目标变了就作废
  mcKey: '',
  // 词条列表排序：default / off / def / fx
  sortMode: 'default',
  // 勾选的方案：sp 兑换 / book 批命 / lock 画押 / synth 合成 / fuse 炼妖
  plans: new Set(['sp', 'book', 'lock', 'synth', 'fuse']),
  // 当前步骤：1 目标 / 2 方案 / 3 过程 / 4 结果
  step: 1,
  // 是否收成悬浮进度条
  mini: false,
  // 推荐卡是否展开
  cardOpen: false,
  // 批命直写块是否展开（默认收起：一键毕业是唯一主入口，避免两个按钮抢着点）
  bookFold: false,
  // 过程页「还差哪几条」是否展开
  missOpen: false,
  // 目标 / 底子 / 只认高级改过，方案页要提示已重算
  replan: false,
  // 本轮到过的最远步骤（只用于标签页样式）
  reached: 1,
  // 本轮开始时的残页总量 / 时间戳（算实际消耗与实测速度）
  pages0: 0,
  t0: 0,
  // 计时起点的累计次数
  a0: 0,
  // 不可行原因是否展开
  why: false,
  // 批命直写进度：本次预算张数（0 = 没在写）与已写张数，过程页据此画进度条
  bw: 0,
  bwN: 0,
  // 批命预算用掉 90% 时是否正在等用户决定（继续加预算 / 停止）
  bwAsk: false,
  // 最近 20 次产出摘要（导出诊断用）
  trace: [],
  // 上次导出诊断的落地位置
  diag: '',
  // 预设下拉当前项
  presetSel: '',
  // 新预设名字
  presetName: '',
  // 资源安全阀
  guard: { on: true, jade: 120, gold: 6000, cinnabar: 0, stall: 40 },
  // 粘贴装备文本
  paste: '',
  // 最近一次被顶掉 / 新加的词条（批命直写时记录）
  lastEvict: [],
  lastAdd: [],
  // 粘贴解析结果说明
  pasteMsg: '',
  // 目标来源：manual 手勾 / paste 粘贴 / preset 预设
  src: 'manual',
  // 最近一次粘贴解析明细
  pasteData: null,
  // 粘贴时判为宿主固有、已剔除的条目
  pasteCut: [],
  // 粘贴时无法判定、留给用户确认的条目
  pasteSuspect: [],
  // 本轮达到过的最大目标条数
  best: 0,
  // 连续没进展的次数
  stall: 0,
  // 材料成长下限（教程建议线：1.10 以下不当材料）
  gMin: 1.1,
  // 成长不合格的材料：false 只降权，true 直接排除
  gHard: false,
  // 允许拿「魂」当炼妖材料（默认关；开启后会被炼妖不可逆消耗）
  allowSoul: false,
  // 选材估值口径：growth 成长优先 / legacy 旧口径（词条总值）
  scoreMode: 'growth',
  // 是否允许为了成长接受少命中一条目标（默认开）
  allowCoverLoss: true,
  // 批命前先自动把已有普通版升成高级（消耗高级残页）
  autoBookUp: true,
  // 批命直写自动开写（预算 / 安全阀 / 目标达成时停）
  autoBookWrite: true,
  // 开跑前自动用妖魄补该族妖灵（只买不超度，补到 3 只为止）
  autoSoul: true,
  // 本轮自动兑换的只数与妖魄消耗（结果页单列一行）
  soulBuy: { n: 0, soul: 0 },
  // 批命缺普通残页时自动用魂玉换（只换普通档，默认关）
  autoPageBuy: false,
  // 本轮换残页的张数与魂玉消耗（结果页单列一行）
  pageBuy: { n: 0, jade: 0 },
  // 「开始」转入批命直写时保留本轮兑换计数
  soulKeep: false,
  // 入器预览是否计入强化（+15 或宿主实际）与深渊（5 阶或宿主实际），只影响展示
  estPlus: true,
  estAbyss: true,
  // 本轮自检记录：降档清单（运行态，关闭面板后转为「上次」）
  selfCheck: { downgrades: [], live: false },
  // 当前自检问题清单（供面板展示）
  selfIssues: [],
  // 自检清单是否展开
  selfOpen: false,
  // 开跑前自动把「只有普通残页」的目标降为普通
  autoDown: true,
  // 材料筛选折叠区是否展开
  matOpen: false,
  // 计算进度：先画一帧进度条，再让出事件循环做重算
  calcBusy: false,
  calcP: 0,
  // 当前点击固定的 ? 徽标
  tipPin: null,
  // 是否处于「拓印」模式（false = 炼妖方案，true = 拓印清单）
  tuoMode: false,
  // 拓印目标灵器 id（空 = 自动取第一件带妖灵的灵器）
  tuoHost: '',
  // 拓印料档位筛选：all / anc 上古 / primal 太古
  tuoTier: 'all',
  // 拓印料状态筛选：all / ok 可拓印 / no 不可拓印
  tuoState: 'all',
  // 目标灵器过滤：true 只列出至少有 1 件可刻材料的灵器
  tuoOnlyMat: false,
  // 拓印料排序：jade 魂玉升序 / tier 档位 / name 词条名
  tuoSort: 'jade',
  // 当前在拓印页选中的料 id（只用于右侧详情与确认按钮）
  tuoPick: '',
  // 待确认执行的料 id（点了拓印但还没点确认）
  tuoArm: '',
  // 进入待确认的时间戳（强制两次点击之间留出间隔，防双击直接执行）
  tuoArmAt: 0,
  // 拓印执行中（防双击重入）
  tuoBusy: false,
  // 上次拓印执行结束的时间戳（确认按钮冷却，防双击绕过两段确认）
  tuoCool: 0,
  // 拓印操作提示文案
  tuoNote: '',
  // 拓印操作提示类型：good / bad / warn
  tuoNoteKind: '',
  // 不可逆操作的 3 秒确认态：{ act, at, token }（拓印 / 合成 / 入器共用）
  confirm: null,
  // 概率对照实验：是否展开 / 结果 / 执行中
  expOpen: false,
  // 实验结果
  expOut: '',
  // 实验执行中
  expBusy: false,
  // 快照还原失败：进入保护态，模组不再主动存档，避免实验中间态落盘
  expRestoreFail: false,
  // 一键毕业：12 灵技 → 1 契 → 升高级 → 夺魂补鸣 → 入器
  grad: {
    // 是否正在跑
    on: false,
    // 关面板后暂停，等用户回来点「继续毕业」
    paused: false,
    // 当前阶段：ling / qi / up / soul / imbue / done
    phase: '',
    // 下一步定时器
    timer: 0,
    // 停止令牌：停止后已排队的一步直接作废
    tok: 0,
    // 流程中的底子 id（夺魂后会换成新 id）
    baseId: '',
    // 启动时记下的底子名（入器后还能用于汇总）
    name: '',
    // 目标灵技（最多 12 条）
    ling: [],
    // 目标契（1 条，空 = 没有可用契）
    qi: '',
    // 目标鸣（最多 3 条）
    mings: [],
    // 已经拿到 / 已确认拿不到的鸣
    mingDone: [],
    // 拿不到的鸣与原因
    mingFail: [],
    // 已执行动作数（安全阀）
    steps: 0,
    // 灵技/契循环检测：同一「阶段 + 缺口集合」出现次数
    fps: {},
    // 上一次缺口指纹与连续相同次数
    fpLast: '',
    fpRun: 0,
    // 暂停原因（离开过程页 / 关闭面板）
    pauseWhy: '',
    // 残页 / 魂玉 / 成功率不足时的二次确认
    gradAsk: false,
    // 上次确认对应的预算签名
    gradAskKey: '',
    // 本轮消耗：残页 / 高级残页 / 魂 / 魂玉 / 金币
    used: { pages: 0, hi: 0, soul: 0, jade: 0, gold: 0 },
    // 夺魂次数 / 成功 / 失败
    soulTry: 0,
    soulOk: 0,
    soulFail: 0,
    // 停止原因（空 = 正常跑完）
    stop: '',
    // 入器结果（装备名，空 = 没入器）
    imbued: '',
    // 结束汇总快照
    result: null,
    // 最近一次重画时间（节流用）
    paint: 0,
  },
  // 秘境层数：0 = 按目标神兽的最佳层（该界最低的逢十层）；大于 0 时取 max(最佳层, 手填层)
  riftFloor: 0,
  // 自动凑齐资源：单一定时器链（不用 setInterval）
  collect: {
    // 是否在跑
    on: false,
    // 唯一的下一拍定时器
    timer: 0,
    // 开始时间
    startAt: 0,
    // 上次复查时间
    lastCheck: 0,
    // 上次动作
    lastAction: '',
    // 状态文案
    status: '',
    // 结束报告
    report: null,
    // 开始快照
    before: null,
    // 连续开刷失败次数
    fails: 0,
    // 上一次是否在战斗（战斗结束立刻复查）
    wasBusy: false,
    // 内部开刷关面板时不要停
    busyClose: false,
  },
  // 自动凑齐复查间隔（分钟）
  collectMin: 10,
  // 终焉本自动循环：状态全部只在内存里，关面板也继续跑，直到手动停 / 次数到 / 条件失效
  ultra: {
    // 是否正在循环
    on: false,
    // 计划轮数：0 = 持续到手动停止
    count: 1,
    // 已完成轮数
    done: 0,
    // 连续失败轮数（连续 3 轮失败自动停，避免无意义空转）
    fail: 0,
    // 下一步定时器
    timer: 0,
    // 上一拍是否看到 ULTRA.on（用来识别一局的开始与结束）
    seenOn: false,
    // 用户点了停止：当前局打完后不再开下一局
    stopReq: false,
    // 停止原因
    stop: '',
    // 发起循环时的角色存档对象：换角色就停，避免在新角色上继续乱开
    owner: null,
    // 状态一句话（面板展示）
    state: '',
    // 最近一局结果
    last: null,
    // 开始循环时是否已经首通过（首通结局要停一局）
    cleared0: false,
    // 失败也继续（默认开；关掉则一失败就停）
    contFail: true,
    // 自动跳过剧情（默认开；首通结局仍保留）
    skipStory: true,
    // 已自动跳过次数
    skipped: 0,
    // 最近跳过记录（类型 / 标题）
    skipLog: [],
    // 等待剧情 / 弹窗的起始时间与类型（卡住兜底）
    waitSince: 0,
    waitKind: '',
    // 浮动按钮的隐藏定时器
    floatT: 0,
  },
};

/* ---------- 小工具 ---------- */
// 转义 HTML
function ypEsc(s) {
  // 统一转字符串
  return String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
}
// 单次炼妖费用：优先读游戏函数，缺失时退回 2.8.x 的默认值
function ypFuseCostSafe() {
  // 游戏函数存在就用游戏的
  if (typeof yaoFuseCost === 'function') return yaoFuseCost();
  // 兜底：6 魂玉 / 0 金币
  return { jade: 6, gold: 0 };
}
// 调游戏存档：save 缺失时静默跳过
function ypSaveGame() {
  // 快照还原失败的保护态：宁可不存，也不能把实验中间态写进正式档
  if (YP.expRestoreFail) return;
  // 没有存档函数就不做
  if (typeof save !== 'function') return;
  // 交给游戏存档
  save();
  // 本段未存档计数归零
  YP.unsaved = 0;
}
// 清掉炼妖循环的下一步定时器
function ypClearTimer() {
  // 没有定时器就返回
  if (!YP.timer) return;
  // 取消并归零
  clearTimeout(YP.timer); YP.timer = 0;
}
// 当前残页表：账号缺少 yao.pages 时返回空表
function ypPages() {
  // 账号与残页表都在就返回
  if (A && A.yao && A.yao.pages) return A.yao.pages;
  // 兜底空表
  return {};
}
// 保留条数权重表：优先读游戏平衡表，缺失时用内置兜底
function ypRateRows() {
  // 游戏平衡表存在且带权重
  if (typeof YAO_BAL !== 'undefined' && YAO_BAL && YAO_BAL.fuse && YAO_BAL.fuse.r) return YAO_BAL.fuse.r;
  // 兜底权重表
  return YP_R;
}
function ypDur(ms) {
  // 秒
  const s = Math.max(1, Math.round(ms / 1000));
  // 一分钟以内
  if (s < 60) return `${s} 秒`;
  // 分钟 + 秒
  return `${Math.floor(s / 60)} 分${s % 60 ? ` ${s % 60} 秒` : ''}`;
}
// 数字缩写
function ypNum(n) {
  // 非数字
  if (!Number.isFinite(n)) return '0';
  // 大了用万
  if (n >= 1e8) return (n / 1e8).toFixed(2) + '亿';
  // 万
  if (n >= 1e4) return (n / 1e4).toFixed(1) + '万';
  // 原样
  return String(Math.round(n));
}
// 百分比
function ypPct(p) {
  // 太小显示小于 0.01%
  if (!(p > 0)) return '0%';
  // 小于 0.01% 单独处理
  if (p < 1e-4) return '<0.01%';
  // 小于 1% 保留两位
  if (p < .01) return (p * 100).toFixed(2) + '%';
  // 其余一位
  return (p * 100).toFixed(1) + '%';
}
// 展示用词条值：保留 1 位小数，整数去掉 .0（避免 535.5000000000001 这类浮点尾数）
function ypV1(n) {
  // 非数字
  if (!Number.isFinite(n)) return '—';
  // 四舍五入到 1 位
  const r = Math.round(n * 10) / 10;
  // 整数不带小数
  return Number.isInteger(r) ? String(r) : r.toFixed(1);
}
// 是否秘技
function ypIsMi(k) {
  // 游戏判定优先
  if (typeof yaoIsMi === 'function') return yaoIsMi(k);
  // 兜底按前缀
  return String(k).indexOf('x:') === 0;
}
// 目标上限：普通 12、秘技 4，可在配置里改（上限本身不写死）
function ypTgtLimits() {
  // 普通词条上限：配置 > 0 才生效，最多 12
  const basic = Math.min(12, Math.max(1, Math.floor(+YP.tgtMaxBasic || 12)));
  // 秘技上限：配置 > 0 才生效，最多 4（游戏本身也只放 4 条）
  const mi = Math.min(4, Math.max(1, Math.floor(+YP.tgtMaxMi || 4)));
  // 返回
  return { basic, mi };
}
// 一组目标里的普通 / 秘技条数
function ypTgtCount(keys) {
  // 普通
  let basic = 0;
  // 秘技
  let mi = 0;
  // 逐条
  for (const k of (keys || [])) {
    // 秘技 / 普通
    if (ypIsMi(k)) mi++; else basic++;
  }
  // 返回
  return { basic, mi, total: basic + mi };
}
// 还能不能再加这一条（已选中的永远允许，方便取消）
function ypTgtCanAdd(keys, k) {
  // 集合
  const set = keys instanceof Set ? keys : new Set(keys || []);
  // 已在目标里
  if (set.has(k)) return true;
  // 上限
  const L = ypTgtLimits();
  // 计数
  const n = ypTgtCount(set);
  // 秘技 / 普通分别卡
  return ypIsMi(k) ? n.mi < L.mi : n.basic < L.basic;
}
// 批量写入前硬裁：秘技优先保留，普通再按原顺序补齐
function ypTgtClip(keys) {
  // 上限
  const L = ypTgtLimits();
  // 原顺序
  const list = [...(keys || [])];
  // 去重后的原顺序
  const uniq = [];
  // 已见
  const seen = new Set();
  // 逐条去重
  for (const k of list) {
    // 重复跳过
    if (seen.has(k)) continue;
    // 记下
    seen.add(k);
    // 保留顺序
    uniq.push(k);
  }
  // 先保秘技
  const miKeep = new Set(uniq.filter(k => ypIsMi(k)).slice(0, L.mi));
  // 再保普通
  const basicKeep = new Set(uniq.filter(k => !ypIsMi(k)).slice(0, L.basic));
  // 最终保留（按原顺序）
  const keep = uniq.filter(k => miKeep.has(k) || basicKeep.has(k));
  // 被裁掉的
  const skip = uniq.filter(k => !miKeep.has(k) && !basicKeep.has(k));
  // 返回
  return { keep, skip, limits: L };
}

// 秘技家族
function ypFam(k) {
  // 游戏判定优先
  if (typeof yaoMiFam === 'function') return yaoMiFam(k) || '';
  // 兜底只认诀
  return String(k).indexOf('x:j.') === 0 ? 'jue' : '';
}
// 词条显示名
function ypKn(k) {
  // 游戏函数优先
  if (typeof yaoSkName === 'function') return yaoSkName(k);
  // 兜底
  return String(k);
}
// 残页家族名（化 / 契 / 变 / 诀），给搜索用；诀本身是词条目标（x:j.时机.术），只是写的时候走 yaoJuePage
function ypFamName(k) {
  // 诀
  if (ypIsJue(k)) return '诀';
  // 词条化 / 元素化 / 状态化 在游戏里都归「化页」
  if (/^x:(cv|el|as)\./.test(k)) return '化页';
  // 契
  if (/^x:q\./.test(k)) return '契页';
  // 变
  if (/^x:b\./.test(k)) return '变页';
  // 其他
  return '';
}
// 目标大类：basic 基础 / hua 化 / qi 契 / bian 变 / jue 诀 / mi 秘技
function ypTargetKind(k) {
  // 诀先判：ypIsMi 对所有 x: 都为 true，顺序不能反
  if (ypIsJue(k)) return 'jue';
  // 目标 key
  const s = String(k);
  // 化页家族（词条化 / 元素化 / 状态化）
  if (/^x:(cv|el|as)\./.test(s)) return 'hua';
  // 契
  if (/^x:q\./.test(s)) return 'qi';
  // 变
  if (/^x:b\./.test(s)) return 'bian';
  // 鸣：魂天生带的词条，来源是魂不是残页，单独一类
  if (ypIsMing(k)) return 'ming';
  // 其余 x: 都是秘技
  if (ypIsMi(k)) return 'mi';
  // 普通 AFF 词条
  return 'basic';
}
// 目标大类中文名
function ypKindLabel(k) {
  // 分类
  const t = ypTargetKind(k);
  // 映射
  return ({ basic: '基础', hua: '化', qi: '契', bian: '变', jue: '诀', ming: '鸣', mi: '秘技' })[t] || '特殊';
}
// 是否特殊词条（化 / 契 / 变 / 诀 / 秘技）
function ypIsSpecial(k) {
  // 非基础即特殊
  return ypTargetKind(k) !== 'basic';
}
// 特殊词条当前能不能写：诀看 jt+js 两类普通页；其余看自身普通残页
// mingMap：可选的「鸣 -> 魂只数」预统计结果，批量判定时传入以避免逐条扫壶
function ypPickAvail(k, base0, mingMap) {
  // 分类
  const t = ypTargetKind(k);
  // 底子已经带这条：不需要再消耗残页；批量调用时由外部传入，避免重复扫壶
  const base = base0 === undefined ? ypBase() : base0;
  // 命中底子
  if (base && base.sk.some(x => x.k === k && (!ypHiReq(k) || x.hi))) return { ok: true, text: '底子已带', cls: '' };
  // 鸣：来源是魂（夺魂），跟残页无关
  if (t === 'ming') {
    // 壶里带这条鸣的魂有几只：有预统计就直接读，没有才扫壶
    const n = mingMap ? (mingMap.get(k) || 0) : ypMingSoulN(k, base);
    // 有魂就能夺魂，没有只能先去打魂；短文案避免整屏重复长句，完整说明放悬停
    return n > 0
      ? { ok: true, text: `魂 ${n} 只`, cls: '', tip: `壶里带这条鸣的魂 ${n} 只，可当副灵夺魂（每次 25%，失败只损失魂）` }
      : { ok: false, text: '无魂', cls: 'bad', tip: '壶里没有带这条鸣的魂：残页抽不到鸣，先去打一只带这条鸣的魂' };
  }
  // 残页表
  const P = ypPages();
  // 诀：两类页都要有普通档
  if (t === 'jue') {
    // 两类页 key
    const ks = ypJuePageKeys(k);
    // 两类页数量
    const n0 = (P[ks[0]] && P[ks[0]][0]) || 0;
    const n1 = (P[ks[1]] && P[ks[1]][0]) || 0;
    // 可写
    if (n0 > 0 && n1 > 0) return { ok: true, text: `诀页${n0} · 术页${n1}`, cls: '' };
    // 缺哪半
    const miss = n0 <= 0 && n1 <= 0 ? '缺诀页 / 术页' : (n0 <= 0 ? '缺诀页' : '缺术页');
    // 壶里有但没页，提示来源
    const pot = typeof ypPotHas === 'function' && ypPotHas(k);
    // 返回
    return { ok: false, text: `${miss}${pot ? ' · 壶中已有' : ''}`, cls: 'bad' };
  }
  // 化 / 契 / 变 / 秘技：自身普通档残页
  const p = P[k];
  // 数量
  const n = (p && p[0]) || 0;
  // 页名
  const nm = ypFamName(k) || '秘技页';
  // 返回
  return n > 0 ? { ok: true, text: `${nm}${n}`, cls: '' } : { ok: false, text: `缺${nm}`, cls: 'bad' };
}
// 是不是诀词条（x:j.{时机}.{术}，YAO_MI 里 kind=jue；20 时机 × 24 术 = 480 种）
function ypIsJue(k) {
  // 游戏表优先
  const M = (typeof YAO_MI !== 'undefined') ? YAO_MI[k] : null;
  // 表命中按 kind
  if (M) return M.kind === 'jue';
  // 兜底按前缀
  return /^x:j\./.test(String(k));
}
// 诀的时机与术：从 YAO_MI 取，取不到就从 key 拆（x:j.tr.sp）
function ypJueParts(k) {
  // 查表
  const M = (typeof YAO_MI !== 'undefined') ? YAO_MI[k] : null;
  // 命中
  if (M && M.kind === 'jue') return { tr: M.tr, sp: M.sp };
  // 兜底拆 key
  const p = String(k).split('.');
  // x:j.tr.sp 三段
  if (p.length === 3 && p[0] === 'x:j') return { tr: p[1], sp: p[2] };
  // 取不到
  return null;
}
// 一条诀要凑齐需要哪几张页（诀没有 x:j.* 残页，靠 jt 时机页 + js 术页各一张）
function ypJuePageKeys(k) {
  // 拆时机术
  const p = ypJueParts(k);
  // 不是诀返回空
  if (!p) return [];
  // 诀页 + 术页
  return ['jt:' + p.tr, 'js:' + p.sp];
}
// 一条诀能不能凑出来：壶里有妖灵带，或 jt+js 两类页都有普通档（改诀只吃普通残页）
function ypJueHasSource(k) {
  // 壶里有妖灵带就算有来源
  if (typeof ypPotHas === 'function' && ypPotHas(k)) return true;
  // 残页表
  const P = ypPages();
  // 拆开 jt / js
  const ks = ypJuePageKeys(k);
  // 两类页都要有普通档才算能凑出指定组合
  return ks.length === 2 && !!(P[ks[0]] && P[ks[0]][0] > 0 && P[ks[1]] && P[ks[1]][0] > 0);
}
// 枚举全部诀词条 key（从游戏 YAO_MI 取 kind=jue）；读不到表返回空
function ypAllJueKeys() {
  // 表不存在返回空
  if (typeof YAO_MI === 'undefined') return [];
  // 结果
  const out = [];
  // 逐 key
  for (const k of Object.keys(YAO_MI)) {
    // 只留诀
    if (YAO_MI[k].kind === 'jue') out.push(k);
  }
  // 返回
  return out;
}
// 品阶名
function ypKind(kind) {
  // 异色
  if (kind === 2) return '异色';
  // 幼灵
  if (kind === 1) return '幼灵';
  // 野生
  return '野生';
}
// 当前勾的种族要求（传配置时读配置，否则读全局）
function ypSpReq(c) {
  // 目标成品种族优先：种族在入器后不可逆，必须以它为准
  const goal = c ? c.spGoal : YP.spGoal;
  // 指定了目标成品种族就直接当成硬要求
  if (goal) return goal;
  // 没指定才退回手动「限制种族」
  const on = c ? c.useSp : YP.useSp;
  const sp = c ? c.sp : YP.sp;
  // 没启用就是空
  return on && sp ? sp : '';
}
// 五行显示名：0 木 / 1 火 / 2 土 / 3 金 / 4 水
function ypWxName(wx) {
  // 游戏自带的五行名优先（木行 / 火行…）
  if (typeof YAO_WX !== 'undefined' && Array.isArray(YAO_WX) && YAO_WX[wx]) return String(YAO_WX[wx]).replace(/行$/, '');
  // 兜底
  return ['木', '火', '土', '金', '水'][wx] || '';
}
// 一只妖灵的五行：由种族固定（yaoSpecies 的 wx），读不到返回 -1
function ypWxOf(s) {
  // 种族表
  const sp = s && typeof yaoSpecies === 'function' ? yaoSpecies()[s.sp] : null;
  // 有效就返回
  return sp && Number.isFinite(sp.wx) ? sp.wx : -1;
}
// 五行过滤：传配置时读配置，否则读全局；不限直接通过
function ypWxOk(s, c) {
  // 期望五行
  const w = c && Number.isFinite(c.wx) ? c.wx : YP.wx;
  // 不限
  if (!(w >= 0)) return true;
  // 读不到五行的不拦（避免老存档里种族表缺字段时全被筛掉）
  const act = ypWxOf(s);
  // 未知放行
  if (act < 0) return true;
  // 比对
  return act === w;
}
// 种族 + 五行过滤统一入口
function ypRaceOk(s, c) {
  // 种族
  const sp = ypSpReq(c);
  // 有种族要求：种族已经唯一确定五行，不再叠加五行过滤，避免旧五行值把候选筛空
  if (sp) return s.sp === sp;
  // 没有种族要求时才看五行
  return ypWxOk(s, c);
}
// 单条目标是否需要高级：全局开关 + 逐条例外（秘技永远不需要）
function ypHiReq(k, c) {
  // 秘技没有高级
  if (ypIsMi(k)) return false;
  // 开关与例外集
  const onlyHi = c ? c.onlyHi : YP.onlyHi;
  const loSet = c ? c.loSet : YP.loSet;
  const hiSet = c ? c.hiSet : YP.hiSet;
  // 只认高级时，除非这条被标成「普通即可」；否则只认被标成「要高级」的
  return onlyHi ? !loSet.has(k) : hiSet.has(k);
}
// 把还没单独标档位的已勾词条固定为它当前的实际档位，保证切换全局开关时不漂移
function ypPinTiers() {
  // 逐条目标
  for (const k of YP.targets) {
    // 已经明确档位的不动
    if (YP.loSet.has(k) || YP.hiSet.has(k)) continue;
    // 按当前实际档位补记，不改变它的判定结果
    if (YP.onlyHi) YP.hiSet.add(k); else YP.loSet.add(k);
  }
}
// 画押结构：当前游戏里 lock 是单个词条 key 或 null；这里兼容数组，避免版本变化后判定失效
function ypLockKeys(s) {
  // 取值
  const v = s && s.lock;
  // 没画押
  if (!v) return [];
  // 数组形式（未来可能多锁）
  if (Array.isArray(v)) return v.filter(k => typeof k === 'string' && k);
  // 单个 key
  return typeof v === 'string' ? [v] : [];
}
// 还能被批命顶掉的词条数：0 表示全锁、批命无法改写
function ypUnlockedN(s) {
  // 没词条
  if (!s || !Array.isArray(s.sk) || !s.sk.length) return 0;
  // 画押 key 集合
  const locked = new Set(ypLockKeys(s));
  // 逐条数没锁的
  return s.sk.filter(x => !locked.has(x.k)).length;
}
// 单条目标是否满足
function ypHit(s, k, onlyHi) {
  // 秘技没有高级之分
  const mi = ypIsMi(k);
  // 逐条需求：传进来的全局开关 + 逐条例外
  const needHi = mi ? false : (onlyHi ? !YP.loSet.has(k) : YP.hiSet.has(k));
  // 找这条词条
  return s.sk.some(x => x.k === k && (!needHi || x.hi));
}
// 妖灵是否达成词条目标
function ypMatch(s, onlyHi, spReq) {
  // 种族要求：有种族时种族已经唯一确定五行
  if (spReq) {
    // 种族不符
    if (s.sp !== spReq) return false;
  }
  // 没有种族要求时才看五行
  else if (!ypWxOk(s)) return false;
  // 逐条目标（所有目标都参与判定）
  for (const k of ypT()) if (!ypHit(s, k, onlyHi)) return false;
  // 品阶要求
  if (YP.kindMin >= 0 && s.kind < YP.kindMin) return false;
  // 资质要求：只看目标词条对应的维度
  if (!ypAptGate(s)) return false;
  // 全部满足
  return true;
}
// 一只身上已带几条目标（尊重逐条档位）
function ypMateHitN(s) {
  // 计数
  let n = 0;
  // 逐条
  for (const k of ypT()) if (ypHit(s, k, YP.onlyHi)) n++;
  // 返回
  return n;
}
// 一条目标现在拿不拿得到：底子 / 残页 / 魂 / 可用材料任一条路有
function ypReach(k) {
  // 秘技没有高级之分
  const mi = ypIsMi(k);
  // 这只身上有没有
  const on = s => !!s && s.sk.some(x => x.k === k && (!ypHiReq(k) || x.hi));
  // 当前主灵
  const bid = YP.baseId || (YP.result && YP.result.child.id);
  // 找出来
  const b = bid ? yaoFind(bid) : null;
  // 主灵已有
  if (on(b)) return true;
  // 诀：jt+js 两类页都有普通档（或壶里有妖灵带）就算有来源，批命走 yaoJuePage 能凑出来
  if (ypIsJue(k) && ypJueHasSource(k)) return true;
  // 有该条所需档位的残页也算有来源（批命能直接写上去）
  const pg = (A.yao && A.yao.pages) ? A.yao.pages[k] : null;
  if (pg && (pg[ypHiReq(k) ? 1 : 0] || 0) > 0) return true;
  // 鸣：壶里有可夺魂的魂也算有来源（魂不算普通材料，走夺魂）
  if (ypMingSrcN(k, b) > 0) return true;
  // 任意可用材料有
  return A.yao.pot.some(s => s !== b && ypMatOk(s, b || { id: '' }) && on(s));
}
// 参与判定的目标（传配置时读配置快照）
function ypT(c) {
  // 返回全部目标
  return c ? c.targets : [...YP.targets];
}
// 全壶覆盖：目标能不能靠多轮炼妖逐步合并出来
function ypCoverage() {
  // 主灵
  const base = ypBase();
  // 参与判定的目标
  const T = ypT();
  // 全壶出现过的词条（不管高级 / 收藏 / 魂 / 筛选）：key -> {hi 最高, ids 来源}
  const all = new Map();
  // 符合当前条件（只认高级 / 种族过滤）的词条：key -> hi
  const union = new Map();
  // 收一只的某条词条
  const add = s => {
    // 空
    if (!s) return;
    // 逐条
    for (const x of s.sk) {
      // 全壶记录
      const o = all.get(x.k) || { hi: 0, ids: [] };
      // 高级取最大
      o.hi = Math.max(o.hi, x.hi || 0);
      // 记来源
      if (o.ids.indexOf(s.id) < 0) o.ids.push(s.id);
      // 写回
      all.set(x.k, o);
    }
  };
  // 先扫全壶：这一段只回答「壶里有没有」，不能被材料筛选影响
  for (const s of A.yao.pot) add(s);
  // 能当来源的（主灵 + 可用材料）再算并集
  const addSrc = s => {
    // 空
    if (!s) return;
    // 逐条
    for (const x of s.sk) {
      // 只认高级但这条是普通（逐条判断）
      if (ypHiReq(x.k) && !x.hi) continue;
      // 条件满足
      union.set(x.k, Math.max(union.get(x.k) || 0, x.hi || 0));
    }
  };
  // 主灵
  addSrc(base);
  // 可用材料
  const mats = base ? ypMats(base) : [];
  // 累加
  for (const s of mats) addSrc(s);
  // 拿不到的目标
  const lack = T.filter(k => !union.has(k));
  // 全壶谁带（给建议用）
  const holders = new Map();
  // 逐条缺口
  for (const k of lack) {
    // 全壶记录
    const o = all.get(k);
    // 记来源种族
    holders.set(k, o ? o.ids.map(id => { const s = yaoFind(id); return s ? s.sp : ''; }).filter(Boolean) : []);
  }
  // 返回
  return { base, mats, all, union, lack, holders };
}
// 词条分组：off 攻击 / def 防御 / fx 特效
function ypCat(k) {
  // 秘技都算特效
  if (ypIsMi(k)) return 'fx';
  // 词条表
  const a = typeof AFF !== 'undefined' ? AFF[k] : null;
  // 按游戏分类
  return (a && a.cat) || 'fx';
}
// 词条类别 → 资质维度：0 攻资 / 1 御资 / 2 灵资（与 yao.js yaoLine 的 cat 映射一致）
const YP_CAT_DIM = { off: 0, def: 1, fx: 2 };
// 目标维度缓存：同一组目标词条只算一次（目标数组顺序不影响结果）
let ypAptDimKey = '', ypAptDimVal = null;
// 目标词条真正用到的资质维度（只校验这些维度，其余维度用户填了也不管）
function ypAptDims(keys) {
  // 缓存键：排序后的目标集合
  const ck = (keys || []).slice().sort().join(',');
  // 命中
  if (ck === ypAptDimKey && ypAptDimVal) return ypAptDimVal;
  // 维度集合
  const set = new Set();
  // 逐条目标
  for (const k of keys || []) {
    // 词条类别对应的维度，未知类别按灵资（yaoLine 的 else 分支）
    const d = YP_CAT_DIM[ypCat(k)];
    // 记下
    set.add(Number.isFinite(d) ? d : 2);
  }
  // 写缓存
  ypAptDimKey = ck; ypAptDimVal = set;
  // 返回
  return set;
}
// 资质门槛：s 或给定的资质数组；只查目标词条对应的维度
function ypAptGate(s, apt, c) {
  // 资质数组
  const a = apt || (s && s.apt) || null;
  // 没数据就不拦
  if (!a) return true;
  // 资质下限
  const lim = c ? c.aptMin : YP.aptMin;
  // 逐个维度
  for (const i of ypAptDims(ypT(c))) {
    // 这个维度设了下限且不达标
    if (lim[i] && !(a[i] >= lim[i])) return false;
  }
  // 通过
  return true;
}
// 选型参考 ilvl：只比较相对高低，与宿主无关（yaoLine 里 ilvl 只做整体缩放，不改排序）
// 版本假设：2.8.x 用 100 做参照；游戏若改公式，只需要看相对排序是否仍成立
const YP_VILVL = 100;
// 给定资质/成长时，目标词条的裸值合计：直接调游戏 yaoLine，不另写数值公式
function ypValSum(apt, g, keys) {
  // 没有游戏函数就算不出来
  if (typeof yaoLine !== 'function') return 0;
  // 合计
  let n = 0;
  // 逐条（秘技不产生词条，跳过）
  for (const k of keys || []) {
    // 词条表里没有就跳过
    if (ypIsMi(k) || typeof AFF === 'undefined' || !AFF[k]) continue;
    // 取一条普通档的值
    try { n += yaoLine({ k, hi: 0 }, { apt, g }, YP_VILVL).v; } catch (e) { /* 词条表异常就不计 */ }
  }
  // 返回
  return n;
}
// 基准值缓存：目标集合不变就不重算（资质 1300 / 成长 1.00 的对照）
let ypValKey = '', ypValBase = 0;
// 基准合计
function ypValBaseSum(keys) {
  // 缓存键
  const kk = (keys || []).join('|');
  // 命中缓存
  if (kk === ypValKey && ypValBase > 0) return ypValBase;
  // 重算并写缓存
  ypValBase = ypValSum([1300, 1300, 1300], 1, keys);
  ypValKey = kk;
  // 返回
  return ypValBase;
}
// 数值系数（1 = 资质 1300 / 成长 1.00）：只用于选型排序
function ypValF(apt, g, keys) {
  // 基准
  const b = ypValBaseSum(keys);
  // 没有基准（目标为空 / 词条表读不到）就退回成长
  return b > 0 ? ypValSum(apt, g, keys) / b : g;
}
// 资质硬顶：clamp(apt/1300, .7, 1.2) 的上界；优先读 YAO_BAL.line，读不到再用 2.8.x 的兜底
const YP_APT_CAP = (() => {
  // 游戏平衡
  const L = (typeof YAO_BAL !== 'undefined' && YAO_BAL && YAO_BAL.line) || {};
  // 基准资质
  const apt = Number.isFinite(L.apt) ? L.apt : 1300;
  // 上界系数
  const hi = Number.isFinite(L.aptHi) ? L.aptHi : 1.2;
  // 返回
  return apt * hi;
})();
// 资质增量满分线：系数上下限之差（默认 1.2 − 0.7），单维从下限涨到上限正好拿满
const APT_GAIN_MAX = (() => {
  // 游戏平衡
  const L = (typeof YAO_BAL !== 'undefined' && YAO_BAL && YAO_BAL.line) || {};
  // 下界系数
  const lo = Number.isFinite(L.aptLo) ? L.aptLo : .7;
  // 上界系数
  const hi = Number.isFinite(L.aptHi) ? L.aptHi : 1.2;
  // 返回
  return hi - lo;
})();
// 单词条上限：高级 cap×1.25，普通 cap
function ypAffCap(k, hi) {
  // 词条表
  const A = typeof AFF !== 'undefined' ? AFF[k] : null;
  // 有 cap 才封顶，其余返回无穷
  return A && A.cap ? A.cap * (hi ? 1.25 : 1) : Infinity;
}
// 单词条参考分母：按 yaoLine 的裸值公式直接算，绕开 min(v, cap×1.25) 截断
function ypValDen(k, hi) {
  // 词条表
  const A0 = typeof AFF !== 'undefined' ? AFF[k] : null;
  // 没有基础值函数就算不出来
  if (!A0 || typeof A0.f !== 'function') return 0;
  // 数值平衡
  const L = (typeof YAO_BAL !== 'undefined' && YAO_BAL.line) || {};
  // 档位系数：普通 .45 / 高级 .7
  const tier = Array.isArray(L.tier) ? (Number(L.tier[hi ? 1 : 0]) || 0) : (hi ? .7 : .45);
  // 固定倍率（与 yaoLine 的 court 一致，兜底 1.43）
  const court = Number.isFinite(L.court) ? L.court : 1.43;
  // 资质顶格 1.2 × 成长满分 1.5
  return A0.f(YP_VILVL) * court * tier * 1.2 * 1.5;
}
// 成长敏感度加权后的目标数值分：0–1，越高越好（传配置时读配置）
function ypValHead(apt, g, keys, c) {
  // 没有游戏函数就无法估值
  if (typeof yaoLine !== 'function') return 0;
  // 有效条数与合计
  let n = 0, sum = 0;
  // 逐条目标
  for (const k of keys || []) {
    // 有效目标 = 词条表里存在的条目；秘技不计入分子也不计入分母
    if (!AFF || !AFF[k]) continue;
    // 逐条实际档位
    const hi = ypHiReq(k, c) ? 1 : 0;
    // 当前候选的值（这里保留 yaoLine 的 min(v, cap×1.25) 截断，代表实际能吃到多少）
    const v = yaoLine({ k, hi }, { apt, g }, YP_VILVL).v;
    // 该条上限
    const capV = ypAffCap(k, hi);
    // 剩余空间：0 = 已顶格
    const room = capV === Infinity ? 1 : Math.max(0, (capV - v) / capV);
    // 封顶项保留 0.15 权重，剩余空间不足 25% 时线性降权
    const w = 0.15 + 0.85 * Math.min(1, room / 0.25);
    // 归一化分母：统一用「资质 1.2 × 成长 1.5」的裸值参考，不受 cap 截断影响
    const den = ypValDen(k, hi);
    // 分母无效时该条记 0，不参与平均
    if (!(den > 0) || !Number.isFinite(den)) continue;
    // 累加
    sum += w * v / den;
    // 有效条数
    n++;
  }
  // 平均，避免目标条数变化时分数尺度漂移；全是秘技 / 词条表读不到时返回 0
  return n ? sum / n : 0;
}
// 同一遍遍历同时算「旧口径合计」与「加权数值分」：避免同一候选重复调 yaoLine（传配置时读配置）
function ypValPair(apt, g, keys, c) {
  // 旧口径基准
  const b = ypValBaseSum(keys);
  // 旧口径合计 / 加权合计 / 有效条数
  let raw = 0, sum = 0, n = 0;
  // 逐条目标
  for (const k of keys || []) {
    // 词条表里没有 / 秘技：两边都不计
    if (typeof yaoLine !== 'function' || ypIsMi(k) || typeof AFF === 'undefined' || !AFF[k]) continue;
    // 逐条实际档位
    const hi = ypHiReq(k, c) ? 1 : 0;
    // 普通档裸值（旧口径用）
    const v0 = yaoLine({ k, hi: 0 }, { apt, g }, YP_VILVL).v;
    // 旧口径累加
    raw += v0;
    // 需要高级时再算一次，否则复用
    const v = hi ? yaoLine({ k, hi }, { apt, g }, YP_VILVL).v : v0;
    // 上限、剩余空间与权重
    const capV = ypAffCap(k, hi);
    // 0 = 已顶格
    const room = capV === Infinity ? 1 : Math.max(0, (capV - v) / capV);
    // 封顶项保留 0.15 权重
    const w = 0.15 + 0.85 * Math.min(1, room / 0.25);
    // 裸值分母
    const den = ypValDen(k, hi);
    // 分母无效就跳过
    if (!(den > 0) || !Number.isFinite(den)) continue;
    // 加权累加
    sum += w * v / den;
    // 有效条数
    n++;
  }
  // 旧口径：没有基准时退回成长；加权分：没有有效条目为 0
  return { val: b > 0 ? raw / b : g, head: n ? sum / n : 0 };
}
// 是否使用成长优先口径（传配置时读配置）
function ypScoreNew(c) {
  // 口径
  const mode = c ? c.scoreMode : YP.scoreMode;
  // 默认成长优先，显式 legacy 才回退
  return mode !== 'legacy';
}
// 资质折算系数：夹在 .7–1.2
function ypAptF(v) {
  // 与 yaoLine 的 clamp 一致
  return Math.min(1.2, Math.max(.7, v / 1300));
}
// 炼妖后的成长期望分：0–1
function ypGGain(base, mate) {
  // 孩子 50/50 取父母成长
  const g = (base.g + mate.g) / 2;
  // 以 1.5 为满分：1.5 是理论最优（成长无硬顶，链式炼妖可达），不是「当前可达」
  // 单次选材父母最高约 1.5 + 1.22 → 期望 1.36 → 本项约 0.907；满分必须靠链式炼妖
  // 不要把分母改成「当前可达」：那会让分数随底子浮动，且新增高成长材料时老组合倒退
  return Math.min(1, Math.max(0, g / 1.5));
}
// 成长下限分：双亲都高才不会掉回去
function ypGFloo(base, mate) {
  // 取较低那只
  const g = Math.min(base.g, mate.g);
  // 1.3 以上视为满分
  return Math.min(1, Math.max(0, g / 1.3));
}
// 资质项得分：按最终期望系数给分（期望相对下限 0.7 的进度），不按增量（传配置时读配置）
function ypAptGain(base, mate, c) {
  // 门槛与目标：传配置时读配置，否则读全局
  const lim = c ? c.aptMin : YP.aptMin;
  // 有效维度：目标词条映射到的维度 ∩ 用户填了门槛的维度
  const dims = [...ypAptDims(ypT(c))].filter(i => lim[i] > 0);
  // 一维都没填，该项记 0
  if (!dims.length) return 0;
  // 炼妖后的期望资质
  const a = ypFuseApt(base.apt, mate.apt);
  // 逐维累加「期望 − 下限」
  let s = 0;
  // 逐维
  for (const i of dims) s += Math.max(0, ypAptF(a[i]) - .7);
  // 按有效维度数平均，再按 0.7→1.2 的全幅归一
  return Math.min(1, Math.max(0, s / dims.length / APT_GAIN_MAX));
}
// 词条池重合分：目标里双亲能提供的比例（含档位；传配置时读配置）
function ypPoolHit(base, mate, keys, c) {
  // 目标列表
  const T = keys || ypT(c);
  // 命中数
  let n = 0;
  // 逐条
  for (const k of T) {
    // 该条是否需要高级
    const needHi = ypHiReq(k, c);
    // 判断一只身上有没有
    const on = s => !!s && s.sk.some(x => x.k === k && (!needHi || x.hi || ypIsMi(k)));
    // 双亲任一满足
    if (on(base) || on(mate)) n++;
  }
  // 目标总数为 0 时记 0，避免除零
  const r = T.length > 0 ? n / T.length : 0;
  // 夹到 0–1
  return Math.min(1, Math.max(0, r));
}
// 材料综合分：成长期望 35% + 成长下限 25% + 资质增量 25% + 池重合 15%（四项各自夹在 0–1；传配置时读配置）
function ypMateScore(base, mate, keys, c) {
  // 没有底子按材料自身算
  if (!base) return 0;
  // 加权
  return ypGGain(base, mate) * .35 + ypGFloo(base, mate) * .25 + ypAptGain(base, mate, c) * .25 + ypPoolHit(base, mate, keys, c) * .15;
}
// 覆盖 + 数值的排序键：默认命中数优先；显式开启 allowCoverLoss 后才让成长分压过少一条
function ypRankKey(hit, score) {
  // 默认：命中数第一，同命中才比成长分
  if (!YP.allowCoverLoss) return [hit, score];
  // 显式开启：成长分第一，命中数只做平手键
  return [score, hit];
}
// 数组键降序比较：a 是否严格优于 b（只比较数值项）
function ypKeyGt(a, b) {
  // 逐项比较，遇到差值足够大的就定胜负
  for (let i = 0; i < a.length; i++) if (Math.abs(a[i] - b[i]) > 1e-9) return a[i] > b[i];
  // 完全相等
  return false;
}
// 资质与炼妖期望：按维度拆成独立小段，格式「攻 当前→期望·期望系数(+距顶格)」
function ypAptExpParts(apt, mateApt) {
  // 当前资质
  const a = apt || [0, 0, 0];
  // 炼妖后期望资质（材料缺省时等于当前）
  const e = ypFuseApt(a, mateApt || null);
  // 目标涉及的维度
  const ds = [...ypAptDims(ypT())];
  // 没有目标就展示三维
  const use = ds.length ? ds : [0, 1, 2];
  // 维度名
  const nm = ['攻', '御', '灵'];
  // 没有材料就没有炼妖期望，只显示当前值与系数
  if (!mateApt) return use.map(i => `${nm[i]} ${a[i] || 0}·${ypAptF(a[i] || 0).toFixed(3)}`);
  // 逐维拼接
  return use.map(i => {
    // 期望值
    const v = e[i] || 0;
    // 顶格标记：顶格优先，未顶格给距离
    const tag = v >= YP_APT_CAP ? '已顶格' : `+${Math.max(0, Math.ceil(YP_APT_CAP - v))}`;
    // 当前 → 期望·期望系数（顶格标记）
    return `${nm[i]} ${a[i] || 0}→${v}·${ypAptF(v).toFixed(3)}(${tag})`;
  });
}
// 资质分段渲染：每维一个不可断行的小块，块间用竖线分隔，外层可整块换行
function ypAptSpans(parts) {
  // 逐段包 span
  return (parts || []).map(p => `<span style="display:inline-block;white-space:nowrap">${ypEsc(p)}</span>`).join('<span style="color:#5b5668">|</span>');
}
// 分项得分一行：资质项 · 成长项 · 综合（综合取排序用的同一个 ypMateScore）
function ypScoreLine(base, mate) {
  // 资质项
  const a = ypAptGain(base, mate);
  // 成长项
  const g = ypGGain(base, mate);
  // 综合分：与排序同一函数，UI 里不另算
  const t = ypMateScore(base, mate, ypT());
  // 综合为 0（无有效目标等边界）不显示 0.000
  const ts = t > 0 ? t.toFixed(3) : '—';
  // 拼接
  return `资质项 ${a.toFixed(3)} · 成长项 ${g.toFixed(3)} · 综合 ${ts}`;
}
// 炼妖后的期望资质：原版每维 R(较低×lo, 较高×hi)（yao.js:300）
function ypFuseApt(a, b) {
  // 炼妖平衡
  const F = (typeof YAO_BAL !== 'undefined' && YAO_BAL.fuse) || {};
  // 下限系数
  const lo = Number.isFinite(F.lo) ? F.lo : .95;
  // 上限系数
  const hi = Number.isFinite(F.hi) ? F.hi : 1.03;
  // 逐维取区间中点
  return a.map((v, i) => {
    // 材料这一维
    const m = b && Number.isFinite(b[i]) ? b[i] : v;
    // 区间中点
    return Math.round((Math.min(v, m) * lo + Math.max(v, m) * hi) / 2);
  });
}
// 炼妖后的期望成长：原版 50/50 取一只（异色 +0.04 走抽签，这里取均值）
const ypFuseG = (a, b) => (a + (Number.isFinite(b) ? b : a)) / 2;
// 合成后的期望资质：原版取三只最大 ×1.00~1.05（yao.js:653）
function ypSynthApt(mats) {
  // 合成乘数区间
  const B = (typeof YAO_BAL !== 'undefined' && YAO_BAL.synth) || {};
  // 下限（兜底 1.00）
  const m0 = B.mul && Number.isFinite(B.mul[0]) ? B.mul[0] : 1;
  // 上限（兜底 1.05）
  const m1 = B.mul && Number.isFinite(B.mul[1]) ? B.mul[1] : 1.05;
  // 逐维取三只最大 × 区间中点
  return [0, 1, 2].map(i => Math.min(3000, Math.round(Math.max(...mats.map(m => m.apt[i] || 0)) * ((m0 + m1) / 2))));
}
// 合成后的期望成长：原版取三只最大（yao.js:654）
const ypSynthG = mats => Math.min(1.5, Math.max(...mats.map(m => m.g || 1)));

/* ---------- 库存扫描 ---------- */
// 壶里的词条统计
function ypAffixStat() {
  // key -> {n 总数, hi 高级数}
  const m = new Map();
  // 扫一遍壶
  for (const s of A.yao.pot) {
    // 逐条
    for (const x of s.sk) {
      // 取旧值
      const o = m.get(x.k) || { n: 0, hi: 0 };
      // 总数加一
      o.n++;
      // 高级再加
      if (x.hi) o.hi++;
      // 写回
      m.set(x.k, o);
    }
  }
  // 返回
  return m;
}
// 是不是「魂」（打法首领掉的那种，带「鸣」；游戏里 yaoIsSoul 读种族表的 ming 标记）
function ypIsSoul(s) {
  // 游戏判定优先
  if (typeof yaoIsSoul === 'function') return !!yaoIsSoul(s);
  // 兜底：名称带「之魂」
  return !!(s && String(s.sp).indexOf('之魂') >= 0);
}
// 成长是否达标（教程建议线 1.10；传配置时读配置）
function ypGrowthOk(s, c) {
  // 下限
  const gMin = c ? c.gMin : YP.gMin;
  // 没设下限就都算达标
  if (!(gMin > 0)) return true;
  // 比下限低
  return !!(s && s.g + 1e-9 >= gMin);
}
// 材料成长权重：0 达标 / 1 不达标（只降权时用来排在后面）
function ypGrowthPen(s, c) {
  // 硬排除已经走不到这里
  return ypGrowthOk(s, c) ? 0 : 1;
}
// 材料是否可用（默认不消耗收藏 / 誓约 / 魂 / 画押；魂需显式开启；传配置时读配置）
function ypMatOk(s, base, c) {
  // 空、自己都不行
  if (!s || !base || s.id === base.id) return false;
  // 游戏自己的批量规则已经排除收藏、誓约、魂
  if (typeof yaoFuseOk === 'function' && !yaoFuseOk(s)) return false;
  // 画押过的材料太贵，不吃
  if (s.lock) return false;
  // 魂默认不作为炼妖材料：教程里魂是毕业的种子；高级设置里显式开启才会被消耗
  if (!(c ? c.allowSoul : YP.allowSoul) && ypIsSoul(s)) return false;
  // 成长硬门槛
  if ((c ? c.gHard : YP.gHard) && !ypGrowthOk(s, c)) return false;
  // 种族 / 五行过滤
  if (!ypRaceOk(s, c)) return false;
  // 通过
  return true;
}
// 可用材料列表（传配置时读配置）
function ypMats(base, c) {
  // 结果
  const out = [];
  // 扫壶
  for (const s of A.yao.pot) if (ypMatOk(s, base, c)) out.push(s);
  // 返回
  return out;
}
// 壶指纹缓存：不是时间窗口，靠显式失效（每次真正改壶 + 每次重画的 id 集合哈希兜底）
let ypPotSigGen = 1, ypPotSigCk = '', ypPotSigVal = '', ypPotSigArr = null;
// 标记壶状态已变：下一次取指纹重算
function ypPotDirty() { ypPotSigGen++; }
// 上次重画时看到的壶 id 集合哈希
let ypPotTouchFull = '';
// 单只妖灵参与指纹的串：ypPotSig 与 ypPotTouch 共用，防止两处口径漂移
function ypPotLine(s) {
  // 资质兜底
  const apt = Array.isArray(s.apt) ? s.apt.join('.') : '';
  // 词条兜底
  const sk = Array.isArray(s.sk) ? s.sk.map(x => x.k + (x.hi ? 1 : 0)).join('.') : '';
  // 这一只的可变状态
  return `${s.id},${s.keep ? 1 : 0}${s.bind ? 1 : 0}${s.lock ? 1 : 0},${apt},${s.g},${s.kind},${sk}`;
}
// 兜底失效：静态浏览时按全字段哈希（5000 只约 1-2ms），运行态只按 id 集合（约 0.5ms）
// 运行态改词条只来自本模组（批命直写），会显式置脏，不必每帧全量扫描
// 静态态覆盖面板外改字段（收藏 / 画押 / 词条 / 资质 / 成长），id 集合不变也能发现
function ypPotTouch() {
  // 壶
  const pot = (A.yao && A.yao.pot) || [];
  // 是否校验全字段：非运行态才做，避免运行期间每帧多花 1-2ms
  const fullFields = !YP.running;
  // FNV 初值
  let h = 2166136261;
  // 逐只
  for (let i = 0; i < pot.length; i++) {
    // 这一只参与哈希的串
    const t = fullFields ? ypPotLine(pot[i]) : String(pot[i].id);
    // 逐字符混入
    for (let j = 0; j < t.length; j++) h = Math.imul(h ^ t.charCodeAt(j), 16777619) >>> 0;
  }
  // 长度 + 哈希
  const full = `${pot.length}:${h.toString(36)}`;
  // 没变
  if (full === ypPotTouchFull) return;
  // 记下
  ypPotTouchFull = full;
  // 置脏
  ypPotDirty();
}
// 壶指纹：逐只混入 id / 收藏 / 誓约 / 画押 / 资质 / 成长 / 品阶 / 词条
// 5000 只规模下只做一次线性扫描，比「按 id 重排一次」便宜；同数量替换也能正确失效
function ypPotSig() {
  // 代数 + 长度都没变才复用；任一处变动都重算
  const ck = `${ypPotSigGen}:${A.yao.pot.length}`;
  // 命中缓存（代数、长度、数组引用都没变）
  if (ck === ypPotSigCk && A.yao.pot === ypPotSigArr) return ypPotSigVal;
  // FNV 初值
  let h = 2166136261;
  // 逐只
  for (const s of A.yao.pot) {
    // 这一只的可变状态（与失效检测共用同一构造）
    const t = ypPotLine(s);
    // 逐字符混入
    for (let i = 0; i < t.length; i++) h = Math.imul(h ^ t.charCodeAt(i), 16777619) >>> 0;
  }
  // 长度 + 哈希，减少碰撞歧义
  ypPotSigVal = `${A.yao.pot.length}:${h.toString(36)}`;
  // 记下代数 / 数组引用
  ypPotSigCk = ck; ypPotSigArr = A.yao.pot;
  // 返回
  return ypPotSigVal;
}
// 底子「杂技」：不在目标里的灵技 / 秘技条数
// 杂灵技还能靠写目标时被顶掉；杂秘技会永久占格，直接压缩鸣位
function ypBaseJunk(s, T0) {
  // 目标
  const T = T0 || ypT();
  // 目标集合
  const set = new Set(T);
  // 没底子
  if (!s) return { ling: 0, mi: 0, junk: 0, locked: 0, clean: true };
  // 分类计数
  let ling = 0, mi = 0, locked = 0;
  // 逐条看底子词条
  for (const x of (s.sk || [])) {
    // 是目标就不算杂
    if (set.has(x.k)) continue;
    // 灵技 / 秘技分开数
    if (ypIsMi(x.k)) mi++; else ling++;
    // 画押的杂技不能被批命顶掉
    if (s.lock === x.k) locked++;
  }
  // 返回
  return { ling, mi, junk: ling + mi, locked, clean: ling + mi === 0 };
}
// 底子档位：0 = 带目标秘技且没有非目标秘技（最优先：能省目标，又不白占格）
// 1 = 本身没有秘技（次优：不额外占格）
// 2 = 带非目标秘技（永久占格，命中再多也排在最后）
function ypBaseTier(s, T0) {
  // 目标
  const T = T0 || ypT();
  // 目标集合
  const set = new Set(T);
  // 有没有秘技 / 有没有目标秘技 / 有没有非目标秘技
  let any = false, hit = false, junk = false;
  // 扫底子秘技
  for (const x of (s && s.sk) || []) {
    // 不是秘技
    if (!ypIsMi(x.k)) continue;
    // 有秘技
    any = true;
    // 在目标里：能省一条目标
    if (set.has(x.k)) hit = true;
    // 不在目标里：会永久占格，直接降档
    else junk = true;
  }
  // 带非目标秘技最差，无论是否同时带目标秘技
  if (junk) return 2;
  // 无秘技次之
  if (!any) return 1;
  // 带目标秘技且没有非目标秘技最优先
  return 0;
}
// 底子能不能放下全部目标：把自带非目标秘技也计入槽位预算
// 和 ypBookRatchet 的口径一致：诀可原地改写的不新增秘技格
function ypBaseFits(s, T0) {
  // 没底子
  if (!s) return false;
  // 目标
  const T = T0 || ypT();
  // 格子上限与秘技上限：都按游戏实际口径
  const cap = ypCapN(s);
  const miCap = ypMiCap(s);
  // 底子现有秘技 key（含非目标秘技，它们不能被顶掉）
  const baseMi = (s.sk || []).filter(x => ypIsMi(x.k)).map(x => x.k);
  // 底子已有目标 / 还缺的目标（尊重逐条高级档位）
  const has = T.filter(k => ypHit(s, k, YP.onlyHi));
  const miss = T.filter(k => !ypHit(s, k, YP.onlyHi));
  // 底子现有的诀条数
  const jueBase = (s.sk || []).filter(x => ypIsJue(x.k)).length;
  // 已命中的诀目标（这些诀已被目标占用，不能再拿来改）
  const jueHit = has.filter(k => ypIsJue(k)).length;
  // 可原地改写的空余诀
  const jueSpare = Math.max(0, jueBase - jueHit);
  // 缺的诀目标
  const jueMiss = miss.filter(k => ypIsJue(k)).length;
  // 需要新增的诀格：能靠空余诀改写的不占新格
  const jueNew = Math.max(0, jueMiss - jueSpare);
  // 缺的非诀秘技条数
  const miMiss = miss.filter(k => ypIsMi(k) && !ypIsJue(k)).length;
  // 最终秘技条数：底子全部秘技 + 新增诀格 + 新增非诀秘技
  const miFinal = baseMi.length + jueNew + miMiss;
  // 最终占格：缺的灵技 + 最终秘技
  const slotNeed = miss.filter(k => !ypIsMi(k)).length + miFinal;
  // 放得下才进候选
  return miFinal <= miCap && slotNeed <= cap;
}
// 底子候选缓存键 / 结果：同一壶状态与目标下只排一次
let ypBasesCk = '', ypBasesOut = null;
// 底子候选：带目标秘技（且无非目标秘技）→ 无秘技 → 带非目标秘技，再比杂技 / 命中 / 数值
// 放不下全部目标（含底子自带非目标秘技）的底子直接不进候选
function ypBases() {
  // 壶状态 + 目标（含逐条档位）+ 选材口径（允许少命中 / 旧口径 / 魂可当材料都会改变排序）
  const ck = ypPotSig() + '|' + ypTargetSig(YP.targets, YP.onlyHi, YP.loSet, YP.hiSet) + '|' + (YP.allowCoverLoss ? 1 : 0) + (YP.allowSoul ? 1 : 0) + '|' + YP.scoreMode + '|wx' + YP.wx + '|' + ypSpReq();
  // 命中缓存
  if (ck === ypBasesCk && ypBasesOut) return ypBasesOut;
  // 目标数组
  const T = ypT();
  // 全部可炼的；魂虽然不能当主灵炼妖，但可以当底子直接批命培养，所以也放进候选
  // 先筛：选中就会超槽位的底子不进候选（自带非目标秘技也在预算里算）
  const list = A.yao.pot
    .filter(s => (typeof yaoFuseOk === 'function' ? yaoFuseOk(s) : true) || (ypIsSoul(s) && !s.keep && !s.bind))
    .filter(s => ypRaceOk(s))
    .filter(s => ypBaseFits(s, T));
  // 每个底子的评分（decorate：只算 n 次）
  const score = s => {
    // 已有 key
    const set = new Set(s.sk.map(x => x.k));
    // 命中数
    let c = 0;
    // 统计
    for (const k of T) if (set.has(k)) c++;
    // 旧口径：期望成品数值系数（资质 × 成长折成词条值）
    const val = ypValF(s.apt, s.g, T);
    // 新口径：成长敏感度加权（封顶项降权）
    const head = ypValHead(s.apt, s.g, T);
    // 杂技：杂秘技先于杂灵技，直接决定能不能排满 12 灵技 + 1 契 + 3 鸣
    const junk = ypBaseJunk(s, T);
    // 档位：带目标秘技 > 无秘技 > 带非目标秘技
    const tier = ypBaseTier(s, T);
    // 旧口径：档位 / 杂技优先，再比数值
    if (!ypScoreNew()) return [-tier, -junk.mi, -junk.ling, val, c, -s.sk.length, s.kind, typeof yaoScore === 'function' ? yaoScore(s) : 0];
    // 新口径：档位 / 杂技优先，再比命中与加权数值，旧系数只做平手键
    return [-tier, -junk.mi, -junk.ling, ...ypRankKey(c, head), val, -s.sk.length, s.kind, typeof yaoScore === 'function' ? yaoScore(s) : 0];
  };
  // 先给每只算一次评分，排序时只比较现成的键
  const dec = list.map(s => ({ s, k: score(s) }));
  // 排序（比较语义与原来逐项比较完全一致）
  dec.sort((a, b) => {
    // 逐项比较
    for (let i = 0; i < a.k.length; i++) if (a.k[i] !== b.k[i]) return b.k[i] - a.k[i];
    // 稳定
    return a.s.id < b.s.id ? -1 : 1;
  });
  // 还原成妖灵列表
  const out = dec.map(x => x.s);
  // 写缓存
  ypBasesCk = ck; ypBasesOut = out;
  // 返回
  return out;
}
// 当前底子不是数值最高那只时，给出可切换提示
function ypBaseValAdvice() {
  // 当前底子
  const cur = ypBase();
  // 候选
  const list = ypBases();
  // 没底子 / 没候选
  if (!cur || !list.length) return null;
  // 更优的那只（魂不能当主灵，跳过）
  const best = list.find(s => !ypIsSoul(s));
  // 已经是它
  if (!best || best.id === cur.id) return null;
  // 目标
  const T = ypT();
  // 两边系数
  const vc = ypScoreNew() ? ypValHead(cur.apt, cur.g, T) : ypValF(cur.apt, cur.g, T);
  const vb = ypScoreNew() ? ypValHead(best.apt, best.g, T) : ypValF(best.apt, best.g, T);
  // 差距不到 2% 不值得提示
  if (!(vc > 0) || !(vb > vc * 1.02)) return null;
  // 返回
  return { cur, best, diff: Math.round((vb / vc - 1) * 100) };
}
// 当前底子不是最优档 / 同档有更干净候选时，给出切换建议
function ypBaseCleanAdvice() {
  // 当前底子
  const cur = ypBase();
  // 候选
  const list = ypBases();
  // 没底子 / 没候选
  if (!cur || !list.length) return null;
  // 找更优的：先看档位（带目标秘技 > 无秘技 > 带非目标秘技），同档再比杂技（魂不能当主灵，跳过）
  const ct = ypBaseTier(cur);
  // 当前杂技
  const cj2 = ypBaseJunk(cur);
  // 候选
  const best = list.filter(s => !ypIsSoul(s)).find(s => {
    // 候选档位
    const t = ypBaseTier(s);
    // 档位更好
    if (t < ct) return true;
    // 档位更差就不换
    if (t > ct) return false;
    // 同档比杂技
    const j = ypBaseJunk(s);
    // 杂秘技更少，或杂秘技持平但杂灵技更少
    return j.mi < cj2.mi || (j.mi === cj2.mi && j.ling < cj2.ling);
  });
  // 没有更优的
  if (!best || best.id === cur.id) return null;
  // 返回（带上双方档位，界面文案才说得准）
  return { cur, best, curJunk: cj2, bestJunk: ypBaseJunk(best), curTier: ct, bestTier: ypBaseTier(best) };
}
// 底子是否带「非目标秘技」：续跑自动选底子时排除，和选材口径保持一致
function ypBaseForeignMi(s, T0) {
  // 目标
  const T = T0 || ypT();
  // 目标集合
  const set = new Set(T);
  // 有任意一条秘技不在目标里就算
  return (s.sk || []).some(x => ypIsMi(x.k) && !set.has(x.k));
}
// 当前底子
function ypBase() {
  // 目标
  const T = ypT();
  // 指定了就用指定的，但必须放得下当前目标（放不下就不能继续当底子）
  const s = YP.baseId ? yaoFind(YP.baseId) : null;
  // 还在且放得下
  if (s && ypBaseFits(s, T)) return s;
  // 结果里的孩子
  const r = YP.result ? yaoFind(YP.result.child.id) : null;
  // 还在且放得下
  if (r && ypBaseFits(r, T)) return r;
  // 没有手动选底子：先接上次那只 / 壶里最接近完成的半成品
  const rb = ypResumeBest();
  // 有就自动作为当前工作对象
  if (rb && rb.s) { YP.baseId = rb.s.id; return rb.s; }
  // 自动挑一个：ypBases 已先筛掉放不下目标的底子，再按「带目标秘技 → 无秘技 → 带非目标秘技」排好
  const list = ypBases();
  // 魂不能当主灵
  return list.find(s => !ypIsSoul(s)) || list[0] || null;
}
// 宿主装备候选：白装、无器灵、部位合法
function ypHosts() {
  // 没背包
  if (typeof S === 'undefined' || !S || !Array.isArray(S.inv)) return [];
  // 过滤
  return S.inv.filter(it => typeof yaoHostOk === 'function' ? yaoHostOk(it) : false);
}
// 部位名
function ypSlotName(t) {
  // 对应表
  const m = { weapon: '武器', ring: '戒指', amulet: '护符', offhand: '副手' };
  // 返回
  return m[t] || t;
}
// 装备显示名：优先用游戏的 itemLabel
function ypItemLabel(it) {
  // 游戏函数在就用
  try { if (typeof itemLabel === 'function') return itemLabel(it); } catch (e) { /* 退回字段 */ }
  // 退回字段
  return (it && (it.name || it.bname)) || '';
}
// 名字归一化：去空格、全角加号
function ypNormName(s) {
  // 返回
  return String(s || '').replace(/\s+/g, '').replace(/＋/g, '+');
}
// 去掉结尾的强化等级
function ypBareName(s) {
  // 返回
  return ypNormName(s).replace(/\+\d+$/, '');
}
// 在身上的成品灵器里按名字精确找（只做去掉 +N 的归一化，不做模糊猜测）
function ypWornByText(name) {
  // 目标名
  const want = ypBareName(name);
  // 没名字 / 没装备栏
  if (!want || typeof S === 'undefined' || !S || !S.equip) return null;
  // 逐格找
  for (const it of Object.values(S.equip)) {
    // 只认已入器的成品
    if (!it || !it.ling) continue;
    // 完全一致才算
    if (ypBareName(ypItemLabel(it)) === want) return it;
  }
  // 没找到
  return null;
}
// 按部位清点宿主：毕业要 4 件灵器（武器 / 副手 / 护符 / 戒指×2 里的两格）
function ypHostSlots() {
  // 全部候选
  const list = ypHosts();
  // 孟萤能封副手
  const env = !!(typeof S !== 'undefined' && S && S.cls === 'envoy');
  // 需求量：戒指要两格
  const want = env
    ? [{ t: 'weapon', n: 1 }, { t: 'ring', n: 2 }, { t: 'amulet', n: 1 }, { t: 'offhand', n: 1 }]
    : [{ t: 'weapon', n: 1 }, { t: 'ring', n: 2 }, { t: 'amulet', n: 1 }];
  // 逐项统计
  const rows = want.map(w => {
    // 该部位现有
    const have = list.filter(it => it.t === w.t).length;
    // 返回
    return { t: w.t, name: ypSlotName(w.t), need: w.n, have, ok: have >= w.n };
  });
  // 缺的
  const lack = rows.filter(r => !r.ok);
  // 返回
  return { env, total: list.length, rows, lack };
}
// 占位预算：灵技 + 秘技 共用 16 格（骊珠 18），秘技上限按游戏实际口径读取
// 口径 = 目标本身 + 底子不可顶掉的杂技；排不下的鸣只压鸣位，若不可顶掉的秘技已超上限则判为不可行
// 底子杂技分两类：杂灵技会被写目标时顶掉，杂秘技会永久占格（直接压缩鸣位）
function ypSlotBudget(base0) {
  // 底子：传了就用传入的，保证体检与实际执行按同一只算
  const base = base0 === undefined ? ypBase() : base0;
  // 目标
  const T = ypT();
  // 格子上限：底子自己带骊珠才算 18
  const cap = base ? ypCapN(base) : 16;
  // 秘技上限：按游戏实际口径（不同妖灵 / 装备种类可能不同），不写死
  const miCap = ypMiCap(base);
  // 底子现有秘技 key
  const baseMiKeys = base ? base.sk.filter(x => ypIsMi(x.k)).map(x => x.k) : [];
  // 底子现有秘技集合
  const baseMiSet = new Set(baseMiKeys);
  // 目标灵技条数（含普通 / 高级）
  const ling = T.filter(k => !ypIsMi(k)).length;
  // 目标秘技
  const tgtMi = T.filter(k => ypIsMi(k));
  // 目标里的鸣
  const selMingKeys = tgtMi.filter(k => ypIsMing(k));
  // 目标里的非鸣秘技（契 / 化 / 变 / 诀）：必须占的秘技格
  const nonMingMi = tgtMi.filter(k => !ypIsMing(k)).length;
  // 底子永久杂秘技：不在目标里的秘技，顶不掉
  const junkMi = baseMiKeys.filter(k => T.indexOf(k) < 0).length;
  // 底子杂灵技：不在目标里的灵技，保守按占格算
  const junkLing = base ? base.sk.filter(x => !ypIsMi(x.k) && T.indexOf(x.k) < 0).length : 0;
  // 底子已有的目标鸣（不用再夺魂）
  const baseMingInTgt = selMingKeys.filter(k => baseMiSet.has(k));
  // 还没在底子上的目标鸣
  const newMings = selMingKeys.filter(k => !baseMiSet.has(k));
  // 最终鸣条数：底子已有先算
  let planMing = baseMingInTgt.length;
  // 初始秘技占格：永久杂秘技 + 非鸣目标秘技 + 已有鸣
  let mi = junkMi + nonMingMi + planMing;
  // 逐条加新鸣，受秘技实际上限与总格上限
  for (const k of newMings) {
    // 模板最多 3 鸣
    if (planMing >= 3) break;
    // 秘技上限
    if (mi + 1 > miCap) break;
    // 总格上限（灵技 + 秘技 + 底子杂灵技）
    if (ling + mi + 1 + junkLing > cap) break;
    // 收下
    planMing++;
    // 占格 +1
    mi++;
  }
  // 本次要新增的秘技格
  const added = Math.max(0, mi - baseMiKeys.length);
  // 目标占格总数（底子杂灵技不在这里重复加，它只在说明里提示会挤占）
  const total = ling + mi;
  // 灵技还能放多少（目标口径）
  const lingRoom = Math.max(0, cap - mi);
  // 已选鸣条数
  const selMing = selMingKeys.length;
  // 真正不可行：底子不可顶掉的秘技 + 目标秘技实际排下来超过上限，或目标灵技 + 秘技超格
  const over = mi > miCap || total > cap;
  // 说明
  let msg = '';
  if (mi > miCap) msg = `秘技 ${mi} 条超过上限 ${miCap} 条（底子永久杂秘技 ${junkMi} + 目标非鸣秘技 ${nonMingMi} + 鸣 ${planMing}），换无秘技底子或减少秘技目标`;
  else if (total > cap) msg = `灵技 ${ling} + 秘技 ${mi} = ${total} 条，超过 ${cap} 格上限，最多只能 ${lingRoom} 条灵技`;
  else {
    // 不超限时把「为什么只能这么多」说清，不报超出
    const bits = [];
    if (junkLing) bits.push(`底子自带 ${junkLing} 条非目标灵技，会挤占目标格 / 鸣位（换无杂技底子可腾出）`);
    if (junkMi) bits.push(`底子自带 ${junkMi} 条非目标秘技，永久占 ${junkMi} 格`);
    if (selMing > planMing) bits.push(`已选 ${selMing} 条鸣，当前底子排得下 ${planMing} 条`);
    msg = bits.join('；');
  }
  // 返回
  return { ling, mi, miCap, total, cap, lingRoom, over, msg, baseMi: junkMi, added, junkMi, junkLing, planMing, selMing };
}

/* ---------- 概率 ---------- */
// 超几何结果缓存：同一 (N,s,R) 在选材循环里会重复出现，最多存 500 组
const YP_ALLIN = new Map();
// 超几何：从 N 个里等概率抽 s 个，指定 R 个都被抽到
function ypAllIn(N, s, R) {
  // 缓存键
  const ck = `${N}|${s}|${R}`;
  // 命中
  if (YP_ALLIN.has(ck)) return YP_ALLIN.get(ck);
  // 结果
  const val = ypAllInRaw(N, s, R);
  // 写缓存并限量
  YP_ALLIN.set(ck, val);
  if (YP_ALLIN.size > 500) YP_ALLIN.delete(YP_ALLIN.keys().next().value);
  // 返回
  return val;
}
// 实际计算
function ypAllInRaw(N, s, R) {
  // 没有要求
  if (R <= 0) return 1;
  // 抽不满
  if (s < R || N < R) return 0;
  // 逐个相乘
  let p = 1;
  // 第 i 个
  for (let i = 0; i < R; i++) p *= (s - i) / (N - i);
  // 返回
  return p;
}
// 两只的词条池：key -> hi
function ypPool(a, b) {
  // 池
  const m = new Map();
  // 加一只
  const add = s => {
    // 没这只
    if (!s) return;
    // 逐条
    for (const x of s.sk) {
      // 旧值
      const h = m.get(x.k);
      // 高级取最大
      if (h === undefined || (x.hi || 0) > h) m.set(x.k, x.hi || 0);
    }
  };
  // 主灵
  add(a);
  // 副灵
  add(b);
  // 返回
  return m;
}
// 组合数：n 很小（≤62），直接乘除，结果在 double 范围内
function ypComb(n, k) {
  // 越界
  if (k < 0 || k > n) return 0;
  // 对称取小
  const k2 = Math.min(k, n - k);
  // 累乘
  let r = 1;
  // 逐项
  for (let i = 0; i < k2; i++) r = r * (n - i) / (i + 1);
  // 返回
  return r;
}
// 超几何分布：N 个里 K 个目标，抽 n 个，命中 k 个的概率
function ypHypPmf(N, K, n, k) {
  // 越界
  if (k < 0 || k > K || n - k < 0 || n - k > N - K) return 0;
  // 公式
  return ypComb(K, k) * ypComb(N - K, n - k) / ypComb(N, n);
}
// 杂交：目标诀被替换 / 被其它诀换出来的净保留系数（池里只有一种术时恒 1）
function ypHybFactor(pool, must, u, cap, rows, t) {
  // 只看非画押的诀
  if (ypFam(t) !== 'jue' || must.has(t)) return 1;
  // 池里的诀
  const jue = [...pool.keys()].filter(k => ypFam(k) === 'jue');
  // 术集合
  const spells = new Set();
  // 逐个取术
  for (const k of jue) {
    // 拆分
    const q = ypJueParts(k);
    // 有术就记
    if (q && q.sp) spells.add(q.sp);
  }
  // 只有一种术：游戏没有可换目标
  if (spells.size < 2) return 1;
  // 目标自己的术
  const me = (ypJueParts(t) || {}).sp;
  // 平均保留条数
  const tot = rows.reduce((a, r) => a + r[1], 0);
  // 加权 n
  let navg = 0;
  // 逐档
  for (const [w, wt] of rows) navg += wt * Math.max(1, Math.min(cap, Math.round(u * w)));
  // 平均抽中率
  const p = tot ? Math.min(1, navg / tot / u) : 0;
  // 目标被抽中的前提下，一个能换的诀都不在抽中集合里的概率
  let noAlt = 1;
  // 逐个其它术
  for (const k of jue) {
    // 自己不算
    if (k === t) continue;
    // 同术不算
    const q = ypJueParts(k);
    // 跳过
    if (!q || q.sp === me) continue;
    // 乘不中概率
    noAlt *= (1 - p);
  }
  // 损失：20% 概率换掉，且没有别的术在结果里
  const loss = .2 * (1 - noAlt);
  // 收益：目标没被抽中，但别的诀被换成目标术
  let gain = 0;
  // 逐个其它诀
  for (const k of jue) {
    // 跳过自己
    if (k === t) continue;
    // 术
    const q = ypJueParts(k);
    // 同术跳过
    if (!q || q.sp === me) continue;
    // 抽中它 + 选中目标术
    gain += p / (spells.size - 1);
  }
  // 乘上没抽中目标的概率与 20%
  gain *= .2 * (1 - p);
  // 没有抽中率就无法归一
  if (p <= 0) return 1;
  // 净保留 / 原抽中率
  return Math.max(0, Math.min(1, (p * (1 - loss) + gain) / p));
}
// 精确单档：必带 m 条 + 从池里抽 n 条后，所有非必带目标都在、且秘技截断后仍全在的概率
function ypFuseExactP(pool, must, u, cap, T, n) {
  // 必带条数
  const m = must.size;
  // 必带之外的池
  const U = u - m;
  // 这一档实际还能抽几条
  const draw = Math.max(0, Math.min(U, n - m));
  // 非画押目标
  const Q = T.filter(k => !must.has(k));
  // 目标条数
  const q = Q.length;
  // 抽不满
  if (draw < q) return 0;
  // 联合抽中概率
  const pDraw = ypComb(U - q, draw - q) / ypComb(U, draw);
  // 目标里的秘技数
  const qMi = Q.filter(k => ypIsMi(k)).length;
  // 没有秘技目标：不触发截断
  if (!qMi) return pDraw;
  // 必带秘技
  let lockedMi = 0;
  // 统计
  for (const k of must) if (ypIsMi(k)) lockedMi++;
  // 名额不够
  if (qMi > 4 - lockedMi) return 0;
  // 必带之外的秘技总数
  const restMi = [...pool.keys()].filter(k => ypIsMi(k) && !must.has(k)).length;
  // 目标以外的秘技
  const otherMi = restMi - qMi;
  // 目标之外的抽数
  const extra = draw - q;
  // 条件保留概率
  let avg = 0;
  // x = 其它秘技抽中数
  const mx = Math.min(otherMi, extra);
  // 逐个 x
  for (let x = 0; x <= mx; x++) {
    // 概率
    const pmf = ypHypPmf(U - q, otherMi, extra, x);
    // 秘技总数
    const S = lockedMi + qMi + x;
    // 保留概率
    const keep = S <= 4 ? 1 : ypComb(4 - lockedMi, qMi) / ypComb(S - lockedMi, qMi);
    // 加权
    avg += pmf * keep;
  }
  // 抽中 × 保留
  return pDraw * avg;
}
// 单次炼妖命中概率（解析值；传配置时目标 / 档位读配置）
function ypFuseP(base, mate, onlyHi, spReq, c) {
  // 没底子或没材料
  if (!base || !mate) return 0;
  // 魂不能当主灵炼妖（yao.js:280 直接拒绝）
  if (ypIsSoul(base)) return 0;
  // 参与判定的目标
  const T = ypT(c);
  // 目标为空
  if (!T.length) return 0;
  // 词条池
  const pool = ypPool(base, mate);
  // 乘数：种族
  let spF = 1;
  // 有种族要求
  if (spReq) {
    // 父母各一半
    const a = base.sp === spReq, b = mate.sp === spReq;
    // 两个都不是
    if (!a && !b) return 0;
    // 只有一个就是一半
    spF = a && b ? 1 : .5;
  }
  // 逐条检查目标是否在池里
  for (const k of T) {
    // 池里没有
    if (!pool.has(k)) return 0;
    // 只认高级但只有普通（逐条判断）
    if (ypHiReq(k, c) && !pool.get(k)) return 0;
  }
  // 画押项
  const must = new Set();
  // 主灵画押
  if (base.lock && pool.has(base.lock)) must.add(base.lock);
  // 副灵画押
  if (mate.lock && pool.has(mate.lock)) must.add(mate.lock);
  // 池大小
  const u = pool.size;
  // 上限：带骊龙 18
  const cap = pool.has('x:m.lilong') ? 18 : 16;
  // 还需要的目标（不在必带里）
  const need = T.filter(k => !must.has(k));
  // 权重表
  const rows = ypRateRows();
  // 权重和
  let tot = 0;
  // 概率累加
  let p = 0;
  // 逐个权重
  for (const [w, wt] of rows) {
    // 权重和
    tot += wt;
    // 这一档保留几条
    const n = Math.max(1, Math.min(cap, Math.round(u * w)));
    // 精确：抽中 + 秘技截断一起算
    p += wt * ypFuseExactP(pool, must, u, cap, T, n);
  }
  // 归一
  p = tot ? p / tot : 0;
  // 池超过单次保留上限时，改用固定种子蒙特卡洛（抽中 + 秘技截断都在抽样里）
  if (u > cap) p = ypFuseDrawMC(base, mate, pool, [...must], cap, rows, need).p;
  // 两只都带诀才算杂交
  const hasJ = s => s.sk.some(x => ypFam(x.k) === 'jue');
  // 是否杂交
  const hyb = hasJ(base) && hasJ(mate);
  // 杂交逐条修正（损失 - 换出收益）
  for (const k of T) {
    // 画押项不会被替换
    if (must.has(k)) continue;
    // 只影响诀
    if (hyb) p *= ypHybFactor(pool, must, u, cap, rows, k);
  }
  // 乘上种族系数
  return Math.max(0, Math.min(1, p * spF));
}
// 概率算法：池 ≤ 单次上限时超几何可精确求解，超过上限改用蒙特卡洛
function ypProbMethod(base, mate) {
  // 缺一不可
  if (!base || !mate) return 'n/a';
  // 词条池
  const pool = ypPool(base, mate);
  // 上限：带骊龙 18
  const cap = pool.has('x:m.lilong') ? 18 : 16;
  // 返回
  return pool.size <= cap ? 'exact' : 'mc';
}
// 池 > 单次上限：固定种子蒙特卡洛，估算一次抽齐目标的概率（不含杂交 / 秘技近似）
const YP_PMC = new Map();
// 蒙特卡洛抽样次数：默认 400，过程页「提高精度」可提到 4000
let ypMCRuns = 400;
// 种子：池 / 必带 / 目标都先排序再拼，结果与父母 sk 的数组顺序无关；
// 同一配置重复打开（即使父母 sk 顺序不同）也会得到同一组抽样，不需要改种子生成
function ypFuseDrawMC(base, mate, pool, must, cap, rows, need) {
  // 缓存键：父母 + 池 + 必带 + 目标 + 抽样次数（不同精度不能复用）
  const key = `${base.id}|${mate.id}|${cap}|${[...pool.keys()].sort().join(',')}|${[...must].sort().join(',')}|${[...need].sort().join(',')}|${ypMCRuns}`;
  // 命中缓存
  if (YP_PMC.has(key)) return YP_PMC.get(key);
  // FNV 哈希做种子，同一配置结果一致
  let seed = 2166136261;
  // 逐字符混入
  for (let i = 0; i < key.length; i++) { seed ^= key.charCodeAt(i); seed = (seed * 16777619) >>> 0; }
  // 本地 LCG，不碰游戏随机数
  const rnd = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
  // 权重和
  const tot = rows.reduce((n, r) => n + r[1], 0);
  // 必带之外的池
  const rest0 = [...pool.keys()].filter(k => must.indexOf(k) < 0);
  // 目标集合
  const needSet = new Set(need);
  // 命中数
  let hit = 0;
  // 样本数
  const N = ypMCRuns;
  // 逐个样本
  for (let t = 0; t < N; t++) {
    // 按权重抽保留比例
    let x = rnd() * tot, w = rows[rows.length - 1][0], acc = 0;
    // 找档
    for (const [a, b] of rows) { acc += b; if (x < acc) { w = a; break; } }
    // 这一档保留几条
    const n = Math.max(1, Math.min(cap, Math.round(pool.size * w)));
    // 洗牌
    const rest = rest0.slice();
    // Fisher-Yates
    for (let i = rest.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); const tmp = rest[i]; rest[i] = rest[j]; rest[j] = tmp; }
    // 必带优先，再按洗牌结果补满
    let keys = must.concat(rest).slice(0, Math.max(n, must.length));
    // 秘技截断：画押的秘技先留，其余随机留到 4 条
    const mis = keys.filter(k => ypIsMi(k));
    // 超了才截断
    if (mis.length > 4) {
      // 画押秘技
      const keepMust = mis.filter(k => must.indexOf(k) >= 0);
      // 非画押秘技
      const restMi = mis.filter(k => must.indexOf(k) < 0);
      // 洗牌
      for (let i = restMi.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); const tmp = restMi[i]; restMi[i] = restMi[j]; restMi[j] = tmp; }
      // 保留集合
      const keep = new Set(keepMust.concat(restMi.slice(0, Math.max(0, 4 - keepMust.length))));
      // 过滤
      keys = keys.filter(k => !ypIsMi(k) || keep.has(k));
    }
    // 目标是否都在
    let ok = true;
    // 逐个检查
    for (const k of needSet) if (keys.indexOf(k) < 0) { ok = false; break; }
    // 计分
    if (ok) hit++;
  }
  // 概率
  const p = hit / N;
  // 标准误（二项分布）：衡量这个概率估计本身有多不稳
  const se = Math.sqrt(Math.max(0, p * (1 - p) / N));
  // 结果
  const res = { p, se, runs: N };
  // 写缓存
  YP_PMC.set(key, res);
  // 限制缓存大小
  if (YP_PMC.size > 300) YP_PMC.delete(YP_PMC.keys().next().value);
  // 返回
  return res;
}
// 蒙特卡洛诊断：只有池超过上限时才有
function ypMCDiag(base, mate) {
  // 缺一不可
  if (!base || !mate) return null;
  // 词条池
  const pool = ypPool(base, mate);
  // 上限
  const cap = pool.has('x:m.lilong') ? 18 : 16;
  // 池没超上限：精确模式，没有 MC 误差
  if (pool.size <= cap) return null;
  // 必带
  const must = [];
  // 主灵画押
  if (base.lock && pool.has(base.lock)) must.push(base.lock);
  // 副灵画押
  if (mate.lock && pool.has(mate.lock) && mate.lock !== base.lock) must.push(mate.lock);
  // 权重表
  const rows = ypRateRows();
  // 必带外还要抽的目标
  const need = ypT().filter(k => must.indexOf(k) < 0);
  // 返回
  return ypFuseDrawMC(base, mate, pool, must, cap, rows, need);
}
// 单次概率的中间量，导出诊断用
function ypFuseTrace(base, mate) {
  // 缺一只就不算
  if (!base || !mate) return null;
  // 词条池
  const pool = ypPool(base, mate);
  // 必带（画押）
  const must = [];
  // 主灵画押
  if (base.lock && pool.has(base.lock)) must.push(base.lock);
  // 副灵画押
  if (mate.lock && pool.has(mate.lock) && mate.lock !== base.lock) must.push(mate.lock);
  // 池大小
  const u = pool.size;
  // 上限
  const cap = pool.has('x:m.lilong') ? 18 : 16;
  // 必带外还要抽的目标
  const need = ypT().filter(k => must.indexOf(k) < 0);
  // 权重表
  const rows = ypRateRows();
  // 权重和
  const tot = rows.reduce((n, r) => n + r[1], 0);
  // 逐档展开
  const branches = rows.map(([w, wt]) => {
    // 这一档保留条数
    const n = Math.max(1, Math.min(cap, Math.round(u * w)));
    // 必带之外还能抽几条
    const s = n - must.length;
    // 这一档能凑齐目标的概率
    const term = ypAllIn(u - must.length, Math.min(s, u - must.length), need.length);
    // 返回
    return { w, wt, n, s, term };
  });
  // 返回
  return { u, cap, must, uFree: u - must.length, need: need.map(k => k), branches, p: ypFuseP(base, mate, YP.onlyHi, ypSpReq()) };
}
// 给底子挑最优材料：先粗筛补缺口与杂项，再对前 16 个算精确概率
// 最近一次最优材料结果：同一底子状态重复调用直接复用（过程页 / 方案页会多次取）
// ypBestMate 的入参字段清单：缓存键与显式配置共用这一份，禁止另写拼接
const YP_BEST_FIELDS = ['base', 'potSig', 'targets', 'onlyHi', 'loSet', 'hiSet', 'kindMin', 'aptMin', 'scoreMode', 'allowCoverLoss', 'mateId', 'gMin', 'gHard', 'allowSoul', 'useSp', 'sp', 'spGoal', 'wx', 'forDisplay'];
// 由当前全局状态组装一份完整配置（调用方只需要调这一个入口）
// 快照语义不对称：targets 是浅拷贝快照；loSet / hiSet / aptMin 只持有引用，不是快照
// 约定：配置只供同步执行期间使用，调用方不得异步持有（否则集合/数组被改会悄悄改变判定）
function ypBestCfg(base, forDisplay) {
  // 返回快照：目标拷一份，集合只读引用，其余为值
  return {
    // 底子
    base: base || null,
    // 壶指纹
    potSig: ypPotSig(),
    // 目标
    targets: [...YP.targets],
    // 全局只认高级
    onlyHi: YP.onlyHi,
    // 逐条「普通即可」
    loSet: YP.loSet,
    // 逐条「仍要高级」
    hiSet: YP.hiSet,
    // 品阶下限
    kindMin: YP.kindMin,
    // 资质下限
    aptMin: YP.aptMin,
    // 选材口径
    scoreMode: YP.scoreMode,
    // 允许少命中一条
    allowCoverLoss: YP.allowCoverLoss,
    // 指定材料
    mateId: YP.mateId,
    // 成长下限与硬排除
    gMin: YP.gMin,
    gHard: YP.gHard,
    // 魂可当材料
    allowSoul: YP.allowSoul,
    // 种族过滤
    useSp: YP.useSp,
    sp: YP.sp,
    // 目标成品种族（优先于手动种族过滤）
    spGoal: YP.spGoal,
    // 五行过滤
    wx: YP.wx,
    // 展示口径
    forDisplay: !!forDisplay,
    // 内部标记：说明这已经是完整配置对象（ypBestMate 据此拒绝未组装的入参）
    __best: true,
  };
}
// 缓存键：按字段清单机械生成，字段增删只改清单
function ypBestKey(c) {
  // 逐字段
  return YP_BEST_FIELDS.map(f => {
    // 原值
    const v = c[f];
    // 底子取参与判定的字段（lock 也影响概率：画押词条会进必带，故显式入键）
    if (f === 'base') return v ? `${v.id},${v.kind},${v.sp},${v.apt ? v.apt.join('.') : ''},${v.g},${v.sk ? v.sk.map(x => x.k + (x.hi ? 1 : 0)).join('.') : ''},${v.lock || ''}` : '';
    // 集合排序后拼接
    if (f === 'targets' || f === 'loSet' || f === 'hiSet') return v ? [...v].sort().join(',') : '';
    // 资质数组
    if (f === 'aptMin') return v ? v.join(',') : '';
    // 布尔归一
    if (f === 'forDisplay') return v ? 1 : 0;
    // 其余原样
    return v == null ? '' : String(v);
  }).join('|');
}
let ypBestCk = '', ypBestVal = null;
// 最优材料：只接受显式配置对象（forDisplay 由 ypBestCfg 写入），不再兼容 (base, forDisplay)
function ypBestMate(c) {
  // 契约检查：不是 ypBestCfg 组装出来的对象直接拒绝，避免不完整配置在后面抛 TypeError
  if (!c || c.__best !== true) return null;
  // 底子
  const base = c.base;
  // 没底子
  if (!base) return null;
  // 缓存键：由字段清单生成
  const ck = ypBestKey(c);
  // 命中缓存：只存 id + 概率；材料可能已被消耗，取不到就当无候选
  if (ypBestCk === ck) {
    // 没有候选
    if (!ypBestVal) return null;
    // 重新找材料
    const m = yaoFind(ypBestVal.mateId);
    // 还在壶里、且仍然可用才返回（面板外收藏 / 画押 / 誓约后 id 不变，命中也要重查一次，否则执行时会被游戏拒绝）
    return m && ypMatOk(m, base, c) ? { mate: m, p: ypBestVal.p } : null;
  }
  // 种族要求
  const sp = ypSpReq(c);
  // 主灵词条
  const bKeys = new Set(base.sk.map(x => x.k));
  // 主灵高级情况
  const bHi = new Map(base.sk.map(x => [x.k, x.hi || 0]));
  // 目标
  const T = ypT(c);
  // 词条之外还差的门槛（品阶 / 种族 / 资质）：只能靠继续炼来赌，零缺口材料也必须进候选
  const metaNeed = (c.kindMin >= 0 && base.kind < c.kindMin)
    || (!!sp && base.sp !== sp)
    || !ypAptGate(base, null, c);
  // 粗筛结果
  const rough = [];
  // 扫壶
  for (const s of A.yao.pot) {
    // 不能当材料
    if (!ypMatOk(s, base, c)) continue;
    // 补上的缺口
    let gain = 0;
    // 主灵没有的新词条
    let fresh = 0;
    // 材料自己的 key
    const seen = new Set();
    // 逐条看材料
    for (const x of s.sk) {
      // 重复的只算一次
      if (seen.has(x.k)) continue;
      // 记下
      seen.add(x.k);
      // 主灵没有
      if (!bKeys.has(x.k)) fresh++;
    }
    // 逐条目标
    for (const k of T) {
      // 主灵没有，材料有（逐条判断档位）
      if (!bKeys.has(k) && s.sk.some(x => x.k === k && (!ypHiReq(k, c) || x.hi))) gain++;
      // 主灵只有普通，材料有高级
      else if (ypHiReq(k, c) && !bHi.get(k) && s.sk.some(x => x.k === k && x.hi)) gain++;
    }
    // 期望成品的资质
    const exApt = ypFuseApt(base.apt, s.apt);
    // 期望成长
    const exG = ypFuseG(base.g, s.g);
    // 硬门槛：一条缺口都补不上且没有其它门槛可推进，直接排除（展示口径不排除）
    if (gain <= 0 && !c.forDisplay && !metaNeed) continue;
    // 旧口径系数与加权数值分：一遍遍历同时算，避免重复调 yaoLine
    const vp = ypValPair(exApt, exG, T, c);
    // 成长口径：材料综合分（成长 35 / 下限 25 / 资质 25 / 池重合 15）
    const ms = ypMateScore(base, s, T, c);
    // 成长口径：补缺口 → 综合分 → 加权数值 → 旧系数 → 杂项少 → 条数少
    if (ypScoreNew(c)) rough.push({ s, key: [-gain, -ms, -vp.head, -vp.val, fresh, s.sk.length] });
    // 旧口径：完全保持原顺序
    else rough.push({ s, key: [-gain, ypGrowthPen(s, c), -vp.val, fresh, s.sk.length] });
  }
  // 没有候选
  if (!rough.length) { ypBestCk = ck; ypBestVal = null; return null; }
  // 排序
  rough.sort((a, b) => { for (let i = 0; i < a.key.length; i++) { if (Math.abs(a.key[i] - b.key[i]) > 1e-9) return a.key[i] - b.key[i]; } return 0; });
  // 精确评估的候选
  const cand = rough.slice(0, 16).map(x => x.s);
  // 用户固定的那只一定要算
  if (c.mateId) {
    // 找它
    const m = yaoFind(c.mateId);
    // 合法且不在候选里
    if (m && ypMatOk(m, base, c) && cand.indexOf(m) < 0) cand.push(m);
  }
  // 最佳
  let best = null;
  // 最佳键（越靠前越优）
  let bk = null;
  // 逐个精算
  for (const s of cand) {
    // 概率
    const p = ypFuseP(base, s, c.onlyHi, sp, c);
    // 池大小，用来打破平手
    const u = ypPool(base, s).size;
    // 这只材料能补几条目标
    let g = 0;
    // 逐条目标
    for (const k of T) if (!bKeys.has(k) && s.sk.some(x => x.k === k && (!ypHiReq(k, c) || x.hi))) g++;
    // 期望成品的资质
    const exApt = ypFuseApt(base.apt, s.apt);
    // 期望成长
    const exG = ypFuseG(base.g, s.g);
    // 成长口径：概率 → 补缺口 → 综合分 → 加权数值 → 池小
    const key = ypScoreNew(c)
      ? [p, g, ypMateScore(base, s, T, c), ypValHead(exApt, exG, T, c), -u]
      : [p, g, -ypGrowthPen(s, c), ypValF(exApt, exG, T), -u];
    // 更优就换
    if (!bk || ypKeyGt(key, bk)) { bk = key; best = s; }
  }
  // 返回
  const out = best ? { mate: best, p: bk ? bk[0] : 0 } : null;
  // 写缓存：不持有材料对象，避免材料被消耗后仍返回旧引用
  ypBestCk = ck; ypBestVal = out ? { mateId: best.id, p: out.p } : null;
  // 返回
  return out;
}
// 单次能稳定保留几条：用「底子 + 最肥的材料」估算上限
function ypFuseLimit(base) {
  // 参与判定的目标
  const T = ypT();
  // 底子条数
  const bN = base ? base.sk.length : 0;
  // 材料最多几条
  let mMax = 0;
  // 单只材料最多同时覆盖几条目标
  let cover = 0;
  // 扫可用材料
  if (base) for (const s of ypMats(base)) {
    // 最肥的
    if (s.sk.length > mMax) mMax = s.sk.length;
    // 合并后的池
    const u = ypPool(base, s);
    // 覆盖目标数
    let c = 0;
    // 逐条
    for (const k of T) if (u.has(k)) c++;
    // 记最大
    if (c > cover) cover = c;
  }
  // 保留上限
  const cap = 16;
  // 合并后的池大小上限（材料最多 8 条）
  const uMax = Math.min(cap + 8, bN + mMax);
  // 权重表
  const rows = ypRateRows();
  // 只算权重 ≥ 10% 的档，1% 的极端档不算「稳定」
  let nEff = 0;
  // 逐档
  for (const [w, wt] of rows) if (wt >= 10) nEff = Math.max(nEff, Math.max(1, Math.min(cap, Math.round(uMax * w))));
  // 返回
  return { cap, bN, mMax, uMax, nEff, cover, need: T.length };
}
// 连续批命补 n 条的累计成功率
function ypBookChain(base, n) {
  // 没有
  if (!base || !(n > 0)) return 1;
  // 累计
  let p = 1;
  // 逐条
  for (let i = 0; i < n; i++) {
    // 虚灵：模拟已经加了 i 条
    const s = { sk: base.sk.concat(Array.from({ length: i }, () => ({ k: '_tmp', hi: 0 }))) };
    // 这一档加格率
    const c = typeof yaoBookChance === 'function' ? yaoBookChance(s) : 0;
    // 乘上
    p *= c;
  }
  // 返回
  return p;
}
// 目标压到 n 条后的真实单次概率（给「减目标」建议用）
function ypTrimSuggest(base) {
  // 没底子
  if (!base) return [];
  // 词条统计
  const stat = ypAffixStat();
  // 排序：身上已有的优先，其次壶里数量多的
  const list = ypT().slice().sort((a, b) => (ypHit(base, b, YP.onlyHi) ? 1 : 0) - (ypHit(base, a, YP.onlyHi) ? 1 : 0) || ((stat.get(b) || { n: 0 }).n - (stat.get(a) || { n: 0 }).n));
  // 结果
  const out = [];
  // 原目标
  const keep = YP.targets;
  // 算完一定要还原
  try {
    // 从 5 条试到 1 条
    for (let n = Math.min(5, list.length); n >= 1; n--) {
      // 临时换目标
      YP.targets = new Set(list.slice(0, n));
      // 最优单次
      const pick = ypBestMate(ypBestCfg(base));
      // 概率
      const p = pick ? pick.p : 0;
      // 有解就记
      if (p > 0) out.push({ n, keys: list.slice(0, n), p, mate: pick.mate.id });
    }
  } finally {
    // 还原
    YP.targets = keep;
  }
  // 返回
  return out;
}
// 单步凑不齐时的推进材料：优先一次补最多缺口，其次池小、条数少
// 由当前全局状态组装推进材料配置（与 ypBestCfg 同一套做法；无缓存，故不生成键）
function ypProgCfg(base) {
  // 快照语义与 ypBestCfg 一致：targets 拷贝，集合 / 数组持引用，只供同步使用
  return {
    // 底子
    base: base || null,
    // 目标
    targets: [...YP.targets],
    // 全局只认高级与逐条档位
    onlyHi: YP.onlyHi,
    loSet: YP.loSet,
    hiSet: YP.hiSet,
    // 资质下限
    aptMin: YP.aptMin,
    // 选材口径
    scoreMode: YP.scoreMode,
    // 成长下限与硬排除
    gMin: YP.gMin,
    gHard: YP.gHard,
    // 魂可当材料
    allowSoul: YP.allowSoul,
    // 种族过滤
    useSp: YP.useSp,
    sp: YP.sp,
    // 目标成品种族（优先于手动种族过滤）
    spGoal: YP.spGoal,
    // 五行过滤
    wx: YP.wx,
    // 内部标记：说明这已经是完整配置对象（ypProgressMate 据此拒绝未组装的入参）
    __best: true,
  };
}
// 推进材料：只接受显式配置对象，不再兼容直接传底子
function ypProgressMate(c) {
  // 契约检查：不是 ypProgCfg 组装出来的对象直接拒绝，避免不完整配置在后面抛 TypeError
  if (!c || c.__best !== true) return null;
  // 底子
  const base = c.base;
  // 没底子
  if (!base) return null;
  // 主灵已有词条
  const have = new Map(base.sk.map(x => [x.k, x.hi || 0]));
  // 目标
  const T = ypT(c);
  // 最优
  let best = null;
  // 扫可用材料
  for (const s of ypMats(base, c)) {
    // 能补上的缺口
    let gain = 0;
    // 逐条目标
    for (const k of T) {
      // 是否需要高级
      // 这条是否需要高级（逐条判断）
      const needHi = ypHiReq(k, c);
      // 主灵已有这条
      const cur = have.has(k);
      // 主灵已满足（没有这条，或有高级/不需要高级）
      if (cur && (!needHi || have.get(k))) continue;
      // 材料能补：有这条，且需要高级时要高级
      if (s.sk.some(x => x.k === k && (!needHi || x.hi))) gain++;
    }
    // 补不上就不考虑
    if (gain <= 0) continue;
    // 池大小
    const u = ypPool(base, s).size;
    // 期望成品的资质
    const exApt = ypFuseApt(base.apt, s.apt);
    // 期望成长
    const exG = ypFuseG(base.g, s.g);
    // 旧口径系数与加权数值分：一遍遍历同时算
    const vp = ypValPair(exApt, exG, T, c);
    // 成长档位
    const pen = ypGrowthPen(s, c);
    // 成长口径：缺口多 → 综合分 → 加权数值 → 池小 → 条数少
    // 旧口径：缺口多 → 成长达标 → 期望数值高 → 池小 → 条数少
    const key = ypScoreNew(c)
      ? [gain, ypMateScore(base, s, T, c), vp.head, -u, -s.sk.length]
      : [gain, -pen, vp.val, -u, -s.sk.length];
    // 更优就换
    if (!best || ypKeyGt(key, best.key)) best = { mate: s, gain, u, pen, val: vp.val, key };
  }
  // 返回
  return best;
}
// 推进材料排行（诊断用）：验证「最优推进一次到底能补几条」
function ypProgressTop(base, n) {
  // 没底子
  if (!base) return [];
  // 主灵已有词条
  const have = new Map(base.sk.map(x => [x.k, x.hi || 0]));
  // 目标
  const T = ypT();
  // 排行
  const out = [];
  // 扫可用材料
  for (const s of ypMats(base)) {
    // 能补上的缺口
    let gain = 0;
    // 补到的是哪几条
    const hit = [];
    // 逐条目标
    for (const k of T) {
      // 是否需要高级
      // 这条是否需要高级（逐条判断）
      const needHi = ypHiReq(k);
      // 主灵已满足
      if (have.has(k) && (!needHi || have.get(k))) continue;
      // 材料能补
      if (s.sk.some(x => x.k === k && (!needHi || x.hi))) { gain++; hit.push(k); }
    }
    // 补不上就不记
    if (gain > 0) {
      // 期望成品的资质
      const exApt = ypFuseApt(base.apt, s.apt);
      // 期望成长
      const exG = ypFuseG(base.g, s.g);
      // 旧口径系数与加权数值分：一遍遍历同时算
      const vp = ypValPair(exApt, exG, T);
      // 成长口径综合分
      const ms = ypScoreNew() ? ypMateScore(base, s, T) : 0;
      // 记一条（val 在成长口径下换成加权值）
      out.push({ id: s.id, gain, keys: hit, u: ypPool(base, s).size, sk: s.sk.length, val: ypScoreNew() ? vp.head : vp.val, ms });
    }
  }
  // 缺口多 → 综合分 → 期望数值高 → 池小 → 条数少（旧口径 ms 恒为 0，自动退化）
  out.sort((a, b) => b.gain - a.gain || b.ms - a.ms || b.val - a.val || a.u - b.u || a.sk - b.sk);
  // 截断
  return out.slice(0, n || 3);
}

/* ---------- 教程对齐：成长 / 批命升高级 / 灵力 / 试穿 / 队列 ---------- */
// 单条灵技的自带灵力（复刻 yao.js yaoItemPow）：普通 pow[0]、高级 pow[1]、秘技 miPow，再 × 成长 × 10
function ypLingPow(s) {
  // 没有器灵
  if (!s) return 0;
  // 游戏平衡
  const B = (typeof YAO_BAL !== 'undefined' && YAO_BAL) || {};
  // 档位
  const P = Array.isArray(B.pow) ? B.pow : [1, 2];
  // 秘技
  const MP = Number.isFinite(B.miPow) ? B.miPow : 1.5;
  // 合计
  const raw = (s.sk || []).reduce((n, x) => n + (ypIsMi(x.k) ? MP : (P[x.hi ? 1 : 0] || 0)), 0);
  // 乘成长再 ×10，保留一位
  return Math.round(raw * (s.g || 1) * 10) / 10;
}
// 强化倍率：每级 +8%，+15 = ×2.2
function ypPlusM(plus) {
  // 与 items.js plusM 一致
  return 1 + .08 * (plus || 0);
}
// 强化到目标等级还要多少石头（含失败重试与 +10 以上掉级，给个期望值）
function ypEnhExpect(plus, to, r) {
  // 目标
  const T = to == null ? 15 : to;
  // 期望
  let n = 0;
  // 逐级
  for (let p = plus; p < T; p++) {
    // 成功率（items.js enhCost.ch）
    const ch = p < 5 ? 1 : Math.max(.2, 1 - (p - 4) * .1);
    // 单次石头
    const sh = 3 + p * 3 + (r || 0) * 2;
    // 有失败重试；+10 以上失败掉一级，按 1.5 倍惩罚估
    const risk = p >= 10 ? 1.5 : 1;
    // 累加
    n += sh / ch * risk;
  }
  // 取整
  return Math.round(n);
}
// 批命里「升成高级」的部分：身上已有普通、且箱里有这张高级残页 = 100% 成功、0 魂玉
function ypBookUp(base) {
  // 没底子
  if (!base) return [];
  // 残页
  const P = ypPages();
  // 结果
  const out = [];
  // 逐条
  for (const x of base.sk) {
    // 秘技没有高级；已经是高级跳过
    if (x.hi || ypIsMi(x.k)) continue;
    // 高级残页
    const pg = P[x.k];
    // 没有
    if (!pg || !(pg[1] > 0)) continue;
    // 记下来
    out.push({ k: x.k, n: pg[1] });
  }
  // 返回
  return out;
}
// 静默升高级：批命前自动把已有普通版升上去，不重画、不打断流程
// 与 ypBookUpRun 的差异：这里是自动流程的一环，运行中被占用时静默返回 0（不写 note、不重画）
function ypBookUpSilent() {
  // 炼妖在跑时不动同一只底子，避免两个流程同时改写
  if (YP.running) return 0;
  // 底子
  const base = ypBase();
  // 没有
  if (!base) return 0;
  // 待升列表
  const list = ypBookUp(base);
  // 成功数
  let ok = 0;
  // 逐条写
  for (const x of list) {
    // 调游戏批命
    const r = typeof yaoBook === 'function' ? yaoBook(base.id, x.k, 1) : { err: '没有 yaoBook' };
    // 成功计数
    if (r && !r.err) ok++;
  }
  // 有改动就清模拟缓存（目标没变，但档位变了）
  if (ok) { YP.mc = null; YP.mcKey = ''; ypPotDirty(); }
  // 返回成功条数
  return ok;
}
// 批量把上面这些升成高级（每条 1 张残页，必定成功）
// 与 ypBookUpSilent 的差异：这是用户点击的按钮，运行中被占用时写 note 并重画，给出明确反馈
function ypBookUpRun() {
  // 炼妖在跑时先别升：两个流程会同时改同一只底子
  if (YP.running) { YP.note = '先暂停炼妖再升高级'; YP.noteKind = 'bad'; ypRender(); return; }
  // 一键毕业（含暂停）进行中：毕业会自己升高级，手工再升会打乱它的阶段
  if (YP.grad.on || YP.grad.paused) { YP.note = '一键毕业进行中，先停止毕业再升高级'; YP.noteKind = 'bad'; ypRender(); return; }
  // 底子
  const base = ypBase();
  // 待升
  const list = ypBookUp(base);
  // 没有
  if (!base || !list.length) { YP.note = '没有可 100% 升高级的条目（需要身上有普通版 + 箱里有高级残页）'; YP.noteKind = 'bad'; ypRender(); return; }
  // 成功数
  let ok = 0;
  // 逐条
  for (const x of list) {
    // 真调用游戏批命
    const r = typeof yaoBook === 'function' ? yaoBook(base.id, x.k, 1) : { err: '没有 yaoBook' };
    // 成功
    if (r && !r.err) ok++;
  }
  // 清缓存
  YP.mc = null; YP.mcKey = ''; YP.why = false; ypPotDirty();
  // 说明
  YP.note = `已把 ${ok}/${list.length} 条升成高级（0 魂玉，100% 成功）`; YP.noteKind = ok ? 'good' : 'bad';
  // 重画
  ypRender();
}
// 试穿：把器灵塞进宿主算出来的伤害 / 坚韧倍率（复刻 yao_ui.js yaoTryRows）
function ypTryRows(host, ling) {
  // 没宿主或没游戏函数
  if (!host || !ling || typeof yaoTryRows !== 'function' || typeof yaoItemFix !== 'function') return [];
  try {
    // 深拷贝宿主
    const c = JSON.parse(JSON.stringify(host));
    // 放入器灵
    c.ling = JSON.parse(JSON.stringify(ling));
    // 武器要带基伤
    if (c.t === 'weapon') c.ling.base = { min: host.min || 0, max: host.max || 0 };
    // 重算词条
    yaoItemFix(c);
    // 交给游戏算
    return yaoTryRows(c) || [];
  } catch (e) {
    // 出错就不显示
    return [];
  }
}
// 一条灵技在 +15 后的实际数值（词条值 × plusM；灵器不吃 ilvl 之外的加成）
function ypAffAt(aff, plus) {
  // 没词条
  if (!aff) return [];
  // 逐条
  return aff.map(f => ({ k: f.k, raw: f.v, at: Math.round(f.v * ypPlusM(plus) * 10) / 10, pct: !!(typeof AFF !== 'undefined' && AFF[f.k] && AFF[f.k].p) }));
}
// 材料池体检：成长达标几只、魂几只、被硬门槛排掉几只
function ypPoolStat() {
  // 底子
  const base = ypBase();
  // 全部可炼
  const all = base ? ypMats(base) : [];
  // 达标
  const ok = all.filter(s => ypGrowthOk(s)).length;
  // 魂
  const soul = A.yao.pot.filter(s => ypIsSoul(s)).length;
  // 返回
  return { all: all.length, ok, low: all.length - ok, soul };
}
// 全壶残页总量（普通 + 高级）
function ypPageStock() {
  // 残页表
  const P = ypPages();
  // 累加
  let n = 0;
  // 逐 key
  for (const k of Object.keys(P)) {
    // 双档
    n += (P[k][0] || 0) + (P[k][1] || 0);
  }
  // 返回
  return n;
}
// 批命棘轮缓存：键覆盖全部输入，命中就直接复用上一帧结果
let ypBookRatCk = '', ypBookRatVal = null;
// 缓存键：底子词条 + 画押 + 目标与逐条档位 + 各页 key 的两档张数
// 残页总量不足也要阻断，所以数量变化必须进键，不能只记「有没有」
function ypBookRatKey(base) {
  // 底子词条与高级标记（骊珠 / 秘技数都在里面）
  const sk = base.sk.map(x => x.k + (x.hi ? 1 : 0)).join('.');
  // 目标 + 全局档位 + 逐条档位
  const ts = ypTargetSig(YP.targets, YP.onlyHi, YP.loSet, YP.hiSet);
  // 目标涉及的页 key（诀会展开成 jt / js）
  const need = ypPageNeed([...YP.targets]);
  // 逐页记两档张数
  const pg = Object.keys(need).sort().map(pk => {
    // 这一页的两档
    const p = (A.yao.pages || {})[pk] || [];
    // 页 key + 普通 / 高级张数
    return pk + '=' + (p[0] || 0) + '/' + (p[1] || 0);
  }).join(',');
  // 拼起来
  return `${base.id}|${sk}|${base.lock || ''}|${ts}|${pg}`;
}
// 批命直写：条数只增不减（失败 = 顶掉一条未画押的，条数不变），用蒙特卡洛估期望残页
function ypBookRatchet(base) {
  // 没底子
  if (!base) return null;
  // 状态签名
  const ck = ypBookRatKey(base);
  // 命中缓存
  if (ck === ypBookRatCk && ypBookRatVal) return ypBookRatVal;
  // 目标
  const T = ypT();
  // 底子已有秘技（含诀）
  const mi = base.sk.filter(x => ypIsMi(x.k)).length;
  // 格子上限
  const cap = ypCapN(base);
  // 秘技上限：按游戏实际口径
  const miCap = ypMiCap(base);
  // 已有目标
  const has = T.filter(k => ypHit(base, k, YP.onlyHi));
  // 缺的
  const miss = T.filter(k => !ypHit(base, k, YP.onlyHi));
  // 底子现有的诀条数
  const jueBase = base.sk.filter(x => ypIsJue(x.k)).length;
  // 已命中的诀目标（这些诀已被目标占用，不能拿改）
  const jueHit = has.filter(k => ypIsJue(k)).length;
  // 可原地改写的空余诀：已有诀 - 已命中的诀目标
  const jueSpare = Math.max(0, jueBase - jueHit);
  // 缺的诀目标
  const jueMiss = miss.filter(k => ypIsJue(k));
  // 需要新增的诀格：能靠空余诀原地改写的不占新格
  const jueNew = Math.max(0, jueMiss.length - jueSpare);
  // 缺的非诀秘技（化 / 契 / 变 / 其他）
  const miMiss = miss.filter(k => ypIsMi(k) && !ypIsJue(k)).length;
  // 最终秘技条数：底子现有 + 新增诀格 + 新增非诀秘技
  const miFinal = mi + jueNew + miMiss;
  // 缺的灵技（非秘技）条数
  const lingMiss = miss.filter(k => !ypIsMi(k)).length;
  // 目标最终要占的格数：灵技 + 秘技
  const slotNeed = lingMiss + miFinal;
  // 灵技可用格：按最终秘技数扣，避免特殊词条偷吃灵技格
  const room = Math.max(0, cap - miFinal);
  // 残页表
  const P = ypPages();
  // 每条缺口需要哪种残页：0 普通 / 1 高级（逐条判断，不再全局一刀切）
  const needOf = k => ypHiReq(k) ? 1 : 0;
  // 缺高级残页的目标
  const needHi = miss.filter(k => needOf(k) === 1);
  // 缺普通残页的目标
  const needLo = miss.filter(k => needOf(k) === 0);
  // 按各自需要的档位判断有没有残页（诀没有 x:j.* 残页，要 jt+js 两类页都有普通档）
  const lackPages = miss.filter(k => {
    // 诀：jt / js 任一页缺普通档就算缺
    if (ypIsJue(k)) return ypJuePageKeys(k).some(pk => !P[pk] || !(P[pk][0] > 0));
    // 普通词条：按需要的档位判断
    const p = P[k]; return !p || !(p[needOf(k)] > 0);
  });
  // 灵技现有条数
  const ling0 = base.sk.filter(x => !ypIsMi(x.k)).length;
  // 结果骨架（mi / room 用最终秘技数，界面提示才和实际一致）
  const out = { cap, room, ling0, mi: miFinal, start: has.length, need: T.length, miss: miss.length, lackPages, pageShort: [], needHi, needLo, pages: 0, pagesHi: 0, pagesLo: 0, p50: 0, p90: 0, p90Hi: 0, p90Lo: 0, per: [], ok: false, why: '' };
  // 秘技上限：炼妖会截断、批命写超上限只会顶掉旧的，永远凑不齐
  if (miFinal > miCap) {
    // 说明：原地改写的诀不新增秘技，只有真正新增的才计入
    out.why = `秘技将达到 ${miFinal} 条，超过上限 ${miCap} 条（底子 ${mi} + 新增 ${miFinal - mi}），先减掉 ${miFinal - miCap} 条秘技目标，或换一只不带非目标秘技的底子`;
    // 写缓存并返回
    ypBookRatCk = ck; ypBookRatVal = out;
    return out;
  }
  // 目标占格超过上限（诀原地改写不占格，不再重复扣）
  if (slotNeed > cap) {
    // 说明
    out.why = `目标要占 ${slotNeed} 格（灵技 ${lingMiss} + 秘技 ${miFinal}），超过上限 ${cap} 格，先减掉 ${slotNeed - cap} 条目标，或换一只天生词条更少的底子`;
    // 写缓存并返回
    ypBookRatCk = ck; ypBookRatVal = out;
    return out;
  }
  // 已经齐了
  if (!miss.length) {
    // 可行
    out.ok = true;
    // 写缓存并返回
    ypBookRatCk = ck; ypBookRatVal = out;
    return out;
  }
  // 有 key 没残页
  if (lackPages.length) {
    // 说明；鸣没有残页可写，要补一句来源是魂
    out.why = `缺 ${lackPages.length} 条没有残页：${lackPages.map(k => ypKn(k)).join('、')}${lackPages.some(k => ypIsMing(k)) ? '（鸣没有残页，只能靠带鸣的魂夺魂继承）' : ''}`;
    // 写缓存并返回
    ypBookRatCk = ck; ypBookRatVal = out;
    return out;
  }
  // 按页 key 汇总总需求与总库存：多条诀共用同一个诀页 / 术页时，只看「有没有」会漏掉总量不足
  const pageShort = ypPageShort(miss);
  // 记进结果
  out.pageShort = pageShort;
  // 总量不够就提前阻断，说明每类缺几张
  if (pageShort.length) {
    // 说明
    out.why = `残页总量不足：${ypPageShortText(pageShort)}，先补到至少每条都能写一次`;
    // 写缓存并返回
    ypBookRatCk = ck; ypBookRatVal = out;
    return out;
  }
  // 伪随机（独立于游戏 RNG）
  let seed = 20261113;
  // LCG
  const rnd = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
  // 加格率
  const pAt = n => (typeof yaoBookChance === 'function') ? yaoBookChance({ sk: new Array(n).fill({ k: '_', hi: 0 }) }) : (n >= 10 ? .1 : [1, 1, 1, 1, .7, .55, .4, .3, .2, .15][n] || .1);
  // 诀目标单独核算：改诀原地换内容必中、不占新格，不进加格率随机模拟；按最坏每条 2 张普通页（jt+js 各一）计入预算，实际只会更省
  const jueMissIdx = [];
  // 逐目标记下缺的诀下标
  T.forEach((k, i) => { if (ypIsJue(k) && !ypHit(base, k, YP.onlyHi)) jueMissIdx.push(i); });
  // 诀固定消耗（普通档）
  const juePages = jueMissIdx.length * 2;
  // 已有的非诀目标数（模拟填槽用，诀不占灵技槽）
  const hasLing = has.filter(k => !ypIsJue(k)).length;
  // 一轮模拟（只模拟非诀目标的加格 / 顶格）
  const one = () => {
    // 灵技槽：目标下标或 -1
    const slots = [];
    // 先填已有的非目标灵技
    for (let i = 0; i < ling0; i++) slots.push(-1);
    // 把已有的非诀目标放进槽
    for (let i = 0; i < Math.min(hasLing, slots.length); i++) slots[i] = i;
    // 残页总数
    let pages = 0;
    // 高级残页消耗
    let ph = 0;
    // 普通残页消耗
    let pl = 0;
    // 逐条消耗：每条目标自己吃掉的残页数（残页按词条一一对应，不能跨条均摊）
    const per = new Array(T.length).fill(0);
    // 安全阀
    for (let g = 0; g < 20000; g++) {
      // 缺的目标下标（诀走 yaoJuePage 单独路径，不在此加格模拟）
      const missing = [];
      // 逐个
      for (let i = 0; i < T.length; i++) if (!ypIsJue(T[i]) && slots.indexOf(i) < 0) missing.push(i);
      // 齐了
      if (!missing.length) break;
      // 挑一条
      const k = missing[Math.floor(rnd() * missing.length)];
      // 消耗
      pages++;
      // 这条自己吃掉一张
      per[k]++;
      // 按这条需要的档位计数
      if (needOf(T[k]) === 1) ph++; else pl++;
      // 条数（灵技）
      const n = slots.length;
      // 成功加格
      if (mi + n < cap && rnd() < pAt(n)) { slots.push(k); continue; }
      // 失败：顶掉一条随机灵技
      if (!n) continue;
      // 随机位置
      slots[Math.floor(rnd() * n)] = k;
    }
    // 叠加诀的固定消耗：每条缺的诀记 2 张
    for (const i of jueMissIdx) per[i] = 2;
    // 返回（含诀）
    return { pages: pages + juePages, ph, pl: pl + juePages, per };
  };
  // 取样
  const R = 1200;
  // 收集
  const arr = [];
  // 累加
  for (let i = 0; i < R; i++) arr.push(one());
  // 总页数排序
  const tot = arr.map(x => x.pages).sort((a, b) => a - b);
  // 高级页数排序
  const his = arr.map(x => x.ph).sort((a, b) => a - b);
  // 普通页数排序
  const los = arr.map(x => x.pl).sort((a, b) => a - b);
  // 取分位
  out.pages = Math.round(tot.reduce((a, b) => a + b, 0) / R);
  out.pagesHi = Math.round(his.reduce((a, b) => a + b, 0) / R);
  out.pagesLo = Math.round(los.reduce((a, b) => a + b, 0) / R);
  // 逐条平均消耗：每条目标自己要吃多少张（残页按词条一一对应）
  out.per = T.map((k, i) => arr.reduce((n, x) => n + (x.per[i] || 0), 0) / R);
  out.p50 = tot[Math.floor(R * .5)];
  out.p90 = tot[Math.floor(R * .9)];
  out.p90Hi = his[Math.floor(R * .9)];
  out.p90Lo = los[Math.floor(R * .9)];
  out.ok = true;
  // 写缓存
  ypBookRatCk = ck; ypBookRatVal = out;
  // 返回
  return out;
}
// 批命预算：期望 × 4，并保证普通 / 高级两类各自 p90 的 1.5 倍之和（混合目标两类都要吃），下限 20
function ypBookBudget(r) {
  // 没有预估
  if (!r) return 0;
  // 普通 p90：取不到按 0
  const lo = Number.isFinite(r.p90Lo) ? r.p90Lo : 0;
  // 高级 p90：取不到按 0
  const hi = Number.isFinite(r.p90Hi) ? r.p90Hi : 0;
  // 两类长尾相加：只取较紧的一类，混合目标时会低估另一类的消耗
  const tail = Math.ceil(lo * 1.5) + Math.ceil(hi * 1.5);
  // 预算
  return Math.max(20, r.pages * 4, tail);
}
// 批命直写每批写几张：写完让出事件循环，避免长循环卡住界面
const YP_BOOK_STEP = 3;
// 批写作业令牌：每次开写 / 停止都自增，已排队的下一批看到令牌变了就立刻退出
let ypBookTok = 0;
// 当前批写作业：预算 90% 暂停后，用户点「继续加预算 / 停止」时要用它恢复
let ypBookJob = null;

/* ---------- 不可逆操作的 3 秒倒计时确认 ---------- */
// 第二击必须等满 3 秒：防止误决策时手快连点
const YP_CONFIRM_MS = 3000;
// 确认令牌：作废过期状态
let ypConfirmTok = 0;
// 倒计时刷新定时器
let ypArmTimer = 0;
// 进入待确认（id：拓印料 id；其他操作为空）
function ypArmSet(act, id) {
  // 记下动作、目标 id、时间与令牌
  YP.confirm = { act, id: id || '', at: Date.now(), token: ++ypConfirmTok };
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
    // 逐个按钮更新
    for (const el of document.querySelectorAll(`#yfp [data-yp-confirm="${YP.confirm.act}"]`)) {
      // 已到点
      el.textContent = left > 0 ? `确认（${left}s）` : '点击确认执行';
      // 倒计时期间禁用
      el.disabled = left > 0;
    }
    // 到点就停
    if (!left) { clearInterval(ypArmTimer); ypArmTimer = 0; }
  }, 250);
}
// 执行：按批命直写把缺口补齐（只走 yaoBook，单步，自带存档）
function ypBookWriteRun() {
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
    // 写之后
    const now = base.sk.map(x => x.k);
    // 被顶掉的
    YP.lastEvict = snap.filter(k => now.indexOf(k) < 0);
    // 新加的
    YP.lastAdd = now.filter(k => snap.indexOf(k) < 0);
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
  // 没齐、没到预算且没有异常：让出事件循环继续
  if (!err && job.used < job.budget && hit < job.T.length) { setTimeout(() => ypBookWriteTick(job), 0); return; }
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

/* ---------- 方案 ---------- */
// 定向合成缓存：键覆盖全部输入，命中就不再枚举 C(n,3)
let ypSynthCk = '', ypSynthVal = null;
// 缓存键：壶指纹 + 目标与逐条档位 + 资质门槛 + 种族 / 五行 + 成长硬门槛 + 选材口径
function ypSynthKey() {
  // 资质下限
  const apt = YP.aptMin.join('.');
  // 种族 / 五行
  const race = (YP.useSp ? 1 : 0) + ':' + (YP.sp || '') + ':' + YP.wx;
  // 成长硬门槛
  const g = (YP.gHard ? 1 : 0) + ':' + YP.gMin;
  // 拼起来
  return `${ypPotSig()}|${ypTargetSig(YP.targets, YP.onlyHi, YP.loSet, YP.hiSet)}|${apt}|${race}|${g}|${YP.scoreMode}`;
}
// 写定向合成缓存并返回
function ypSynthSave(ck, val) {
  // 记下
  ypSynthCk = ck; ypSynthVal = val;
  // 返回
  return val;
}
// 定向合成方案：三只覆盖全部目标，手选最多 3 条
function ypSynthPlan() {
  // 状态签名
  const ck = ypSynthKey();
  // 命中缓存
  if (ck === ypSynthCk && ypSynthVal) return ypSynthVal;
  // 参与判定的目标
  const T = ypT();
  // 没目标
  if (!T.length) return ypSynthSave(ck, { ok: false, reason: '先勾目标词条', best: null });
  // 合成材料要求
  let cands = A.yao.pot.filter(s => !s.keep && !s.bind && !(typeof yaoIsSoul === 'function' && yaoIsSoul(s)));
  // 有五行 / 种族要求就只留符合的
  cands = cands.filter(s => ypRaceOk(s));
  // 不够三只
  if (cands.length < 3) return ypSynthSave(ck, { ok: false, reason: `可当合成材料的妖灵只有 ${cands.length} 只，需要 3 只`, best: null });
  // 覆盖数
  const cov = s => {
    // key 集合
    const set = new Set(s.sk.map(x => x.k));
    // 命中数
    let c = 0;
    // 统计
    for (const k of T) if (set.has(k)) c++;
    // 返回
    return c;
  };
  // 排序：覆盖多、资质/成长好、条数少优先（好的资质进候选池，别被覆盖数挤出去）
  // 成长口径：覆盖 → 加权数值 → 旧系数 → 条数少；旧口径保持原样
  cands.sort((a, b) => ypScoreNew()
    ? (cov(b) - cov(a) || ypValHead(b.apt, b.g, T) - ypValHead(a.apt, a.g, T) || ypValF(b.apt, b.g, T) - ypValF(a.apt, a.g, T) || a.sk.length - b.sk.length)
    : (cov(b) - cov(a) || ypValF(b.apt, b.g, T) - ypValF(a.apt, a.g, T) || a.sk.length - b.sk.length));
  // 候选池，控制组合数量
  const pool = cands.slice(0, 24);
  // 可行组合
  let best = null;
  // 最接近的组合（不可行时用来解释）
  let near = null;
  // 被资质/成长校验拦下的原因：apt 资质 / g 成长
  let gateWhy = '';
  // 枚举三元组
  for (let i = 0; i < pool.length; i++) {
    // 第二只
    for (let j = i + 1; j < pool.length; j++) {
      // 第三只
      for (let k = j + 1; k < pool.length; k++) {
        // 三只
        const trio = [pool[i], pool[j], pool[k]];
        // 共有词条（自动必带）
        const auto = new Set(trio[0].sk.map(x => x.k).filter(x => trio.every(m => m.sk.some(y => y.k === x))));
        // 并集
        const uni = new Set(trio.flatMap(m => m.sk.map(x => x.k)));
        // 还需要手选的
        const manual = T.filter(x => !auto.has(x));
        // 目标种族：优先用户要求的，否则取品阶最高的材料
        const spId = ypSpReq() || trio.slice().sort((a, b) => b.kind - a.kind)[0].sp;
        // 记录最接近的组合
        if (!near || auto.size > near.auto.length) near = { trio, auto: [...auto], manual, spId, near: true };
        // 有目标拿不到
        if (T.some(x => !uni.has(x))) continue;
        // 手选上限 3
        if (manual.length > 3) continue;
        // 合成后的期望资质：三只最大 ×1.00~1.05（这是唯一能拔资质的一步）
        const exApt = ypSynthApt(trio);
        // 合成后的期望成长：三只最大
        const exG = ypSynthG(trio);
        // 用户设的资质下限：这一组做不出达标成品就跳过
        if (!ypAptGate(null, exApt)) { if (gateWhy !== 'apt') gateWhy = 'apt'; continue; }
        // 用户设了成长硬门槛：三只最高都不到线就跳过
        if (YP.gHard && YP.gMin > 0 && exG < YP.gMin - 1e-9) { if (!gateWhy) gateWhy = 'g'; continue; }
        // 期望数值：成长口径用封顶降权后的加权值，旧口径用原系数
        const val = ypScoreNew() ? ypValHead(exApt, exG, T) : ypValF(exApt, exG, T);
        // 数值偏移夹到 ±0.5，只在基础分相近时微调，不能翻转「自动必带 / 手选余量」的主导地位
        const vbias = Math.max(-0.5, Math.min(0.5, (val - 1) * 5));
        // 打分：自动必带越多越好，期望数值越高越好，材料越干净越好
        const sc = auto.size * 10 + (3 - manual.length) * 4 + vbias - trio.reduce((n, m) => n + m.sk.length, 0) * .01;
        // 更优
        if (!best || sc > best.sc) best = { trio, auto: [...auto], manual, spId, sc, near: false, exApt, exG };
      }
    }
  }
  // 可行
  if (best) return ypSynthSave(ck, { ok: true, reason: '', best });
  // 全壶并集，用来判断到底缺什么
  const uniAll = new Set(cands.flatMap(s => s.sk.map(x => x.k)));
  // 一条都没有的词条
  const lack = T.filter(k => !uniAll.has(k));
  // 原因
  let reason;
  // 完全没有来源
  if (lack.length) reason = `壶里没有能当材料的妖灵带「${lack.map(k => ypKn(k)).join('、')}」`;
  // 资质门槛把组合全拦了
  else if (gateWhy === 'apt') reason = `按当前「资质 ≥」要求没有可行的三只：合成资质 = 三只最大 ×1.00–1.05，只校验目标词条对应的维度`;
  // 成长硬门槛把组合全拦了
  else if (gateWhy === 'g') reason = `按成长 ≥ ${YP.gMin}（直接排除）没有可行的三只：合成成长取三只最大`;
  // 手选放不下
  else reason = `目标 ${T.length} 条，手选最多 3 条，需要至少 ${T.length - 3} 条被三只同时带上；目前最多共有 ${near ? near.auto.length : 0} 条`;
  // 返回
  return ypSynthSave(ck, { ok: false, reason, best: near });
}
// 批命可用的目标
function ypBookPlan(base) {
  // 结果
  const out = [];
  // 没底子
  if (!base) return out;
  // 残页表
  const P = ypPages();
  // 残页成功率只与底子有关，循环外算一次
  const chance = typeof yaoBookChance === 'function' ? yaoBookChance(base) : 1;
  // 逐条目标（所有目标都参与判定）
  for (const k of ypT()) {
    // 已有
    const cur = base.sk.find(x => x.k === k);
    // 已经满足（逐条档位）
    if (cur && (!ypHiReq(k) || cur.hi)) continue;
    // 需要高级
    const needHi = ypHiReq(k) ? 1 : 0;
    // 页面
    const pg = P[k];
    // 有对应残页：诀看 jt+js 两类页（或壶里有妖灵带），其余看 pages[k] 所需档位
    const has = ypIsJue(k) ? ypJueHasSource(k) : !!(pg && (pg[needHi] || 0) > 0);
    // 记下来
    out.push({ k, has, needHi, cur: !!cur, chance });
  }
  // 未画押的条数（画押的那条不会被顶掉，其余都可能）
  const unlocked = ypUnlockedN(base);
  // 边界警告：只剩 1 条未画押时，失败必定顶掉它
  if (unlocked <= 1 && base.sk.length > 0) out.warn = '只剩 1 条未画押，批命失败必定顶掉它';
  // 还没画押时，提醒先锁住「补回来最难」的那条目标（该档残页最少的）
  if (out.length && !base.lock) {
    // 候选按难度排序，取第一条
    const top = ypLockCand(base)[0];
    // 残页为 0 的也要提示：那条一旦被顶掉就补不回来
    if (top) out.warn = (out.warn ? out.warn + '；' : '') + `建议先画押「${ypKn(top.k)}」再写：它需要的${top.need ? '朱批' : '普通'}残页只剩 ${top.n} 张，被顶掉后最难补回来`;
  }
  // 返回
  return out;
}
// 画押候选：底子身上、属于目标、当前已满足的词条，按「补回来有多难」排序
// 难度 = 该条所需档位（高级要朱批 / 普通要普通）的残页剩余张数，越少越难补；同数量时满足的优先、高级优先、再按 key 定序
function ypLockCand(base) {
  // 没底子
  if (!base) return [];
  // 残页表
  const P = ypPages();
  // 目标集合
  const T = new Set(ypT());
  // 结果
  const list = [];
  // 逐条看底子身上的词条
  for (const x of base.sk) {
    // 不是目标不锁
    if (!T.has(x.k)) continue;
    // 需要哪一档：1 高级 / 0 普通（秘技恒为普通）
    const need = ypHiReq(x.k) ? 1 : 0;
    // 诀用 jt+js 普通档合计；其余读 pages[k] 两档
    const isJue = ypIsJue(x.k);
    const lo = isJue ? ypKeyPageLo(x.k) : ((P[x.k] && (P[x.k][0] || 0)) || 0);
    const hi = isJue ? 0 : ((P[x.k] && (P[x.k][1] || 0)) || 0);
    // 记一条
    list.push({ k: x.k, need, lo, hi, n: need ? hi : lo, sat: ypHit(base, x.k, YP.onlyHi) });
  }
  // 已满足的优先（锁住的是有效进度），再比该档库存升序，再高级优先，最后按 key 稳定排序
  list.sort((a, b) => (b.sat - a.sat) || (a.n - b.n) || (b.need - a.need) || String(a.k).localeCompare(String(b.k)));
  // 返回
  return list;
}
// 画押建议：遵循用户手动指定（'' 自动 / 'none' 不锁 / 具体 key），否则取「最难补」的第一条
function ypLockPlan(base) {
  // 没底子
  if (!base) return null;
  // 资源（与 yaoLock 的消耗一致）
  const cost = (typeof YAO_BAL !== 'undefined' && YAO_BAL.jade && YAO_BAL.jade.lock) || 30;
  if (A.yao.jade < cost || A.yao.cinnabar < 1) return null;
  // 已经画押
  if (base.lock) return null;
  // 用户选择不画押
  if (YP.lockPick === 'none') return null;
  // 候选
  const cand = ypLockCand(base);
  // 没有
  if (!cand.length) return null;
  // 手动指定优先（指定的那条不在了就退回自动，避免锁到不存在的词条）
  if (YP.lockPick) {
    // 还在候选里
    const hit = cand.find(c => c.k === YP.lockPick);
    // 用指定的
    if (hit) return hit.k;
  }
  // 自动：最难补的那条
  return cand[0].k;
}
// 批命残页缺口：逐条判断需要普通还是高级，再按类型汇总
function ypBookGap(base, rat0) {
  // 没底子
  if (!base) return [];
  // 棘轮预估（优先复用整页已算好的）
  const rat = rat0 || ypBookRatchet(base);
  // 完全不可行
  if (!rat) return [];
  // 残页表
  const P = ypPages();
  // 还缺的目标
  const miss = ypT().filter(k => !ypHit(base, k, YP.onlyHi));
  // 每条需要的档位：0 普通 / 1 高级
  const needOf = k => ypHiReq(k) ? 1 : 0;
  // 缺高级的
  const hiKeys = miss.filter(k => needOf(k) === 1);
  // 缺普通的
  const loKeys = miss.filter(k => needOf(k) === 0);
  // 结果
  const out = [];
  // 不可行：残页完全没有 / 总量不足时给补页指引，格数 / 已齐等其它原因不归这里
  if (!rat.ok) {
    // 总量不足：每条都有页，但共用页 key 的库存不够，说明每类缺几张
    if (rat.pageShort && rat.pageShort.length) return [`残页总量不足：${ypPageShortText(rat.pageShort)}，补到至少每条都能写一次再开始`];
    // 不是缺残页
    if (!rat.lackPages || !rat.lackPages.length) return [];
    // 按档位分组列出
    const hiLack = hiKeys.filter(k => !(((P[k] || [])[1]) > 0));
    const loLack = loKeys.filter(k => !(((P[k] || [])[0]) > 0));
    // 高级
    if (hiLack.length) out.push(`高级残页不足：${hiLack.map(k => ypKn(k)).join('、')} 没有高级残页（需高级）`);
    // 普通
    if (loLack.length) out.push(`普通残页不足：${loLack.map(k => ypKn(k)).join('、')} 没有普通残页（需普通）`);
    // 返回
    return out;
  }
  // 不需要补
  if (!(rat.pages > 0)) return [];
  // 逐条算缺口：残页按词条一一对应，每条只用它自己的库存，不能跨条均摊
  const Ti = ypT();
  // 这条自己平均需要多少张（模拟时按目标下标累计）
  const needOfKey = k => { const i = Ti.indexOf(k); return i >= 0 && rat.per ? rat.per[i] : 0; };
  // 同类型缺口 = 各条缺口之和
  const deficit = keys => keys.reduce((n, k) => {
    // 这条需要的张数
    const need = Math.ceil(needOfKey(k));
    // 这条现有的对应档位
    const have = ((P[k] || [])[needOf(k)]) || 0;
    // 累加这条自己的缺口
    return n + Math.max(0, need - have);
  }, 0);
  // 高级缺口
  const dHi = deficit(hiKeys);
  // 普通缺口
  const dLo = deficit(loKeys);
  // 高级不足：去合成
  if (dHi > 0) out.push(`高级残页不足：还差约 ${dHi} 张（需高级：${hiKeys.map(k => ypKn(k)).join('、')}）`);
  // 普通不足：去刷 / 超度，不能合成
  if (dLo > 0) out.push(`普通残页不足：还差约 ${dLo} 张（需普通：${loKeys.map(k => ypKn(k)).join('、')}）`);
  // 返回
  return out;
}
// 缺口清单
function ypGaps(base, mate, p, rat0) {
  // 结果
  const out = [];
  // 批命残页缺口（普通 / 高级分开），复用同一帧已算好的棘轮
  const pgGap = ypBookGap(base, rat0);
  // 单次费用
  const cost = ypFuseCostSafe();
  // 没底子
  if (!base) {
    // 提示
    out.push('壶里没有可当主灵的妖灵');
    // 返回
    return out;
  }
  // 概率为 0：说明缺什么
  if (!(p > 0)) {
    // 池：底子 + 全部材料
    const pool = ypPool(base, mate);
    // 逐条目标（所有目标都参与判定）
    for (const k of ypT()) {
      // 池里没有
      if (!pool.has(k)) {
        // 池里没有：说清全壶到底有没有、为什么用不了
        out.push(`「${ypKn(k)}」${ypLackNote(k)}`);
        // 下一条
        continue;
      }
      // 这条要高级但壶里只有普通（逐条判断）
      if (ypHiReq(k) && !pool.get(k)) out.push(`「${ypKn(k)}」只有普通版，需要朱批残页升成高级`);
    }
    // 种族要求
    if (ypSpReq() && !A.yao.pot.some(s => s.sp === ypSpReq() && s.id !== base.id && ypMatOk(s, base))) out.push(`没有别的「${ypSpReq()}」可以当材料`);
    // 没有材料
    if (!ypMats(base).length) out.push('没有可用材料（收藏 / 誓约 / 魂 / 画押 都不参与）');
    // 批命缺页也要说出来（普通 / 高级动作不同）
    out.push(...pgGap);
    // 返回
    return out;
  }
  // 期望次数
  const need = 1 / p;
  // 材料数
  const mats = ypMats(base).length;
  // 材料不够
  if (mats < need) out.push(`材料约缺 ${Math.ceil(need - mats)} 只（期望 ${need.toFixed(1)} 次）`);
  // 魂玉缺口
  if (A.yao.jade < need * cost.jade) out.push(`魂玉约缺 ${ypNum(Math.ceil(need * cost.jade - A.yao.jade))}`);
  // 金币缺口
  if (cost.gold > 0 && S.gold < need * cost.gold) out.push(`金币约缺 ${ypNum(Math.ceil(need * cost.gold - S.gold))}`);
  // 批命缺页
  out.push(...pgGap);
  // 返回
  return out;
}
// 最终目标：能不能入器
function ypGoal(spirit, host) {
  // 词条是否齐
  const miss = [...ypT()].filter(k => !spirit || !ypHit(spirit, k, YP.onlyHi));
  // 种族
  const spOk = !ypSpReq() || (spirit && spirit.sp === ypSpReq());
  // 品阶
  const kindOk = YP.kindMin < 0 || (spirit && spirit.kind >= YP.kindMin);
  // 资质：只查目标词条对应维度
  const aptOk = !!spirit && ypAptGate(spirit);
  // 宿主
  const hosts = ypHosts();
  // 魂玉
  const jadeOk = A.yao.jade >= (typeof YAO_BAL !== 'undefined' && YAO_BAL.jade ? YAO_BAL.jade.imbue : 10);
  // 誓约
  const bindOk = typeof yaoBoundElse === 'function' && spirit ? !yaoBoundElse(spirit) : true;
  // 汇总
  return { miss, spOk, kindOk, aptOk, hosts, jadeOk, bindOk, ok: !!(spirit && !miss.length && spOk && kindOk && aptOk && hosts.length && jadeOk && bindOk) };
}
// 装备词条预览（按宿主 ilvl 算）
function ypPreview(s, host) {
  // 没东西
  if (!s || !host || typeof yaoLine !== 'function') return [];
  // 逐条算
  const out = [];
  // 遍历词条
  for (const x of s.sk) {
    // 只算普通灵技
    if (ypIsMi(x.k)) continue;
    // 算值
    let v = 0;
    // 出错就当 0
    try { v = yaoLine(x, s, host.ilvl || 1).v; } catch (e) { v = 0; }
    // 记下来
    out.push({ k: x.k, hi: x.hi, v });
  }
  // 按值排
  out.sort((a, b) => b.v - a.v);
  // 返回
  return out;
}
// 方案签名，用于判断蒙特卡洛结果是否过期
function ypSig() {
  // 目标 + 开关 + 底子
  return [...YP.targets].sort().join(',') + '|' + YP.onlyHi + '|' + [...YP.loSet].sort().join(',') + '|' + [...YP.hiSet].sort().join(',') + '|' + ypSpReq() + '|' + YP.wx + '|' + YP.kindMin + '|' + YP.aptMin.join(',') + '|' + (YP.baseId || '') + '|' + YP.gMin + '|' + YP.gHard + '|' + [...YP.plans].sort().join(',');
}

/* ---------- 蒙特卡洛（只跑模型，不碰游戏状态） ---------- */
// 模拟「用最优材料一直炼，底子每次换成孩子」
function ypSimulate(trials) {
  // 底子
  const base0 = ypBase();
  // 没底子
  if (!base0 || !ypT().length) return null;
  // 目标
  const T = ypT();
  // 种族
  const spReq = ypSpReq();
  // 材料池：取最优的 40 只，按概率排序
  const mats = ypMats(base0).map(s => ({ s, p: ypFuseP(base0, s, YP.onlyHi, spReq) })).sort((a, b) => b.p - a.p).slice(0, 40);
  // 没材料
  if (!mats.length) return null;
  // 固定种子：同一底子 / 材料 / 目标 / 设置下结果稳定，且不推进游戏随机数
  const rnd = ypRndOf([base0.id, base0.apt, base0.g, base0.kind, mats.map(m => m.s.id).join(','), ypTargetSig()].join('|'));
  // 次数样本
  const counts = [];
  // 上限
  const MAX = 200;
  // 逐个样本
  for (let t = 0; t < trials; t++) {
    // 虚拟池
    let pool = ypPool(base0, null);
    // 虚拟画押
    let lock = base0.lock || '';
    // 虚拟种族
    let sp = base0.sp;
    // 虚拟品阶
    let kind = base0.kind;
    // 虚拟资质
    let apt = base0.apt.slice();
    // 虚拟成长
    let g = base0.g;
    // 轮次
    let n = 0;
    // 是否命中
    let hit = false;
    // 一直炼
    while (n < MAX) {
      // 每次都用当前最合适的材料（列表已按概率降序）
      const mate = mats[0];
      // 虚拟炼一次
      const r = ypVirtFuse(pool, lock, sp, kind, apt, g, mate.s, spReq, rnd);
      // 池 / 锁 / 状态
      pool = r.pool;
      // 画押
      lock = r.lock;
      // 种族
      sp = r.sp;
      // 品阶
      kind = r.kind;
      // 资质
      apt = r.apt;
      // 成长
      g = r.g;
      // 次数
      n++;
      // 判定
      if (ypVirtHit(pool, lock, sp, kind, apt, g, T, spReq)) { hit = true; break; }
    }
    // 记录（没命中记为 MAX）
    counts.push(hit ? n : MAX);
  }
  // 排序取分位
  counts.sort((a, b) => a - b);
  // 分位
  const q = f => counts[Math.min(counts.length - 1, Math.floor(counts.length * f))];
  // 单次费用
  const cost = ypFuseCostSafe();
  // 返回
  return {
    trials,
    p50: q(.5),
    p90: q(.9),
    jade50: q(.5) * cost.jade,
    jade90: q(.9) * cost.jade,
    gold50: q(.5) * cost.gold,
    gold90: q(.9) * cost.gold,
    fail: counts.filter(x => x >= MAX).length / trials,
  };
}
// 本地随机数：FNV 哈希做种子 + LCG；只给模型模拟用，绝不碰游戏随机数
function ypRndOf(key) {
  // 初始种子
  let seed = 2166136261;
  // 统一转字符串
  const s = String(key == null ? '' : key);
  // 逐字符混入
  for (let i = 0; i < s.length; i++) { seed ^= s.charCodeAt(i); seed = Math.imul(seed, 16777619) >>> 0; }
  // 返回 0–1 的取数函数
  return () => {
    // 线性同余
    seed = (Math.imul(seed, 1103515245) + 12345) >>> 0;
    // 取高 31 位归一化
    return (seed & 0x7fffffff) / 0x80000000;
  };
}
// 虚拟炼妖：只复刻词条 / 画押 / 品阶 / 资质的规则
function ypVirtFuse(pool, lock, sp, kind, apt, g, mate, spReq, rnd) {
  // 新池
  const out = new Map(pool);
  // 合并材料
  for (const x of mate.sk) {
    // 旧值
    const h = out.get(x.k);
    // 高级取最大
    if (h === undefined || (x.hi || 0) > h) out.set(x.k, x.hi || 0);
  }
  // 合并画押
  const must = [];
  // 底子画押
  if (lock && out.has(lock)) must.push(lock);
  // 材料画押
  if (mate.lock && out.has(mate.lock) && mate.lock !== lock) must.push(mate.lock);
  // 上限
  const cap = out.has('x:m.lilong') ? 18 : 16;
  // 池大小
  const u = out.size;
  // 权重
  const rows = ypRateRows();
  // 权重和
  let tot = 0;
  // 抽样
  let x = rnd() * rows.reduce((n, r) => n + r[1], 0);
  // 命中档
  let w = rows[rows.length - 1][0];
  // 找档
  for (const [a, b] of rows) { tot += b; if (x < tot) { w = a; break; } }
  // 保留条数
  const n = Math.max(1, Math.min(cap, Math.round(u * w)));
  // 必带
  const keys = must.slice();
  // 其余打乱
  const rest = [...out.keys()].filter(k => !must.includes(k));
  // 洗牌
  for (let i = rest.length - 1; i > 0; i--) {
    // 随机交换
    const j = Math.floor(rnd() * (i + 1));
    // 交换
    const tmp = rest[i]; rest[i] = rest[j]; rest[j] = tmp;
  }
  // 补齐
  for (const k of rest) {
    // 够了
    if (keys.length >= n) break;
    // 加一条
    keys.push(k);
  }
  // 秘技截断
  const mis = keys.filter(k => ypIsMi(k));
  // 超过 4 条
  if (mis.length > 4) {
    // 必带秘技先留
    const keepMi = [...mis.filter(k => must.includes(k)), ...mis.filter(k => !must.includes(k))].slice(0, 4);
    // 过滤
    for (let i = keys.length - 1; i >= 0; i--) if (ypIsMi(keys[i]) && !keepMi.includes(keys[i])) keys.splice(i, 1);
  }
  // 新词条池
  const np = new Map();
  // 写回
  for (const k of keys) np.set(k, out.get(k));
  // 游戏平衡（炼妖的资质区间 / 异色权重都从这里读，读不到才用兜底）
  const FB = (typeof YAO_BAL !== 'undefined' && YAO_BAL.fuse) || {};
  // 资质区间系数：原版 yao.js:300 是「较低 × lo ~ 较高 × hi」
  const AL = Number.isFinite(FB.lo) ? FB.lo : .95;
  // 资质区间上限
  const AH = Number.isFinite(FB.hi) ? FB.hi : 1.03;
  // 异色权重表：原版 yao.js:320 用 YAO_BAL.fuse.alt，下标按父母里异色的只数
  const ALT = Array.isArray(FB.alt) ? FB.alt : [.02, .1, .3];
  // 种族二选一
  const nsp = rnd() < .5 ? sp : mate.sp;
  // 品阶
  const nkind = rnd() < (ALT[(kind === 2 ? 1 : 0) + (mate.kind === 2 ? 1 : 0)] || 0) ? 2 : 1;
  // 资质：每维在原版区间里取，材料资质会一起拉高上限 / 拉低下限（yao.js:300）
  const napt = apt.map((v, i) => {
    // 材料这一维的资质
    const mv = mate.apt && Number.isFinite(mate.apt[i]) ? mate.apt[i] : v;
    // 区间下限：较低者
    const lo = Math.min(v, mv) * AL;
    // 区间上限：较高者
    const hi = Math.max(v, mv) * AH;
    // 区间内均匀取整，并按存档归一化的 3000 上限截断
    return Math.min(3000, Math.round(lo + (hi - lo) * rnd()));
  });
  // 成长取其一
  let ng = rnd() < .5 ? g : mate.g;
  // 异色：父母都不是异色时成长 +0.04（yao.js:321；炼妖不给异色额外资质倍率，那个只在收妖时算）
  if (nkind === 2 && kind !== 2 && mate.kind !== 2) ng = Math.min(1.5, Math.round((ng + .04) * 1000) / 1000);
  // 画押继承：主灵的优先
  const nlock = lock && np.has(lock) ? lock : mate.lock && np.has(mate.lock) ? mate.lock : '';
  // 种族要求不满足时也算失败（孩子种族随机）
  return { pool: np, lock: nlock, sp: nsp, kind: nkind, apt: napt, g: ng, spReq };
}
// 虚拟命中判定
function ypVirtHit(pool, lock, sp, kind, apt, g, T, spReq) {
  // 种族
  if (spReq && sp !== spReq) return false;
  // 词条
  for (const k of T) {
    // 池里没有
    if (!pool.has(k)) return false;
    // 这条要高级（逐条判断）
    if (ypHiReq(k) && !pool.get(k)) return false;
  }
  // 品阶
  if (YP.kindMin >= 0 && kind < YP.kindMin) return false;
  // 资质：只查目标词条对应维度
  if (!ypAptGate(null, apt)) return false;
  // 通过
  return true;
}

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

/* ---------- 执行 ---------- */
// 开始一轮
// 自动补该族妖灵：只走「花妖魄买该族」，绝不自动超度；补到 3 只、妖魄不足或壶满即停
function ypAutoSoul(base) {
  // 开关关掉就不动
  if (!YP.autoSoul) return 0;
  // 运行中一律不兑换，避免和炼妖 / 批写同时改壶
  if (YP.running) return 0;
  // 游戏函数不在就不做
  if (typeof yaoEssenceBuy !== 'function') return 0;
  // 目标种族：优先面板的种族过滤，其次当前底子种族（最保守，不新增选择项）
  const sp = ypSpReq() || (base && base.sp) || '';
  // 没有种族
  if (!sp) return 0;
  // 魂族不能兑换，静默跳过
  if (typeof yaoSpecies === 'function' && yaoSpecies()[sp] && yaoSpecies()[sp].ming) return 0;
  // 每次兑换消耗的妖魄
  const need = (typeof YAO_BAL === 'object' && YAO_BAL && YAO_BAL.essence && YAO_BAL.essence.need) || 10;
  // 该族现有只数
  const cnt = () => A.yao.pot.filter(s => s.sp === sp).length;
  // 补到 3 只
  const want = 3;
  // 本轮买了几只
  let n = 0;
  // 本轮花了多少妖魄
  let soul = 0;
  // 逐只补
  while (cnt() < want) {
    // 妖魄不足就停，不强行凑
    if ((A.yao.soul[sp] || 0) < need) break;
    // 壶满就停
    if (typeof yaoCap === 'function' && A.yao.pot.length >= yaoCap()) break;
    // 兑换一只（游戏内部会存档）
    const r = yaoEssenceBuy(sp);
    // 失败就停，原因写进说明，不阻塞主流程
    if (!r || r.err) { YP.note = `自动兑换中止：${(r && r.err) || '未知原因'}`; YP.noteKind = 'warn'; break; }
    // 计数
    n++; soul += need;
  }
  // 有兑换就失效壶指纹并累计消耗，补一次存档
  if (n) {
    ypPotDirty();
    YP.soulBuy.n += n;
    YP.soulBuy.soul += soul;
    ypSaveGame();
    YP.note = `自动兑换：用 ${soul} 个妖魄补了 ${n} 只「${ypKn(sp)}」`;
    YP.noteKind = 'good';
  }
  // 返回买到的只数
  return n;
}
// 自动用魂玉换普通残页：只在批命因「普通残页」不足时换；高级缺口买不到，直接放弃
function ypAutoPageBuy(base, rat) {
  // 开关关着就不动
  if (!YP.autoPageBuy) return 0;
  // 批命已可行就不用换
  if (!rat || rat.ok) return 0;
  // 游戏没有这条入口
  if (typeof yaoBuyPage !== 'function') return 0;
  // 缺的残页清单
  const lack = rat.lackPages || [];
  // 没有残页缺口（比如格子不够），换也没用
  if (!lack.length) return 0;
  // 只要有一条要高级，买普通补不上，直接放弃并说明
  if (lack.some(k => ypHiReq(k))) {
    YP.note = '自动换残页已跳过：缺的是高级（朱批）残页，魂玉只能换随机普通残页';
    YP.noteKind = 'warn';
    return 0;
  }
  // 单价读游戏平衡表，兜底 12
  const cost = (typeof YAO_BAL === 'object' && YAO_BAL && YAO_BAL.jade && YAO_BAL.jade.page) || 12;
  // 保留线：不低于安全阀的魂玉阈值，也不低于一次单价
  const floor = Math.max(cost, (YP.guard && YP.guard.jade) || 0);
  // 还缺普通残页的 key（诀靠 jt/js 页，魂玉换的随机普通残页补不上，排除）
  const lackNow = () => lack.filter(k => !ypIsJue(k) && ypPageN(k, 0) <= 0);
  // 一次最多换多少张：每条缺口按 10 张估，最多 40 张
  const max = Math.min(40, Math.max(1, lackNow().length) * 10);
  // 计数
  let n = 0, jade = 0;
  // 是否因为魂玉低于保留线而没换
  let low = false;
  // 换到补齐、到上限或触到保留线为止
  while (n < max && lackNow().length) {
    // 留够保底线，不把魂玉花光
    if (A.yao.jade - cost < floor) { low = true; break; }
    // 换一张随机普通残页（游戏内部会存档）
    const p = yaoBuyPage();
    // 失败中止，不静默吞掉
    if (!p || p.err) { YP.note = `自动换残页中止：${(p && p.err) || '未知原因'}`; YP.noteKind = 'warn'; break; }
    // 计数
    n++; jade += cost;
    // 累计到本轮
    YP.pageBuy.n++; YP.pageBuy.jade += cost;
  }
  // 一张都没换且是魂玉不够：和「缺朱批」分支一样给出说明
  if (!n && low && lackNow().length) {
    YP.note = '自动换残页已跳过：魂玉低于保留线';
    YP.noteKind = 'warn';
  }
  // 有消耗才写说明，换到的可能是别的词条，如实说
  if (n) {
    // 剩余缺口条数
    const left = lackNow().length;
    YP.note = `自动换残页：用 ${jade} 魂玉换了 ${n} 张普通残页` + (left ? `，还差 ${left} 条没有对应残页` : '，缺口已补齐');
    YP.noteKind = left ? 'warn' : 'good';
  }
  // 返回换的张数
  return n;
}
// 某条残页张数：hi 为真看高级档（[普通, 高级]）
function ypPageN(k, hi) {
  // 残页表
  const p = (A.yao && A.yao.pages || {})[k];
  // 没有就是 0
  return p ? (p[hi ? 1 : 0] || 0) : 0;
}
// 一条目标有没有可写的残页来源：诀看 jt+js 两类页（或壶里有妖灵带），其余看 pages[k] 两档合计
function ypKeyHasPage(k) {
  // 诀走专门来源判定
  if (ypIsJue(k)) return ypJueHasSource(k);
  // 其余：普通 + 高级任一有货就算
  return (ypPageN(k, 0) + ypPageN(k, 1)) > 0;
}
// 按页 key 汇总一批缺口目标的最低残页需求：化 / 契 / 变 / 秘技各 1 张自身档位，诀按诀页 + 术页各 1 张普通
function ypPageNeed(keys) {
  // 结果：页 key -> [普通需求, 高级需求]
  const need = {};
  // 逐条目标
  for (const k of keys || []) {
    // 鸣：残页抽不到，来源是魂（夺魂），不占残页需求
    if (ypIsMing(k)) continue;
    // 诀：jt / js 各要一张普通页，多条诀会累加到同一个页 key
    if (ypIsJue(k)) {
      // 两类页
      for (const pk of ypJuePageKeys(k)) {
        // 取或建
        const a = need[pk] || (need[pk] = [0, 0]);
        // 普通需求 +1
        a[0]++;
      }
      // 下一条
      continue;
    }
    // 普通词条：按该条要求的档位
    const t = ypHiReq(k) ? 1 : 0;
    // 取或建
    const a = need[k] || (need[k] = [0, 0]);
    // 对应档位需求 +1
    a[t]++;
  }
  // 返回
  return need;
}
// 按页 key 比较总需求与总库存：返回不足项 { pk, tier, need, have, lack }
function ypPageShort(keys) {
  // 各页需求
  const need = ypPageNeed(keys);
  // 残页表
  const P = ypPages();
  // 结果
  const out = [];
  // 逐页 key
  for (const pk of Object.keys(need)) {
    // 两档分别比（普通不能补高级，高级也不能补普通）
    for (const t of [0, 1]) {
      // 该档需求
      const n = need[pk][t];
      // 没需求就跳过
      if (!n) continue;
      // 该档库存
      const have = (P[pk] && P[pk][t]) || 0;
      // 不足才记
      if (have < n) out.push({ pk, tier: t, need: n, have, lack: n - have });
    }
  }
  // 返回
  return out;
}
// 残页显示名：jt: / js: 显示诀页 / 术页并带上时机或术名，其余用词条名
function ypPageName(pk) {
  // 转字符串
  const s = String(pk);
  // 诀页
  if (s.indexOf('jt:') === 0) return '诀页·' + s.slice(3);
  // 术页
  if (s.indexOf('js:') === 0) return '术页·' + s.slice(3);
  // 其余
  return ypKn(pk);
}
// 残页不足清单压成一行：普通·诀页·寅时 缺 1 张、高级·暴击 缺 2 张
function ypPageShortText(list) {
  // 逐项拼
  return (list || []).map(x => `${x.tier ? '高级' : '普通'}·${ypPageName(x.pk)} 缺 ${x.lack} 张`).join('、');
}
// 一条目标的普通档残页张数：诀用 jt+js 普通档合计，其余用 pages[k][0]
function ypKeyPageLo(k) {
  // 诀：jt + js 普通档相加
  if (ypIsJue(k)) return ypJuePageKeys(k).reduce((s, pk) => s + ypPageN(pk, 0), 0);
  // 其余
  return ypPageN(k, 0);
}
// 壶里是否有人带这条（不看档位与筛选）
function ypPotHas(k) {
  // 逐只
  return A.yao.pot.some(s => s.sk && s.sk.some(x => x.k === k));
}
// 一只妖灵不能当炼妖材料的原因码：'' 可用 / soul 魂 / keep 收藏 / bind 誓约 / lock 画押 / kind 品阶 / apt 资质 / grow 成长 / race 种族·五行
function ypMatWhy(s, c) {
  // 空
  if (!s) return 'none';
  // 誓约：游戏禁止炼妖
  if (s.bind) return 'bind';
  // 收藏：不参与消耗
  if (s.keep) return 'keep';
  // 画押：太贵，本模组不当材料
  if (s.lock) return 'lock';
  // 魂：游戏里只能当副灵夺魂，不能当普通材料
  if (ypIsSoul(s)) return 'soul';
  // 品阶
  if ((c ? c.kindMin : YP.kindMin) >= 0 && s.kind < (c ? c.kindMin : YP.kindMin)) return 'kind';
  // 资质：只查目标词条对应的维度
  if (!ypAptGate(s, null, c)) return 'apt';
  // 成长硬门槛
  if ((c ? c.gHard : YP.gHard) && !ypGrowthOk(s, c)) return 'grow';
  // 种族 / 五行过滤
  if (!ypRaceOk(s, c)) return 'race';
  // 可当材料
  return '';
}
// 原因码 → 人话
function ypWhyName(w) {
  // 对照表
  const m = { soul: '魂', keep: '收藏', bind: '誓约', lock: '画押', kind: '品阶', apt: '资质', grow: '成长', race: '种族/五行' };
  // 兜底原样
  return m[w] || String(w);
}
// 全壶带某条词条的妖灵（不看档位 / 筛选 / 收藏 / 魂），用来回答「壶里到底有没有」
function ypHoldersOf(k) {
  // 结果
  const out = [];
  // 逐只扫壶
  for (const s of A.yao.pot) {
    // 这条词条
    const x = (s.sk || []).find(y => y.k === k);
    // 没有就跳过
    if (!x) continue;
    // 持有者 + 是否高级 + 不能当材料的原因
    out.push({ s, hi: !!x.hi, why: ypMatWhy(s) });
  }
  // 返回
  return out;
}
// 一批持有者的原因压成「收藏 2 只、魂 1 只」
function ypWhyBrief(list) {
  // 计数
  const m = new Map();
  // 逐只
  for (const x of list || []) if (x.why) m.set(x.why, (m.get(x.why) || 0) + 1);
  // 拼接
  return [...m.entries()].map(([w, n]) => `${ypWhyName(w)} ${n} 只`).join('、');
}
// 一条目标缺材料来源时的人话：区分「真没有」/「有但用不了」
function ypLackNote(k) {
  // 全壶持有者
  const hs = ypHoldersOf(k);
  // 真的没有
  if (!hs.length) return '壶里没有妖灵带这条';
  // 可用只数
  const ok = hs.filter(x => !x.why).length;
  // 有可用的，只是档位不够
  if (ok) return `壶里有 ${ok} 只可用，但都不带要求的档位`;
  // 只在魂身上：只能夺魂
  if (hs.every(x => x.why === 'soul')) return `壶里 ${hs.length} 只带这条，但都是魂（只能夺魂继承，不能当普通材料）`;
  // 其余：把原因逐项列出来
  return `壶里 ${hs.length} 只带这条，但都不能当材料：${ypWhyBrief(hs)}`;
}
// 鸣有没有来源：壶里带这条鸣、且没誓约的魂（夺魂用）
function ypMingSrcN(k, base) {
  // 不是鸣就没有这条途径
  if (!ypIsMing(k)) return 0;
  // 复用夺魂选魂的口径，避免两处漂移
  return ypMingSouls(k, base).length;
}
// 缺的这条还有没有别的来源（残页批命 / 魂夺魂）：有就不算死路
function ypLackAlt(k, base) {
  // 残页能批命写
  if (ypKeyHasPage(k)) return 'page';
  // 鸣：壶里有可夺魂的魂
  if (ypMingSrcN(k, base) > 0) return 'soul';
  // 都没有
  return '';
}
// 材料全空时说明被哪道门槛筛掉
function ypSelfWhy(base) {
  // 计数
  const c = { race: 0, kind: 0, apt: 0, soul: 0, grow: 0, n: 0 };
  // 逐只（底子自己不算）
  for (const s of A.yao.pot) {
    // 跳过底子
    if (s === base) continue;
    // 总数
    c.n++;
    // 种族 / 五行
    if (!ypRaceOk(s)) { c.race++; continue; }
    // 品阶
    if (YP.kindMin >= 0 && s.kind < YP.kindMin) { c.kind++; continue; }
    // 资质
    if (!ypAptGate(s)) { c.apt++; continue; }
    // 魂
    if (!YP.allowSoul && typeof ypIsSoul === 'function' && ypIsSoul(s)) { c.soul++; continue; }
    // 成长
    if (YP.gHard && !ypGrowthOk(s)) { c.grow++; continue; }
  }
  // 拼说明
  const out = [];
  if (c.race) out.push(`种族 / 五行过滤 ${c.race} 只`);
  if (c.kind) out.push(`品阶 ${c.kind} 只`);
  if (c.apt) out.push(`资质 ${c.apt} 只`);
  if (c.soul) out.push(`魂 ${c.soul} 只`);
  if (c.grow) out.push(`成长 ${c.grow} 只`);
  // 没有可用的
  return `${c.n} 只材料里：${out.join('、') || '没有可用材料'}`;
}
// 开跑前自检缓存：键覆盖全部输入（含两档残页是否有货）
let ypSelfCk = '', ypSelfVal = null;
// 缓存键：壶指纹 + 目标与档位 + 底子 + 各项筛选门槛 + 残页可用性
function ypSelfKey() {
  // 资质下限
  const apt = YP.aptMin.join('.');
  // 种族 / 五行
  const race = (YP.useSp ? 1 : 0) + ':' + (YP.sp || '') + ':' + YP.wx;
  // 底子（指定 id；自动挑的那种由壶指纹 + 目标覆盖）
  const bid = (YP.baseId || '') + ':' + (YP.result ? YP.result.child.id : '');
  // 残页数量：按页 key 记两档张数（诀要一起看 jt / js，总量变了自检结果就会变）
  const need = ypPageNeed([...YP.targets]);
  // 逐页 key
  const pg = Object.keys(need).sort().map(pk => {
    // 这一页的两档
    const p = (A.yao.pages || {})[pk] || [];
    // 页 key + 普通 / 高级张数
    return pk + '=' + (p[0] || 0) + '/' + (p[1] || 0);
  }).join(',');
  // 拼起来
  return [ypPotSig(), ypTargetSig(YP.targets, YP.onlyHi, YP.loSet, YP.hiSet), bid, apt, race,
    YP.kindMin, YP.gMin, YP.gHard ? 1 : 0, YP.allowSoul ? 1 : 0, YP.scoreMode, YP.allowCoverLoss ? 1 : 0, YP.mateId || '', pg].join('|');
}
// 开跑前自检：只读计算，不修改任何状态（第 5 类不走 ypBookRatchet，避免每次渲染都模拟）
function ypSelfQuick() {
  // 状态签名
  const ck = ypSelfKey();
  // 命中缓存
  if (ck === ypSelfCk && ypSelfVal) return ypSelfVal;
  // 结果
  const issues = [];
  // 目标
  const T = ypT();
  // 壶内词条索引：key -> { n 只数, hi 是否有高级版 }，一次扫描供后面复用
  const cnt = new Map();
  // 逐只
  for (const s of A.yao.pot) {
    // 逐条词条
    for (const x of (s.sk || [])) {
      // 旧值
      const o = cnt.get(x.k) || { n: 0, hi: false };
      // 计数
      o.n++;
      // 见过高级
      if (x.hi) o.hi = true;
      // 写回
      cnt.set(x.k, o);
    }
  }
  // 第 1 类：需要高级、高级残页为 0
  const down = [], downOnly = [];
  // 逐条目标
  for (const k of T) {
    // 不需要高级或还有高级残页就不管
    if (!ypHiReq(k) || ypPageN(k, 1) > 0) continue;
    // 普通档有残页：直接降档可写
    if (ypPageN(k, 0) > 0) { down.push(k); continue; }
    // 两档残页都为 0、壶里只有普通版：也归可修（降档后靠普通版做材料）
    const c = cnt.get(k);
    // 只有普通版
    if (c && c.n > 0 && !c.hi) downOnly.push(k);
  }
  // 有普通残页可降
  if (down.length) issues.push({ id: 'down', level: 'fix', keys: down, text: `缺高级残页、普通档有：${down.map(ypKn).join('、')}` });
  // 壶里只有普通版
  if (downOnly.length) issues.push({ id: 'downonly', level: 'fix', keys: downOnly, text: `需高级但没有高级残页、壶里只有普通版：${downOnly.map(ypKn).join('、')}` });
  // 可修项的 key 集合（后面第 3 类跳过，避免重复报）
  const fixKeys = down.concat(downOnly);
  // 第 2 类：两档都没有、壶里也没有（逐条；诀看 jt+js 来源）
  const dead = T.filter(k => !ypKeyHasPage(k) && !cnt.has(k));
  for (const k of dead) issues.push({ id: 'dead:' + k, level: 'block', key: k, text: `「${ypKn(k)}」普通/高级残页都没有，壶里也没有` });
  // 第 3 类：覆盖不到（跳过已在第 2 类 / 可降档的，避免重复）
  const cov = ypCoverage();
  for (const k of cov.lack) {
    // 已归到别的类
    if (dead.indexOf(k) >= 0 || fixKeys.indexOf(k) >= 0) continue;
    // 有残页就说明批命能写进去，不算死路（诀看 jt+js 来源）
    if (ypKeyHasPage(k)) continue;
    // 鸣有魂可夺：走夺魂，不算死路
    if (ypMingSrcN(k, cov.base) > 0) continue;
    // 全壶持有者（不看材料池，避免「明明有却说没有」）
    const hs = ypHoldersOf(k);
    // 能当材料的只数
    const okN = hs.filter(x => !x.why).length;
    // 完全没有
    if (!hs.length) { issues.push({ id: 'cover:' + k, level: 'block', key: k, hi: false, why: 'none', text: `「${ypKn(k)}」壶里没有来源` }); continue; }
    // 有可用的、只是档位不够：可降档（带上 keys，供「一键应用」复用）
    if (okN) { issues.push({ id: 'cover:' + k, level: 'fix', key: k, keys: [k], hi: true, why: 'tier', text: `「${ypKn(k)}」壶里 ${okN} 只可用，但都没有要求的档位` }); continue; }
    // 只在魂身上：普通词条不会随夺魂转移
    if (hs.every(x => x.why === 'soul')) { issues.push({ id: 'cover:' + k, level: 'block', key: k, hi: false, why: 'soul', text: `「${ypKn(k)}」壶里 ${hs.length} 只带这条，但都是魂：普通词条不会随夺魂转移` }); continue; }
    // 其余原因：收藏 / 誓约 / 画押 / 种族 / 门槛
    const rs = new Set(hs.map(x => x.why).filter(Boolean));
    // 主因决定按钮：能取消过滤的优先给一键动作
    const why = rs.has('race') ? 'race' : rs.has('keep') ? 'keep' : rs.has('lock') ? 'lock' : rs.has('bind') ? 'bind' : 'gate';
    // 记录
    issues.push({ id: 'cover:' + k, level: 'block', key: k, hi: hs.some(x => x.hi), why, text: `「${ypKn(k)}」壶里 ${hs.length} 只带这条，但都不能当材料：${ypWhyBrief(hs)}` });
  }
  // 第 4 类：两个选材都为空（批命还能写就不算死路）
  const miss = cov.base ? T.filter(k => !ypHit(cov.base, k, YP.onlyHi)) : [];
  // 第 3.5 类：残页总量不足（每条都有页，但多条诀共用同一页 key 时总量不够）
  const short = ypPageShort(miss.filter(k => dead.indexOf(k) < 0 && fixKeys.indexOf(k) < 0));
  // 有不足就阻断并说明每类缺几张；完全没页的走第 2 类，可降档的走第 1 类，不重复报
  if (short.length) issues.push({ id: 'pageshort', level: 'block', pageShort: short, text: `残页总量不足：${ypPageShortText(short)}` });
  // 缺的每一条都有残页（任意档；不够档位的由第 1 类提示降档）→ 批命可写，不阻断（诀看 jt+js 来源）
  const writable = miss.length > 0 && miss.every(k => ypKeyHasPage(k));
  // 只有「确实缺词条」时才判断死路；词条齐但门槛不满足属于「继续炼去赌门槛」，不拦
  if (cov.base && miss.length > 0 && !writable && !ypBestMate(ypBestCfg(cov.base)) && !ypProgressMate(ypProgCfg(cov.base))) {
    issues.push({ id: 'nomate', level: 'block', text: '没有可用材料：' + ypSelfWhy(cov.base) });
  }
  // 写缓存
  ypSelfCk = ck; ypSelfVal = issues;
  // 返回
  return issues;
}
// 只应用可自动修的部分：逐条降为普通（不碰目标集合与其它设置）
function ypSelfApply(keys) {
  // 改了几条
  let n = 0;
  // 逐条
  for (const k of keys || []) {
    // 已经不需要高级就跳过
    if (!ypHiReq(k)) continue;
    // 降为普通
    YP.loSet.add(k); YP.hiSet.delete(k);
    // 记进运行态（同一 key 不重复记）
    if (!YP.selfCheck.downgrades.some(x => x.k === k)) YP.selfCheck.downgrades.push({ k, from: '高', to: '普' });
    // 计数
    n++;
  }
  // 有改动就重算方案并存配置
  if (n) { YP.replan = true; YP.selfCheck.live = true; ypExecSave(); }
  // 返回
  return n;
}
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
    return `<div class="box warn" style="margin:6px 0;padding:6px 8px">
      <div class="d" style="color:#f0d070"><b>${when}自检自动降档 ${dg.length} 条</b>：${ypEsc(brief)}</div>
      <div class="row"><button class="btn" data-yp="selfundo" title="把本轮自动降的档全部恢复为高级，然后重新自检">撤销全部降档</button><a data-yp="selfopen" style="cursor:pointer">${YP.selfOpen ? '收起' : '查看'}</a></div>
    </div>`;
  }
  // 输出
  return `<div class="hint" style="color:#f0d070">${when}自检自动降档 ${dg.length} 条：${ypEsc(brief)}（<a data-yp="selfopen" style="cursor:pointer">${YP.selfOpen ? '收起' : '查看'}</a> · <a data-yp="selfclear" style="cursor:pointer">清除记录</a>）</div>`;
}
// 撤销本轮自检的全部自动降档：恢复为高级，再如实报告复检阻断数（不自动再降）
function ypSelfUndo() {
  // 降档记录
  const dg = YP.selfCheck.downgrades;
  // 没有可撤销
  if (!dg.length) return;
  // 逐条恢复为高级
  for (const x of dg) { YP.hiSet.add(x.k); YP.loSet.delete(x.k); }
  // 清记录，避免重复撤销
  YP.selfCheck = { downgrades: [], live: false };
  // 方案要重算并存档位
  YP.replan = true;
  ypExecSave();
  // 立即复检（只读，不自动再降）
  const list = ypSelfQuick();
  // 阻断数
  const n = list.filter(x => x.level === 'block').length;
  // 清单给面板
  YP.selfIssues = list;
  // 阻断时自动展开
  if (n) YP.selfOpen = true;
  // 提示
  YP.note = n ? `已撤销全部降档：复检发现 ${n} 项阻断，按清单处理后重试` : '已撤销全部降档：复检没有发现阻断';
  // 颜色
  YP.noteKind = n ? 'bad' : 'good';
  // 重画
  ypRender();
}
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
    if (it.level === 'block' && it.key && it.id.indexOf('dead:') === 0) act = `<button class="btn" data-yp="selfrm" data-k="${ypEsc(it.key)}">移除「${ypEsc(ypKn(it.key))}」（1 条目标）</button>`;
    // 第 3 类：按真实原因给动作，避免「取消种族过滤」治不了收藏 / 魂 / 画押
    if (it.level === 'block' && it.key && it.id.indexOf('cover:') === 0) {
      // 种族 / 五行过滤：一键取消
      if (it.why === 'race') act = `<button class="btn" data-yp="selfrace">取消种族过滤（当前：${ypEsc(YP.sp || '不限')}）</button>`;
      // 收藏：不能自动改，提示手动取消
      else if (it.why === 'keep') act = '<span class="hint">取消收藏后才能当材料（会被消耗）</span>';
      // 画押
      else if (it.why === 'lock') act = '<span class="hint">取消画押后才能当材料</span>';
      // 誓约
      else if (it.why === 'bind') act = '<span class="hint">誓约妖灵游戏里不允许炼妖</span>';
      // 魂
      else if (it.why === 'soul') act = '<span class="hint">魂不能当普通材料；只有鸣能靠夺魂 25% 继承</span>';
      // 真的没有
      else if (it.why === 'none') act = '<span class="hint">换获取途径：收妖 / 兑换 / 合成</span>';
      // 品阶 / 资质 / 成长
      else act = '<span class="hint">放宽品阶 / 资质 / 成长门槛</span>';
    }
    // 第 1 类：只降这一行
    if (it.level === 'fix') act = `<button class="btn" data-yp="selfdown" data-i="${ypEsc(it.id)}">把 ${it.keys.length} 条降为普通</button>`;
    // 第 4 类：放宽门槛
    if (it.id === 'nomate') act = '<span class="hint">可用上面「取消种族过滤 / 品阶 / 资质」逐项放宽</span>';
    // 行
    return `<div class="row" style="gap:8px;align-items:center"><span>${it.level === 'block' ? '⛔' : '⚠'} ${ypEsc(it.text)}</span>${act}</div>`;
  }).join('');
  // 有阻断、且存在可自动修的部分：给一个「只降档」的批量按钮
  const anyFix = list.some(x => x.level === 'fix');
  const anyBlock = list.some(x => x.level === 'block');
  const bulk = anyFix && anyBlock ? `<div class="row"><button class="btn" data-yp="selfapply">一键应用（只降档，不动目标）</button></div>` : '';
  // 输出
  return `<div style="margin:6px 0;padding:8px;border:1px solid #a04040;border-radius:6px">${rows}${bulk}</div>`;
}
// 开始前跑一次自检：返回 true 表示被拦住（已切到方案页并展开清单）
function ypSelfRun(base) {
  // 只读清单
  let list = ypSelfQuick();
  // 可自动修的（降档）
  const fixes = list.filter(x => x.level === 'fix');
  // 多行可修项一次降完，与「一键应用」语义一致
  const fixKeys = fixes.reduce((a, x) => a.concat(x.keys), []);
  // 默认自动降档
  if (fixKeys.length && YP.autoDown) ypSelfApply(fixKeys);
  // 应用后复检
  list = ypSelfQuick();
  // 存下来给面板
  YP.selfIssues = list;
  // 阻断类
  const blocks = list.filter(x => x.level === 'block');
  // 有阻断就停：不进执行态，running / attempts 都不动
  if (blocks.length) {
    // 回方案页
    YP.step = 2;
    // 清单展开
    YP.selfOpen = true;
    // 说明
    YP.note = `开跑前自检发现 ${blocks.length} 项无法推进，按提示处理后重试`; YP.noteKind = 'bad';
    // 重画
    ypRender();
    // 被拦
    return true;
  }
  // 能开跑
  return false;
}
function ypStart() {
  // 开跑前自检：开始 / 继续 / 再来一轮三个入口共用；被拦住就不进执行态
  const scBase = ypBase();
  // 有底子且有目标才检（否则走下面的常规报错）
  if (scBase && ypT().length && !ypStopDone() && ypSelfRun(scBase)) return;
  // 段末暂停后按「继续」：不重置累计，直接接着炼
  if (!YP.running && YP.result && !YP.result.matched && YP.attempts && ypCanContinue()) { ypContinue(); return; }
  // 底子
  const base = ypBase();
  // 没底子
  if (!base) { YP.note = '壶里没有可当主灵的妖灵'; YP.noteKind = 'bad'; ypRender(); return; }
  // 没目标（可能一条都没勾）
  if (!ypT().length) { YP.note = '先勾至少一条目标词条'; YP.noteKind = 'bad'; YP.step = 1; ypRender(); return; }
  // 目标已达成：直接出达成结果，不再要求勾方案或继续炼
  if (ypStopDone()) {
    // 停循环
    YP.running = false;
    // 写达成结果卡
    ypSetResult(ypMakeResult(base, '已达成', true));
    // 自动收藏
    if (YP.autoKeep) ypKeep(base);
    // 说明
    YP.note = '目标已达成：当前底子已经满足全部目标，不需要再炼'; YP.noteKind = 'good';
    // 记到过的最远步骤
    YP.reached = 4;
    // 进结果页
    YP.step = 4;
    // 重画
    ypRender();
    // 结束
    return;
  }
  // 本轮自动兑换计数归零
  YP.soulBuy = { n: 0, soul: 0 };
  // 本轮换残页计数归零
  YP.pageBuy = { n: 0, jade: 0 };
  // 开跑前按需用妖魄补该族妖灵（只买不超度；不足 / 壶满 / 失败都只写说明，不拦开跑）
  ypAutoSoul(base);
  // 没勾炼妖 + 开了自动开写：批命可行就直接开写（预算 / 安全阀 / 目标达成时停）
  if (!YP.plans.has('fuse') && YP.plans.has('book') && YP.autoBookWrite) {
    // 批命预估
    let rat = ypBookRatchet(base);
    // 普通残页不足：按需用魂玉换，换完重算
    if (rat && !rat.ok && ypAutoPageBuy(base, rat)) rat = ypBookRatchet(base);
    // 可行
    if (rat && rat.ok) { YP.soulKeep = true; ypBookWriteRun(); YP.soulKeep = false; return; }
  }
  // 没勾炼妖方案：按实际勾选状态逐项说明
  if (!YP.plans.has('fuse')) {
    // 已勾方案名
    const on = ypPlanNames(YP.plans);
    // 逐项状态
    const bits = [];
    // 批命
    if (YP.plans.has('book')) {
      // 预估
      const rat = ypBookRatchet(base);
      // 记录
      bits.push(`批命直写${rat && rat.ok ? '可行' : '不可行：' + (rat ? rat.why : '没有底子')}`);
    }
    // 合成
    if (YP.plans.has('synth')) {
      // 方案
      const sp = ypSynthPlan();
      // 记录
      bits.push(`定向合成${sp.ok ? '可行（去结果页点「直接合成」）' : '不可行：' + sp.reason}`);
    }
    // 画押 / 兑换只是单步
    if (YP.plans.has('lock')) bits.push('画押保底只是单步操作，不能自动连跑');
    // 兑换
    if (YP.plans.has('sp')) bits.push('魂玉兑换只是单步操作');
    // 什么都没勾
    if (!on.length) bits.push('当前没有勾选任何方案');
    // 词条已齐但门槛没达：给出换策略方向
    if (base && ypT().every(k => ypHit(base, k, YP.onlyHi))) bits.push('词条已经齐了，但品阶 / 资质 / 种族门槛还没满足；勾「炼妖」去赌门槛，或换一个已满足门槛的底子');
    // 组合成一句
    YP.note = `未勾「炼妖」；已勾：${on.join('、') || '无'}。${bits.join('；')}。勾上「炼妖」，或先处理上面不可行的项`;
    // 标记为警告
    YP.noteKind = 'bad';
    // 回方案页
    YP.step = 2;
    // 重画
    ypRender();
    // 结束
    return;
  }
  // 已经满足
  if (ypMatch(base, YP.onlyHi, ypSpReq())) {
    // 记底子
    YP.baseId = base.id;
    // 清零
    YP.attempts = 0; YP.serial = 0; YP.segDone = 0; YP.dirty = false; YP.unsaved = 0;
    // 费用基线
    YP.jade0 = A.yao.jade; YP.gold0 = S.gold;
    // 残页基线与计时起点
    YP.pages0 = ypPageStock(); YP.t0 = Date.now(); YP.a0 = 0;
    // 说明
    YP.note = '当前底子已经达标'; YP.noteKind = 'good';
    // 结果卡
    YP.last = null;
    // 写卡片
    ypSetResult(ypMakeResult(base, '已达标', true));
    // 自动收藏
    if (YP.autoKeep) ypKeep(base);
    // 记到过的最远步骤
    YP.reached = 4;
    // 进结果页
    YP.step = 4;
    // 重画
    ypRender();
    // 结束
    return;
  }
  // 单次费用
  const cost = ypFuseCostSafe();
  // 资源不够
  if (A.yao.jade < cost.jade || S.gold < cost.gold) { YP.note = '魂玉或金币不够'; YP.noteKind = 'bad'; ypRender(); return; }
  // 没材料
  if (!ypMats(base).length) { YP.note = '没有可用材料'; YP.noteKind = 'bad'; ypRender(); return; }
  // 先算一次最优单步
  const first = ypBestMate(ypBestCfg(base));
  // 全壶覆盖
  const cov = ypCoverage();
  // 单次保留上限
  const lim = ypFuseLimit(base);
  // 缺材料、但残页能批命补 / 鸣有魂可夺的，不算死路；只有真无来源才拦
  const hardLack = cov.lack.filter(k => !ypLackAlt(k, base));
  // 单步凑不齐且真缺口 / 条数放不下：真的不可行
  if ((!first || !(first.p > 0)) && (hardLack.length || ypT().length > lim.nEff)) {
    // 缺来源：逐条说清是「真没有」还是「有但用不了」
    if (hardLack.length) YP.note = hardLack.map(k => `「${ypKn(k)}」${ypLackNote(k)}`).join('；');
    // 条数放不下
    else YP.note = `目标 ${ypT().length} 条超过单次保留上限 ${lim.nEff} 条，多轮也攒不起来；先压目标`;
    // 颜色
    YP.noteKind = 'bad';
    // 展开原因
    YP.why = true;
    // 回方案页
    YP.step = 2;
    // 重画
    ypRender();
    // 结束
    return;
  }
  // 单步凑不齐但能分步：至少要有一只材料能补缺口
  if (!first || !(first.p > 0)) {
    // 推进材料
    const g = ypProgressMate(ypProgCfg(base));
    // 连一步都推不动
    if (!g) { YP.note = '没有能补目标词条的材料'; YP.noteKind = 'bad'; YP.step = 2; ypRender(); return; }
  }
  // 记底子
  YP.baseId = base.id;
  // 记续跑起点（只存 id / 目标，进度按实时状态算）
  ypRunSave(base, YP.targets);
  // 清零
  YP.attempts = 0; YP.serial = 0; YP.segDone = 0; YP.dirty = false; YP.unsaved = 0;
  // 进度基线
  YP.best = 0; YP.stall = 0;
  // 费用基线
  YP.jade0 = A.yao.jade; YP.gold0 = S.gold;
  // 残页基线与计时起点
  YP.pages0 = ypPageStock(); YP.t0 = Date.now(); YP.a0 = 0;
  // 清说明；炼妖拿不到、但有批命 / 夺魂兜底的几条，提前写清走哪条路
  YP.note = cov.lack.length ? `炼妖先推进其余 ${ypT().length - cov.lack.length} 条；${cov.lack.map(k => `「${ypKn(k)}」`).join('、')} 靠批命 / 夺魂补` : '';
  // 有兜底缺口用黄色提醒
  YP.noteKind = cov.lack.length ? 'warn' : '';
  // 方案已经按当前目标算过，去掉「已重算」提示
  YP.replan = false;
  // 清状态
  YP.last = null; YP.result = null; YP.history = []; YP.trace = []; YP.mc = null; YP.mcKey = '';
  // 进入运行
  YP.running = true;
  // 切到过程页
  YP.step = 3;
  // 存基线
  ypSaveGame();
  // 重画
  ypRender();
  // 立刻跑
  ypTick();
}
// 跑一批
function ypTick() {
  // 不在跑
  if (!YP.running) return;
  // 面板关了：只暂停，不算停止（停止必须由用户点「停止」）
  if (!YP.open) { ypPauseNow(); return; }
  // 主灵
  let cur = yaoFind(YP.baseId);
  // 没了
  if (!cur) { ypStop('主灵不见了'); ypRender(); return; }
  // 单次费用
  const cost = ypFuseCostSafe();
  // 这一小步
  let step = 0;
  // 批内不逐次存档
  yaoNoSave++;
  // 出错也要恢复开关
  try {
    // 小步循环
    while (step < YP_STEP && YP.segDone < YP_CHUNK && YP.running && YP.attempts < YP.limit) {
      // 重新取主灵
      cur = yaoFind(YP.baseId);
      // 没了
      if (!cur) { ypStop('主灵不见了'); break; }
      // 资源不够
      if (A.yao.jade < cost.jade || S.gold < cost.gold) { ypStop('魂玉或金币不够'); break; }
      // 安全阀：资源下限
      if (YP.guard.on) {
        // 魂玉低于安全线
        if (A.yao.jade - cost.jade < YP.guard.jade) { ypStop(`触发安全阀：魂玉将低于 ${YP.guard.jade}`); break; }
        // 金币低于安全线
        if (cost.gold > 0 && S.gold - cost.gold < YP.guard.gold) { ypStop(`触发安全阀：金币将低于 ${ypNum(YP.guard.gold)}`); break; }
        // 朱砂检查（只有勾了画押才管）
        if (YP.guard.cinnabar > 0 && YP.plans.has('lock') && (A.yao.cinnabar || 0) < YP.guard.cinnabar) { ypStop('触发安全阀：朱砂不足'); break; }
      }
      // 挑材料
      const pick = ypBestMate(ypBestCfg(cur));
      // 单步凑不齐就用推进材料
      const prog = (!pick || !(pick.p > 0)) ? ypProgressMate(ypProgCfg(cur)) : null;
      // 优先用能一次命中的材料
      const mate = (pick && pick.p > 0 && pick.mate) ? pick.mate : (prog ? prog.mate : null);
      // 一个都挑不出来
      if (!mate) { ypStop(prog === null && !(pick && pick.mate) ? '没有可用材料' : '目标补不上：试试取消「只认高级」，或先用残页批命'); break; }
      // 真炼
      const r = yaoFuse(cur.id, mate.id);
      // 出错
      if (!r || r.err) { ypStop((r && r.err) || '炼妖失败'); break; }
      // 记录
      YP.last = r;
      // 次数
      YP.attempts++;
      // 序号
      YP.serial++;
      // 换底子
      YP.baseId = r.child.id;
      // 壶内容变了：指纹缓存失效
      ypPotDirty();
      // 有改动
      YP.dirty = true;
      // 本段未存档次数 +1
      YP.unsaved++;
      // 存档粒度：毕业流程单步存；异色（贵重）料 5 次一存；普通料按整段 20 次
      const saveEvery = YP.grad.on ? 1 : ((mate.kind === 2 || r.child.kind === 2) ? 5 : YP_CHUNK);
      // 到点就落盘，避免贵重结果只留在内存里
      if (YP.unsaved >= saveEvery) {
        // 存档
        ypSaveGame();
        // 刚存过，段末不必重复
        YP.dirty = false;
      }
      // 记产出摘要
      ypTrace(r.child, win);
      // 命中就收尾
      if (win) { ypWin(r); break; }
      // 目标条数进展
      const hitN = ypT().filter(k => ypHit(r.child, k, YP.onlyHi)).length;
      // 有进展就清零连续计数
      if (hitN > YP.best) { YP.best = hitN; YP.stall = 0; }
      // 否则累加
      else YP.stall++;
      // 安全阀：连续无进展
      if (YP.guard.on && YP.guard.stall > 0 && YP.stall >= YP.guard.stall) { ypStop(`触发安全阀：连续 ${YP.guard.stall} 次没有新增目标词条`); break; }
      // 小步 +1
      step++;
      // 本段 +1
      YP.segDone++;
    }
  } catch (e) {
    // 出错就停
    ypStop('炼妖出错：' + ((e && e.message) || e));
  } finally {
    // 恢复开关
    yaoNoSave--;
  }
  // 段末 / 停止 / 到上限才存
  if (YP.dirty && (YP.segDone >= YP_CHUNK || !YP.running || YP.attempts >= YP.limit)) {
    // 存档
    ypSaveGame();
    // 清脏
    YP.dirty = false;
  }
  // 到上限
  if (YP.running && YP.attempts >= YP.limit) ypStop('达到次数上限');
  // 本段没跑满，让出事件循环
  if (YP.running && YP.segDone < YP_CHUNK) {
    // 只在过程页刷进度；在别的页就不动 DOM，避免打断阅读
    if (YP.step === 3 || YP.mini) ypProgress();
    // 下一步
    YP.timer = setTimeout(ypTick, 0);
    // 结束
    return;
  }
  // 跑满一段：正在看过程页才停下来展示；在别的页继续跑（离开视图不等于暂停）
  if (YP.running) {
    // 过程页 / 悬浮条：段末停下看一眼
    if (YP.step === 3 || YP.mini) ypPause();
    // 其他页：清段计数继续，后台不中断
    else {
      // 新段
      YP.segDone = 0;
      // 让出事件循环再跑
      YP.timer = setTimeout(ypTick, 0);
    }
  }
  // 停止 / 命中 / 出错
  else ypRender();
}
// 命中
function ypWin(r) {
  // 停
  YP.running = false;
  // 清定时器
  ypClearTimer();
  // 说明
  YP.note = `命中目标 · 共炼 ${YP.attempts} 次`;
  // 颜色
  YP.noteKind = 'good';
  // 记录
  YP.last = r;
  // 底子
  YP.baseId = r.child.id;
  // 壶内容变了
  ypPotDirty();
  // 卡片
  ypSetResult(ypMakeResult(r.child, '命中目标', true));
  // 自动收藏
  if (YP.autoKeep) ypKeep(r.child);
  // 切到结果页
  YP.step = 4;
  // 音效
  if (typeof sfx === 'function') sfx('legend');
}
// 本段跑满，暂停
function ypPause() {
  // 停
  YP.running = false;
  // 清定时器
  ypClearTimer();
  // 有结果
  if (YP.last) {
    // 底子
    YP.baseId = YP.last.child.id;
    // 说明
    YP.note = `本段结束 · 累计 ${YP.attempts} 次`;
    // 颜色
    YP.noteKind = '';
    // 卡片
    ypSetResult(ypMakeResult(YP.last.child, '本段结束', false));
  }
  // 有改动就存
  if (YP.dirty) {
    // 存档
    ypSaveGame();
    // 清脏
    YP.dirty = false;
  }
  // 重画
  ypRender();
}
// 用结果继续
function ypContinue() {
  // 不能继续
  if (!ypCanContinue()) return;
  // 孩子
  const child = yaoFind(YP.result.child.id);
  // 不在了
  if (!child) return;
  // 底子
  YP.baseId = child.id;
  // 结果页「以此结果继续炼」也要先跑自检（否则改过目标会绕过）
  if (ypSelfRun(child)) return;
  // 续跑起点跟着孩子走
  ypRunSave(child, YP.targets);
  // 运行
  YP.running = true;
  // 新段
  YP.segDone = 0;
  // 继续时重新计时（暂停时间不算速度）
  YP.t0 = Date.now(); YP.a0 = YP.attempts;
  // 上一段已存
  YP.dirty = false;
  // 清说明
  YP.note = ''; YP.noteKind = '';
  // 回过程页
  YP.step = 3;
  // 重画
  ypRender();
  // 跑
  ypTick();
}
// 停止
// 停止前先看是否已达成：达成优先于手动停止
function ypStopDone() {
  // 当前底子
  const b = ypBase();
  // 已达成
  return !!(b && ypMatch(b, YP.onlyHi, ypSpReq()));
}
function ypStop(reason) {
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
  YP.note = YP.attempts ? `${reason} · 已炼 ${YP.attempts} 次` : reason;
  // 颜色
  YP.noteKind = 'bad';
  // 有产出就出卡片
  if (YP.last) {
    // 底子
    YP.baseId = YP.last.child.id;
    // 卡片
    ypSetResult(ypMakeResult(YP.last.child, reason, false));
    // 没达标也要收藏，否则用户在包里找不到
    if (YP.autoKeep) ypKeep(YP.last.child);
  }
  // 停止后：正看过程页 / 悬浮条才跳结果；在别的页就留在原页，只给说明
  if (YP.step === 3 || YP.mini) YP.step = 4;
}
// 手动停止：达成优先；无论从哪个页面触发，都结束本轮并进结果页
function ypStopManual() {
  // 当前底子
  const b = ypBase();
  // 已达成：直接出达成结果
  if (ypStopDone()) {
    // 停循环
    YP.running = false;
    // 清定时器
    ypClearTimer();
    // 说明
    YP.note = '已达成目标'; YP.noteKind = 'good';
    // 不再用旧的炼妖卡片
    YP.last = null;
    // 写达成结果卡
    ypSetResult(ypMakeResult(b, '已达成', true));
    // 自动收藏
    if (YP.autoKeep) ypKeep(b);
    // 进结果页
    YP.step = 4;
    // 续跑记录已不需要
    ypRunClear();
    // 完成
    return 'done';
  }
  // 未达成：普通停止
  ypStop('手动停止');
  // 用户主动放弃，清掉续跑
  ypRunClear();
  // 停止后无论从哪个页面触发，都跳到结果页
  YP.step = 4;
  // 完成
  return 'stop';
}
/* ---------- 一键毕业：12 灵技 → 1 契 → 升高级 → 夺魂补鸣 → 入器 ---------- */
// 是不是「鸣」（x:m.*，魂自带、残页抽不到）
function ypIsMing(k) {
  // 游戏表优先
  const M = (typeof YAO_MI !== 'undefined') ? YAO_MI[k] : null;
  // 表命中按 kind 判断
  if (M) return M.kind === 'ming';
  // 兜底按前缀
  return /^x:m\./.test(String(k));
}
// 是不是「契」（x:q.*）
function ypIsQiKey(k) {
  // 游戏表优先
  const M = (typeof YAO_MI !== 'undefined') ? YAO_MI[k] : null;
  // 表命中按 kind 判断
  if (M) return M.kind === 'qi';
  // 兜底按前缀
  return /^x:q\./.test(String(k));
}
// 秘技条数：优先用游戏函数
function ypMiN(s) {
  // 游戏函数在就用
  if (typeof yaoMiCount === 'function') return yaoMiCount(s);
  // 兜底自己数
  return s ? (s.sk || []).filter(x => ypIsMi(x.k)).length : 0;
}
// 总条数上限：优先用游戏函数（骊珠 18）
function ypCapN(s) {
  // 游戏函数在就用
  if (typeof yaoLineCap === 'function') return yaoLineCap(s);
  // 兜底 16
  return 16;
}
// 秘技上限：优先用游戏给出的逐只上限（不同妖灵 / 装备种类可能不同）；读不到再退回平衡表 / 4
function ypMiCap(s) {
  // 游戏逐只上限（有底子对象才问，避免拿 undefined 调游戏函数）
  if (s && typeof yaoMiMax === 'function') {
    // 取实际值
    const n = +yaoMiMax(s);
    // 有效就用
    if (n > 0) return n;
  }
  // 兼容另一种命名
  if (s && typeof yaoMiCap === 'function') {
    // 取实际值
    const n = +yaoMiCap(s);
    // 有效就用
    if (n > 0) return n;
  }
  // 平衡表里的全局上限
  if (typeof YAO_MI_MAX !== 'undefined' && +YAO_MI_MAX > 0) return +YAO_MI_MAX;
  // 兜底 4
  return 4;
}
// 按 id 实时取壶里的妖灵：毕业流程每拍都重新取，避免夺魂换 id 后继续拿旧对象
function ypSoulById(id) {
  // 没 id
  if (!id) return null;
  // 账号数据不在
  if (typeof A === 'undefined' || !A || !A.yao || !A.yao.pot) return null;
  // 在壶里找
  return A.yao.pot.find(s => s && s.id === id) || null;
}
// 壶里带某条鸣的魂（排除底子与誓约魂）
function ypMingSouls(k, base) {
  // 结果
  const out = [];
  // 扫壶
  for (const s of A.yao.pot) {
    // 必须是不等于底子的魂
    if (!ypIsSoul(s) || (base && s.id === base.id)) continue;
    // 誓约之魂不能炼妖
    if (s.bind) continue;
    // 必须带这条鸣
    if ((s.sk || []).some(x => x.k === k)) out.push(s);
  }
  // 返回
  return out;
}
// 壶里带某条鸣的魂有几只（选择器里标来源用）
function ypMingSoulN(k, base) {
  // 没有账号数据就当 0
  if (typeof A === 'undefined' || !A || !A.yao || !A.yao.pot) return 0;
  // 复用扫壶
  return ypMingSouls(k, base).length;
}
// 一次扫壶，统计每条鸣有多少只可夺魂的魂（批量判定时避免逐条扫壶）
function ypMingCountMap(base) {
  // 结果：鸣 key -> 魂只数
  const m = new Map();
  // 没有账号数据
  if (typeof A === 'undefined' || !A || !A.yao || !A.yao.pot) return m;
  // 扫一遍壶
  for (const s of A.yao.pot) {
    // 排除非魂、当前底子与誓约之魂
    if (!ypIsSoul(s) || (base && s.id === base.id) || s.bind) continue;
    // 逐条词条
    for (const x of (s.sk || [])) {
      // 只统计鸣
      if (ypIsMing(x.k)) m.set(x.k, (m.get(x.k) || 0) + 1);
    }
  }
  // 返回
  return m;
}
// 枚举全部鸣（YAO_MI 里 kind=ming）；读不到表返回空
function ypAllMingKeys() {
  // 表不存在返回空
  if (typeof YAO_MI === 'undefined' || !YAO_MI) return [];
  // 结果
  const out = [];
  // 逐 key
  for (const k of Object.keys(YAO_MI)) {
    // 只留鸣
    if (YAO_MI[k] && YAO_MI[k].kind === 'ming') out.push(k);
  }
  // 返回
  return out;
}
// 毕业计划：灵技 12 条 / 契 1 条 / 鸣最多 3 条
function ypGradPlan(base) {
  // 残页表
  const P = ypPages();
  // 用户已选目标
  const sel = [...YP.targets];
  // 用户选的基础灵技
  const selBasic = sel.filter(k => ypTargetKind(k) === 'basic');
  // 底子已有的基础灵技（先保留，少花残页）
  const own = base ? base.sk.map(x => x.k).filter(k => ypTargetKind(k) === 'basic') : [];
  // 残页表里能写的基础灵技，按普通页数量降序
  const cand = Object.keys(P).filter(k => ypTargetKind(k) === 'basic' && (P[k][0] || 0) > 0)
    .sort((a, b) => (P[b][0] || 0) - (P[a][0] || 0));
  // 合并去重取前 12
  const ling = [];
  // 依次加入：用户选的 → 底子已有 → 残页候选
  for (const k of [...selBasic, ...own, ...cand]) {
    // 够 12 条就停
    if (ling.length >= 12) break;
    // 去重
    if (ling.indexOf(k) < 0) ling.push(k);
  }
  // 契：用户选的优先
  let qi = sel.find(k => ypIsQiKey(k)) || '';
  // 没选就挑普通页最多的那条
  if (!qi) qi = Object.keys(P).filter(k => ypIsQiKey(k) && (P[k][0] || 0) > 0)
    .sort((a, b) => (P[b][0] || 0) - (P[a][0] || 0))[0] || '';
  // 还没有契页：底子身上已经带了一条契就直接沿用（不用再准备契页）
  if (!qi && base) qi = (base.sk.find(x => ypIsQiKey(x.k)) || {}).k || '';
  // 鸣：用户选的优先
  let mings = sel.filter(k => ypIsMing(k));
  // 没选就从壶里的魂自动挑
  if (!mings.length) {
    // 已出现过的鸣
    const seen = new Set();
    // 扫壶
    for (const s of A.yao.pot) {
      // 只认魂
      if (!ypIsSoul(s)) continue;
      // 魂带的鸣
      for (const x of (s.sk || [])) {
        // 去重后加入
        if (ypIsMing(x.k) && !seen.has(x.k)) { seen.add(x.k); mings.push(x.k); }
      }
    }
  }
  // 总条数上限（骊珠 18，其余 16）
  const cap = base ? ypCapN(base) : 16;
  // 秘技上限：按游戏实际口径
  const miCap = ypMiCap(base);
  // 底子现有秘技 key（杂秘技会永久占格，不能靠批命保证顶掉）
  const baseMiSet = new Set(base ? base.sk.filter(x => ypIsMi(x.k)).map(x => x.k) : []);
  // 契是否已经在底子上
  const qiOnBase = !!qi && baseMiSet.has(qi);
  // 底子自带、不在本次计划灵技里的灵技：占格且不能保证被顶掉
  const junkLing = base ? base.sk.filter(x => !ypIsMi(x.k) && ling.indexOf(x.k) < 0).length : 0;
  // 已经在底子上的目标鸣优先（不用再夺魂，也不新增秘技格）
  const onBaseMing = mings.filter(k => baseMiSet.has(k));
  // 候选顺序：底子已有 → 其余目标鸣
  const candMings = [...onBaseMing, ...mings.filter(k => !baseMiSet.has(k))];
  // 秘技现状：底子已有 + 还没写上的契
  let miTotal = baseMiSet.size + (qi && !qiOnBase ? 1 : 0);
  // 实际排得下的鸣
  const picked = [];
  // 逐条收鸣
  for (const k of candMings) {
    // 模板最多 3 鸣
    if (picked.length >= 3) break;
    // 已收过
    if (picked.indexOf(k) >= 0) continue;
    // 已在底子上的鸣：直接算进计划，不新增秘技格
    if (baseMiSet.has(k)) { picked.push(k); continue; }
    // 新鸣要新增 1 个秘技格，不能超过实际秘技上限
    if (miTotal + 1 > miCap) break;
    // 总格还要放得下：计划灵技 + 秘技 + 底子杂灵技
    if (ling.length + miTotal + 1 + junkLing > cap) break;
    // 收下
    picked.push(k);
    // 占格 +1
    miTotal++;
  }
  // 返回
  return { ling, qi, mings: picked, room: picked.length, junkLing, miTotal, cap };
}
// 毕业预算：普通残页按还缺的灵技 + 缺的契逐条算，高级残页按仍是普通的灵技算
function ypGradBudget(base, plan, P0) {
  // 残页表：优先复用调用方已经算好的
  const P = P0 || ypPages();
  // 还缺的灵技
  const missLing = plan.ling.filter(k => !base.sk.some(x => x.k === k));
  // 仍是普通的目标灵技
  const lowLing = plan.ling.filter(k => !base.sk.some(x => x.k === k && x.hi));
  // 契是否还缺
  const qiMiss = !!(plan.qi && !base.sk.some(x => x.k === plan.qi));
  // 还需要普通页的 key
  const normalKeys = missLing.concat(qiMiss ? [plan.qi] : []);
  // 普通页最低需求 / 现有
  const needNormal = normalKeys.length;
  // 现有普通页合计
  const haveNormal = normalKeys.reduce((n, k) => n + ((P[k] && (P[k][0] || 0)) || 0), 0);
  // 高级页最低需求 / 现有
  const needHigh = lowLing.length;
  // 现有高级页合计
  const haveHigh = lowLing.reduce((n, k) => n + ((P[k] && (P[k][1] || 0)) || 0), 0);
  // 入器魂玉
  const jadeNeed = (typeof YAO_BAL !== 'undefined' && YAO_BAL.jade && YAO_BAL.jade.imbue) || 10;
  // 硬缺口：一条普通页都没有（其余逐条缺口算软缺口）
  const hardNormal = needNormal > 0 && haveNormal === 0;
  // 软缺口：普通页或高级页总量不足
  const soft = haveNormal < needNormal || haveHigh < needHigh;
  // 预算签名：目标 / 预算变化时要求重新确认
  const key = [needNormal, haveNormal, needHigh, haveHigh, jadeNeed, plan.ling.join(','), plan.qi, plan.mings.join(',')].join('|');
  // 返回
  return { P, missLing, lowLing, normalKeys, needNormal, haveNormal, needHigh, haveHigh, jadeNeed, hardNormal, soft, key };
}
// 夺魂单次成功率：优先读游戏平衡表，读不到按 2.8.x 的 25%
function ypStealP() {
  // 游戏平衡表
  const F = (typeof YAO_BAL !== 'undefined' && YAO_BAL && YAO_BAL.fuse) || {};
  // 候选字段（不同版本命名不同）
  const p = Number(F.steal);
  // 合法就用游戏的
  if (Number.isFinite(p) && p > 0 && p <= 1) return p;
  // 兜底
  return .25;
}
// 一键毕业按「每条鸣的魂数」估算夺魂成功率
function ypGradMingOdds(plan, base) {
  // 单次成功率
  const p = ypStealP();
  // 逐条鸣：魂数 + 至少成功一次的概率
  const rows = plan.mings.map(k => {
    // 带这条鸣、可当副灵的魂
    const n = ypMingSouls(k, base).length;
    // n 只都没抢到的概率是 (1-p)^n
    const ok = n > 0 ? 1 - Math.pow(1 - p, n) : 0;
    // 返回
    return { k, n, ok };
  });
  // 整体成功率：各条鸣互相独立，连乘
  const all = rows.reduce((x, r) => x * r.ok, 1);
  // 返回
  return { p, rows, all };
}
// 鸣的来源：返回来源玩法、说明与一键开刷动作；不是鸣或读不到表时返回 null
function ypMingSrc(k) {
  // 游戏秘技表
  const M = (typeof YAO_MI !== 'undefined' && YAO_MI) ? YAO_MI[k] : null;
  // 不是鸣就没有来源信息
  if (!M || M.kind !== 'ming') return null;
  // 鸣表里的短 key（jersey / c_gate / u_lamp / v_arbiter / taotie）
  const id = M.k;
  // 鸣的详细数据（src 标明来源玩法）
  const D = (typeof YAO_MING !== 'undefined' && YAO_MING) ? YAO_MING[id] : null;
  // 读不到就放弃
  if (!D) return null;
  // 神兽之魂
  if (D.src === 'myth') {
    // 神兽表
    const T = (typeof MYTH !== 'undefined' && MYTH) ? MYTH[id] : null;
    // 神兽名
    const nm = T ? T.n : id;
    // 这只神兽所在的界（最低要打到这一层才会现身）
    const floor = (T && typeof MYTH_REALMS !== 'undefined' && MYTH_REALMS[T.realm]) ? MYTH_REALMS[T.realm].from : 100;
    // 是否击败过它：许愿只对击败过的神兽开放
    const killed = !!(typeof mythAcc === 'function' && mythAcc().kills && mythAcc().kills[id] > 0);
    // 当前心愿
    const w = (typeof mythWish === 'function') ? mythWish() : null;
    // 心愿要满几格
    const need = (typeof MYTH_BAL === 'object' && MYTH_BAL && MYTH_BAL.wish) ? MYTH_BAL.wish.need : 10;
    // 说明：层数、许愿条件、收魂几率
    const detail = `神兽「${nm}」之魂：传奇秘境 ${floor} 层以上守护者 ${killed ? '可许愿定向' : '（先击败一次才能在许愿里选它）'}；击败收魂 8%（真身 16%，保底 12 次）`
      + (killed ? `；当前心愿 ${w && w.k === id ? `${w.n}/${need}` : '未设置'}` : '');
    // 返回
    return { src: 'myth', id, name: nm, floor, detail, act: `myth:${id}`, actLabel: killed ? '设心愿并开秘境' : '开秘境' };
  }
  // 王庭残魂
  if (D.src === 'court') {
    // 王庭首领表
    const B = (typeof RAID_BOSSES !== 'undefined' ? RAID_BOSSES : []).find(x => x.id === id);
    // 首领名
    const nm = B ? B.name : id;
    // 返回
    return { src: 'court', id, name: nm, detail: `王庭残魂：单人 / 团本击败「${nm}」收魂 20%（保底 5 次）`, act: 'raid', actLabel: '打开王庭单人' };
  }
  // 终焉残魂
  if (D.src === 'ultra') {
    // 终焉首领表
    const B = (typeof ULTRA_BOSSES !== 'undefined' ? ULTRA_BOSSES : []).find(x => x.id === id);
    // 首领名
    const nm = B ? B.name : id;
    // 返回
    return { src: 'ultra', id, name: nm, detail: `终焉残魂：超高难本击败「${nm}」收魂 25%（保底 4 次）；可自动选最高战力友军循环挑战`, act: 'ultra', actLabel: '自动刷终焉' };
  }
  // 誓约之魂
  if (D.src === 'vow') {
    // 深渊誓约表
    const B = (typeof ABYSS_LORDS !== 'undefined' ? ABYSS_LORDS : []).find(x => x.id === id);
    // 誓约主名
    const nm = B ? (B.n || B.name) : id;
    // 返回
    return { src: 'vow', id, name: nm, detail: `誓约之魂：深渊击败誓约之主「${nm}」收魂 30%（保底 4 次；和角色绑定，只有该角色能入器）`, act: 'abyss', actLabel: '打开深渊誓约' };
  }
  // 四凶核心：饕餮
  if (D.src === 'core') {
    // 返回
    return { src: 'core', id, name: D.n, detail: '四凶核心：幽冥森罗殿首领饕餮（第 50 层起每 50 层一次）收魂 25%（保底 5 次）', act: 'yin:50', actLabel: '去幽冥第 50 层' };
  }
  // 其他来源
  return null;
}
// 残页来源说明：lo 普通 / hi 高级（朱批）/ qi 契页
function ypPageSrc(kind) {
  // 契页
  if (kind === 'qi') return { detail: '契页：幽冥森罗殿第 50 层首领饕餮 50%；精英击杀 2% / 秘境守护者也会掉随机秘技页；也可用 150 魂玉在炼妖壶里换随机契页', act: 'yin:50', actLabel: '去幽冥刷' };
  // 高级（朱批）
  if (kind === 'hi') return { detail: '高级（朱批）残页：幽冥每通过一层 30% 掉生死簿 / 朱批（其中 15% 是朱批）；精英击杀 2% / 秘境守护者 2 张也可能是朱批', act: 'yin:1', actLabel: '去幽冥刷' };
  // 普通
  return { detail: '普通残页：精英击杀 2% / 秘境守护者 2 张 / 幽冥每通过一层 30%（其中 15% 是朱批）；也可用 12 魂玉换随机普通页', act: 'yin:1', actLabel: '去幽冥刷' };
}
// 一键毕业体检：按流程顺序返回卡点；hard = 条件不满足，不能开跑
function ypGradReady(base0) {
  // 底子：没传就按当前选择
  const base = base0 === undefined ? ypBase() : base0;
  // 残页表
  const P = ypPages();
  // 计划：没底子就空计划
  const plan = base ? ypGradPlan(base) : { ling: [], qi: '', mings: [], room: 0 };
  // 卡点清单
  const items = [];
  // 加入一条卡点
  const add = o => { items.push(o); };
  // 没有底子：后面的检查都没意义
  if (!base) {
    // 加入卡点
    add({ id: 'base', phase: 'ling', hard: true, title: '没有可当主灵的底子', detail: '在「1 目标」里选一只普通妖灵当底子（魂不能当主灵）' });
    // 返回
    return { base: null, plan, P, items, hard: true, soft: false, hostOk: false, jadeOk: false, jadeNeed: 10, odds: { rows: [], all: 1 }, bud: null, askKey: '' };
  }
  // 秘技 / 总格预算：底子 + 目标已经超上限时明确不执行，避免写出被截断的产物
  const sb = ypSlotBudget(base);
  // 超过上限：列为硬卡点，必须换无秘技底子或减少秘技目标
  if (sb.over) add({ id: 'miover', phase: 'ling', hard: true, title: '底子 + 目标会超过槽位上限', detail: `${sb.msg}；换一只无秘技底子，或减少秘技目标后再执行`, key: 'miover' });
  // 一条可写的灵技都没有
  if (!plan.ling.length) add({ id: 'ling0', phase: 'ling', hard: true, title: '没有可写的灵技', detail: '去「1 目标」勾选要写的词条，或准备一些普通残页' });
  // 还缺的灵技（身上没有）
  const missLing = plan.ling.filter(k => !base.sk.some(x => x.k === k));
  // 还缺且一张普通残页都没有的灵技
  const noPageLing = missLing.filter(k => !(P[k] && (P[k][0] || 0) > 0));
  // 汇总成一条卡点
  if (noPageLing.length) {
    // 来源说明
    const s = ypPageSrc('lo');
    // 加入
    add({ id: 'pageLing', phase: 'ling', hard: true, title: `缺普通残页：${noPageLing.map(ypKn).join('、')}`, detail: s.detail, act: s.act, actLabel: s.actLabel, keys: noPageLing });
  }
  // 契：没有可用契页
  if (!plan.qi) add({ id: 'qi0', phase: 'qi', hard: true, title: '没有可写的契', detail: '毕业模板需要 1 条契；先拿一张契页', act: 'yin:50', actLabel: '去幽冥刷' });
  // 契还没上身且没有普通契页
  else if (!base.sk.some(x => x.k === plan.qi) && !(P[plan.qi] && (P[plan.qi][0] || 0) > 0)) {
    // 来源说明
    const s = ypPageSrc('qi');
    // 加入
    add({ id: 'pageQi', phase: 'qi', hard: true, title: `契「${ypKn(plan.qi)}」没有普通残页`, detail: s.detail, act: s.act, actLabel: s.actLabel });
  }
  // 仍是普通的目标灵技
  const lowLing = plan.ling.filter(k => !base.sk.some(x => x.k === k && x.hi));
  // 其中没有高级残页的
  const noHi = lowLing.filter(k => !(P[k] && (P[k][1] || 0) > 0));
  // 汇总成一条卡点：没有朱批就升不满，入器会停在上一阶段
  if (noHi.length) {
    // 来源说明
    const s = ypPageSrc('hi');
    // 加入
    add({ id: 'pageHi', phase: 'up', hard: true, title: `缺高级（朱批）残页：${noHi.map(ypKn).join('、')}`, detail: s.detail, act: s.act, actLabel: s.actLabel, keys: noHi });
  }
  // 每条目标鸣都要有可夺魂的魂
  // 有没有鸣缺魂（缺魂时成功率必然是 0，不再重复提醒）
  let mingMiss = false;
  for (const k of plan.mings) {
    // 已经在底子上就不算缺
    if (base.sk.some(x => x.k === k)) continue;
    // 壶里带这条鸣、能当副灵的魂
    const n = ypMingSouls(k, base).length;
    // 有魂就继续
    if (n > 0) continue;
    // 记下缺魂
    mingMiss = true;
    // 来源
    const s = ypMingSrc(k) || { detail: '壶里没有带这条鸣的魂，残页也抽不到鸣；只能靠对应玩法收魂', act: '', actLabel: '' };
    // 加入卡点
    add({ id: 'ming:' + k, phase: 'soul', hard: true, title: `缺「${ypKn(k)}」的魂`, detail: s.detail, act: s.act, actLabel: s.actLabel, key: k });
  }
  // 宿主
  const hosts = ypHosts();
  // 没有可入器的白装
  if (!hosts.length) add({ id: 'host', phase: 'imbue', hard: true, title: '没有可入器的宿主', detail: '准备一件白装武器 / 戒指 / 护符 / 副手（没封过器灵）' });
  // 入器魂玉
  const jadeNeed = (typeof YAO_BAL !== 'undefined' && YAO_BAL.jade && YAO_BAL.jade.imbue) || 10;
  // 够不够
  const jadeOk = A.yao.jade >= jadeNeed;
  // 不够只提醒（可以先跑，入器前会再校验）
  if (!jadeOk) add({ id: 'jade', phase: 'imbue', hard: false, title: `魂玉不够入器（${A.yao.jade}/${jadeNeed}）`, detail: '幽冥每通过一层 +2 魂玉（首领层 +6）；刷够再开始更稳', act: 'yin:1', actLabel: '去幽冥刷' });
  // 夺魂成功率
  const odds = ypGradMingOdds(plan, base);
  // 低于 90% 只提醒，开跑前会要求二次确认；缺魂时已有更具体的卡点，不重复
  if (!mingMiss && odds.rows.length > 0 && odds.all < .9) add({ id: 'odds', phase: 'soul', hard: false, title: `夺魂成功率约 ${Math.round(odds.all * 100)}%`, detail: `每只魂 ${Math.round(ypStealP() * 100)}% 继承鸣，失败只消耗魂；多备几只更稳`, key: 'odds' });
  // 预算（复用原有口径）
  const bud = ypGradBudget(base, plan, P);
  // 二次确认签名（与开始逻辑共用）
  const askKey = bud.key + '|' + odds.rows.map(x => x.n).join(',') + '|' + Math.min(A.yao.jade, bud.jadeNeed);
  // 目标成品种族与底子不一致（只提示事实：毕业流程不含炼妖）
  if (YP.spGoal && base && base.sp !== YP.spGoal) add({ id: 'spgoal', phase: 'imbue', hard: false, title: `底子种族「${yaoSilentName(base.sp)}」≠ 目标成品种族「${yaoSilentName(YP.spGoal)}」`, detail: '毕业流程不做炼妖，成品种族仍是底子种族；炼妖时孩子种族为父母各 50%', key: 'spgoal' });
  // 底子自带、且不在本次契/鸣里的秘技（占格事实）
  const miKeys = base ? base.sk.filter(x => ypIsMi(x.k)).map(x => x.k) : [];
  // 本次计划里的秘技
  const planMi = miKeys.filter(k => k === plan.qi || plan.mings.indexOf(k) >= 0).length;
  // 无关秘技
  const otherMi = Math.max(0, miKeys.length - planMi);
  // 有无关秘技时只报事实与模组预算
  if (otherMi > 0) add({ id: 'miedge', phase: 'soul', hard: false, title: `底子自带 ${otherMi} 条不在本次目标内的秘技`, detail: `按模组格位预算估计，本次鸣位为 ${plan.mings.length} 条（总格 ${ypCapN(base)} / 秘技上限 ${ypMiCap(base)}）`, key: 'miedge' });
  // 有没有硬卡点
  const hard = items.some(x => x.hard);
  // 返回
  return { base, plan, P, items, hard, soft: items.some(x => !x.hard), hostOk: !!hosts.length, jadeOk, jadeNeed, odds, bud, askKey };
}
// 面板里能不能直接开一局（战斗中 / 团本 / 终焉里不行）
function ypFarmBusy() {
  // 秘境 / 幽冥
  if (typeof RF !== 'undefined' && RF && RF.on) return '现在正在秘境 / 幽冥里';
  // 王庭团本
  if (typeof RD !== 'undefined' && RD && RD.on) return '现在正在王庭团本里';
  // 终焉本
  if (typeof ULTRA !== 'undefined' && ULTRA && ULTRA.on) return '现在正在终焉本里';
  // 空闲
  return '';
}
// 一键开刷：按卡点直达对应玩法（幽冥 / 传奇秘境 / 王庭 / 终焉 / 深渊）
function ypFarm(v) {
  // 动作串
  const s = String(v || '');
  // 冒号位置
  const i = s.indexOf(':');
  // 动作名
  const kind = i < 0 ? s : s.slice(0, i);
  // 参数
  const arg = i < 0 ? '' : s.slice(i + 1);
  // 秘境 / 幽冥占用：直接走官方退出接口自动结束，不再要求用户手动退
  if (typeof RF !== 'undefined' && RF && RF.on) ypLeaveRift();
  // 退出后仍可能有王庭 / 终焉占用
  const busy = ypFarmBusy();
  // 还有战斗就提示先退出
  if (busy) { YP.note = `${busy}，先退出来再一键开刷`; YP.noteKind = 'bad'; ypRender(); return; }
  // 幽冥：直接开对应层
  if (kind === 'yin') {
    // 没有入口
    if (typeof yinStart !== 'function') { YP.note = '这个版本没有幽冥入口'; YP.noteKind = 'bad'; ypRender(); return; }
    // 最高层
    const best = (typeof S !== 'undefined' && S && S.yin && S.yin.best) || 0;
    // 参数 1 / 空表示从最高层的下一层开始
    const f = Math.max(1, (!arg || +arg === 1) ? (best + 1) : +arg);
    // 开打
    const ok = yinStart(f);
    // 成功：关掉游戏弹窗与面板，直接进战斗
    if (ok) { if (typeof closeModal === 'function') closeModal(); YP.note = `已进入幽冥第 ${f} 层：通关给魂玉 / 残页，首领层还可能掉契页与饕餮之魂`; YP.noteKind = 'good'; ypClose(); return; }
    // 失败
    YP.note = '现在进不了幽冥：需要在主线第 30 阶段后（孟萤开局即可），且不能在战斗 / 团本里'; YP.noteKind = 'bad'; ypRender(); return;
  }
  // 传奇秘境：设心愿 + 层数，再打开秘境面板
  if (kind === 'myth') {
    // 神兽 id
    const k = arg;
    // 神兽表
    const T = (typeof MYTH !== 'undefined' && MYTH) ? MYTH[k] : null;
    // 这只神兽的起始层（该界最低的逢十层）
    const bestFloor = ypMythFloorOf(k);
    // 当前能进的最高层
    const max = ypRiftMaxNow();
    // 许愿是否成功（没击败过会失败）
    let wished = false;
    // 先设心愿：满格换目标也能立刻算成就绪
    if (typeof mythSetWish === 'function') wished = mythSetWish(k);
    // 心愿是否已满
    const wishReady = ypMythReadyFor(k);
    // 自动推荐 / 手动覆盖
    let floor = YP.riftFloor > 0 ? YP.riftFloor : ypOptimalRiftFloor(k);
    // 低于目标界：抬到起始层，否则目标根本不会出现
    if (floor < bestFloor) floor = bestFloor;
    // 超过上限就按上限算
    if (floor > max) floor = max;
    // 上限不够
    if (max < bestFloor && !wishReady) { YP.note = `「${T ? T.n : k}」只在传奇秘境 ${bestFloor} 层以上出现，你现在最高只能进 ${max} 层；先把秘境纪录推上去`; YP.noteKind = 'bad'; ypRender(); return; }
    // 层数来源
    const bestNow = ypRiftBestNow();
    // 四象深层
    const deep4 = !!(T && T.realm >= 4 && bestNow >= 150);
    // 来源文案
    const floorWhy = YP.riftFloor > 0 ? '手动覆盖' : (wishReady ? '心愿已就绪，取最高稳定层' : (deep4 ? '四象深层：权重固定，真身 / 结晶 / 经验更多' : '目标界起始层，权重最高'));
    // 把层数调到目标层
    if (typeof S !== 'undefined' && S && S.rift) S.rift.pick = Math.min(max, Math.max(1, floor));
    // 存档
    ypSaveGame();
    // 先关面板，再打开秘境面板
    ypClose();
    // 打开秘境
    if (typeof openRift === 'function') openRift();
    // 说明（面板已关，这条提示下次打开还能看到）
    YP.note = wished ? `已把心愿设为「${T ? T.n : k}」并把层数调到 ${floor} 层（${floorWhy}）：每通关一层传奇秘境心愿 +1，满 10 格后下一个守护者必是它`
      : `已把秘境层数调到 ${floor} 层（${floorWhy}）；还没击败过「${T ? T.n : k}」，不能许愿，先刷到它一次再回来设心愿`;
    // 颜色
    YP.noteKind = wished ? 'good' : 'warn';
    // 结束
    return;
  }
  // 王庭：打开单人挑战
  if (kind === 'raid') {
    // 没有入口
    if (typeof raidOpenSolo !== 'function') { YP.note = '这个版本没有王庭单人入口'; YP.noteKind = 'bad'; ypRender(); return; }
    // 关面板
    ypClose();
    // 打开单人挑战
    raidOpenSolo(true);
    // 说明
    YP.note = '已打开王庭单人挑战：选一个难度打对应首领，击败就有 20% 收残魂（保底 5 次）';
    // 颜色
    YP.noteKind = 'good';
    // 结束
    return;
  }
  // 终焉：自动选最高战力友军并循环
  if (kind === 'ultra') {
    // 直接启动自动循环（条件 / 队伍 / 占用都在 ypUltraStart 里校验）
    ypUltraStart();
    // 结束
    return;
  }
  // 深渊：打开誓约
  if (kind === 'abyss') {
    // 没有入口
    if (typeof openAbyss !== 'function') { YP.note = '这个版本没有深渊誓约入口'; YP.noteKind = 'bad'; ypRender(); return; }
    // 关面板
    ypClose();
    // 打开深渊
    openAbyss();
    // 说明
    YP.note = '已打开深渊誓约：击败誓约之主有 30% 收誓约之魂（和当前角色绑定）';
    // 颜色
    YP.noteKind = 'good';
    // 结束
    return;
  }
  // 未知动作
  YP.note = '这个来源暂时不能一键打开，按说明手动前往'; YP.noteKind = 'bad'; ypRender();
}
// 神兽最佳层数：界越低层越浅；读不到神兽表时退回 100
function ypMythFloorOf(k) {
  // 神兽表
  const T = (typeof MYTH !== 'undefined' && MYTH) ? MYTH[k] : null;
  // 表的界序号
  const r = T ? T.realm : 0;
  // 固定表命中就用固定表
  if (YP_MYTH_FLOOR[r]) return YP_MYTH_FLOOR[r];
  // 兜底读游戏界表
  if (T && typeof MYTH_REALMS !== 'undefined' && MYTH_REALMS[r]) return MYTH_REALMS[r].from;
  // 最终兜底
  return 100;
}
// 每个界的神兽名单（用于面板里的固定层数表）
function ypMythFloorGroups() {
  // 没有神兽表就返回空
  if (typeof MYTH === 'undefined' || !MYTH) return [];
  // 逐界收集
  return [0, 1, 2, 3, 4].map(r => {
    // 这一界的神兽 key
    const keys = Object.keys(MYTH).filter(k => MYTH[k] && MYTH[k].realm === r);
    // 界名
    const nm = (typeof MYTH_REALMS !== 'undefined' && MYTH_REALMS[r]) ? MYTH_REALMS[r].n : `界 ${r + 1}`;
    // 返回：层数 / 界名 / 神兽名
    return { realm: r, floor: ypMythFloorOf(keys[0] || ''), name: nm, keys, names: keys.map(k => MYTH[k].n) };
  }).filter(x => x.keys.length);
}
// 自动退出秘境 / 幽冥（含深渊誓约 / 远征）：走官方 riftQuit，按失败结算，不返还钥匙
function ypLeaveRift() {
  // 不在秘境里
  if (typeof RF === 'undefined' || !RF || !RF.on) return false;
  // 官方退出入口
  if (typeof riftQuit === 'function') riftQuit();
  // 兜底：直接标记退出并结算
  else { RF.quit = true; if (typeof riftEnd === 'function') riftEnd(false); }
  // 退出时的结算弹窗顺手关掉，避免挡住后面要开的玩法
  if (typeof closeModal === 'function' && typeof document !== 'undefined') {
    // 弹窗节点
    const m = document.getElementById('modal');
    // 开着才关
    if (m && m.classList.contains('on')) closeModal();
  }
  // 已退出
  return true;
}
// 刷新当前资源：清掉壶 / 选材 / 批命 / 自检 / 进度缓存，按当前存档重算
function ypRefresh() {
  // 壶指纹失效
  ypPotDirty();
  // 上次重画看到的 id 集合哈希清空
  ypPotTouchFull = '';
  // 底子候选缓存
  ypBasesCk = ''; ypBasesOut = null;
  // 最优材料缓存
  ypBestCk = ''; ypBestVal = null;
  // 批命棘轮缓存
  ypBookRatCk = ''; ypBookRatVal = null;
  // 合成缓存
  ypSynthCk = ''; ypSynthVal = null;
  // 自检缓存
  ypSelfCk = ''; ypSelfVal = null;
  // 进度材料缓存
  ypProgCk = ''; ypProgVal = null; ypProgAt = 0;
  // 资质 / 数值基准缓存
  ypAptDimKey = ''; ypAptDimVal = null; ypValKey = ''; ypValBase = 0;
  // 方案标记重算
  YP.replan = true;
  // 蒙特卡洛 / 不可行原因缓存
  YP.mc = null; YP.mcKey = ''; YP.why = false;
  // 说明
  YP.note = '已刷新：魂玉 / 金币 / 朱砂 / 壶与残页按当前存档重读';
  // 颜色
  YP.noteKind = 'good';
  // 重画
  ypRender();
}
// 终焉友军：自己 + 战力最高的 3 位可用影子队友（官方 ultraCandidates 的 eff 口径）
function ypUltraPick() {
  // 官方候选
  const list = (typeof ultraCandidates === 'function') ? ultraCandidates() : [];
  // 自己
  const self = list.find(c => c && c.self && c.ok) || null;
  // 其他可用队友，按面板战力从高到低
  const others = list.filter(c => c && c.ok && !c.self).sort((a, b) => (b.eff || 0) - (a.eff || 0));
  // 4 人队：自己固定 1 号位，再取最强 3 位
  const party = (self ? [self] : []).concat(others.slice(0, 3));
  // 返回
  return { list, self, others, party };
}
// 开始终焉自动循环：先校验入口与队伍，再进入循环拍
function ypUltraStart() {
  // 状态
  const U = YP.ultra;
  // 已经在跑
  if (U.on) return;
  // 一键毕业并行：不再拦截（炼妖壶写词条与副本循环互不依赖），只在提示里区分
  const gradParallel = !!(YP.grad.on || YP.grad.paused);
  // 炼妖 / 批命在跑时不并行
  if (YP.running || YP.bw > 0) { YP.note = '先暂停炼妖或批命写入，再开终焉循环'; YP.noteKind = 'bad'; ypRender(); return; }
  // 王庭团本里不能开终焉
  if (typeof RD !== 'undefined' && RD && RD.on) { YP.note = '现在正在王庭团本里，先退出再开终焉循环'; YP.noteKind = 'bad'; ypRender(); return; }
  // 已经在终焉里：只接管当前局，不重开
  if (typeof ULTRA !== 'undefined' && ULTRA && ULTRA.on) { YP.note = '已经在终焉本里：这一局打完后会自动接着开下一局'; YP.noteKind = 'warn'; }
  // 秘境 / 幽冥占用：自动退出后再继续
  if (typeof RF !== 'undefined' && RF && RF.on) { ypLeaveRift(); YP.note = '已自动退出秘境 / 幽冥，继续开终焉循环'; YP.noteKind = 'warn'; }
  // 没解锁
  if (typeof ultraUnlocked === 'function' && !ultraUnlocked()) { YP.note = '终焉本还没解锁：先通关永夜王庭普通难度'; YP.noteKind = 'bad'; ypRender(); return; }
  // 没有官方入口
  if (typeof ultraStart !== 'function') { YP.note = '这个版本没有终焉入口'; YP.noteKind = 'bad'; ypRender(); return; }
  // 队伍
  const pick = ypUltraPick();
  // 可用友军不足 4 人
  if (pick.party.length < 4) { YP.note = `可用友军不足：需要自己 + 3 位 ${typeof LEVEL_CAP !== 'undefined' ? LEVEL_CAP : 70} 级新规则角色（当前 ${pick.party.length} 人）`; YP.noteKind = 'bad'; ypRender(); return; }
  // 初始化循环
  U.on = true; U.done = 0; U.fail = 0; U.timer = 0; U.seenOn = false; U.stopReq = false; U.stop = ''; U.owner = S; U.last = null;
  // 本轮跳过统计
  U.skipped = 0; U.skipLog = []; U.waitSince = 0; U.waitKind = '';
  // 记开始时是否已经首通
  U.cleared0 = !!(typeof A !== 'undefined' && A && A.ultra && A.ultra.cleared);
  // 次数合法化：0 = 一直跑
  U.count = Math.max(0, Math.min(999, Math.floor(+U.count || 0)));
  // 状态
  U.state = '准备开始第 1 轮';
  // 说明
  YP.note = `终焉自动循环开始：自己 + ${pick.party.slice(1).map(c => c.name).join('、')}；${U.count ? `计划 ${U.count} 轮` : '持续到手动停止'}`
    + (gradParallel ? '；一键毕业继续在后台跑，进度分别在浮动条 / 过程页显示' : '');
  // 颜色
  YP.noteKind = 'good';
  // 关面板，避免遮住战斗；保留一键毕业后台运行
  ypClose(true);
  // 浮动停止条
  ypUltraFloat();
  // 开跑
  ypUltraTick();
}
// 完全退出本局并停止循环（官方 ultraLeave）：本周已击败首领保留，本局当前首领奖励放弃
function ypUltraForceLeave() {
  // 状态
  const U = YP.ultra;
  // 没在跑
  if (!U.on) return;
  // 先停循环
  U.on = false; U.stopReq = false; U.stop = '手动退出本局'; U.waitSince = 0; U.waitKind = '';
  // 清定时器
  if (U.timer) { clearTimeout(U.timer); U.timer = 0; }
  // 剧情开着先关掉，交给官方 onClose 继续结算
  if (typeof storySession !== 'undefined' && storySession && typeof storyClose === 'function') storyClose();
  // 官方退出接口：没在终焉里就不调用
  if (typeof ultraLeave === 'function' && typeof ULTRA !== 'undefined' && ULTRA && ULTRA.on) ultraLeave();
  // 状态
  U.state = '已停止：手动退出本局';
  // 说明
  YP.note = '已退出本局并停止终焉循环：本周已击败的首领保留，本局当前首领奖励放弃';
  // 颜色
  YP.noteKind = 'warn';
  // 浮动条
  ypUltraFloat();
  // 面板开着才重画
  if (YP.open) ypRender();
}
// 终焉浮动条：独立挂 body，面板关掉 / 战斗 / 剧情里都能点到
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
    el.innerHTML = `<div style="color:#b9b5c8;font-size:12px;line-height:1.45">终焉循环已停止${ypEsc(why)}</div>`;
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
    // 点按钮：停止 / 退出本局
    el.addEventListener('click', e => {
      // 按钮
      const b = e.target && e.target.closest ? e.target.closest('button') : null;
      // 没点到按钮
      if (!b) return;
      // 停止循环
      if (b.dataset.ultraStop) ypUltraStop('浮动按钮手动停止');
      // 立刻退出本局
      else if (b.dataset.ultraLeave) ypUltraForceLeave();
    });
    // 挂到 body
    document.body.appendChild(el);
  }
  // 显示
  el.style.display = 'flex';
  // 是否在终焉战斗里
  const inBattle = !!(typeof ULTRA !== 'undefined' && ULTRA && ULTRA.on);
  // 主状态
  const main = U.stopReq ? '已请求停止：本局结束后停' : (U.state || '运行中');
  // 毕业并行状态
  const grad = (YP.grad.on || YP.grad.paused) ? `毕业：${YP.grad.paused ? '已暂停' : (YP.grad.phase || '进行中')}` : '';
  // 跳过统计
  const skip = U.skipped ? `已自动跳过剧情 ${U.skipped} 次` : '';
  // 停止按钮文案
  const stopTx = U.stopReq ? '已请求停止' : '停止循环';
  // 停止按钮禁用态
  const stopDis = U.stopReq ? ' disabled' : '';
  // 渲染
  el.innerHTML = `<div style="color:#f0d070;font-weight:600">终焉自动循环 · 第 ${U.done + 1} 轮${U.count ? ` / ${U.count}` : ''} · 失败连击 ${U.fail}</div>
    <div style="color:#b9b5c8">${ypEsc(main)}</div>
    ${grad ? `<div style="color:#9fc6ff;font-size:11px">${ypEsc(grad)}</div>` : ''}
    ${skip ? `<div style="color:#8d88a0;font-size:11px">${ypEsc(skip)}</div>` : ''}
    <div style="display:flex;gap:6px;flex-wrap:wrap">
      <button data-ultra-stop="1"${stopDis} style="background:#7a2a35;border:1px solid #c46a76;color:#fff;border-radius:7px;padding:5px 9px;cursor:pointer;font:inherit${U.stopReq ? ';opacity:.55' : ''}">${stopTx}</button>
      ${(U.stopReq && inBattle) ? `<button data-ultra-leave="1" style="background:#2a2735;border:1px solid #5a556e;color:#e6e3ee;border-radius:7px;padding:5px 9px;cursor:pointer;font:inherit" title="用官方 ultraLeave 退出：本周已击败首领保留，本局当前首领奖励放弃">立刻退出本局</button>` : ''}
    </div>`;
}
// 自动跳过当前剧情：官方 storySkip / storyClose，记录类型与次数
function ypUltraSkipStory(reason) {
  // 状态
  const U = YP.ultra;
  // 没开循环 / 关了自动跳过
  if (!U.on || !U.skipStory) return false;
  // 没有剧情会话
  if (typeof storySession === 'undefined' || !storySession) return false;
  // 当前会话
  const ss = storySession;
  // 类型 id
  const id = ss.id || '';
  // 标题
  const title = (ss.s && ss.s.n) || '';
  // 官方跳过是否成功
  let ok = false;
  // 优先走官方 storySkip（写已读 / 走 onClose）
  if (typeof storySkip === 'function') { try { ok = storySkip(); } catch (e) { ok = false; } }
  // 官方跳过没成功：点官方「跳过剧情」按钮
  if (!ok && typeof document !== 'undefined') {
    // 官方按钮
    const b = document.querySelector('#story [data-act="skip"]');
    // 点它
    if (b && typeof b.click === 'function') { b.click(); ok = true; }
  }
  // 还没关：直接走官方退场（会触发 onClose）
  if (typeof storyClose === 'function' && typeof storySession !== 'undefined' && storySession) storyClose();
  // 计数
  U.skipped++;
  // 记录类型
  U.skipLog.push(id + (title ? '·' + title : ''));
  // 只留最近 12 条
  if (U.skipLog.length > 12) U.skipLog.shift();
  // 状态
  U.state = `已自动跳过剧情：${title || id || '未知'}`;
  // 控制台日志，方便排查
  if (typeof console !== 'undefined' && console.log) console.log(`[yao_fast_fuse] 自动跳过剧情 ${id} ${title}（${reason || ''}）`);
  // 刷新浮动条
  ypUltraFloat();
  // 成功
  return true;
}
// 等待兜底：同一类等待超过 ms 就强制停循环，并在浮动条提示卡在哪
function ypUltraWait(kind, label, ms) {
  // 状态
  const U = YP.ultra;
  // 没在跑
  if (!U.on) return true;
  // 当前时间
  const now = Date.now();
  // 换了等待类型：重新计时
  if (U.waitKind !== kind) { U.waitKind = kind; U.waitSince = now; U.state = label; ypUltraFloat(); return false; }
  // 等了多久
  const sec = Math.max(0, Math.floor((now - U.waitSince) / 1000));
  // 还没超时：更新提示
  if (now - U.waitSince < (ms || 30000)) { U.state = `${label}（${sec}s）`; ypUltraFloat(); return false; }
  // 超时：强制停循环（不强行关游戏弹窗，避免误关结局）
  ypUltraStop(`卡在${label}超过 ${Math.floor((ms || 30000) / 1000)} 秒`, true);
  // 已停
  return true;
}
// 终焉循环一拍：先处理局末，再自动跳过剧情，最后开下一局
function ypUltraTick() {
  // 状态
  const U = YP.ultra;
  // 没在跑
  if (!U.on) { ypUltraFloat(); return; }
  // 面板开着且停在方案页时顺便刷状态（节流重画，保住滚动位置）
  if (YP.open && YP.step === 2 && !YP.tuoMode) ypRenderSoon();
  // 清旧定时器
  if (U.timer) { clearTimeout(U.timer); U.timer = 0; }
  // 排下一拍
  const next = (ms) => { U.timer = setTimeout(ypUltraTick, ms); ypUltraFloat(); };
  // 换角色：停
  if (S !== U.owner) return ypUltraStop('角色已切换');
  // 逻辑入口被关：停
  if (typeof ultraUnlocked === 'function' && !ultraUnlocked()) return ypUltraStop('终焉本未解锁');
  // 进了秘境 / 幽冥：停，避免两套自动互相抢
  if (typeof RF !== 'undefined' && RF && RF.on) return ypUltraStop('检测到秘境 / 幽冥，循环已停');
  // 进了王庭团本（非终焉）：停
  if (typeof RD !== 'undefined' && RD && RD.on && !(typeof ULTRA !== 'undefined' && ULTRA.on)) return ypUltraStop('检测到王庭团本，循环已停');
  // 一局结束：先处理，哪怕结算 / 结局剧情开着，避免首通结局被跳过或永远等
  if (U.seenOn && !(typeof ULTRA !== 'undefined' && ULTRA && ULTRA.on)) {
    // 清标记
    U.seenOn = false;
    // 轮数 +1
    U.done++;
    // 结果
    const r = (typeof ULTRA !== 'undefined' && ULTRA) ? ULTRA.result : null;
    // 记最近一局
    U.last = r ? { win: !!r.win, kills: r.kills || 0, wipes: r.wipes || 0, elapsed: r.elapsed || 0 } : { win: false, kills: 0, wipes: 0, elapsed: 0 };
    // 成功清失败连击
    if (U.last.win) U.fail = 0; else U.fail++;
    // 首通：保留结局 / 名字输入，停循环
    const firstClear = !!(r && r.win && r.full && !U.cleared0);
    // 首通：不关剧情、不关弹窗，直接停
    if (firstClear) {
      // 清定时器
      if (U.timer) { clearTimeout(U.timer); U.timer = 0; }
      // 清运行态
      U.on = false; U.seenOn = false; U.stopReq = false; U.waitSince = 0; U.waitKind = '';
      // 停止原因
      U.stop = '首通记录已保存：先看完结局';
      // 状态
      U.state = '已停止：首通记录已保存';
      // 说明
      YP.note = '首通记录已保存：结局看完后点「开始循环」可继续刷残魂（之后会自动跳过剧情）';
      // 颜色
      YP.noteKind = 'good';
      // 浮动条
      ypUltraFloat();
      // 重画
      if (YP.open) ypRender();
      // 结束
      return;
    }
    // 非首通：结局剧情开着就自动跳过；关了自动跳过则停下等玩家看
    if (typeof storySession !== 'undefined' && storySession) {
      // 自动跳过
      if (U.skipStory) ypUltraSkipStory('局末结局');
      // 没开自动跳过：停，保留剧情
      else { ypUltraStop('局末剧情未跳过（自动跳过已关）'); return; }
    }
    // 关掉结算弹窗，准备下一局（剧情还在播时 GAME.running 为 false，上面已经处理）
    if (r && typeof closeModal === 'function' && typeof document !== 'undefined' && (typeof GAME === 'undefined' || !GAME || GAME.running !== false)) {
      // 弹窗节点
      const m = document.getElementById('modal');
      // 开着才关
      if (m && m.classList.contains('on')) closeModal();
      // 清官方结算态
      if (typeof ULTRA !== 'undefined' && ULTRA) ULTRA.result = null;
    }
    // 次数到了：停
    if (U.count && U.done >= U.count) return ypUltraStop(`已完成 ${U.done} 轮`);
    // 用户点了停止：当前局打完就停
    if (U.stopReq) return ypUltraStop('已按请求停止');
    // 失败不继续：停
    if (!U.contFail && !U.last.win) return ypUltraStop('本局失败，已按设置停止');
    // 连续 3 轮失败：停
    if (U.fail >= 3) return ypUltraStop('连续 3 轮失败，已停止');
    // 准备下一局
    U.state = `第 ${U.done + 1} 轮准备中`;
    // 清等待计时
    U.waitSince = 0; U.waitKind = '';
    // 给游戏一点时间收尾
    next(1200);
    // 结束这一拍
    return;
  }
  // 游戏暂停 / 剧情：剧情优先走官方 skip；没有剧情就按暂停 / 弹窗兜底
  if (typeof GAME !== 'undefined' && GAME && GAME.running === false) {
    // 首通结局保护（极端情况：上一拍没看到 ULTRA.on）
    if (typeof storySession !== 'undefined' && storySession && !U.cleared0 && typeof A !== 'undefined' && A && A.ultra && A.ultra.cleared) {
      ypUltraStop('首通结局已保存，先看完');
      return;
    }
    // 剧情会话
    if (typeof storySession !== 'undefined' && storySession) {
      // 自动跳过
      if (U.skipStory) { ypUltraSkipStory('运行中剧情'); U.waitSince = 0; U.waitKind = ''; next(400); return; }
      // 没开自动跳过：等玩家，超时停
      if (ypUltraWait('story', '等待剧情（自动跳过已关）', 30000)) return;
      next(800); return;
    }
    // 没有剧情：先处理首领结算弹窗（有些情况下游戏暂停会让官方自动继续的计时停下来）
    const modalOnPause = typeof document !== 'undefined' && document.getElementById('modal') && document.getElementById('modal').classList.contains('on');
    // 首领结算：直接走官方继续
    if (typeof ULTRA !== 'undefined' && ULTRA && ULTRA.loot && modalOnPause) {
      // 官方继续函数
      if (typeof ultraContinue === 'function') ultraContinue();
      // 状态
      U.state = '已自动继续首领结算';
      // 半秒后再看
      next(400);
      // 结束
      return;
    }
    // 没有剧情：可能是暂停菜单 / 未知弹窗，超时停
    if (ypUltraWait('pause', '等待剧情 / 暂停 / 弹窗', 30000)) return;
    next(800); return;
  }
  // 有进展：清等待计时
  U.waitSince = 0; U.waitKind = '';
  // 角色倒地：等复活，超时停
  if (typeof R !== 'undefined' && R && R.hero && R.hero.dead > 0) {
    if (ypUltraWait('dead', '等待角色复活', 30000)) return;
    next(600); return;
  }
  // 正在战斗：官方会在首领之间自动继续，这里只等
  if (typeof ULTRA !== 'undefined' && ULTRA && ULTRA.on) {
    // 标记这一局已经开始
    U.seenOn = true;
    // 首领结算弹窗：官方 contT 秒后自动继续，超过 15 秒说明卡住
    const modalOn = typeof document !== 'undefined' && document.getElementById('modal') && document.getElementById('modal').classList.contains('on');
    // 有结算弹窗
    if (ULTRA.loot && modalOn) {
      // 等待并兜底
      if (ypUltraWait('loot', '等待首领结算自动继续', 15000)) return;
    } else {
      // 没弹窗：清等待
      U.waitSince = 0; U.waitKind = '';
      // 状态
      U.state = `第 ${U.done + 1} 轮战斗中`;
    }
    // 一秒后再看
    next(1000);
    // 结束这一拍
    return;
  }
  // 没有在战斗：清掉上一局残留的结算弹窗（避免挡住开新局）
  if (typeof ULTRA !== 'undefined' && ULTRA && ULTRA.result) {
    // 弹窗节点
    const m = (typeof document !== 'undefined') ? document.getElementById('modal') : null;
    // 开着才关
    if (m && m.classList.contains('on') && typeof closeModal === 'function') closeModal();
    // 清官方结算态
    ULTRA.result = null;
  }
  // 检查条件后开一局
  const pick = ypUltraPick();
  // 队伍不够：停
  if (pick.party.length < 4) return ypUltraStop('可用友军不足 4 人');
  // 开打
  const ok = ultraStart(pick.party.map(c => c.slot), 0);
  // 开不起来：停（避免无限重试）
  if (!ok) return ypUltraStop('终焉本开不起来（可能仍在战斗 / 团本 / 秘境里）');
  // 状态
  U.state = `第 ${U.done + 1} 轮已开打`;
  // 清等待
  U.waitSince = 0; U.waitKind = '';
  // 一秒后再看
  next(1000);
}
// 停止终焉循环：普通点击只停后续轮次；force=true 用于卡死兜底，立即停调度
function ypUltraStop(reason, force) {
  // 状态
  const U = YP.ultra;
  // 没在跑
  if (!U.on) { ypUltraFloat(); return; }
  // 战斗中默认不打断：标记当前局打完停；force 则立即停调度
  if (!force && typeof ULTRA !== 'undefined' && ULTRA && ULTRA.on) {
    // 记停止请求
    U.stopReq = true;
    // 状态
    U.state = '当前局打完后停止';
    // 说明
    YP.note = '已停止终焉循环：当前这一局打完就不再开下一局（想立刻退出用浮动条「立刻退出本局」）';
    // 颜色
    YP.noteKind = 'warn';
    // 浮动条立即反馈
    ypUltraFloat();
    // 重画
    if (YP.open) ypRender();
    // 结束
    return;
  }
  // 清定时器
  if (U.timer) { clearTimeout(U.timer); U.timer = 0; }
  // 清运行态
  U.on = false; U.seenOn = false; U.stopReq = false; U.waitSince = 0; U.waitKind = '';
  // 停止原因
  U.stop = reason || '';
  // 状态
  U.state = reason ? ('已停止：' + reason) : '已停止';
  // 关掉残留结算弹窗（剧情暂停时不关，避免打断结局）
  if (typeof ULTRA !== 'undefined' && ULTRA && ULTRA.result && typeof closeModal === 'function' && typeof document !== 'undefined' && (typeof GAME === 'undefined' || !GAME || GAME.running !== false)) {
    // 弹窗节点
    const m = document.getElementById('modal');
    // 开着才关
    if (m && m.classList.contains('on')) closeModal();
    // 清官方结算态
    ULTRA.result = null;
  }
  // 说明
  YP.note = '终焉循环已停止' + (reason ? `：${reason}` : '');
  // 颜色
  YP.noteKind = 'warn';
  // 浮动条
  ypUltraFloat();
  // 重画
  if (YP.open) ypRender();
}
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
  // 状态行
  const st = U.on ? U.state : (U.stop ? `上次：${U.stop}` : '未开始');
  // 返回
  return `<div class="box" id="yp-ultra">
    <div class="t">终焉本自动循环</div>
    <div class="d">自动选最高战力友军：${team}</div>
    <div class="row"><span class="nm">轮数</span><input data-yp="ultracount" type="number" min="0" max="999" style="width:5em" value="${U.count}"><span class="hint">0 = 持续到手动停</span></div>
    <div class="row"><label class="sw"><input type="checkbox" data-yp="ultracontfail"${U.contFail ? ' checked' : ''}>失败也继续（连续 3 轮失败自动停）</label></div>
    <div class="row"><label class="sw"><input type="checkbox" data-yp="ultraskip"${U.skipStory ? ' checked' : ''}>自动跳过剧情（首通结局保留）</label><span class="hint">关掉后循环遇剧情会等，30 秒不动自动停</span></div>
    <div class="row">
      ${U.on ? `<button class="btn danger" data-yp="ultrastop">停止循环</button>` : `<button class="btn pri" data-yp="ultrastart"${pick.party.length < 4 ? ' disabled title="自己 + 3 位可用友军才能开"' : ''}>开始循环</button>`}
      <button class="btn" data-yp="ultrapen" title="不想自动选人时打开官方墓墙">手动选人</button>
      <span class="hint">${ypEsc(st)}${U.on ? ` · 已完成 ${U.done} 轮${U.last ? ` · 最近一局${U.last.win ? '胜' : '负'} ${U.last.kills} 首领` : ''}` : ''}</span>
    </div>
    ${U.skipped ? `<div class="hint">已自动跳过 ${U.skipped} 次剧情：${U.skipLog.map(ypEsc).join('、')}</div>` : ''}
    <div class="hint">运行中右下角有浮动停止条（面板关掉 / 战斗 / 剧情里都能点）。复用官方终焉引擎：首领之间官方自动继续；本模组补「一局打完后自动再开一局」并自动跳过剧情；首通结局会停一局保留。</div>
  </div>`;
}
// 当前角色最高秘境层 / 可挑战上限（官方 riftBest / riftPickMax，角色级）
function ypRiftBestNow() {
  // 有官方函数就用官方口径
  if (typeof riftBest === 'function') return Math.max(0, Math.floor(riftBest() || 0));
  // 退回存档字段：新规则 best2，旧规则 best
  const r = (typeof S !== 'undefined' && S && S.rift) ? S.rift : {};
  // 新规则标记
  const nr = (typeof isNewRules === 'function') ? isNewRules() : true;
  // 记录值
  return Math.max(0, Math.floor((nr ? r.best2 : r.best) || 0));
}
// 可挑战上限：官方允许比最高纪录高 1 层
function ypRiftMaxNow() {
  // 官方函数优先
  if (typeof riftPickMax === 'function') return Math.max(1, Math.floor(riftPickMax() || 1));
  // 退回最高 +1
  return Math.max(1, ypRiftBestNow() + 1);
}
// 心愿是否已满：满 10 格且击败过这只神兽，下一只够格守护者必是它
function ypMythReadyFor(k) {
  // 数据不全
  if (!k || typeof MYTH === 'undefined' || !MYTH[k] || typeof mythWish !== 'function' || typeof mythAcc !== 'function') return false;
  // 心愿
  const w = mythWish();
  // 需要格数
  const need = (typeof MYTH_BAL === 'object' && MYTH_BAL && MYTH_BAL.wish) ? MYTH_BAL.wish.need : 10;
  // 击败记录
  const kills = mythAcc().kills || {};
  // 满格且击败过才算就绪
  return !!(w && w.k === k && w.n >= need && kills[k] > 0);
}
// 普通掉落封顶层：官方 RULES2.rift.capFloor（默认 46，等效第 100 阶段）
function ypRiftCapFloor() {
  // 官方配置
  const c = (typeof RULES2 === 'object' && RULES2 && RULES2.rift && RULES2.rift.capFloor) || 46;
  // 至少 1 层
  return Math.max(1, Math.floor(c));
}
// 单只神兽的最优层：心愿就绪取最高稳定层；四象 150+ 取最高；其他界取起始层
function ypOptimalRiftFloor(k) {
  // 当前最高 / 可挑战
  const best = ypRiftBestNow(), max = ypRiftMaxNow();
  // 不是神兽：取普通掉落封顶层，封顶后只多结晶 / 巅峰经验
  const gate = (typeof MYTH !== 'undefined' && MYTH && MYTH[k]) ? ypMythFloorOf(k) : 0;
  // 没目标
  if (!gate) return Math.max(1, Math.min(best || 1, ypRiftCapFloor()));
  // 心愿已就绪：目标必出，越高越赚（真身、结晶、巅峰经验）
  if (ypMythReadyFor(k)) return Math.max(gate, Math.min(best || gate, max));
  // 四象：140 起权重固定，150 起 30% 真身（收魂 16%、双倍神话掉落），取最高稳定层
  if (MYTH[k].realm >= 4 && best >= 150) return Math.min(best, max);
  // 其他界：起始层权重最高
  return gate;
}
// 某只神兽在指定层的「每只守护者出现率」百分比（含 25% / 8% 换算）
function ypMythSharePct(k, lv) {
  // 神兽表
  const M = (typeof MYTH !== 'undefined' && MYTH) ? MYTH[k] : null;
  // 不是神兽
  if (!M) return 0;
  // 目标界
  const realm = M.realm;
  // 当前层所在界
  const cur = Math.max(0, Math.min(4, Math.floor((lv - 100) / 10)));
  // 深层从 140 开始
  const deep = lv >= 140;
  // 每界只数
  const per = { 0: 0, 1: 0, 2: 0, 3: 0, 4: 0 };
  // 逐只累加
  for (const x in MYTH) if (MYTH[x] && MYTH[x].realm >= 0) per[MYTH[x].realm]++;
  // 深层权重
  const W = [1, 1, 1.5, 2, 4.5];
  // 该只占每次神兽刷新的比例
  let share = 0;
  // 深层：按界权重 / 界内只数
  if (deep) share = (W[realm] / 10) / per[realm];
  // 同界：当前界总权重 60%（山野 100%）
  else if (realm === cur) share = (realm === 0 ? 1 : .6) / per[realm];
  // 低界：剩余 40% 由低界均分
  else if (realm < cur) share = (.4 / cur) / per[realm];
  // 高于当前界：不会出现
  else return 0;
  // 逢十 25%，普通 8%
  const p = (lv % 10 === 0) ? .25 : .08;
  // 返回百分比
  return share * p * 100;
}
// 方案页展示用：当前最高 + 推荐层 + 依据（多目标取最高起始层）
function ypRiftInfo() {
  // 最高 / 可挑战
  const best = ypRiftBestNow(), max = ypRiftMaxNow();
  // 普通掉落封顶层
  const cap = ypRiftCapFloor();
  // 目标列表（去重）
  const targets = [];
  // 当前心愿目标
  const w = (typeof mythWish === 'function') ? mythWish() : null;
  // 有心愿先放进去
  if (w && w.k && typeof MYTH !== 'undefined' && MYTH[w.k]) targets.push({ k: w.k, floor: ypMythFloorOf(w.k), name: MYTH[w.k].n });
  // 当前底子
  const base = (typeof G !== 'undefined' && G && G.baseId) ? ypSoulById(G.baseId) : null;
  // 从方案里缺魂的鸣反推神兽来源
  if (base) {
    // 方案
    const plan = ypGradPlan(base);
    // 逐条缺魂的鸣
    for (const k of plan.mings) {
      // 底子已有就不缺
      if (base.sk.some(x => x.k === k)) continue;
      // 来源
      const s = ypMingSrc(k);
      // 只收秘境神兽
      if (!s || s.src !== 'myth' || typeof MYTH === 'undefined' || !MYTH[s.id]) continue;
      // 去重
      if (targets.some(x => x.k === s.id)) continue;
      // 加入
      targets.push({ k: s.id, floor: ypMythFloorOf(s.id), name: MYTH[s.id].n });
    }
  }
  // 没有目标：普通掉落封顶层
  if (!targets.length) {
    return { best, max, cap, rec: Math.max(1, Math.min(best || 1, cap)), why: `普通掉落 ${cap} 层封顶：再高只多深渊结晶 / 巅峰经验，词条和残页不涨`, gate: 0, targets };
  }
  // 单目标：按目标界 + 心愿状态算
  if (targets.length === 1) {
    // 单目标
    const t = targets[0];
    // 推荐
    const rec = ypOptimalRiftFloor(t.k);
    // 起始层出现率
    const pg = +ypMythSharePct(t.k, t.floor).toFixed(2);
    // 最高层出现率
    const pb = best > t.floor ? +ypMythSharePct(t.k, best).toFixed(2) : 0;
    // 目标界未解锁
    if (max < t.floor) return { best, max, cap, rec: t.floor, why: `目标界要 ${t.floor} 层，当前最高只能进 ${max} 层；先冲层`, gate: t.floor, targets };
    // 心愿就绪
    if (ypMythReadyFor(t.k)) return { best, max, cap, rec, why: `心愿「${t.name}」已就绪：目标必出，取最高稳定层，真身 / 结晶 / 巅峰经验更多`, gate: t.floor, targets };
    // 四象深层
    if (MYTH[t.k].realm >= 4 && best >= 150) return { best, max, cap, rec, why: `四象 140 起权重固定（140 层约 ${pg}%/守护者，${best} 层约 ${pb}%）；150 起 30% 真身（收魂 16%、双倍神话掉落），取最高稳定层`, gate: t.floor, targets };
    // 其他界
    return { best, max, cap, rec, why: `${t.floor} 层约 ${pg}% / 守护者；${best > t.floor ? `${best} 层约 ${pb}%（${(pg / (pb || 1)).toFixed(1)} 倍差距）；` : ''}起始层权重最高${best > t.floor ? '，再往上只会稀释目标权重' : ''}`, gate: t.floor, targets };
  }
  // 多目标：取最高起始层，保证每只都能出现
  const gate = Math.max(...targets.map(x => x.floor));
  // 目标界未解锁
  if (max < gate) return { best, max, cap, rec: gate, why: `目标界要 ${gate} 层，当前最高只能进 ${max} 层；先冲层`, gate, targets };
  // 多目标建议分开刷
  return { best, max, cap, rec: gate, why: `${gate} 层能同时容下这些神兽；目标多时建议按每只的起始层分别跑，权重更高`, gate, targets };
}
// 秘境层数设置 + 每个神兽起始层（许愿生效层）固定表
function ypRiftBox() {
  // 分组
  const groups = ypMythFloorGroups();
  // 表行
  const rows = groups.map(g => `<div class="kv"><span>${ypEsc(g.name)} · ${g.floor}+ 层</span><b>${g.names.map(ypEsc).join('、')}</b></div>`).join('');
  // 当前设置
  const cur = YP.riftFloor || 0;
  // 进度与推荐
  const info = ypRiftInfo();
  // 当前层说明
  const curTx = cur
    ? (cur % 10 === 0 ? `${cur} 层是逢十层：神兽刷新率 25%（普通层 8%）` : `${cur} 层是普通层：神兽刷新率 8%；逢十层才是 25%`) + (cur >= 150 ? '；150 层起 30% 真身（收魂 16%、双倍神话掉落）' : '；150 层起才有 30% 真身')
    : `自动推荐 ${info.rec} 层：${info.why}`;
  // 进度不足
  const low = info.gate && info.max < info.gate;
  // 返回
  return `<div class="box" id="yp-rift">
    <div class="t">秘境层数</div>
    <div class="hint">当前角色最高通过 <b>${info.best}</b> 层（可挑战 <b>${info.max}</b> 层）</div>
    <div class="hint">推荐层 <b>${info.rec}</b>：${info.why}</div>
    <div class="hint">普通掉落（装备 ilvl / 宝石 / 魂玉 / 稀有率）在 <b>${info.cap}</b> 层封顶；再高只增加深渊结晶 / 巅峰经验（王庭碎片到 85 层封顶）。想刷这些再手填更高层（当前可填 ${info.max}）。</div>
    ${low ? `<div class="hint" style="color:#ff8a8a">目标界要 ${info.gate} 层，当前最高只能进 ${info.max} 层；先把秘境纪录推上去</div>` : ''}
    <div class="row"><span class="nm">默认层数</span><input data-yp="riftfloor" type="number" min="0" max="999" style="width:5em" value="${YP.riftFloor}"><span class="hint">0 = 自动推荐</span></div>
    <div class="hint">${curTx}</div>
    <div class="hint">手填 = 手动覆盖：高于推荐层就按手填；低于目标界起始层会被抬到起始层，避免神兽根本不出现；超过可挑战上限按上限算。</div>
    ${rows ? `<details><summary class="hint">每个神兽的起始层 / 许愿生效层（固定数据）</summary>${rows}
      <div class="hint">这些层都是该界最低的逢十层：神兽刷新率 25%（普通层 8%）；许愿也只在 ≥ 该层生效。起点之后每 10 层同样是 25%，但目标界权重不会更高，且怪物更强。</div>
    </details>` : ''}
  </div>`;
}
// 词条产出条件说明：难度 / 层数不决定词条
function ypDropInfoBox() {
  // 返回
  return `<div class="box" id="yp-dropinfo">
    <div class="t">词条从哪来（难度 / 层数不决定词条）</div>
    <div class="hint">· 妖灵自带词条：由种族池 + 品质决定（野生 1-3 条 / 幼灵 2-4 条 / 异色 3-5 条；天生秘技率 10% / 50% / 100%，带秘技的种族首领必带 1 条）；与主线 / 秘境 / 幽冥的难度、层数无关。</div>
    <div class="hint">· 残页：秘境 / 幽冥的守护者 / 鬼将必掉 2 张普通残页（每张 15% 是朱批），另有 25% 化页 / 5% 契页 / 15% 诀页 / 5% 变页；幽冥每通过一层 30% 普通残页，每 10 层的首领层 100% 掉本区秘技页；主线 / 远征 / 王庭首领只有 10% 化页。深渊誓约的产出绑角色，不掉账号壶里的词条。</div>
    <div class="hint">· 想稳定拿词条：打秘境 / 幽冥的守护者与首领层（每 10 层），不是在低层主线刷小怪。秘境普通掉落（装备 ilvl / 宝石 / 魂玉 / 稀有率）在 46 层封顶，46 层以上只线性增加深渊结晶与巅峰经验；词条和残页概率不随层数上涨。</div>
  </div>`;
}
// 资源快照：只做汇总，用于「从多少到多少」的报告
function ypCollectSnap() {
  // 残页表
  const P = ypPages();
  // 普通页合计
  let n = 0;
  // 高级页合计
  let h = 0;
  // 逐条累加
  for (const k in P) { n += (P[k] && P[k][0]) || 0; h += (P[k] && P[k][1]) || 0; }
  // 返回
  return { jade: (A.yao.jade || 0), gold: (S.gold || 0), cinnabar: (A.yao.cinnabar || 0), pageN: n, pageH: h, pot: A.yao.pot.length };
}
// 当前还缺什么：按一键毕业预算（普通 / 高级残页 + 入器魂玉），缺鸣单独列出
function ypCollectNeed() {
  // 底子
  const base = ypBase();
  // 没底子
  if (!base) return { ok: false, why: '还没选底子', defs: [], mings: [] };
  // 方案
  const plan = ypGradPlan(base);
  // 预算
  const bud = ypGradBudget(base, plan);
  // 还缺普通页
  const needNormal = Math.max(0, bud.needNormal - bud.haveNormal);
  // 还缺高级页
  const needHigh = Math.max(0, bud.needHigh - bud.haveHigh);
  // 还缺入器魂玉
  const needJade = Math.max(0, bud.jadeNeed - (A.yao.jade || 0));
  // 还缺的鸣
  const mings = plan.mings.filter(k => !base.sk.some(x => x.k === k));
  // 缺口标签
  const parts = [];
  // 普通页
  if (needNormal) parts.push(`普通残页缺 ${needNormal}`);
  // 高级页
  if (needHigh) parts.push(`高级残页缺 ${needHigh}`);
  // 魂玉
  if (needJade) parts.push(`魂玉缺 ${needJade}`);
  // 刷取动作：幽冥刷当前已通过的最高稳定层（不硬冲下一层）
  const best = (S.yin && S.yin.best) || 0;
  // 动作
  const act = `yin:${Math.max(1, best)}`;
  // 可自动刷的缺口
  const defs = parts.length ? [{ label: parts.join(' / '), act }] : [];
  // 返回
  return { ok: !defs.length, defs, mings, base, plan, bud, why: parts.join('；') };
}
// 时长格式
function ypCollectDur(ms) {
  // 秒
  const s = Math.max(0, Math.floor(ms / 1000));
  // 分
  const m = Math.floor(s / 60);
  // 返回
  return m ? `${m} 分 ${s % 60} 秒` : `${s} 秒`;
}
// 排下一拍：全流程只有这一个定时器
function ypCollectSchedule(ms) {
  // 状态
  const C = YP.collect;
  // 没在跑就不排
  if (!C.on) return;
  // 先清旧定时器，避免叠加
  if (C.timer) { clearTimeout(C.timer); C.timer = 0; }
  // 排新的一拍
  C.timer = setTimeout(ypCollectTick, Math.max(500, ms || 1000));
}
// 停止自动凑齐：清定时器 + 生成报告
function ypCollectStop(reason, met, quiet) {
  // 状态
  const C = YP.collect;
  // 重复停止
  if (!C.on && !C.report) return;
  // 清定时器（唯一清理点之一）
  if (C.timer) { clearTimeout(C.timer); C.timer = 0; }
  // 结束快照
  const after = ypCollectSnap();
  // 开始快照
  const before = C.before || after;
  // 时长
  const ms = C.startAt ? (Date.now() - C.startAt) : 0;
  // 写报告
  C.report = { reason: reason || '', met: !!met, ms, before, after };
  // 关运行态
  C.on = false; C.busyClose = false;
  // 状态
  C.status = reason || (met ? '资源已达标' : '已停止');
  // 提示
  YP.note = `自动凑齐结束：${C.status}；共 ${ypCollectDur(ms)}，魂玉 ${before.jade}→${after.jade}，普通页 ${before.pageN}→${after.pageN}，高级页 ${before.pageH}→${after.pageH}`;
  // 颜色
  YP.noteKind = met ? 'good' : 'warn';
  // 面板开着才重画（关面板触发的停止不要递归重画）
  if (!quiet && YP.open) ypRender();
}
// 自动凑齐一拍：战斗中探活，空闲时复查资源并继续刷，达标即停
function ypCollectTick() {
  // 状态
  const C = YP.collect;
  // 没在跑
  if (!C.on) return;
  // 清掉自己这一拍的定时器
  if (C.timer) { clearTimeout(C.timer); C.timer = 0; }
  // 一键毕业会消耗资源，等它结束再补
  if (YP.grad.on) { C.status = '一键毕业正在消耗资源，等它结束再补'; ypCollectSchedule(30000); return; }
  // 终焉循环占用战斗，等它结束
  if (YP.ultra.on) { C.status = '终焉循环正在跑，等它结束再补'; ypCollectSchedule(30000); return; }
  // 当前是否在战斗
  const busy = ypFarmBusy();
  // 战斗中：只探活，不重复开刷
  if (busy) { C.status = `等待当前战斗结束（${busy}）`; C.wasBusy = true; ypCollectSchedule(10000); return; }
  // 战斗刚结束：立刻复查一次
  if (C.wasBusy) C.wasBusy = false;
  // 距离上次复查不足设定间隔：先等
  else if (C.lastCheck && Date.now() - C.lastCheck < Math.max(1, YP.collectMin) * 60000) {
    // 还要等多久
    const left = Math.max(1, YP.collectMin) * 60000 - (Date.now() - C.lastCheck);
    // 最多 30 秒看一次，避免长时间没反馈
    ypCollectSchedule(Math.min(left, 30000));
    // 结束
    return;
  }
  // 复查资源
  const need = ypCollectNeed();
  // 记复查时间
  C.lastCheck = Date.now();
  // 不能自动刷（没底子 / 没目标）
  if (!need.defs.length) {
    // 还有缺鸣：停，说明要手动刷
    if (need.mings.length) {
      ypCollectStop(`残页 / 魂玉已够；还缺鸣：${need.mings.map(ypKn).join('、')}（需手动 / 一键开刷）`, false);
      return;
    }
    // 全部达标
    ypCollectStop(need.why || '资源已达标', true);
    return;
  }
  // 首个缺口
  const d = need.defs[0];
  // 状态
  C.lastAction = d.label;
  C.status = `正在刷 ${d.label}`;
  // 内部关面板不要停
  C.busyClose = true;
  // 复用现有开刷：幽冥最高稳定层
  ypFarm(d.act);
  // 复位
  C.busyClose = false;
  // 没进战斗：记失败，避免无限重试
  if (!ypFarmBusy()) {
    C.fails++;
    // 连续失败 3 次：停
    if (C.fails >= 3) { ypCollectStop('开刷失败：' + (YP.note || '未知原因')); return; }
    // 等复查间隔再试
    C.status = `开刷没成功（第 ${C.fails} 次）：${YP.note || ''}`;
    ypCollectSchedule(Math.max(60000, Math.max(1, YP.collectMin) * 60000));
    return;
  }
  // 成功进战斗
  C.fails = 0;
  C.status = `已开刷 ${d.label}；战斗结束后自动复查`;
  // 10 秒后探活
  ypCollectSchedule(10000);
}
// 开始自动凑齐：清旧定时器后只保留一条链
function ypCollectStart() {
  // 状态
  const C = YP.collect;
  // 已在跑：不重复注册
  if (C.on) { C.status = '已在自动凑齐中'; if (YP.open) ypRender(); return; }
  // 清旧定时器（重复开始也不会叠加）
  if (C.timer) { clearTimeout(C.timer); C.timer = 0; }
  // 初始化
  C.on = true; C.startAt = Date.now(); C.lastCheck = 0; C.lastAction = ''; C.fails = 0; C.wasBusy = false; C.busyClose = false;
  // 开始快照
  C.before = ypCollectSnap();
  // 清旧报告
  C.report = null;
  // 状态
  C.status = '准备检查资源';
  // 提示
  YP.note = `开始自动凑齐资源：每 ${Math.max(1, YP.collectMin)} 分钟复查一次，够量即停`;
  // 颜色
  YP.noteKind = 'good';
  // 重画
  if (YP.open) ypRender();
  // 立即拍第一拍
  ypCollectSchedule(1000);
}
// 自动凑齐资源卡：启动 / 停止 / 状态 / 上次复查 / 结果
function ypCollectBox() {
  // 状态
  const C = YP.collect;
  // 上次复查时间
  const last = C.lastCheck ? new Date(C.lastCheck).toLocaleTimeString('zh-CN', { hour12: false }) : '—';
  // 报告
  const r = C.report;
  // 报告文案
  const report = r ? `<div class="hint">上次结果：${ypEsc(r.reason)} · ${ypCollectDur(r.ms)} · 魂玉 ${r.before.jade}→${r.after.jade} · 普通页 ${r.before.pageN}→${r.after.pageN} · 高级页 ${r.before.pageH}→${r.after.pageH} · ${r.met ? '已达标' : '未完全达标'}</div>` : '';
  // 返回
  return `<div class="box" id="yp-collect">
    <div class="t">自动凑齐资源${C.on ? ' · 运行中' : ''}</div>
    <div class="hint">按当前一键毕业方案缺的普通 / 高级残页与入器魂玉，循环刷幽冥最高稳定层；够量自动停。缺鸣不自动刷。</div>
    <div class="row"><span class="nm">复查间隔</span><input data-yp="collectmin" type="number" min="1" max="60" style="width:4em" value="${Math.max(1, YP.collectMin)}"><span class="hint">分钟</span>
      <button class="btn pri" data-yp="collectstart"${C.on ? ' disabled' : ''}>${C.on ? '自动凑齐中' : '一键自动凑齐'}</button>
      <button class="btn danger" data-yp="collectstop"${C.on ? '' : ' disabled'}>停止</button></div>
    <div class="hint">${C.on ? `自动刷：${ypEsc(C.status || '运行中')} · 上次复查 ${last}` : `上次复查 ${last}`}</div>
    ${report}
  </div>`;
}
// 阶段中文名
const YP_GRAD_PHASE = { ling: '写灵技', qi: '写契', up: '升高级', soul: '夺魂补鸣', imbue: '入器', done: '完成' };
// 毕业流程当前状态一句话
function ypGradStateTx() {
  // 状态
  const G = YP.grad;
  // 暂停：带上原因，离开过程页 / 关闭面板可区分
  if (G.paused) return '已暂停' + (G.pauseWhy ? `（${G.pauseWhy}）` : '');
  // 运行中
  if (G.on) return '毕业中 · ' + (YP_GRAD_PHASE[G.phase] || '准备');
  // 已结束
  return '已结束';
}
// 汇总快照：入器后底子已消耗，用入器前保存的词条兜底
function ypGradSnapshot() {
  // 状态
  const G = YP.grad;
  // 实时底子
  const base = G.baseId ? ypSoulById(G.baseId) : null;
  // 词条：优先实时，其次入器前快照
  const sk = base ? base.sk : (G.finalSk || []);
  // 灵技
  const ling = sk.filter(x => !ypIsMi(x.k));
  // 秘技
  const mi = sk.filter(x => ypIsMi(x.k));
  // 鸣
  const mings = mi.filter(x => ypIsMing(x.k));
  // 返回
  return {
    name: G.name,
    total: sk.length,
    lingN: ling.length,
    lingHi: ling.filter(x => x.hi).length,
    qiN: mi.filter(x => ypIsQiKey(x.k)).length,
    mingN: mings.length,
    mings: mings.map(x => ypKn(x.k)),
    mingFail: G.mingFail.slice(),
    soulTry: G.soulTry,
    soulOk: G.soulOk,
    soulFail: G.soulFail,
    soulUsed: G.used.soul,
    pages: G.used.pages,
    pagesHi: G.used.hi,
    jade: G.used.jade,
    gold: G.used.gold,
    imbued: G.imbued || '',
    // 入器失败但保留了最终词条快照
    finalOnly: !G.imbued && !!(G.finalSk && G.finalSk.length),
    // 产物是否还在壶里（入器成功 / 被别处消耗时为 false）
    baseAlive: !!base,
    // 产物 id（结果页收藏按钮用）
    baseId: base ? base.id : '',
    // 产物名字（产物不在时也能显示）
    baseName: base ? yaoName(base) : '',
    // 是否已收藏（收藏后批量超度 / 自动超度 / 批量炼妖都不会动它）
    kept: !!(base && base.keep),
    stop: G.stop || '',
  };
}
// 结束毕业：落汇总、清定时器、切结果页
function ypGradFinish(reason) {
  // 状态
  const G = YP.grad;
  // 已经结束过就不再重复
  if (G.phase === 'done' && !G.on) return;
  // 停循环
  G.on = false; G.paused = false;
  // 清定时器
  if (G.timer) { clearTimeout(G.timer); G.timer = 0; }
  // 阶段
  G.phase = 'done';
  // 停止原因
  G.stop = reason || '';
  // 失败 / 中止时产物仍在壶里：按「停止时自动收藏」设置直接收藏，避免被批量超度清掉
  const keepBase = G.baseId ? ypSoulById(G.baseId) : null;
  // 还在壶里、还没收藏、且用户允许自动收藏
  if (keepBase && !keepBase.keep && YP.autoKeep) ypKeep(keepBase);
  // 汇总快照
  G.result = ypGradSnapshot();
  // 说明
  YP.note = reason ? ('一键毕业停止：' + reason) : '一键毕业完成，见下方汇总';
  // 颜色
  YP.noteKind = reason ? 'bad' : 'good';
  // 正常完成给个音效
  if (!reason && typeof sfx === 'function') sfx('legend');
  // 进结果页
  YP.step = 4;
  // 记到过的最远步骤
  YP.reached = 4;
  // 壶内容变了
  ypPotDirty();
  // 重画
  ypRender();
}
// 重置毕业状态：读档 / 重新开始时清掉所有会话态
function ypGradReset() {
  // 状态
  const G = YP.grad;
  // 令牌 +1：已排队的一步直接作废
  G.tok++;
  // 清定时器
  if (G.timer) { clearTimeout(G.timer); G.timer = 0; }
  // 运行态
  G.on = false; G.paused = false; G.phase = '';
  // 底子与计划
  G.baseId = ''; G.name = ''; G.ling = []; G.qi = ''; G.mings = [];
  // 进度
  G.mingDone = []; G.mingFail = []; G.steps = 0; G.fps = {}; G.fpLast = ''; G.fpRun = 0;
  // 暂停原因
  G.pauseWhy = '';
  // 预算确认态
  G.gradAsk = false; G.gradAskKey = '';
  // 资源计数
  G.used = { pages: 0, hi: 0, soul: 0, jade: 0, gold: 0 };
  // 夺魂计数
  G.soulTry = 0; G.soulOk = 0; G.soulFail = 0;
  // 结束态
  G.stop = ''; G.imbued = ''; G.result = null; G.finalSk = null; G.upShort = 0; G.paint = 0;
}
// 夺魂前资源安全阀：返回 true 表示已停
function ypGradGuard() {
  // 安全阀关
  if (!YP.guard.on) return false;
  // 单次费用
  const cost = ypFuseCostSafe();
  // 魂玉低于下限
  if (A.yao.jade - cost.jade < YP.guard.jade) { ypGradFinish(`安全阀：夺魂后魂玉将低于 ${YP.guard.jade}`); return true; }
  // 金币低于下限
  if (cost.gold > 0 && S.gold - cost.gold < YP.guard.gold) { ypGradFinish(`安全阀：夺魂后金币将低于 ${ypNum(YP.guard.gold)}`); return true; }
  // 通过
  return false;
}
// 阶段：写满 12 条基础灵技
function ypGradLing(G, base) {
  // 还没有上身的目标灵技（普通即可）
  const miss = G.ling.filter(k => !base.sk.some(x => x.k === k));
  // 齐了 → 写契
  if (!miss.length) { G.phase = 'qi'; return true; }
  // 残页表
  const P = ypPages();
  // 有普通残页的缺口
  const ok = miss.filter(k => P[k] && (P[k][0] || 0) > 0);
  // 一条都没页
  if (!ok.length) { ypGradFinish(`灵技还缺「${miss.map(ypKn).join('、')}」，且没有对应普通残页`); return false; }
  // 全部词条都画押：批命没有任何可顶掉的条目，继续写只会白耗残页
  if (base.sk.length && !ypUnlockedN(base)) { ypGradFinish('所有词条都画押了，批命无法改写'); return false; }
  // 按残页数量降序，先写存量多的
  ok.sort((a, b) => (P[b][0] || 0) - (P[a][0] || 0));
  // 写一条普通
  const r = yaoBook(base.id, ok[0], 0);
  // 游戏拒绝
  if (r && r.err) { ypGradFinish('批命写入被拒：' + r.err); return false; }
  // 计数
  G.used.pages++;
  // 壶内容变了
  ypPotDirty();
  // 继续
  return true;
}
// 阶段：写 1 条契
function ypGradQi(G, base) {
  // 没配置契就跳过
  if (!G.qi) { G.phase = 'up'; return true; }
  // 已经带上
  if (base.sk.some(x => x.k === G.qi)) { G.phase = 'up'; return true; }
  // 灵技先补齐（写契可能顶掉一条灵技）
  if (G.ling.some(k => !base.sk.some(x => x.k === k))) { G.phase = 'ling'; return true; }
  // 全部词条都画押：换不了
  if (base.sk.length && !ypUnlockedN(base)) { ypGradFinish('所有词条都画押了，写不进契'); return false; }
  // 残页表
  const P = ypPages();
  // 没有普通残页
  if (!P[G.qi] || !(P[G.qi][0] > 0)) { ypGradFinish(`契「${ypKn(G.qi)}」没有普通残页`); return false; }
  // 写契
  const r = yaoBook(base.id, G.qi, 0);
  // 游戏拒绝
  if (r && r.err) { ypGradFinish('写契被拒：' + r.err); return false; }
  // 计数
  G.used.pages++;
  // 壶内容变了
  ypPotDirty();
  // 写契可能顶掉灵技：回灵技阶段补
  G.phase = 'ling';
  // 继续
  return true;
}
// 阶段：把 12 条灵技升成高级（100% 成功、不顶词条）
function ypGradUp(G, base) {
  // 仍是普通的灵技
  const lo = base.sk.filter(x => !ypIsMi(x.k) && !x.hi && G.ling.includes(x.k));
  // 都升完了 → 夺魂
  if (!lo.length) { G.phase = 'soul'; return true; }
  // 残页表
  const P = ypPages();
  // 有高级残页的那条
  const able = lo.find(x => P[x.k] && (P[x.k][1] || 0) > 0);
  // 高级残页用完：不能带着普通灵技入器，直接收尾并保留底子
  if (!able) { G.upShort = lo.length; ypGradFinish(`有 ${lo.length} 条灵技缺高级残页，已停止（底子未入器）`); return false; }
  // 升一条
  const r = yaoBook(base.id, able.k, 1);
  // 游戏拒绝：同样不能假装升满，直接收尾
  if (r && r.err) { G.upShort = lo.length; ypGradFinish('升高级被拒：' + r.err + '；已停止（底子未入器）'); return false; }
  // 计数：高级残页
  G.used.pages++; G.used.hi++;
  // 壶内容变了
  ypPotDirty();
  // 继续
  return true;
}
// 阶段：夺魂补鸣（每次 25%，失败只损失魂）
function ypGradSoul(G, base) {
  // 底子已有的鸣算完成
  for (const k of G.mings) if (!G.mingDone.includes(k) && base.sk.some(x => x.k === k)) G.mingDone.push(k);
  // 还没处理的鸣
  const todo = G.mings.filter(k => !G.mingDone.includes(k));
  // 都处理完了：有失败鸣就不入器
  if (!todo.length) {
    // 缺鸣：保留底子，说明未入器
    if (G.mingFail.length) { ypGradFinish(`有 ${G.mingFail.length} 条鸣未拿到，已停止（底子未入器）；已保留底子，补魂后可重跑`); return false; }
    // 全部拿到才进下一步
    G.phase = 'imbue';
    // 继续
    return true;
  }
  // 秘技满 4 条：再补也补不进，直接收尾
  if (ypMiN(base) >= 4) {
    // 逐条记原因
    for (const k of todo) G.mingFail.push({ k, why: '秘技已满 4 条' });
    // 不入器
    ypGradFinish(`秘技已满 4 条，仍有 ${todo.length} 条鸣未拿到；已停止（底子未入器）；已保留底子，补魂后可重跑`);
    // 结束
    return false;
  }
  // 总条数满
  const cap = ypCapN(base);
  // 到上限：加不进新鸣，直接收尾
  if (base.sk.length >= cap) {
    // 逐条记原因
    for (const k of todo) G.mingFail.push({ k, why: `总条数已到 ${cap} 条上限` });
    // 不入器
    ypGradFinish(`总条数已到 ${cap} 条上限，仍有 ${todo.length} 条鸣未拿到；已停止（底子未入器）；已保留底子，补魂后可重跑`);
    // 结束
    return false;
  }
  // 当前要抢的鸣
  const ming = todo[0];
  // 壶里带这条鸣的魂
  const souls = ypMingSouls(ming, base);
  // 没魂可抢：换下一条鸣
  if (!souls.length) { G.mingFail.push({ k: ming, why: '壶里没有带这条鸣的魂' }); G.mingDone.push(ming); return true; }
  // 安全阀
  if (ypGradGuard()) return false;
  // 次数上限
  if (G.soulTry >= 60) { ypGradFinish('夺魂超过 60 次仍未补满；已停止（底子未入器）；已保留底子，补魂后可重跑'); return false; }
  // 夺魂前资源
  const j0 = A.yao.jade, g0 = S.gold;
  // 真炼：魂当副灵，结果永远是主灵副本
  const r = yaoFuse(base.id, souls[0].id);
  // 次数与消耗
  G.soulTry++; G.used.soul++;
  // 实际扣的魂玉
  G.used.jade += Math.max(0, j0 - A.yao.jade);
  // 实际扣的金币
  G.used.gold += Math.max(0, g0 - S.gold);
  // 出错
  if (!r || r.err) { ypGradFinish('夺魂失败：' + ((r && r.err) || '未知错误') + '；已停止（底子未入器）；已保留底子，补魂后可重跑'); return false; }
  // 换底子 id（旧主灵已被移除）；同步面板底子，后续阶段与界面都用新 id
  G.baseId = r.child.id;
  // 面板选中的底子同步到新副本
  YP.baseId = r.child.id;
  // 壶内容变了
  ypPotDirty();
  // 抢到了
  if (r.steal) {
    // 成功计数
    G.soulOk++;
    // 标记完成
    G.mingDone.push(ming);
    // 说明
    YP.note = `夺魂成功：拿到「${ypKn(ming)}」`;
    YP.noteKind = 'good';
  } else {
    // 失败计数
    G.soulFail++;
    // 还有同鸣的魂就下一拍继续试
    if (!ypMingSouls(ming, r.child).length) { G.mingFail.push({ k: ming, why: '同鸣的魂已用完仍未抢到' }); G.mingDone.push(ming); }
    // 说明
    YP.note = `夺魂失败：魂已消耗，换下一只重试（${ypKn(ming)}）`;
    YP.noteKind = '';
  }
  // 继续
  return true;
}
// 阶段：入器
function ypGradImbue(G, base) {
  // 宿主候选
  const hosts = ypHosts();
  // 指定或第一件
  const host = (YP.hostId && hosts.find(x => x.id === YP.hostId)) || hosts[0];
  // 没有宿主
  if (!host) { ypGradFinish('没有可入器的白装宿主（武器 / 戒指 / 护符）'); return false; }
  // 入器前复核：缺高级灵技 / 缺鸣 / 缺契都不入器，保住底子
  const missLing = G.ling.filter(k => !base.sk.some(x => x.k === k && x.hi));
  // 目标鸣是否都已拿到
  const missMing = G.mings.filter(k => !base.sk.some(x => x.k === k));
  // 契是否已写入
  const missQi = G.qi && !base.sk.some(x => x.k === G.qi);
  // 拼复核说明
  const miss = [];
  // 缺高级
  if (missLing.length) miss.push(`缺高级灵技 ${missLing.map(k => ypKn(k)).join('、')}`);
  // 缺鸣
  if (missMing.length) miss.push(`缺鸣 ${missMing.map(k => ypKn(k)).join('、')}`);
  // 缺契
  if (missQi) miss.push(`缺契 ${ypKn(G.qi)}`);
  // 有缺口就停止；缺鸣时明确提示底子已保留、补魂后能重跑
  if (miss.length) { ypGradFinish(`入器前复核未通过：${miss.join('；')}；已停止（底子未入器）${missMing.length ? '；已保留底子，补魂后可重跑' : ''}`); return false; }
  // 魂玉需求
  const need = (typeof YAO_BAL !== 'undefined' && YAO_BAL.jade && YAO_BAL.jade.imbue) || 10;
  // 魂玉不够
  if (A.yao.jade < need) { ypGradFinish(`魂玉不够入器（需要 ${need}）`); return false; }
  // 誓约之魂不能入器
  if (typeof yaoBoundElse === 'function' && yaoBoundElse(base)) { ypGradFinish('誓约之魂和别的角色立过约，不能入器'); return false; }
  // 入器后妖灵会消失：先保存最终词条
  G.finalSk = base.sk.map(x => ({ k: x.k, hi: x.hi }));
  // 执行入器
  const r = yaoImbue(base.id, host.id);
  // 失败
  if (!r || r.err) { ypGradFinish('入器失败：' + ((r && r.err) || '未知错误')); return false; }
  // 记装备名
  G.imbued = r.it ? (r.it.name || r.it.bname || '已入器') : '已入器';
  // 底子已经进了装备
  G.baseId = '';
  // 收尾
  ypGradFinish('');
  // 结束
  return false;
}
// 灵技/契阶段的缺口指纹：同一「阶段 + 缺口集合」反复出现，说明在互相顶词条
function ypGradFp(G, base) {
  // 只检测写灵技 / 写契这两个会互相顶掉的阶段
  if (G.phase !== 'ling' && G.phase !== 'qi') return '';
  // 还缺的灵技（排序保证指纹稳定）
  const missLing = G.ling.filter(k => !base.sk.some(x => x.k === k)).sort();
  // 契是否还缺
  const missQi = G.qi && !base.sk.some(x => x.k === G.qi) ? 1 : 0;
  // 指纹
  return G.phase + '|' + missLing.join(',') + '|' + missQi;
}
// 推进一个原子动作：返回 false 表示流程已结束
function ypGradStep() {
  // 状态
  const G = YP.grad;
  // 实时底子：每拍按 id 重新取，绝不复用上一拍的旧对象
  const base = ypSoulById(G.baseId);
  // 不见了
  if (!base) { ypGradFinish('底子不见了（可能被别处消耗）'); return false; }
  // 循环检测：指纹 = phase + 缺口灵技排序串 + 契是否缺
  const fp = ypGradFp(G, base);
  // 写灵技 / 写契阶段
  if (fp) {
    // 连续相同指纹计数：状态没有推进就累加
    if (fp === G.fpLast) G.fpRun = (G.fpRun || 0) + 1;
    // 指纹变了：说明有推进，从 1 重新数
    else { G.fpLast = fp; G.fpRun = 1; }
    // 累计该指纹出现次数（诊断用，能抓到「两态来回切换」）
    const n = (G.fps[fp] || 0) + 1;
    // 记下
    G.fps[fp] = n;
    // 连续 40 次推进仍是同一缺口，或同一指纹累计 80 次：灵技和契在互相顶，继续写只会烧残页
    if (G.fpRun > 40 || n > 80) {
      ypGradFinish(`写灵技 / 写契循环：同一缺口状态连续 ${G.fpRun} 次、累计 ${n} 次，已停止（底子未入器）`);
      return false;
    }
  } else {
    // 离开这两个阶段就清掉计数，避免把正常阶段算进来
    G.fps = {}; G.fpLast = ''; G.fpRun = 0;
  }
  // 动作数 +1
  G.steps++;
  // 超过安全上限
  if (G.steps > 3000) { ypGradFinish('动作数超过安全上限，已停止'); return false; }
  // 按阶段分发
  if (G.phase === 'ling') return ypGradLing(G, base);
  // 写契
  if (G.phase === 'qi') return ypGradQi(G, base);
  // 升高级
  if (G.phase === 'up') return ypGradUp(G, base);
  // 夺魂
  if (G.phase === 'soul') return ypGradSoul(G, base);
  // 入器
  if (G.phase === 'imbue') return ypGradImbue(G, base);
  // 未知阶段
  ypGradFinish('未知阶段：' + G.phase);
  // 结束
  return false;
}
// 毕业循环：每拍推进最多 3 个动作，然后让出事件循环
function ypGradTick() {
  // 状态
  const G = YP.grad;
  // 不在跑
  if (!G.on) return;
  // 不在过程页（拓印模式 / 其他页 / 面板关掉）就暂停，避免不可见地继续消耗
  if (!YP.open || YP.step !== 3 || YP.tuoMode) { ypGradPause('离开过程页'); return; }
  // 本拍令牌
  const tok = G.tok;
  // 同步异常兜底：必须能收尾，否则按钮会永久卡住
  try {
    // 一拍做 3 个动作
    for (let i = 0; i < 3 && G.on && G.phase !== 'done'; i++) {
      // 推进一个动作
      if (!ypGradStep()) break;
    }
  } catch (e) {
    // 出错收尾
    ypGradFinish('毕业流程出错：' + ((e && e.message) || e));
  }
  // 已停止或令牌变了：不再排队
  if (!G.on || tok !== G.tok) return;
  // 没结束：节流重画后排下一步
  if (G.phase !== 'done') {
    // 距上次重画超过 150ms 才重画，避免拖慢流程
    if (Date.now() - (G.paint || 0) > 150) { G.paint = Date.now(); ypRender(); }
    // 排下一步
    G.timer = setTimeout(ypGradTick, 0);
  }
}
// 开始一键毕业
function ypGradStart() {
  // 状态
  const G = YP.grad;
  // 已经在跑
  if (G.on || G.paused) { YP.note = '一键毕业正在运行，先停止再重开'; YP.noteKind = 'bad'; ypRender(); return; }
  // 终焉自动循环并行：不再拦截（副本循环与壶内写词条互不依赖），只在提示里区分
  const ultraParallel = !!YP.ultra.on;
  // 炼妖 / 批命在跑时不并行
  if (YP.running || YP.bw > 0) { YP.note = '先暂停炼妖或批命写入，再开一键毕业'; YP.noteKind = 'bad'; ypRender(); return; }
  // 统一体检：方案页清单与开始按钮用同一份判定
  const R = ypGradReady();
  // 底子
  const base = R.base;
  // 没底子
  if (!base) { YP.note = '壶里没有可当主灵的妖灵'; YP.noteKind = 'bad'; ypRender(); return; }
  // 魂不能当主灵
  if (ypIsSoul(base)) { YP.note = '魂不能当主灵；请选一只普通妖灵当底子'; YP.noteKind = 'bad'; ypRender(); return; }
  // 有硬卡点：不执行，只把缺什么 / 卡在哪一步说清楚
  if (R.hard) {
    // 硬卡点
    const hs = R.items.filter(x => x.hard);
    // 说明：逐条列出卡点，具体来源在方案页清单里
    YP.note = `不能开始（${hs.length} 项未满足）：${hs.map(x => x.title).join('；')}。方案页清单里有每项来源与一键开刷`;
    // 红色提示
    YP.noteKind = 'bad';
    // 重画
    ypRender();
    // 不执行
    return;
  }
  // 计划 / 残页表 / 预算 / 成功率都复用体检结果
  const plan = R.plan, P = R.P, bud = R.bud, odds = R.odds;
  // 魂玉不够入器：不直接拦，改为警告 + 显式确认（入器阶段还会再校验一次）
  const jadeShort = !R.jadeOk;
  // 夺魂成功率偏低：需要二次确认
  const lowOdds = odds.rows.length > 0 && odds.all < .9;
  // 二次确认签名（与体检结果一致）
  const askKey = R.askKey;
  // 残页不足 / 成功率偏低 / 魂玉不够入器：二次确认后仍可开跑
  if (bud.soft || lowOdds || jadeShort) {
    // 首次点击或条件变化：只提示，不启动
    if (!G.gradAsk || G.gradAskKey !== askKey) {
      // 记确认态
      G.gradAsk = true; G.gradAskKey = askKey;
      // 拼出提示原因
      const why = [];
      // 残页不足
      if (bud.soft) why.push(`残页预算不足：普通 ${bud.haveNormal}/${bud.needNormal}、高级 ${bud.haveHigh}/${bud.needHigh}`);
      // 夺魂成功率偏低
      if (lowOdds) why.push(`夺魂成功率仅约 ${Math.round(odds.all * 100)}%（${odds.rows.map(x => `${ypKn(x.k)} ${x.n} 只`).join('、')}）`);
      // 魂玉不够入器
      if (jadeShort) why.push(`魂玉不够入器：需要 ${bud.jadeNeed}，现有 ${A.yao.jade}`);
      // 说明
      YP.note = `${why.join('；')}；再点一次「下一步：执行」会照常跑，但可能在入器前停下`;
      // 黄色提示
      YP.noteKind = 'warn';
      // 重画后按钮变「仍要开始」
      ypRender();
      // 等第二次点击
      return;
    }
  }
  // 重置状态
  G.on = true; G.paused = false; G.phase = 'ling'; G.tok++;
  // 底子与计划
  G.baseId = base.id; G.name = yaoName(base);
  // 12 灵技 / 1 契 / 最多 3 鸣
  G.ling = plan.ling.slice(); G.qi = plan.qi; G.mings = plan.mings.slice();
  // 进度计数
  G.mingDone = []; G.mingFail = []; G.steps = 0; G.fps = {}; G.fpLast = ''; G.fpRun = 0;
  // 运行态没有暂停原因
  G.pauseWhy = '';
  // 预算确认态
  G.gradAsk = false; G.gradAskKey = '';
  // 资源计数
  G.used = { pages: 0, hi: 0, soul: 0, jade: 0, gold: 0 };
  // 夺魂计数
  G.soulTry = 0; G.soulOk = 0; G.soulFail = 0;
  // 结束态
  G.stop = ''; G.result = null; G.imbued = ''; G.finalSk = null; G.upShort = 0; G.paint = 0;
  // 清掉旧炼妖结果，避免结果页串数据
  YP.result = null; YP.last = null;
  // 记底子
  YP.baseId = base.id;
  // 切到过程页
  YP.step = 3;
  // 记到过的最远步骤
  if (YP.reached < 3) YP.reached = 3;
  // 说明
  YP.note = `一键毕业开始：${G.ling.length} 灵技 + ${G.qi ? 1 : 0} 契 + ${G.mings.length} 鸣`
    + (ultraParallel ? '；终焉循环仍在后台跑，两个进度独立' : '');
  YP.noteKind = '';
  // 壶内容变了
  ypPotDirty();
  // 重画
  ypRender();
  // 开跑
  ypGradTick();
}
// 暂停：离开过程页 / 关面板都走这里，原因写进 pauseWhy
function ypGradPause(why) {
  // 状态
  const G = YP.grad;
  // 没在跑
  if (!G.on) return;
  // 停
  G.on = false; G.paused = true;
  // 记暂停原因
  G.pauseWhy = why || '';
  // 清定时器
  if (G.timer) { clearTimeout(G.timer); G.timer = 0; }
  // 说明：区分离开过程页与关闭面板
  YP.note = '毕业流程已暂停' + (why ? `（${why}）` : '') + '，点「继续毕业」接着跑';
  YP.noteKind = '';
}
// 继续
function ypGradResume() {
  // 状态
  const G = YP.grad;
  // 不在暂停
  if (!G.paused || G.phase === 'done') return;
  // 恢复
  G.paused = false; G.on = true; G.tok++;
  // 清暂停原因
  G.pauseWhy = '';
  // 说明
  YP.note = '一键毕业继续';
  YP.noteKind = '';
  // 重画
  ypRender();
  // 开跑
  ypGradTick();
}
// 手动停止
function ypGradStop() {
  // 状态
  const G = YP.grad;
  // 没在跑
  if (!G.on && !G.paused) return;
  // 令牌 +1，作废已排队的一步
  G.tok++;
  // 结束并汇总
  ypGradFinish('手动停止');
}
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
  // 格子放不下的鸣：本次毕业会跳过，并说明是哪些底子词条占了格
  const capTx = selMingN > plan.mings.length
    ? `已选 ${selMingN} 条鸣，按当前底子排得下 ${plan.mings.length} 条（灵技 ${plan.ling.length}${plan.qi ? ' + 契 1' : ''}${bj.mi ? ` + 底子杂秘技 ${bj.mi}` : ''}${plan.junkLing ? ` + 底子杂灵技 ${plan.junkLing}` : ''}）；本次跳过 ${selMingN - plan.mings.length} 条`
    : '';
  // 更干净的底子建议（只给一次，两个分支复用）
  const cleanHint = ca ? `<div class="hint" style="color:#f0d070">当前底子有 ${bj.junk} 条非目标词条（杂秘技 ${bj.mi} / 杂灵技 ${bj.ling}）；「${ypEsc(yaoName(ca.best))}」${ca.bestTier === 0 ? '档位更优（带目标秘技）' : (ca.bestTier === 1 ? '档位更优（无秘技）' : '更干净')}，<button class="btn" data-yp="basepick" data-v="${ypEsc(ca.best.id)}">换底子</button></div>` : '';
  // 每条鸣对应的魂数
  const ms = plan.mings.map(k => ({ k, n: ypMingSouls(k, base).length }));
  // 卡点阶段名
  const ph = { ling: '写灵技', qi: '写契', up: '升高级', soul: '夺魂', imbue: '入器' };
  // 一条卡点：阶段 + 缺什么 + 来源 + 一键开刷
  const row = it => `<div class="row" style="align-items:flex-start;gap:6px;padding:2px 0">
    <span class="tag${it.hard ? ' miss' : ''}">${ypEsc(ph[it.phase] || '准备')}</span>
    <span style="flex:1"><b>${ypEsc(it.title)}</b><br><small class="hint">${ypEsc(it.detail || '')}</small></span>
    ${it.act ? `<button class="btn" data-yp="farm" data-v="${ypEsc(it.act)}">${ypEsc(it.actLabel || '去刷')}</button>` : ''}
  </div>`;
  // 灵技摘要
  const lingTx = plan.ling.map(k => ypKn(k)).join('、');
  // 鸣摘要
  const mingTx = ms.length ? ms.map(x => `${ypEsc(ypKn(x.k))}${x.n ? `（魂 ${x.n} 只）` : '（缺魂）'}`).join(' · ') : '未配置';
  // 有硬卡点：只列卡点，底部「下一步」不可点
  if (hard.length) return `<div class="box bad" id="yp-grad">
    <div class="t">一键毕业：还差 ${hard.length} 项，补齐后即可开跑</div>
    <div class="d">底子 <b>${ypEsc(yaoName(base))}</b>；计划 ${plan.ling.length} 条灵技${plan.qi ? ` + 1 契（${ypEsc(ypKn(plan.qi))}）` : '（没有可用契）'} + ${plan.mings.length} 鸣</div>
    ${hard.map(row).join('')}
    ${capTx ? `<div class="hint" style="color:#f0d070">${ypEsc(capTx)}</div>` : ''}
    ${cleanHint}
    ${soft.length ? `<div class="hint">另外提醒：${soft.map(x => ypEsc(x.title)).join('；')}</div>` : ''}
    <div class="hint">按上面每项补齐后，点底部「下一步：执行」开始</div>
  </div>`;
  // 条件齐：唯一主入口（按钮在底部操作行）
  return `<div class="box good" id="yp-grad">
    <div class="t">一键毕业：写灵技 → 写契 → 升高级 → 夺魂补鸣 → 入器</div>
    <div class="d">底子 <b>${ypEsc(yaoName(base))}</b>；计划 ${plan.ling.length} 条灵技${plan.qi ? ` + 1 契（${ypEsc(ypKn(plan.qi))}）` : ''} + ${plan.mings.length} 鸣</div>
    <div class="hint">灵技：${ypEsc(lingTx || '—')}</div>
    <div class="hint">鸣：${mingTx}</div>
    ${capTx ? `<div class="hint" style="color:#f0d070">${ypEsc(capTx)}</div>` : ''}
    ${cleanHint}
    ${odds.rows.length ? `<div class="hint"${odds.all < .9 ? ' style="color:#f0d070"' : ''}>夺魂成功率约 ${Math.round(odds.all * 100)}%：${odds.rows.map(x => `${ypEsc(ypKn(x.k))} ${Math.round(x.ok * 100)}%（${x.n} 只）`).join(' · ')}</div>` : ''}
    ${plan.room < 3 ? `<div class="hint" style="color:#f0d070">底子已有秘技 / 杂灵技占格，本次排得下 ${plan.room} 条鸣</div>` : ''}
    ${soft.map(row).join('')}
    <div class="hint">点底部「下一步：执行」开始；按顺序自动跑，可随时停止</div>
  </div>`;
}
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
  return `<div class="box ${G.phase === 'done' ? (G.stop ? 'bad' : 'good') : ''}" id="yp-grad">
    <div class="t">一键毕业 · ${ypGradStateTx()}</div>
    <div class="d">阶段 ${YP_GRAD_PHASE[G.phase] || '—'}；底子 ${ypEsc(G.name || (base ? yaoName(base) : '—'))}</div>
    <div class="kv"><span>灵技</span><b>${lingDone} / ${G.ling.length}${G.ling.length ? `（高级 ${hiN}）` : ''}</b></div>
    <div class="kv"><span>契</span><b>${G.qi ? (qiOk ? '已写入' : '待写入') : '未配置'}</b></div>
    <div class="kv"><span>鸣</span><b>${mingOk} / ${G.mings.length}</b></div>
    <div class="kv"><span>夺魂</span><b>${G.soulTry} 次 · 成 ${G.soulOk} / 败 ${G.soulFail} · 魂耗 ${G.used.soul}</b></div>
    <div class="kv"><span>已用残页</span><b>${G.used.pages} 张${G.used.hi ? `（高级 ${G.used.hi}）` : ''}</b></div>
    <div class="kv"><span>当前条数</span><b>${sk.length} / ${base ? ypCapN(base) : 16}</b></div>
    ${G.mingFail.length ? `<div class="hint" style="color:#ffb0b0">${G.mingFail.map(x => `${ypEsc(ypKn(x.k))}：${ypEsc(x.why)}`).join('；')}</div>` : ''}
    ${G.upShort ? `<div class="hint" style="color:#f0d070">有 ${G.upShort} 条灵技缺高级残页，仍是普通</div>` : ''}
    <div class="row">
      ${(G.on || G.paused) ? `<button class="btn danger" data-yp="gradstop">停止毕业</button>` : ''}
      ${G.paused ? `<button class="btn pri" data-yp="gradresume">继续毕业</button>` : ''}
      ${(G.phase === 'done' && G.result) ? `<button class="btn" data-yp="go" data-v="4">看汇总</button>` : ''}
    </div>
  </div>`;
}
// 结果页的毕业汇总
function ypGradResultBox() {
  // 状态
  const G = YP.grad;
  // 没有汇总
  if (!G.result) return '';
  // 汇总
  const r = G.result;
  // 返回
  return `<div class="box ${r.stop ? 'bad' : 'good'}" id="yp-grad">
    <div class="t">一键毕业汇总${r.stop ? '（未全部完成）' : '（完成）'}</div>
    <div class="d">底子 ${ypEsc(r.name || '—')}；最终 ${r.total} 条 = 灵技 ${r.lingN}（高级 ${r.lingHi}）+ 契 ${r.qiN} + 鸣 ${r.mingN}</div>
    <div class="kv"><span>夺魂</span><b>${r.soulTry} 次 · 成功 ${r.soulOk} / 失败 ${r.soulFail} · 消耗魂 ${r.soulUsed} 只</b></div>
    <div class="kv"><span>残页 / 资源</span><b>残页 ${r.pages} 张${r.pagesHi ? `（高级 ${r.pagesHi}）` : ''} · 魂玉 ${ypNum(r.jade)} · 金币 ${ypNum(r.gold)}</b></div>
    <div class="kv"><span>鸣</span><b>${r.mings.length ? ypEsc(r.mings.join('、')) : '无'}</b></div>
    ${r.mingFail.length ? `<div class="kv"><span>未拿到</span><b>${r.mingFail.map(x => `${ypEsc(ypKn(x.k))}（${ypEsc(x.why)}）`).join('；')}</b></div>` : ''}
    <div class="kv"><span>入器</span><b>${r.imbued ? '已入器：' + ypEsc(r.imbued) : (r.finalOnly ? '未入器（仅记录最终词条，可手动入器）' : '未入器')}</b></div>
    <div class="kv"><span>产物</span><b>${r.baseAlive ? `${ypEsc(r.baseName || '底子')} · ${r.kept ? '已收藏（炼妖壶 → 壶中 → 筛选「收藏」）' : '未收藏（批量超度 / 自动超度可能会清掉）'}` : (r.imbued ? '已入器，底子已消耗' : '不在壶里（可能已被消耗）')}</b></div>
    ${r.baseAlive && !r.kept ? `<div class="row"><button class="btn" data-yp="gradkeep" data-v="${ypEsc(r.baseId || '')}">收藏产物（方便找到）</button><button class="btn" data-yp="yaopen">打开炼妖壶</button></div>` : `<div class="row"><button class="btn" data-yp="yaopen">打开炼妖壶（壶中 → 筛选「收藏」）</button></div>`}
    ${r.stop ? `<div class="hint" style="color:#ffb0b0">停止原因：${ypEsc(r.stop)}</div>` : ''}
  </div>`;
}
// 重开
function ypReset() {
  // 停
  YP.running = false;
  // 清定时器
  ypClearTimer();
  // 清状态
  YP.result = null; YP.history = []; YP.serial = 0; YP.baseId = null; YP.mateId = null;
  // 次数 / 费用
  YP.attempts = 0; YP.segDone = 0; YP.dirty = false;
  // 进展基线
  YP.best = 0; YP.stall = 0;
  // 说明
  YP.note = ''; YP.noteKind = ''; YP.last = null;
  // 图表
  YP.mc = null; YP.mcKey = ''; YP.arm = '';
  // 批命直写进度归零（避免进度条残留）
  YP.bw = 0; YP.bwN = 0;
  // 未存档计数与不可逆确认态一起清掉，避免重置后还残留倒计时
  YP.unsaved = 0; ypArmClear();
  // 一键毕业：停定时器并清空阶段与汇总，避免重开面板残留进度
  YP.grad.tok++;
  // 清定时器
  if (YP.grad.timer) { clearTimeout(YP.grad.timer); YP.grad.timer = 0; }
  // 清运行态
  YP.grad.on = false; YP.grad.paused = false; YP.grad.phase = ''; YP.grad.result = null;
  // 自检记录与清单一起清掉，新一轮从干净状态开始
  YP.selfCheck = { downgrades: [], live: false };
  YP.selfIssues = []; YP.selfOpen = false;
  // 本轮计时与采样基线清掉，过程页显示「未开始」而不是「采样中」
  YP.t0 = 0; YP.pages0 = 0; YP.a0 = 0;
  // 诊断摘要一并清掉，避免上一轮的数据混进新一轮
  YP.trace = [];
  // 悬浮关掉
  YP.mini = false;
  // 回配置页
  YP.step = 1;
  // 重画
  ypRender();
}
// 再来一轮：保留目标 / 底子 / 方案 / 安全阀，清掉本轮运行态，直接开跑
function ypRedo() {
  // 清续跑记录（lastRun / done）
  ypRunClear();
  // 记下要保留的配置
  const keepBase = YP.baseId, keepHost = YP.hostId;
  const keepT = new Set(YP.targets), keepLo = new Set(YP.loSet), keepHi = new Set(YP.hiSet);
  const keepPlans = new Set(YP.plans), keepMate = YP.mateId;
  // 完整重置本轮状态（会清底子与目标）
  ypReset();
  // 还原目标与逐条档位
  YP.targets = keepT; YP.loSet = keepLo; YP.hiSet = keepHi;
  // 还原底子 / 宿主 / 材料 / 方案
  YP.baseId = keepBase; YP.hostId = keepHost; YP.mateId = keepMate; YP.plans = keepPlans;
  // 步骤标记回到最初
  YP.reached = 1;
  // 清缓存
  YP.mc = null; YP.mcKey = '';
  // 直接进执行页
  YP.step = 3;
  // 重画
  ypRender();
  // 立即开始（安全阀、预算、目标达成停止条件都保留）
  ypStart();
}
// 搜索框防抖：输入时先不回显重画，80ms 后合并成一次（窗口短于一次点击间隔，减少旧列表停留）
let ypQTimer = 0;
// 档位切换合并重画：连续点「高 / 普」只在停下来后整页重画一次
let ypRTimer = 0;
// 中文输入法是否正在合成：合成期间绝不能重画，否则候选框被销毁，中文根本打不进去
let ypImeOn = false;
// 过程页读数节流：只影响展示，不参与选材 / 执行判定
// display-only：ypTick / ypStepOnce / ypBookWriteRun 等执行路径一律不得读这份缓存
let ypProgCk = '', ypProgVal = null, ypProgAt = 0;
// 只更新进度条文字
function ypProgress() {
  // 消耗
  const j = Math.max(0, YP.jade0 - A.yao.jade);
  // 金币
  const g = Math.max(0, YP.gold0 - S.gold);
  // 当前主灵
  const b = YP.baseId ? yaoFind(YP.baseId) : null;
  // 最优材料（500ms 内同一只底子复用读数；真正选材在 ypTick 里另算，不读这里）
  const now = Date.now();
  // 节流键
  const ck = b ? b.id : '';
  // 命中节流窗口
  let pick;
  if (ck === ypProgCk && now - ypProgAt < 500) pick = ypProgVal;
  // 重新算（缓存只存概率，不持有材料对象；材料可能已被消耗）
  else { pick = b ? ypBestMate(ypBestCfg(b)) : null; ypProgCk = ck; ypProgVal = pick ? { p: pick.p } : null; ypProgAt = now; }
  // 单次概率
  const p = pick ? pick.p : 0;
  // 单次费用
  const cost = ypFuseCostSafe();
  // 期望剩余次数（几何分布无记忆，直接用 1/p）
  const n = p > 0 ? Math.ceil(1 / p) : 0;
  // ETA 文案
  const eta = p > 0 ? `预计还需约 ${n} 次 / ${ypNum(n * cost.jade)} 魂玉` : '当前凑不齐目标（不可行）';
  // 文案
  const txt = `本段 ${YP.segDone}/${YP_CHUNK} · 累计 ${YP.attempts}/${YP.limit} 次 · 魂玉 -${ypNum(j)} · 金币 -${ypNum(g)} · ${eta}`;
  // 目标达成度
  const T = ypT();
  // 底子
  const base = b || ypBase();
  // 已有
  const hit = base ? T.filter(k => ypHit(base, k, YP.onlyHi)).length : 0;
  // 达成文案
  const mm = `${hit}/${T.length} 条`;
  // 残页
  const pg = ypPageStock();
  // 所有进度行（过程页 + 悬浮条）
  const list = document.querySelectorAll('#yfp [data-yp-progress]');
  // 逐个更新
  for (const el of list) el.textContent = txt;
  // 达成度
  const l2 = document.querySelectorAll('#yfp [data-yp-mm]');
  // 逐个更新
  for (const el of l2) el.textContent = mm;
  // 残页数
  const l3 = document.querySelectorAll('#yfp [data-yp-pg]');
  // 逐个更新
  for (const el of l3) el.textContent = `${pg} 张`;
  // 已写条数
  const hitTx = `${hit}/${T.length}`;
  // 逐个更新
  for (const el of document.querySelectorAll('#yfp [data-yp-hit]')) el.textContent = hitTx;
  // 还差条数
  const missTx = `还差 ${Math.max(0, T.length - hit)} 条`;
  // 逐个更新
  for (const el of document.querySelectorAll('#yfp [data-yp-miss]')) el.textContent = missTx;
  // 已消耗（残页按本轮差额，魂玉 / 金币按实际差额）
  const usedTx = `残页 ${Math.max(0, (YP.pages0 || 0) - pg)} 张 · 魂玉 ${ypNum(j)}${g ? ` · 金币 ${ypNum(g)}` : ''}`;
  // 逐个更新
  for (const el of document.querySelectorAll('#yfp [data-yp-used]')) el.textContent = usedTx;
  // 实测每次耗时
  const per = YP.t0 && YP.attempts > (YP.a0 || 0) ? (Date.now() - YP.t0) / (YP.attempts - (YP.a0 || 0)) : 0;
  // 期望剩余次数
  const remN = p > 0 ? Math.max(0, n - YP.attempts) : 0;
  // 预计剩余文案（单步概率为 0 时不能再说「已够」）
  const etaTx = !YP.t0 ? '未开始' : (p <= 0 ? '单步无法达成' : (remN <= 0 ? '期望次数已够' : (per > 0 ? `约 ${ypDur(remN * per)}` : '采样中')));
  // 逐个更新
  for (const el of document.querySelectorAll('#yfp [data-yp-eta]')) el.textContent = etaTx;
}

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
  // 费用
  const c = typeof yaoSynthCost === 'function' ? yaoSynthCost() : { jade: 20, gold: 0 };
  // 不够
  if (A.yao.jade < c.jade || S.gold < c.gold) { YP.note = '魂玉或金币不够'; YP.noteKind = 'bad'; ypRender(); return; }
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

/* ---------- 渲染 ---------- */
// 注入样式
function ypStyle() {
  // 已经有
  if (document.getElementById('yfp-style')) return;
  // 建 style
  const st = document.createElement('style');
  // id
  st.id = 'yfp-style';
  // 规则
  st.textContent = `
/* 字号等级：全部用 em 相对 .win 的 12px 基准，随 zoom 一起缩放，不再混用 px
   标题 1.12em / 正文 1em / 次要 .92em / 辅助 .86em / 极小 .8em */
#yfp{position:fixed;inset:0;z-index:9000;display:none;--ypz:clamp(1,var(--z,1),2.2);color:#e6e3ee}
#yfp.on{display:block}
#yfp .mask{position:absolute;inset:0;background:rgba(6,5,10,.66)}
#yfp .win{position:relative;width:calc(1000px / var(--ypz));height:calc(88vh / var(--ypz));max-width:calc(96vw / var(--ypz));max-height:calc(92vh / var(--ypz));margin:calc(4vh / var(--ypz)) auto;zoom:var(--ypz);font-family:-apple-system,"Segoe UI","Microsoft YaHei",sans-serif;font-size:var(--fs,12px);line-height:1.5;background:#15141c;border:1px solid #3b3849;border-radius:10px;display:flex;flex-direction:column;box-shadow:0 16px 48px rgba(0,0,0,.65);overflow:hidden}
#yfp header{display:flex;align-items:center;gap:8px;padding:7px 10px;border-bottom:1px solid #2c2a38;background:#1b1a24;flex:none;flex-wrap:wrap}
#yfp header b{font-size:1.12em}
#yfp header .sub{color:#8b8799;font-size:.86em}
#yfp header .res{margin-left:auto;display:flex;gap:8px;color:#b9b5c8;font-size:.86em}
#yfp header .res em{color:#f0d070;font-style:normal}
#yfp .steps{display:flex;gap:3px;margin-left:4px}
#yfp .steps .btn{padding:2px 7px;font-size:.92em}
#yfp .steps .btn.on{background:#8a6d1f;border-color:#c9a227;color:#fff6d8}
#yfp .body{flex:1;overflow:auto;padding:8px 10px;min-height:0}
#yfp .grid{display:flex;flex-direction:column;gap:10px}
#yfp .grid>div{min-width:0}
#yfp .grid>div+div{border-top:1px dashed #2c2a38;padding-top:9px}
#yfp h3{margin:0 0 5px;font-size:.92em;color:#a9a4bb;font-weight:600;letter-spacing:.04em}
#yfp .hint{color:#7f7a90;font-size:.86em;margin:3px 0}
/* 次要说明的 ? 徽标 */
#yfp .help{display:inline-flex;align-items:center;justify-content:center;width:14px;height:14px;margin-left:4px;border:1px solid #4a455e;border-radius:50%;color:#a9a4bb;font-size:10px;line-height:1;cursor:pointer;vertical-align:middle}
/* 计算进度条 */
#yfp .pbar{height:6px;margin:6px 0;border-radius:3px;background:#242232;overflow:hidden}
#yfp .pbar>i{display:block;height:100%;background:linear-gradient(90deg,#5a8f6a,#8fd6a4);transition:width .2s}
/* 可折叠标题 */
#yfp .foldh{display:flex;align-items:center;gap:6px;cursor:pointer;user-select:none}
#yfp .chips{border:1px solid #262433;border-radius:6px;padding:2px}
#yfp .prog{height:8px;border-radius:4px;background:#262433;overflow:hidden}
#yfp .prog>i{display:block;height:100%;background:linear-gradient(90deg,#c9a227,#e7c964)}
#yfp .chip{display:inline-flex;align-items:center;gap:4px;padding:2px 7px;margin:2px;border:1px solid #3a3650;border-radius:999px;background:#211f2b;color:#cfcbdd;font-size:.86em;cursor:pointer;user-select:none}
#yfp .chip.on{border-color:#c9a227;background:rgba(201,162,39,.18);color:#f4dd8a}
#yfp .btn.done{border-color:#3f7a55;color:#bfe3c9}
#yfp .chips .chip{font-size:.8em;padding:1px 6px;margin:1px}
#yfp .chip small{color:#8d88a0;font-size:.8em}
#yfp .chip.on small{color:#d8c37a}
#yfp .row{display:flex;align-items:center;gap:6px;padding:3px 5px;border-radius:6px;cursor:pointer;font-size:.92em}
#yfp .row:hover{background:#211f2b}
#yfp .row.on{background:rgba(201,162,39,.14);outline:1px solid rgba(201,162,39,.5)}
#yfp .row .nm{flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
#yfp .row .p{color:#8fd6a4;font-size:.86em;font-variant-numeric:tabular-nums}
#yfp .kv{display:flex;justify-content:space-between;font-size:.92em;padding:1px 0;color:#b7b2c6}
#yfp .kv b{color:#ece9f4;font-weight:600;font-variant-numeric:tabular-nums}
#yfp .box{border:1px solid #2f2c3d;border-radius:7px;padding:5px 8px;margin:5px 0;background:#1d1c26}
#yfp .box.good{border-color:rgba(120,220,150,.55);background:rgba(60,160,90,.10)}
#yfp .box.warn{border-color:rgba(240,200,90,.5);background:rgba(180,150,40,.10)}
#yfp .box.bad{border-color:rgba(220,110,130,.5);background:rgba(160,50,70,.10)}
#yfp .box .t{font-weight:600;font-size:.92em;margin-bottom:2px;display:flex;align-items:center;gap:5px}
#yfp .box .d{color:#9d98ad;font-size:.86em;line-height:1.5}
#yfp .btn{background:#262435;border:1px solid #3d3a4f;color:#d9d5e6;border-radius:6px;padding:2px 8px;font-size:.92em;cursor:pointer}
#yfp .btn:hover{background:#302d42}
#yfp .btn.pri{background:#8a6d1f;border-color:#c9a227;color:#fff6d8}
#yfp .btn.danger{background:#5a2330;border-color:#8d3a4c;color:#ffd9e1}
#yfp .btn:disabled{opacity:.4;cursor:not-allowed}
#yfp .tag{display:inline-block;padding:0 5px;margin:1px;border-radius:4px;font-size:.8em;background:#252333;border:1px solid #3a3750;color:#c8c4d6}
#yfp .tag.hi{border-color:#3f6fa8;color:#9ecbff}
#yfp .tag.tgt{border-color:#c9a227;background:rgba(201,162,39,.16);color:#f6e08f}
#yfp .tag.tgt.hi{border-color:#c9a227;color:#ffe9a3}
#yfp .tag.miss{border-color:#8d3a4c;color:#ff9fb2}
#yfp .tag.ign{border-color:#5a5566;color:#8d88a0;text-decoration:line-through}
#yfp footer{flex:none;display:flex;flex-direction:column;align-items:stretch;gap:6px;padding:7px 10px;border-top:1px solid #2c2a38;background:#1b1a24}
/* 底栏按钮行：按钮多时换行，不挤压提示 */
#yfp .fbtns{display:flex;flex-wrap:wrap;align-items:center;gap:6px;min-width:0}
#yfp .note{display:block;font-size:.92em;color:#a9a4bb;min-width:0;line-height:1.45}
#yfp .note.good{color:#8fd6a4}
#yfp .note.bad{color:#ff9fb2}
#yfp .sp{display:flex;gap:4px;align-items:center;font-size:.92em;color:#b7b2c6}
#yfp select,#yfp input{background:#211f2b;border:1px solid #3a3750;color:#ddd9e8;border-radius:5px;padding:1px 5px;font-size:.92em;outline:none}
#yfp .hist{width:100%;border-collapse:collapse;font-size:.8em}
#yfp .hist td,#yfp .hist th{border-bottom:1px solid #2a2837;padding:2px 4px;text-align:left;color:#b0abbd}
#yfp .hist th{color:#7f7a90;font-weight:500}
#yfp .sw{display:flex;align-items:center;gap:5px;font-size:.92em;color:#b7b2c6;cursor:pointer}
#yfp .plan{border:1px solid #2f2c3d;border-radius:7px;padding:4px 7px;margin:4px 0;background:#1d1c26}
#yfp .plan.off{opacity:.62}
#yfp .plan .t{font-size:.92em;display:flex;align-items:center;gap:6px}
#yfp .plan .d{color:#8d88a0;font-size:.8em;margin-left:1.4em}
#yfp .minibar{position:fixed;right:10px;bottom:10px;zoom:var(--ypz);display:flex;align-items:center;gap:8px;padding:5px 10px;background:#1b1a24;border:1px solid #c9a227;border-radius:8px;box-shadow:0 8px 24px rgba(0,0,0,.6);font:var(--fs,12px)/1.4 -apple-system,"Segoe UI","Microsoft YaHei",sans-serif;color:#e6e3ee}
#yfp .minibar .p{color:#f0d070;font-variant-numeric:tabular-nums}
/* 已选目标：分组标签 */
#yfp h3 .cnt{display:inline-block;min-width:18px;padding:0 6px;margin-left:2px;border-radius:999px;background:#262435;color:#f0d070;font-size:.86em;text-align:center;vertical-align:1px}
#yfp .addrow{display:flex;flex-wrap:wrap;gap:6px;margin:4px 0 2px}
#yfp .addbtn{display:inline-flex;align-items:center;gap:6px;padding:3px 10px}
#yfp .addbtn small{color:#8d88a0;font-size:.8em;font-weight:400}
#yfp .addbtn.pri small{color:#e8d49a}
#yfp .tgtgroups{display:flex;flex-direction:column;gap:6px;margin-top:4px}
#yfp .tgtgroup{border:1px solid #2b2839;border-radius:9px;background:#191823;padding:6px 8px 5px}
#yfp .tgthead{display:flex;align-items:center;gap:6px;font-size:.82em;color:#a9a4bb;letter-spacing:.04em}
#yfp .tgthead .n{min-width:18px;padding:0 6px;border-radius:999px;background:#262435;color:#d9d5e6;font-weight:500;text-align:center;font-variant-numeric:tabular-nums}
#yfp .chipwrap{display:flex;flex-wrap:wrap;gap:5px;padding:4px 0 0}
#yfp .chip .nm{max-width:11em;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
#yfp .chip.tgt{margin:0;padding:2px 4px 2px 9px;gap:6px;border-radius:8px;background:#211f2b}
#yfp .chip.tgt:hover{border-color:#5a556e}
#yfp .chip.tgt .tier{background:#262435;border:1px solid #3d3a4f;border-radius:5px;color:#cfcbdd;font:inherit;font-size:.78em;line-height:1.3;padding:0 5px;cursor:pointer}
#yfp .chip.tgt .tier:hover{border-color:#c9a227;color:#f4dd8a}
#yfp .chip.tgt .kind{color:#8d88a0;font-size:.78em;padding:0 2px;white-space:nowrap}
#yfp .chip.tgt .del{background:none;border:0;color:#7f7a90;font:inherit;font-size:1.05em;line-height:1;padding:0 3px;cursor:pointer}
#yfp .chip.tgt .del:hover{color:#ff9fb2}
#yfp .chip.tgt.miss{border-color:#8d3a4c;background:rgba(141,58,76,.12)}
#yfp .chip.tgt.miss small{color:#ff9fb2}
#yfp .tag.ok{border-color:#3f7a55;color:#bfe3c9}
#yfp .tag.warn{border-color:#8a6d1f;color:#f0d070}
/* 词条选择器弹窗 */
#yfp .ypmask{position:absolute;inset:0;z-index:30;background:radial-gradient(circle at 50% 28%,rgba(34,29,50,.88),rgba(4,3,8,.93));display:flex;align-items:center;justify-content:center;padding:14px}
#yfp .ypmodal{width:820px;max-width:96%;height:min(80vh,680px);max-height:90%;display:flex;flex-direction:column;background:linear-gradient(180deg,#1e1c28,#16151d);border:1px solid #474360;border-radius:14px;box-shadow:0 26px 80px rgba(0,0,0,.8);overflow:hidden}
/* 头部：标题 + 基础/特殊切换 + 已选摘要 + 关闭（省掉独立 Tab 行） */
#yfp .pickhead{display:flex;align-items:center;gap:10px;padding:10px 14px;border-bottom:1px solid #2b2939;background:linear-gradient(180deg,#272435,#1b1a24);flex:none}
#yfp .pickhead .ico{width:24px;height:24px;flex:none;display:flex;align-items:center;justify-content:center;border-radius:8px;font-size:.8em;color:#f4dd8a;background:rgba(201,162,39,.14);border:1px solid rgba(201,162,39,.4)}
#yfp .pickhead .ttl{flex:none}
#yfp .pickhead .ttl b{font-size:1em;color:#efeCF7;letter-spacing:.02em;white-space:nowrap}
#yfp .pickhead .seg{display:flex;gap:4px;flex:none}
#yfp .pickhead .tab{background:#1d1c26;border:1px solid #322f44;border-radius:7px;color:#a9a4bb;padding:3px 11px;font:inherit;font-size:.84em;cursor:pointer;white-space:nowrap}
#yfp .pickhead .tab:hover{color:#e6e3ee;background:#242231}
#yfp .pickhead .tab.on{background:rgba(201,162,39,.17);border-color:#c9a227;color:#f4dd8a}
#yfp .pickhead .sel{flex:1 1 auto;min-width:0;font-size:.8em;color:#a9a4bb;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;text-align:right}
#yfp .pickhead .sel b{color:#f0d070}
#yfp .pickhead .btn.icon{width:24px;height:24px;flex:none;padding:0;border-radius:7px;font-size:1.05em;line-height:1;color:#b7b2c6;background:#262435}
#yfp .pickhead .btn.icon:hover{color:#fff;border-color:#c9a227;background:#2e2b3d}
#yfp .btn.on{background:#8a6d1f;border-color:#c9a227;color:#fff6d8}
/* 搜索（固定宽度，不随窗口缩小）+ 筛选 */
#yfp .ypmodal .pickbar{padding:9px 14px;border-bottom:1px solid #262435;display:flex;flex-direction:column;gap:7px;flex:none;background:#191823}
#yfp .ypmodal .sbox{position:relative;display:flex;align-items:center;width:300px;max-width:100%;flex:none}
#yfp .ypmodal .sbox .sico{position:absolute;left:9px;font-size:.9em;color:#7f7a90;pointer-events:none;line-height:1}
#yfp .ypmodal .pickbar .search{width:300px;max-width:100%;box-sizing:border-box;height:28px;border-radius:8px;background:#211f2b;border:1px solid #3a3750;padding:0 28px 0 26px;font-size:.9em;color:#ddd9e8}
#yfp .ypmodal .pickbar .search::placeholder{color:#7d7890}
#yfp .ypmodal .pickbar .search:focus{border-color:#c9a227;outline:none;background:#252332;box-shadow:0 0 0 2px rgba(201,162,39,.16)}
#yfp .ypmodal .sbox .sclr{position:absolute;right:5px;width:18px;height:18px;padding:0;border:0;border-radius:50%;background:#332f43;color:#c9c4d8;font:inherit;font-size:.85em;line-height:1;cursor:pointer}
#yfp .ypmodal .sbox .sclr:hover{background:#453f58;color:#fff}
#yfp .filters{display:flex;flex-wrap:wrap;align-items:center;gap:5px}
#yfp .flabel{font-size:.78em;color:#7f7a90;margin-right:3px;letter-spacing:.05em}
#yfp .pill{display:inline-flex;align-items:center;gap:4px;background:#211f2b;border:1px solid #353247;border-radius:999px;color:#b7b2c6;font:inherit;font-size:.82em;padding:1px 10px;cursor:pointer}
#yfp .pill:hover{border-color:#5a556e;color:#e6e3ee}
#yfp .pill.on{background:rgba(201,162,39,.16);border-color:#c9a227;color:#f4dd8a}
#yfp .pill small{color:#8d88a0;font-size:.86em}
#yfp .pill.on small{color:#d8c37a}
#yfp .inlinehint{font-size:.8em;color:#8d88a0;background:#1d1c26;border-left:2px solid #4a455e;padding:4px 9px;border-radius:0 5px 5px 0;line-height:1.45}
/* 来源说明（可折叠） */
#yfp .srcline{background:none;border:0;padding:0;font:inherit;font-size:.8em;color:#c9a227;cursor:pointer;text-align:left}
#yfp .srcline:hover{color:#f4dd8a}
#yfp .srcbox{display:flex;flex-direction:column;gap:3px;font-size:.8em;color:#9d98ad;background:#1b1a24;border:1px solid #2f2c3d;border-radius:7px;padding:7px 9px;max-height:9em;overflow:auto}
#yfp .srcbox b{color:#d9d5e6}
#yfp .srcbox .hint{margin:0;color:#7f7a90}
/* 词条列表：多行多列卡片（名称 + 类型 + 数量 / 来源），缺来源整张标红 */
#yfp .ypmodal .picklist{flex:1;overflow:auto;padding:9px 12px;min-height:0;display:flex;flex-wrap:wrap;gap:5px;align-content:flex-start}
#yfp .ypmodal .pk{display:inline-flex;align-items:center;gap:4px;padding:2px 7px;border-radius:5px;border:1px solid #2f2c3d;background:#1d1c26;cursor:pointer;color:#e6e3ee;font-size:.88em;line-height:1.6;max-width:100%}
#yfp .ypmodal .pk:hover{background:#252233;border-color:#4a455e}
#yfp .ypmodal .pk.on{border-color:#c9a227;background:rgba(201,162,39,.15)}
#yfp .ypmodal .pk.on::before{content:'✓';color:#f0d070;font-size:.92em;line-height:1}
#yfp .ypmodal .pk .nm{min-width:0;color:#e6e3ee;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
#yfp .ypmodal .pk.on .nm{color:#f7e9b8}
#yfp .ypmodal .pk .kd{flex:none;font-size:.84em;color:#9d98ad;border:1px solid #3a3650;border-radius:4px;padding:0 4px;line-height:1.4}
#yfp .ypmodal .pk .qt{flex:none;font-size:.84em;color:#8d88a0;font-variant-numeric:tabular-nums;white-space:nowrap}
#yfp .ypmodal .pk .qt.ok{color:#78dc96}
#yfp .ypmodal .pk .qt.bad{color:#ff8fa3}
#yfp .ypmodal .pk.bad{border-color:#8d3a4c;background:#221a20}
#yfp .ypmodal .pk.dis{opacity:.35;cursor:not-allowed;filter:grayscale(.7)}
#yfp .ypmodal .pk.dis:hover{border-color:#2f2c3d;background:#1d1c26}
#yfp .ypmodal .pk.bad:hover{border-color:#b04a60;background:#2a1e26}
#yfp .ypmodal .pk.bad .nm{color:#f3c2cc}
#yfp .ypmodal .pk.bad.on{border-color:#c9a227;background:rgba(201,162,39,.12)}
#yfp .ypmodal .empty{width:100%;padding:22px 0;text-align:center;color:#7f7a90;font-size:.86em}
#yfp .ypmodal .picklist::-webkit-scrollbar{width:8px}
#yfp .ypmodal .picklist::-webkit-scrollbar-thumb{background:#3a3650;border-radius:4px}
#yfp .ypmodal .picklist::-webkit-scrollbar-thumb:hover{background:#4a455e}
#yfp .ypmodal .picklist::-webkit-scrollbar-track{background:transparent}
#yfp .ypmodal footer{flex-direction:row;align-items:center;gap:8px;padding:9px 14px;background:#1a1923;border-top:1px solid #2b2939}
#yfp .ypmodal footer .hint{margin:0}
#yfp .ypmodal footer .btn{padding:4px 14px}
/* 拓印页：筛选条 + 卡片网格 + 底部详情（紧凑） */
#yfp .tuohead .row{padding:1px 2px;gap:5px}
#yfp .tuohead select{flex:1;min-width:0;max-width:62%}
#yfp .tuohead .tuoopt{display:inline-flex;align-items:center;gap:3px;margin:0;font-size:.8em;white-space:nowrap;cursor:pointer}
#yfp .tuohead .tuo-rule{font-size:.78em;line-height:1.3;margin:1px 0}
#yfp .tuobar{display:flex;flex-wrap:wrap;align-items:center;gap:3px;padding:2px 0;border-bottom:1px dashed #2c2a38;margin-bottom:3px}
#yfp .tuobar .nm{color:#8d88a0;font-size:.82em}
#yfp .tuobar .btn{padding:2px 8px}
#yfp .tuogrid{display:grid;grid-template-columns:repeat(auto-fill,minmax(190px,1fr));gap:4px;margin:4px 0}
#yfp .tuocard{display:flex;flex-direction:column;gap:1px;padding:4px 6px;border:1px solid #2f2c3d;border-radius:6px;background:#1d1c26;cursor:pointer}
#yfp .tuocard:hover{background:#252333}
#yfp .tuocard.sel{border-color:#c9a227;background:rgba(201,162,39,.14)}
#yfp .tuocard.good{border-left:3px solid #78dc96}
#yfp .tuocard.warn{border-left:3px solid #f0c85a}
#yfp .tuocard.bad{opacity:.62;border-left:3px solid #8d3a4c}
#yfp .tuocard .t{display:flex;align-items:center;gap:4px;font-size:.86em;font-weight:600;flex-wrap:wrap}
#yfp .tuocard .d{font-size:.76em;color:#9d98ad;line-height:1.3;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
#yfp .tuocard .f{display:flex;gap:3px;flex-wrap:wrap;margin-top:1px}
#yfp .tuocard .tag{font-size:.74em;padding:0 4px;margin:0}
`;
  // 挂到 head
  document.head.appendChild(st);
}
// 词条名 + 高级标记
function ypTag(k, cls) {  // 高级标记
  const hi = cls && cls.indexOf('hi') >= 0;
  // 返回
  return `<span class="tag ${cls || ''}">${ypEsc(ypKn(k))}${hi ? ' ↑' : ''}</span>`;
}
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
  const miss = res.missing.length ? `<div class="hint">还缺：${res.missing.map(k => ypTag(k, 'miss')).join('')}</div>` : '';
  // 品阶
  const kind = ypKind(res.child.kind);
  // 预览
  const host = ypHosts().find(x => x.id === YP.hostId) || ypHosts()[0];
  // 预览值
  const pv = ypPreview(yaoFind(res.child.id) || res.child, host);
  // 预览行
  const pvLine = pv.length && host ? `<div class="hint">按宿主 ilvl ${host.ilvl || 1} 预计：${pv.slice(0, 4).map(x => `${ypEsc(ypKn(x.k))} +${ypV1(x.v)}`).join(' · ')}</div>` : '';
  // 返回
  return `<div class="box ${res.matched ? 'good' : 'warn'}" data-yp-result="1">
    <div class="t">${res.matched ? '✓ 命中目标' : (YP.running ? '上一轮产出' : (res.reason === '本段结束' ? '本段产出' : '本次产出'))}
      <span class="tag">${kind}</span>
      <span class="hint" style="float:right">${res.serial ? '第 ' + res.serial + ' 只' : '初始底子'}</span></div>
    <div class="hint">资质 攻${res.child.apt[0]} 御${res.child.apt[1]} 灵${res.child.apt[2]} · 成长 ${res.child.g.toFixed(3)} · 词条 ${res.child.sk.length} 条</div>
    <div>${tags}</div>
    ${miss}
    ${pvLine}
    <div class="hint">${ypEsc(res.reason)} · 累计 ${res.attempts} 次 · 魂玉 -${ypNum(res.jadeSpent)} · 金币 -${ypNum(res.goldSpent)}${res.child.lock ? ' · 画押 ' + ypEsc(ypKn(res.child.lock)) : ''}</div>
  </div>`;
}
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
    return `<tr><td>${h.serial}</td><td>${ypKind(h.kind)}</td><td>${h.matched ? '✓' : ''}</td><td>${sum}</td></tr>`;
  }).join('');
  // 返回
  return `<h3>最近产出</h3><table class="hist"><tr><th>#</th><th>品阶</th><th></th><th>词条</th></tr>${rows}</table>`;
}
// 方案中文名
const YPM = { sp: '兑换', book: '批命', lock: '画押', synth: '合成', fuse: '炼妖' };
// 方案数据：概率、期望、各方案可行性
function ypPlanData() {
  // 底子
  const base = ypBase();
  // 最优材料：展示口径不做「补缺口」硬门槛，避免没有能一步补齐的材料时读数全空
  const pick = base ? ypBestMate(ypBestCfg(base, true)) : null;
  // 单次概率
  const p = pick ? pick.p : 0;
  // 单次费用
  const cost = ypFuseCostSafe();
  // 期望次数
  const need = p > 0 ? 1 / p : 0;
  // 可用材料数
  const mats = base ? ypMats(base).length : 0;
  // 合成
  const syn = ypSynthPlan();
  // 批命
  const book = base ? ypBookPlan(base) : [];
  // 画押
  const lock = base ? ypLockPlan(base) : null;
  // 种族要求
  const spId = ypSpReq();
  // 该族妖魄
  const soul = spId && A.yao.soul ? (A.yao.soul[spId] || 0) : 0;
  // 兑换需要多少
  const essence = (typeof YAO_BAL !== 'undefined' && YAO_BAL.essence && YAO_BAL.essence.need) || 10;
  // 合成费用
  const scost = typeof yaoSynthCost === 'function' ? yaoSynthCost() : { jade: 20, gold: 0 };
  // 全壶覆盖
  const cov = ypCoverage();
  // 单次保留上限
  const lim = ypFuseLimit(base);
  // 批命直写的真实期望（条数棘轮）
  const ratchet = ypBookRatchet(base);
  // 返回
  return { base, pick, p, cost, need, mats, syn, book, lock, spId, soul, essence, scost, cov, lim, ratchet };
}
// 当前勾选组合能不能达成目标
function ypCombo(d) {
  // 勾选判断
  const on = id => YP.plans.has(id);
  // 参与判定的目标
  const T = ypT();
  // 一条目标都没有
  if (!T.length) {
    // 没勾
    return { ok: false, why: '还没勾选目标词条' };
  }
  // 单次保留上限
  const lim = d.lim || ypFuseLimit(d.base);
  // 魂当底子：只能批命/拓印，炼妖和合成都不吃它
  if (d.base && ypIsSoul(d.base)) {
    // 还缺几条
    const need = T.filter(k => !ypHit(d.base, k, YP.onlyHi));
    // 已齐
    if (!need.length) return { ok: true, how: '魂底子已经带齐目标：先画押关键条，再入器' };
    // 残页够不够
    const pgOk = need.every(k => { const p = (A.yao.pages || {})[k]; return !!(p && (p[0] + p[1] > 0)); });
    // 不可行说明
    return { ok: false, why: `魂不能当主灵炼妖（yao.js:280 直接拒绝），炼妖/合成对这只无效；还缺 ${need.length} 条，${pgOk ? '只能用批命逐条补，失败会顶掉未画押词条' : '其中一部分没有残页，补不齐，换底子或减目标'}` };
  }
  // 合成确定性
  if (on('synth') && d.syn.ok) return { ok: true, how: '定向合成必定带上全部目标（100%）' };
  // 批命直写：条数只增不减（失败只顶掉一条，条数不变），所以按「期望残页」判，不按连乘概率判
  const rat = d.ratchet;
  if (on('book') && rat && rat.ok && ypPageStock() >= rat.pages) {
    return { ok: true, how: `批命直写：条数只增不减，期望 ${rat.pages} 张残页（中位 ${rat.p50} / 90% 分位 ${rat.p90}；普通 p90 ${rat.p90Lo} / 高级 p90 ${rat.p90Hi}），0 魂玉` };
  }
  // 残页不够 / 缺残页：只在「只勾了批命」时直接下结论，否则继续看别的方案
  if (on('book') && rat && rat.ok && YP.plans.size === 1) {
    return { ok: false, why: `批命直写可行，但残页不够：期望 ${rat.pages} 张，现有 ${ypPageStock()} 张，还差 ${rat.pages - ypPageStock()} 张` };
  }
  // 批命不可行的具体原因（缺残页 / 超格）
  if (on('book') && rat && !rat.ok && rat.why && YP.plans.size === 1) {
    return { ok: false, why: rat.why };
  }
  // 兼容旧的连乘口径（只用于展示）
  const able = d.book.filter(x => x.has);
  const miss = d.base ? T.filter(k => !ypHit(d.base, k, YP.onlyHi)) : T;
  // 残页够不够补满
  const bookCover = on('book') && miss.length > 0 && able.length >= miss.length;
  // 连续批命的累计成功率
  const chain = bookCover ? ypBookChain(d.base, miss.length) : 0;
  // 成功率太低就不算「可行」，只在原因里说明
  if (bookCover && chain >= .01) return { ok: true, how: `批命 ${miss.length} 次可补齐（累计成功率约 ${ypPct(chain)}，每次失败会顶掉一条，建议先画押）` };
  // 炼妖：单步就能凑齐
  if (on('fuse') && d.p > 0) return { ok: true, how: `炼妖单次 ${ypPct(d.p)}，期望 ${d.need.toFixed(1)} 次` };
  // 炼妖：单步凑不齐，还要看条数放不放得下
  if (on('fuse') && d.cov && !d.cov.lack.length) {
    // 条数超过单次能稳定保留的上限
    if (T.length > lim.nEff) {
      // 返回不可行，写清数字
      return { ok: false, why: `目标 ${T.length} 条放不下：单次最多稳定保留 ${lim.nEff} 条（底子 ${lim.bN} + 最肥材料 ${lim.mMax}），多轮炼妖的主灵会稳定在 4 条左右` };
    }
    // 这一步先补几条
    const g = d.base ? ypProgressMate(ypProgCfg(d.base)) : null;
    // 还差几条
    const left = d.base ? T.filter(k => !ypHit(d.base, k, YP.onlyHi)).length : T.length;
    // 返回
    return { ok: true, multi: true, how: `分步炼妖：单步只补 ${g ? g.gain : 1} 条，还差 ${left} 条；需要在 ${lim.nEff} 条以内才攒得起来` };
  }
  // 不行：给一句最短的原因
  let why;
  // 两种产出方案都没勾
  if (!on('fuse') && !on('synth')) why = '没勾「炼妖」或「合成」，没有能产出妖灵的方案';
  // 全壶没有来源：只把「残页 / 夺魂都补不了」的算死路；能用残页写、鸣能用魂补的不算
  else if (d.cov && d.cov.lack.length) {
    // 真死路
    const dead = d.cov.lack.filter(k => !ypLackAlt(k, d.base));
    // 都能补：按一键毕业执行
    if (!dead.length) return { ok: true, how: '炼妖材料凑不齐，但缺的条目能用残页写、鸣能用魂夺魂补；按一键毕业执行' };
    // 只列真死路
    why = dead.slice(0, 3).map(k => `「${ypKn(k)}」${ypLackNote(k)}`).join('；') + (bookCover ? `；残页可补，但 ${miss.length} 连批命累计只有 ${ypPct(chain)}` : '');
  }
  // 没材料
  else if (!d.mats) why = '没有可用材料（收藏 / 誓约 / 魂 / 画押 都不参与）';
  // 批命能补但成功率太低
  else if (bookCover) why = `批命虽能补齐 ${miss.length} 条，但连续成功 ${miss.length} 次的累计概率只有 ${ypPct(chain)}`;
  // 目标过多
  else if (T.length > lim.nEff) why = `目标 ${T.length} 条超过单次上限 ${lim.nEff} 条`;
  // 其他
  else why = '勾选的方案在当前库存下达不成目标';
  // 返回
  return { ok: false, why };
}
// 批命某条能把单次概率从多少提到多少
function ypBookGain(base) {
  // 结果
  const out = [];
  // 没底子
  if (!base) return out;
  // 残页
  const P = ypPages();
  // 当前概率
  const before = (ypBestMate(ypBestCfg(base)) || { p: 0 }).p;
  // 缺的目标
  for (const k of ypT()) {
    // 已有就不算
    if (ypHit(base, k, YP.onlyHi)) continue;
    // 残页
    const pg = P[k];
    // 要高级还是普通（逐条判断）
    const needHi = ypHiReq(k) ? 1 : 0;
    // 没有可用残页
    if (!pg || !((pg[needHi] || 0) > 0)) continue;
    // 克隆底子并补上这条
    const clone = { id: base.id, sp: base.sp, kind: base.kind, apt: base.apt, g: base.g, lock: base.lock, sk: base.sk.concat([{ k, hi: needHi }]) };
    // 批命后的概率
    const after = (ypBestMate(ypBestCfg(clone)) || { p: 0 }).p;
    // 记下来
    out.push({ k, before, after, needHi });
  }
  // 返回
  return out;
}
// 不可行的逐条原因 + 可执行建议（带量化）
function ypReasons(d) {
  // 数据
  const D = d || ypPlanData();
  // 主灵
  const base = D.base;
  // 覆盖
  const cov = D.cov;
  // 结果
  const out = [];
  // 没勾目标
  if (!YP.targets.size) out.push({ t: '还没勾选任何目标词条', s: '在「1 目标」页点词条芯片，或粘贴装备文本导入' });
  // 没底子
  if (!base) out.push({ t: '壶里没有可当主灵的妖灵', s: '先留一只没收藏、没誓约的妖灵当主灵' });
  // 没材料
  if (base && !D.mats) out.push({ t: '没有可用材料', s: '收藏 / 誓约 / 魂 / 画押 的妖灵都不参与炼妖；解掉其中一只的限制，或取消种族过滤' });
  // 逐条目标
  for (const k of ypT()) {
    // 全壶记录
    const o = cov.all.get(k);
    // 主灵已有（逐条档位）
    const onBase = !!base && base.sk.some(x => x.k === k && (!ypHiReq(k) || x.hi));
    // 全壶真的没有（cov.all 现在扫全壶，不再只看材料池）
    if (!o) {
      // 诀：残页看 jt+js 两类页的普通档；其余按 pages[k] 分档
      const isJue = ypIsJue(k);
      let lo, hi, tier;
      if (isJue) {
        // 拆成诀页 / 术页
        const ks = ypJuePageKeys(k);
        // 各页普通档张数
        const n0 = ypPageN(ks[0], 0), n1 = ypPageN(ks[1], 0);
        // 合计
        lo = n0 + n1; hi = 0;
        // 两类都有才算够凑这条诀
        tier = (n0 > 0 && n1 > 0) ? `诀页 + 术页共 ${lo} 张，够批命写；` : `诀页 ${n0} 张、术页 ${n1} 张——凑这条诀需要两类页都有货，缺的去刷对应诀页 / 术页；`;
      } else {
        // 这条的残页：按普通 / 高级分档
        const pg = (A.yao && A.yao.pages && A.yao.pages[k]) || null;
        // 普通（生死簿）张数
        lo = pg ? (pg[0] || 0) : 0;
        // 高级（朱批）张数
        hi = pg ? (pg[1] || 0) : 0;
        // 按目标档位写清楚够不够：要高级就不能拿普通的充数
        tier = ypHiReq(k)
          ? (hi > 0 ? `高级残页 ${hi} 张，够批命写；` : `高级残页 0 张、普通 ${lo} 张——普通残页不能升成高级，朱批只能靠精英 / 秘境 / 幽冥掉落，或把这条降为普通；`)
          : (lo > 0 ? `普通残页 ${lo} 张，够批命写；` : `普通残页 0 张、高级 ${hi} 张——高级残页不能当普通用，需刷生死簿残页，或把这条改成高级；`);
      }
      out.push({ t: `「${ypKn(k)}」壶里没有妖灵带这条`, s: `全壶 ${A.yao.pot.length} 只里确实 0 只带这条；${tier}也可以去收带「${ypKn(k)}」的妖灵，或换掉这条目标`, k: ypReasonDownOk(k) ? k : '' });
      // 下一条
      continue;
    }
    // 主灵已经有，来源判断跳过
    if (onBase) continue;
    // 条件过滤后拿不到：逐只查全壶持有者，说清到底为什么用不了
    if (!cov.union.has(k)) {
      // 全壶持有者（不看材料池）
      const hs = ypHoldersOf(k);
      // 能当材料的只数 / 其中带高级的只数
      const okN = hs.filter(x => !x.why).length;
      const hiN = hs.filter(x => x.hi).length;
      // 全是魂
      const soulOnly = hs.length > 0 && hs.every(x => x.why === 'soul');
      // 原因集合
      const rs = new Set(hs.map(x => x.why).filter(Boolean));
      // 建议
      const tip = [];
      // 只在魂身上：普通词条不会随夺魂转移，鸣才有 25%
      if (soulOnly) tip.push(ypIsMing(k) ? '鸣只能靠夺魂：把带这条的魂当副灵（每次 25% 继承），或走「一键毕业」的夺魂阶段' : '魂身上的普通词条不会随夺魂转移，只能靠残页批命');
      // 有可用的但档位不够
      else if (okN > 0) tip.push(`可用 ${okN} 只都只有普通档，把这条降为普通或先用朱批升高级`);
      // 其余按原因给动作
      else {
        // 收藏
        if (rs.has('keep')) tip.push('取消收藏后才能当材料（会被消耗）');
        // 誓约
        if (rs.has('bind')) tip.push('誓约妖灵游戏里不允许炼妖');
        // 画押
        if (rs.has('lock')) tip.push('取消画押后才能当材料');
        // 种族 / 五行
        if (rs.has('race')) tip.push('取消种族 / 五行过滤');
        // 门槛
        if (rs.has('kind') || rs.has('apt') || rs.has('grow')) tip.push('放宽品阶 / 资质 / 成长门槛');
      }
      // 标题按「有没有」区分
      out.push({
        t: hs.length ? `「${ypKn(k)}」壶里有 ${hs.length} 只，但都不能当材料` : `「${ypKn(k)}」壶里没有妖灵带这条`,
        s: hs.length ? `${ypWhyBrief(hs)}${hiN ? `（其中高级 ${hiN} 只）` : ''}；${tip.join('；')}` : '全壶 0 只带这条',
        k: ypReasonDownOk(k) ? k : ''
      });
    }
  }
  // 合成不可行
  if (!D.syn.ok) out.push({ t: `定向合成不可行：${D.syn.reason}`, s: '先合成一次减少缺口，或把目标压到 3 条以内' });
  // 妖魄不够
  if (D.spId && D.soul < D.essence) out.push({ t: `妖魄不够兑换：${D.soul}/${D.essence}`, s: `还差 ${D.essence - D.soul} 妖魄；继续分解同族妖灵，或取消种族限制` });
  // 目标条数超过单次可保留上限
  const lim = D.lim || ypFuseLimit(base);
  if (base && ypT().length > lim.nEff) out.push({ t: `目标 ${ypT().length} 条，超过单次能稳定保留的 ${lim.nEff} 条`, s: `底子 ${lim.bN} 条 + 最肥材料 ${lim.mMax} 条 → 池约 ${lim.uMax} 条；权重 10% 以上的档最多保留 ${lim.nEff} 条，多轮炼妖的主灵会稳定在 4 条左右，攒不到 ${ypT().length} 条` });
  // 单只材料覆盖不足（参考信息）
  if (base && lim.cover < ypT().length) out.push({ t: `最后一步需要主灵 + 材料一次覆盖 ${ypT().length} 条，目前单只材料最多提供 ${lim.cover} 条`, s: `所以要先把其中 ${ypT().length - lim.cover} 条攒到主灵身上；可主灵每次只保留约 ${lim.nEff} 条，这就是卡点` });
  // 批命单条提升
  const gains = ypBookGain(base).filter(g => g.after > 0);
  for (const g of gains) out.push({ t: `批命「${ypKn(g.k)}」后单次概率 ${ypPct(g.before)} → ${ypPct(g.after)}`, s: `消耗 1 张残页；在「2 方案 → 批命」点一下就能升${g.needHi ? '高级' : '格'}，再回来跑` });
  // 缺的词条没有残页
  const missNow = base ? ypT().filter(k => !ypHit(base, k, YP.onlyHi)) : [];
  // 有残页的
  const withPage = D.book.filter(x => x.has);
  // 缺词条且一张残页都没有
  if (missNow.length && !withPage.length) out.push({ t: `缺的 ${missNow.length} 条词条都没有对应残页`, s: '去刷朱批残页，或改为炼妖/合成产出' });
  // 残页够但单条批命救不回来
  if (!gains.length && missNow.length > 1 && withPage.length >= missNow.length) out.push({ t: `批命可逐条补 ${missNow.length} 条，但要连续成功 ${missNow.length} 次`, s: `累计成功率约 ${ypPct(ypBookChain(base, missNow.length))}；从 ${base ? base.sk.length : 0} 条加到 ${(base ? base.sk.length : 0) + missNow.length} 条，每次失败都会顶掉一条已有词条，建议先画押保住一条` });
  // 目标压小后的真实概率
  const trims = ypTrimSuggest(base).slice(0, 2);
  for (const g of trims) out.push({ t: `把目标压到 ${g.n} 条后单次约 ${ypPct(g.p)}`, s: `建议保留：${g.keys.map(k => ypKn(k)).join('、')}；期望约 ${(1 / g.p).toFixed(1)} 次` });
  // 合成可行时给出具体三只
  if (D.syn.ok) out.push({ t: '定向合成可以 100% 收尾', s: `用 ${D.syn.best.trio.map(s => yaoName(s)).join(' / ')} 三只，自动必带 ${D.syn.best.auto.length} 条 + 手选 ${D.syn.best.manual.length} 条` });
  // 魂玉不够单次
  if (D.cost && A.yao.jade < D.cost.jade) out.push({ t: `魂玉不够一次炼妖：${A.yao.jade}/${D.cost.jade}`, s: `先攒到至少 ${D.cost.jade} 魂玉` });
  // 没有任何具体原因
  if (!out.length) out.push({ t: '勾选的方案组合在当前库存下达不成目标', s: '勾上「炼妖」兜底，或点「按推荐勾选」' });
  // 返回
  return out;
}
// 这条目标就地降为普通是否能解决：要高级，且普通残页能写 / 壶里有可用普通版
function ypReasonDownOk(k) {
  // 不需要高级就没有降档一说
  if (!k || !ypHiReq(k)) return false;
  // 普通残页够批命写进去
  if (ypPageN(k, 0) > 0) return true;
  // 壶里有能当主灵或材料的普通版
  const b = ypBase();
  // 可用池
  const list = b ? [b, ...ypMats(b)] : [];
  // 找普通版
  return list.some(s => s && s.sk.some(x => x.k === k && !x.hi));
}
// 降档后的底栏文案：按重算结果区分「已可行」与「仍不可行」
function ypDownNote(k, d) {
  // 组合是否已经可行（ypPlanData 不返回 combo，必须现算）
  const c = ypCombo(d);
  // 重算后的原因
  const nr = ypReasons(d);
  // 仍不可行：直接给下一条与做法
  if (!c.ok && nr.length) return { note: `已把「${ypKn(k)}」降为普通；仍不可行：${nr[0].t}；下一步：${nr[0].s}`, kind: 'warn' };
  // 已可行
  return { note: `已把「${ypKn(k)}」降为普通，方案已重算`, kind: 'good' };
}
// 把单条目标降为普通：语义等同目标页的手动切换，一次只降这一条
function ypDownOne(k) {
  // 降了也没用的不给降，避免白点
  if (!ypReasonDownOk(k)) return false;
  // 只动这一条
  YP.loSet.add(k); YP.hiSet.delete(k);
  // 目标档位变了，方案要重算
  ypTargetChanged();
  // 手动操作：清掉自检自动降档记录，不冒充自检
  YP.selfCheck = { downgrades: [], live: false };
  // 落盘，重开后仍生效
  ypExecSave();
  // 成功
  return true;
}
// 时间戳：20261112_2130
function ypStamp() {
  // 现在
  const d = new Date();
  // 补零
  const p = n => String(n).padStart(2, '0');
  // 返回
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}_${p(d.getHours())}${p(d.getMinutes())}`;
}
// 诊断数据：配置 + 概率中间量 + 各方案可行性 + 最近产出 + 根因
function ypDiag() {
  // 数据
  const d = ypPlanData();
  // 底子
  const base = d.base;
  // 最优材料
  const mate = d.pick ? d.pick.mate : null;
  // 单次概率中间量
  const ft = ypFuseTrace(base, mate);
  // 蒙特卡洛诊断（精确模式下为 null）
  const mcDiag = mate ? ypMCDiag(base, mate) : null;
  // 词条统计
  const stat = ypAffixStat();
  // 残页
  const pages = (A.yao && A.yao.pages) || {};
  // 宿主
  const hosts = ypHosts();
  // 选定宿主
  const host = (YP.hostId && hosts.find(x => x.id === YP.hostId)) || hosts[0] || null;
  // 种族计数
  const bySp = {};
  // 扫可用材料
  for (const s of d.cov.mats) bySp[s.sp] = (bySp[s.sp] || 0) + 1;
  // 组合结论
  const combo = ypCombo(d);
  // 推进材料排行（验证 gain 到底能不能 >1）
  const progTop = base ? ypProgressTop(base, 3) : [];
  // 一次性取最优推进材料，避免重复扫描
  const prog = base ? ypProgressMate(ypProgCfg(base)) : null;
  // 压目标后的真实概率（带期望次数）
  const trims = (base ? ypTrimSuggest(base) : []).map(x => ({ n: x.n, keys: x.keys, p: x.p, mate: x.mate, expect: Math.round(1 / x.p) }));
  // 批命缺几条
  const missN = base ? ypT().filter(k => !ypHit(base, k, YP.onlyHi)).length : 0;
  // 批命累计成功率
  const chain = base && missN > 1 ? ypBookChain(base, missN) : 0;
  // 返回
  return {
    tool: 'yao_plan_fuse',
    uiVersion: YP_VER,
    modVersion: YP_VER,
    generatedAt: new Date().toISOString(),
    game: {
      version: (typeof GAME_VER !== 'undefined' && GAME_VER) || (typeof VERSION !== 'undefined' && VERSION) || 'unknown',
      jade: A.yao.jade,
      gold: S.gold,
      cinnabar: A.yao.cinnabar || 0,
      soul: A.yao.soul || {},
      pot: A.yao.pot.length,
      cap: typeof yaoCap === 'function' ? yaoCap() : 0,
      pages: Object.keys(pages).reduce((n, k) => n + (pages[k][0] || 0) + (pages[k][1] || 0), 0),
    },
    targets: [...YP.targets].map(k => ({
      key: k,
      name: ypKn(k),
      requireHi: ypHiReq(k),
      inPot: stat.has(k) ? stat.get(k).n : 0,
      inPotHi: stat.has(k) ? stat.get(k).hi : 0,
      onBase: !!base && base.sk.some(x => x.k === k),
      union: d.cov.union.has(k),
      pages: pages[k] ? (pages[k][0] || 0) + (pages[k][1] || 0) : 0,
    })),
    settings: {
      onlyHi: YP.onlyHi,
      kindMin: YP.kindMin,
      aptMin: YP.aptMin,
      useSp: YP.useSp,
      sp: YP.sp,
      // 目标成品种族：诊断导出里也要能看出这次锁了哪个族
      spGoal: YP.spGoal,
      plans: ['sp', 'book', 'lock', 'synth', 'fuse'].reduce((o, id) => { o[id] = YP.plans.has(id); return o; }, {}),
      step: YP.step,
      limit: YP.limit,
      autoKeep: YP.autoKeep,
      sortMode: YP.sortMode,
      targetSource: YP.src,
    },
    paste: YP.pasteData ? {
      name: YP.pasteData.name,
      slot: YP.pasteData.slot,
      affixes: YP.pasteData.affixes.length,
      keys: YP.pasteData.keys,
      gems: YP.pasteData.gems,
      dup: YP.pasteData.dup,
      unknown: YP.pasteData.unknown,
      msg: YP.pasteMsg,
    } : null,
    // 宿主固有剔除：dataSource 说明这套判定是从哪儿来的
    inherent: {
      dataSource: 'items.js genItem(): it.imp 只在 t==="offhand" 生成，orb→dmgPct / quiver→ias / shield→无；职业表见 web/heroes/*.js，孟萤见 dlc/yao/envoy.js:141',
      slot: YP.pasteData ? (ypSlotOf(YP.pasteData.slot || '') || ypSlotOf(YP.pasteData.name || '')) : '',
      bname: YP.pasteData ? ypBaseName(YP.pasteData.name || YP.pasteData.slot || '') : '',
      offKind: YP.pasteData ? ypOffKind(ypBaseName(YP.pasteData.name || YP.pasteData.slot || '')) : '',
      cut: (YP.pasteCut || []).map(x => ({ k: x.k, text: x.text, why: x.why, sure: !!x.sure })),
      suspect: (YP.pasteSuspect || []).map(x => ({ k: x.k, text: x.text, why: x.why })),
    },
    capCheck: Object.assign({}, ypCapCheck(ypT())),
    base: base ? { id: base.id, name: yaoName(base), sp: base.sp, kind: base.kind, apt: base.apt, g: base.g, lock: base.lock, sk: base.sk.map(x => x.k + (x.hi ? '↑' : '')) } : null,
    host: host ? { id: host.id, name: host.name || host.bname || '', slot: host.t, ilvl: host.ilvl || 1 } : null,
    // 宿主候选：0 只 = 背包里没有可入器的白装；>0 但 host 为空 = 用户没选
    hostPool: { candidates: hosts.length, picked: YP.hostId || '', reason: hosts.length ? (YP.hostId ? '' : '有候选但未选定') : '背包里没有可入器的宿主（白装 / 无器灵 / 部位合法）' },
    materials: { usable: d.cov.mats.length, bySpecies: bySp, excludedBySpecies: !!ypSpReq() },
    // 部位预检 + 灵技/秘技共用格子预算
    slotBudget: ypSlotBudget(),
    hostSlots: ypHostSlots(),
    // 教程对齐：成长门槛 / 魂保护 / 先升高级
    growth: Object.assign({ gMin: YP.gMin, hard: YP.gHard, allowSoul: YP.allowSoul, scoreMode: YP.scoreMode, allowCoverLoss: YP.allowCoverLoss }, ypPoolStat()),
    bookUpgrade: ypBookUp(base),
    ling: base ? { pow: ypLingPow(base), lingF: 1 + ypLingPow(base) / 100, plusM15: ypPlusM(15) } : null,
    fuse: {
      mateId: mate ? mate.id : null,
      p: d.p,
      // 概率算法：exact = 精确超几何；mc = 池超过上限后的蒙特卡洛
      approxMethod: mate ? ypProbMethod(base, mate) : 'n/a',
      // 蒙特卡洛统计量：mcRuns 抽样次数 / mcSE 标准误（0~1） / mcP 抽样概率
      mcRuns: mcDiag ? mcDiag.runs : 0,
      mcSE: mcDiag ? mcDiag.se : 0,
      mcP: mcDiag ? mcDiag.p : 0,
      expect: d.need,
      cost: d.cost,
      trace: ft,
      limit: d.lim,
      targetCount: ypT().length,
      cover: d.lim.cover,
      fallback: d.p > 0 ? '' : (d.cov.lack.length ? '全壶并集缺目标，无法靠轮次合并' : (ypT().length > d.lim.nEff ? `目标条数 ${ypT().length} > 单次稳定保留 ${d.lim.nEff}，多轮攒不起来` : '单步凑不齐，走分步合并（先补缺口）')),
      progressMate: prog ? { id: prog.mate.id, gain: prog.gain } : null,
      // 推进材料前三名：gain 恒为 1 说明材料词条太散，一次只能补一条
      progressTop: progTop,
      progressGainMax: progTop.length ? progTop[0].gain : 0,
      trim: trims,
    },
    runState: {
      // 炼妖是否在跑
      running: YP.running,
      // 本轮次数
      attempts: YP.attempts,
      // 次数上限
      limit: YP.limit,
      // 本段已炼次数
      segDone: YP.segDone,
      // 本轮最多命中条数
      bestHit: YP.best,
      // 连续没进展次数
      stall: YP.stall,
      // 批命直写预算张数（0 = 没在写）
      bw: YP.bw,
      // 批命直写已写张数
      bwN: YP.bwN,
      // 本轮用魂玉换普通残页的张数与消耗
      pageBuy: { n: YP.pageBuy.n, jade: YP.pageBuy.jade },
      // 定时器只导出是否存在与间隔，不导出函数本身；loop 指明是哪条链
      timer: { on: !!(YP.timer || YP.bw > 0), ms: 0, loop: YP.timer ? 'fuse' : (YP.bw > 0 ? 'book' : 'none') },
      // 当前状态说明与颜色
      note: YP.note,
      noteKind: YP.noteKind,
    },
    guard: {
      on: YP.guard.on,
      jade: YP.guard.jade,
      gold: YP.guard.gold,
      cinnabar: YP.guard.cinnabar,
      stall: YP.guard.stall,
      wouldTrigger: !YP.guard.on ? '' : (A.yao.jade <= YP.guard.jade ? '魂玉低于下限' : (S.gold <= YP.guard.gold ? '金币低于下限' : (YP.guard.cinnabar > 0 && YP.plans.has('lock') && (A.yao.cinnabar || 0) < YP.guard.cinnabar ? '朱砂低于下限' : ''))),
    },
    bookChain: missN > 1 ? {
      missing: missN,
      pages: d.book.filter(x => x.has).length,
      // 现有残页总数（够不够刷完这一串）
      owned: Object.keys(pages).reduce((n, k) => n + (pages[k][0] || 0) + (pages[k][1] || 0), 0),
      chance: chain,
      // 期望批命次数（每次吃 1 张残页）
      expect: chain > 0 ? Math.round(1 / chain) : 0,
      // 这条估算只乘了「加格率」，没算「加出来正好是要的那条」，所以是乐观下界
      note: '这是旧口径（按连续成功连乘），仅作对照；真实机制是条数只增不减，见 bookRatchet',
    } : null,
    // 批命直写的真实期望：失败只替换一条，条数不变
    bookRatchet: d.ratchet ? {
      ok: d.ratchet.ok,
      why: d.ratchet.why,
      pages: d.ratchet.pages,
      p50: d.ratchet.p50,
      p90: d.ratchet.p90,
      cap: d.ratchet.cap,
      room: d.ratchet.room,
      mi: d.ratchet.mi,
      start: d.ratchet.start,
      need: d.ratchet.need,
      stock: ypPageStock(),
      // 未画押条数：画押的那条不会被顶掉，其余都可能被替换
      unlocked: d.base ? d.base.sk.filter(x => x.k !== d.base.lock).length : 0,
      // 只剩 1 条未画押时的边界警告（与 5.2 ⑦ 对应）
      unlockedWarn: (ypBookPlan(d.base) || {}).warn || '',
    } : null,
    // 底子路线建议（与 5.2 ⑥ 对应）：魂底子重合度与省下的高级残页
    baseAdv: (() => {
      // 复用同一套判定
      const a = ypBaseAdv();
      // 没底子
      if (!a) return null;
      // 返回
      return { soul: a.soul, soulOverlap: a.soulOverlap, soulPagesSaved: a.hi, upCost: a.upCost, recommend: a.soul ? a.soulOk : true };
    })(),
    plans: {
      sp: { on: YP.plans.has('sp'), spId: d.spId, soul: d.soul, need: d.essence },
      book: d.book.map(x => ({ key: x.key || x.k, name: ypKn(x.k), hasPage: x.has, needHi: x.needHi, onBase: x.cur })),
      lock: { on: YP.plans.has('lock'), pick: d.lock, jade: A.yao.jade, cinnabar: A.yao.cinnabar || 0 },
      synth: { on: YP.plans.has('synth'), ok: d.syn.ok, reason: d.syn.reason, cost: d.scost, candidates: d.cov.mats.length, autoNeeded: Math.max(0, ypT().length - 3) },
      fuse: { on: YP.plans.has('fuse'), p: d.p, mats: d.mats },
    },
    synthDetail: d.syn.best ? {
      ok: d.syn.ok,
      // true = 只是「最接近」的参考组合，不满足手选上限，不能当真执行
      near: !!d.syn.best.near,
      manualMax: 3,
      ids: d.syn.best.trio.map(s => s.id),
      auto: d.syn.best.auto,
      manual: d.syn.best.manual,
      autoCount: d.syn.best.auto.length,
      manualCount: d.syn.best.manual.length,
      unionSize: new Set(d.syn.best.trio.flatMap(m => m.sk.map(x => x.k))).size,
      candidates: A.yao.pot.filter(s => !s.keep && !s.bind && !(typeof yaoIsSoul === 'function' && yaoIsSoul(s)) && ypRaceOk(s)).length,
      spId: d.syn.best.spId,
    } : { ok: false, reason: d.syn.reason },
    combo,
    reasons: ypReasons(d),
    history: YP.trace.slice(-20),
    lastResult: YP.result ? { id: YP.result.child.id, matched: YP.result.matched, reason: YP.result.reason, attempts: YP.result.attempts, missing: YP.result.missing } : null,
    rootCause: 'v2.2.0–v2.4.1 的六处判定修正（单步 p=0 短路、并集覆盖只是必要条件、平手按池最小、批命优先、modVersion 硬编码、话术与 near 标记）已移入 docs/炼妖方案说明 的版本历史，本字段不再重复长文。',
  };
}
// 导出诊断：优先写日志目录 → 下载 → 剪贴板
function ypDiagSave() {
  // 内容
  const text = JSON.stringify(ypDiag(), null, 2);
  // 文件名
  const name = 'yao_diag_' + ypStamp() + '.json';
  // 落地说明
  let where = '';
  // 1. 直接写 %APPDATA%\IdleAbyssPrincesses\logs
  try {
    // 取 require
    const req = typeof require === 'function' ? require : (typeof window !== 'undefined' && window.require ? window.require : null);
    // 有 node 能力
    if (req && typeof process !== 'undefined' && process.env) {
      // 模块
      const fs = req('fs'), path = req('path'), os = req('os');
      // 应用目录
      const root = process.env.APPDATA || path.join(os.homedir(), 'AppData', 'Roaming');
      // 日志目录
      const dir = path.join(root, 'IdleAbyssPrincesses', 'logs');
      // 建目录
      fs.mkdirSync(dir, { recursive: true });
      // 文件路径
      const file = path.join(dir, name);
      // 写文件
      fs.writeFileSync(file, text, 'utf8');
      // 记录位置
      where = '已写入 ' + file;
    }
  } catch (e) {
    // 写不了就走下一步
    where = '';
  }
  // 2. Blob 下载
  if (!where) {
    try {
      // 内容
      const blob = new Blob([text], { type: 'application/json' });
      // 临时地址
      const url = URL.createObjectURL(blob);
      // 造链接
      const a = document.createElement('a');
      // 指向内容
      a.href = url;
      // 文件名
      a.download = name;
      // 挂上再点
      document.body.appendChild(a);
      // 触发下载
      a.click();
      // 摘掉
      if (a.remove) a.remove(); else document.body.removeChild(a);
      // 释放
      setTimeout(() => URL.revokeObjectURL(url), 4000);
      // 记录位置
      where = '已下载到系统下载目录：' + name;
    } catch (e) {
      // 下载不行就下一步
      where = '';
    }
  }
  // 3. 剪贴板
  if (!where) {
    try {
      // 剪贴板
      const nav = typeof navigator !== 'undefined' ? navigator : null;
      // 新 API
      if (nav && nav.clipboard && nav.clipboard.writeText) nav.clipboard.writeText(text);
      // 老 API
      else {
        // 临时文本框
        const ta = document.createElement('textarea');
        // 内容
        ta.value = text;
        // 挂上
        document.body.appendChild(ta);
        // 选中
        ta.select();
        // 复制
        document.execCommand('copy');
        // 摘掉
        if (ta.remove) ta.remove(); else document.body.removeChild(ta);
      }
      // 记录
      where = '已复制到剪贴板（' + name + '），请粘贴保存';
    } catch (e) {
      // 全都不行
      where = '导出失败：' + ((e && e.message) || e);
    }
  }
  // 记到状态里
  YP.diag = where;
  // 说明
  YP.note = where;
  // 颜色
  YP.noteKind = where.indexOf('导出失败') === 0 ? 'bad' : 'good';
  // 重画
  ypRender();
}

// 方案行
function ypPlanRow(id, name, badge, desc) {
  // 是否勾选
  const on = YP.plans.has(id);
  // 返回
  return `<div class="plan${on ? '' : ' off'}"><div class="t"><label class="sw"><input type="checkbox" data-yp="plan" data-v="${id}"${on ? ' checked' : ''}> ${name}</label>${badge}</div><div class="d">${desc}</div></div>`;
}
/* ---------- 配置持久化 / 导入 / 对比 ---------- */
// localStorage key
const YP_CFG = 'yfp_cfg_v1';
// 读配置
function ypCfg() {
  // 默认（cfgVer 2：魂默认保护）
  const def = { presets: [], guard: null, lastRun: null, scoreMode: 'growth', allowCoverLoss: true, onlyHi: true, allowSoul: false, cfgVer: 2, autoBookUp: true, autoBookWrite: true, autoSoul: true, autoPageBuy: false, estPlus: true, estAbyss: true, autoDown: true, loSet: [], hiSet: [], tgtMaxBasic: 12, tgtMaxMi: 4, riftFloor: 0, ultraCount: 1, ultraContFail: true, ultraSkipStory: true, collectMin: 10 };
  try {
    // 没有 storage
    if (typeof localStorage === 'undefined') return def;
    // 原始值
    const raw = localStorage.getItem(YP_CFG);
    // 没有
    if (!raw) return def;
    // 解析
    const o = JSON.parse(raw);
    // 兜底结构
    return {
      // 预设
      presets: Array.isArray(o && o.presets) ? o.presets : [],
      // 安全阀
      guard: (o && o.guard) || null,
      // 上次跑到哪（只存 id / 目标，进度按读档后的妖灵实时算）
      lastRun: (o && o.lastRun && o.lastRun.baseId) ? o.lastRun : null,
      // 选材估值口径：growth 成长优先 / legacy 旧口径
      scoreMode: (o && o.scoreMode === 'legacy') ? 'legacy' : 'growth',
      // 是否允许为成长少命中一条目标：存过就尊重，没存过用推荐默认（开）
      allowCoverLoss: typeof (o && o.allowCoverLoss) === 'boolean' ? o.allowCoverLoss : true,
      // 新勾选词条默认高级：存过就尊重，没存过用推荐默认（开）
      onlyHi: typeof (o && o.onlyHi) === 'boolean' ? o.onlyHi : true,
      // 魂可当炼妖材料：默认保护；存过就尊重，没存过用新默认（关）
      allowSoul: typeof (o && o.allowSoul) === 'boolean' ? o.allowSoul : false,
      // 配置版本：0/1 为老配置，2 起为魂默认保护的版本
      cfgVer: typeof (o && o.cfgVer) === 'number' ? o.cfgVer : 0,
      // 批命前自动升高级
      autoBookUp: typeof (o && o.autoBookUp) === 'boolean' ? o.autoBookUp : true,
      // 批命直写自动开写
      autoBookWrite: typeof (o && o.autoBookWrite) === 'boolean' ? o.autoBookWrite : true,
      // 开跑前自动用妖魄补该族妖灵
      autoSoul: typeof (o && o.autoSoul) === 'boolean' ? o.autoSoul : true,
      // 批命缺普通残页时自动用魂玉换（默认关）
      autoPageBuy: (o && o.autoPageBuy) === true,
      // 入器预览的强化 / 深渊加成（默认都勾）
      estPlus: typeof (o && o.estPlus) === 'boolean' ? o.estPlus : true,
      estAbyss: typeof (o && o.estAbyss) === 'boolean' ? o.estAbyss : true,
      // 开跑前自检自动降档
      autoDown: typeof (o && o.autoDown) === 'boolean' ? o.autoDown : true,
      // 逐条档位（自检降档要能跨面板重开生效）
      loSet: Array.isArray(o && o.loSet) ? o.loSet.filter(x => typeof x === 'string') : [],
      hiSet: Array.isArray(o && o.hiSet) ? o.hiSet.filter(x => typeof x === 'string') : [],
      // 目标成品种族（成品必须是指定种族，会驱动底子 / 材料筛选）
      spGoal: typeof (o && o.spGoal) === 'string' ? o.spGoal : '',
      // 目标上限：普通词条 / 秘技（不写死，允许配置更小）
      tgtMaxBasic: Math.min(12, Math.max(1, Math.floor(+(o && o.tgtMaxBasic) || 12))),
      tgtMaxMi: Math.min(4, Math.max(1, Math.floor(+(o && o.tgtMaxMi) || 4))),
      // 秘境默认层数：0 = 按目标神兽最佳层
      riftFloor: Math.min(999, Math.max(0, Math.floor(+(o && o.riftFloor) || 0))),
      // 终焉自动循环轮数：0 = 持续到手动停
      ultraCount: Math.min(999, Math.max(0, Math.floor(+(o && o.ultraCount) || 0))),
      // 终焉自动循环：失败也继续
      ultraContFail: typeof (o && o.ultraContFail) === 'boolean' ? o.ultraContFail : true,
      // 终焉自动循环：自动跳过剧情（首通结局保留）
      ultraSkipStory: typeof (o && o.ultraSkipStory) === 'boolean' ? o.ultraSkipStory : true,
      // 自动凑齐复查间隔（分钟）
      collectMin: Math.min(60, Math.max(1, Math.floor((o && o.collectMin) || 10))),
    };
  } catch (e) {
    // 出错返回默认
    return def;
  }
}
// 写配置
function ypCfgSet(o) {
  try {
    // 没有 storage
    if (typeof localStorage === 'undefined') return;
    // 写
    localStorage.setItem(YP_CFG, JSON.stringify(o));
  } catch (e) {
    // 写不了就算了
  }
}
// 目标签名：每条词条 + 它的实际档位；确认与续跑共用同一套
// 新增 / 删除 / 替换词条都会改变签名，任一条档位变化也会改变；只切全局开关不会
function ypTargetSig(keys, onlyHi, lo, hi) {
  // 逐条档位集合
  const L = lo instanceof Set ? lo : new Set(lo || []);
  // 高级档位集合
  const H = hi instanceof Set ? hi : new Set(hi || []);
  // 关键词列表（兼容 Set 与数组）
  const arr = Array.isArray(keys) ? keys.slice() : [...(keys || [])];
  // 排序后逐条带上档位，顺序无关
  return arr.sort().map(k => {
    // 秘技没有高级
    if (ypIsMi(k)) return `${k}:l`;
    // 实际是否要高级
    const isHi = onlyHi ? !L.has(k) : H.has(k);
    // 词条 + 档位
    return `${k}${isHi ? ':h' : ':l'}`;
  }).join(',');
}
// 续跑：记下本轮起点（只存 id / 目标 / 只认高级，不存妖灵快照）
function ypRunSave(base, targets) {
  // 没底子
  if (!base) return;
  // 配置
  const c = ypCfg();
  // 记录
  c.lastRun = { baseId: base.id, targets: [...(targets || YP.targets)], onlyHi: !!YP.onlyHi, lo: [...YP.loSet], hi: [...YP.hiSet], ts: Date.now() };
  // 落盘
  ypCfgSet(c);
}
// 清掉续跑记录
function ypRunClear() {
  // 配置
  const c = ypCfg();
  // 已经没有
  if (!c.lastRun) return;
  // 清
  c.lastRun = null;
  // 落盘
  ypCfgSet(c);
}
// 壶里最接近完成的半成品：排除魂、排除自带非目标秘技、必须放得下当前目标
function ypResumeBest() {
  // 目标
  const T = ypT();
  // 没目标
  if (!T.length) return null;
  // 上次记录
  const rec = ypCfg().lastRun;
  // 上次 id
  const recId = (rec && rec.baseId) || '';
  // 候选
  const list = [];
  // 遍历已通过「放得下」筛选的底子
  for (const s of ypBases()) {
    // 魂不能当主灵
    if (ypIsSoul(s)) continue;
    // 自带非目标秘技：按选材口径直接排除
    if (ypBaseForeignMi(s, T)) continue;
    // 命中数
    const hit = T.filter(k => ypHit(s, k, YP.onlyHi)).length;
    // 一条没写 / 已经完成，都不需要续跑
    if (hit <= 0 || hit >= T.length) continue;
    // 还缺的
    const miss = T.filter(k => !ypHit(s, k, YP.onlyHi));
    // 加入候选
    list.push({ s, hit, total: T.length, miss });
  }
  // 没候选
  if (!list.length) return null;
  // 最接近完成优先；同分优先上次那只，再优先格子少的
  list.sort((a, b) => (b.hit - a.hit)
    || ((a.s.id === recId) ? -1 : (b.s.id === recId ? 1 : 0))
    || ((a.s.sk || []).length - (b.s.sk || []).length)
    || (a.s.id < b.s.id ? -1 : 1));
  // 返回最接近的
  return list[0];
}
// 续跑信息：进度必须按读档后妖灵的实际状态算，不用面板旧快照
function ypResumeInfo() {
  // 记录
  const rec = ypCfg().lastRun;
  // 没有记录
  if (!rec || !rec.baseId || !Array.isArray(rec.targets) || !rec.targets.length) return null;
  // 找妖灵：读档 / 换角后可能已经不在了
  const s = typeof yaoFind === 'function' ? yaoFind(rec.baseId) : null;
  // 不在了就不提供续跑
  if (!s) return null;
  // 自带非目标秘技的底子不自动续跑（和选材口径一致）
  if (ypBaseForeignMi(s, YP.targets.size ? [...YP.targets] : rec.targets)) return null;
  // 当前目标（可能已被用户改过）
  const cur = [...YP.targets];
  // 上次的目标
  const old = rec.targets;
  // 交集（按词条 key，不含档位）
  const inter = old.filter(k => cur.indexOf(k) >= 0);
  // 交集太少视作换了一套目标：至少 2 条，且不低于旧目标的 30%
  if (cur.length && (inter.length < 2 || inter.length / old.length < .3)) return null;
  // 统计口径：优先当前目标，当前为空才退回上次的
  const use = cur.length ? cur : old;
  // 当前目标用当前的档位，退回上次目标时用记录里的档位
  const useCur = cur.length > 0;
  // 逐条档位集合
  const L = useCur ? YP.loSet : new Set(rec.lo || []);
  // 高级档位集合
  const H = useCur ? YP.hiSet : new Set(rec.hi || []);
  // 全局只作默认：当前目标看当前开关，上次目标看记录开关
  const onlyHi = useCur ? YP.onlyHi : !!rec.onlyHi;
  // 这条实际是否要高级
  const needHi = k => ypIsMi(k) ? false : (onlyHi ? !L.has(k) : H.has(k));
  // 当前实际带了几条
  const hit = use.filter(k => s.sk.some(x => x.k === k && (!needHi(k) || x.hi))).length;
  // 一条没写或已经齐了都不需要续跑
  if (!hit || hit >= use.length) return null;
  // 目标签名：和批命确认同一套（词条 + 实际档位），只改档位也算变过
  const curSig = ypTargetSig(cur, YP.onlyHi, YP.loSet, YP.hiSet);
  // 上次记录的签名
  const recSig = ypTargetSig(old, !!rec.onlyHi, rec.lo, rec.hi);
  // 是否变过
  const changed = useCur && curSig !== recSig;
  // 新增的词条数（用于区分「条数变化」与「只改档位」）
  const addN = cur.filter(k => old.indexOf(k) < 0).length;
  // 删除的词条数
  const delN = old.filter(k => cur.indexOf(k) < 0).length;
  // 单条实际档位：1 高级 / 0 普通
  const tierOf = (k, only, l, h) => ypIsMi(k) ? 0 : ((only ? !l.has(k) : h.has(k)) ? 1 : 0);
  // 记录里的档位集合
  const recL = new Set(rec.lo || []);
  // 记录里的高级集合
  const recH = new Set(rec.hi || []);
  // 两边都有的词条里，档位不同的条数
  const tierN = cur.filter(k => old.indexOf(k) >= 0 && tierOf(k, YP.onlyHi, YP.loSet, YP.hiSet) !== tierOf(k, !!rec.onlyHi, recL, recH)).length;
  // 返回（lo / hi / onlyHi 是「继续」时要恢复的那一套）
  return { s, hit, total: use.length, rec, use, changed, oldN: old.length, curN: cur.length, addN, delN, tierN, lo: [...L], hi: [...H], onlyHi };
}
// 续跑点击前的实时校验：返回具体问题，空串表示可以继续
function ypResumeFail() {
  // 记录
  const rec = ypCfg().lastRun;
  // 没记录
  if (!rec || !rec.baseId) return '没有可续跑的记录';
  // 实时找妖灵
  const s = typeof yaoFind === 'function' ? yaoFind(rec.baseId) : null;
  // id 不在壶里
  if (!s) return '底子已不在壶中，本轮无法继续';
  // 记录里的普通档集合
  const L = new Set(rec.lo || []);
  // 记录里的高级档集合
  const H = new Set(rec.hi || []);
  // 当前目标优先，当前为空才看记录
  const useCur = YP.targets.size > 0;
  // 参与校验的目标
  const use = useCur ? [...YP.targets] : (rec.targets || []);
  // 普通档集合
  const lo = useCur ? YP.loSet : L;
  // 高级档集合
  const hi = useCur ? YP.hiSet : H;
  // 全局开关：当前目标看当前值
  const onlyHi = useCur ? YP.onlyHi : !!rec.onlyHi;
  // 这条是否要高级（逐条档位优先）
  const needHi = k => ypIsMi(k) ? false : (onlyHi ? !lo.has(k) : hi.has(k));
  // 目标是否都已在身上
  const done = use.length > 0 && use.every(k => s.sk.some(x => x.k === k && (!needHi(k) || x.hi)));
  // 已补齐
  if (done) return '该底子已补齐';
  // 可以继续
  return '';
}
// 预设列表
function ypPresets() {
  // 返回
  return ypCfg().presets || [];
}
// 保存当前为预设
function ypPresetAdd(name) {
  // 名字
  const n = String(name || '').trim();
  // 空名字
  if (!n) { YP.note = '先填一个预设名'; YP.noteKind = 'bad'; ypRender(); return; }
  // 现有配置
  const c = ypCfg();
  // 快照：词条 + 附加条件 + 方案勾选（不存 onlyHi：全局开关是用户偏好，载入时也不恢复，见 ypPresetLoad）
  const snap = { name: n, targets: [...YP.targets], lo: [...YP.loSet], hi: [...YP.hiSet], kindMin: YP.kindMin, aptMin: YP.aptMin.slice(), useSp: YP.useSp, sp: YP.sp, spGoal: YP.spGoal, plans: [...YP.plans] };
  // 同名位置
  const i = c.presets.findIndex(p => p.name === n);
  // 同名覆盖
  if (i >= 0) c.presets[i] = snap; else c.presets.push(snap);
  // 写回
  ypCfgSet(c);
  // 选中
  YP.presetSel = String(i >= 0 ? i : c.presets.length - 1);
  YP.presetName = n;
  // 说明
  YP.note = `已保存预设「${n}」`; YP.noteKind = 'good';
  // 重画
  ypRender();
}
// 载入预设
function ypPresetLoad() {
  // 全部
  const list = ypPresets();
  // 选中项
  const p = list[+YP.presetSel];
  // 没选
  if (!p) { YP.note = '先选一个预设'; YP.noteKind = 'bad'; ypRender(); return; }
  // 目标
  const clip = ypTgtClip(p.targets || []);
  // 硬裁后写入
  YP.targets = new Set(clip.keep);
  // 超上限的明确提示
  if (clip.skip.length) {
    // 说明
    YP.note = `预设超出目标上限（普通 ${clip.limits.basic} / 秘技 ${clip.limits.mi}），已忽略 ${clip.skip.length} 条`;
    // 颜色
    YP.noteKind = 'warn';
  }
  // 记来源
  YP.src = 'preset';
  // 附加条件
  // 全局「只认高级」是用户偏好，不由预设改写；只恢复目标与逐条档位
  // 逐条档位
  YP.loSet = new Set(Array.isArray(p.lo) ? p.lo : []);
  YP.hiSet = new Set(Array.isArray(p.hi) ? p.hi : []);
  YP.kindMin = Number.isFinite(+p.kindMin) ? +p.kindMin : -1;
  YP.aptMin = Array.isArray(p.aptMin) ? p.aptMin.slice(0, 3) : [0, 0, 0];
  // 资质下限随预设变化，最优材料缓存作废
  ypBestCk = ''; ypBestVal = null;
  YP.useSp = !!p.useSp;
  YP.sp = p.sp || '';
  // 目标成品种族：预设里存过就恢复（强制底子 / 材料同族）
  YP.spGoal = typeof p.spGoal === 'string' ? p.spGoal : '';
  // 方案勾选
  YP.plans = new Set(p.plans || ['sp', 'book', 'lock', 'synth', 'fuse']);
  // 底子与宿主保持不动（需求要求）
  // 清模拟、展开与后续 done 标记
  ypTargetChanged();
  YP.why = false;
  // 说明
  YP.note = `已载入预设「${p.name}」`; YP.noteKind = 'good';
  // 预设带的逐条档位也要落盘（档位现在会持久化）
  ypExecSave();
  // 重画
  ypRender();
}
// 删除选中预设
function ypPresetDel() {
  // 全部
  const list = ypPresets();
  // 选中项
  const i = +YP.presetSel;
  // 没选
  if (!list[i]) { YP.note = '先选一个预设'; YP.noteKind = 'bad'; ypRender(); return; }
  // 配置
  const c = ypCfg();
  // 名字
  const name = list[i].name;
  // 删
  c.presets.splice(i, 1);
  // 写回
  ypCfgSet(c);
  // 清选择
  YP.presetSel = '';
  // 说明
  YP.note = `已删除预设「${name}」`; YP.noteKind = 'good';
  // 重画
  ypRender();
}
// 保存安全阀
function ypGuardSave() {
  // 配置
  const c = ypCfg();
  // 只存安全阀
  c.guard = { on: YP.guard.on, jade: YP.guard.jade, gold: YP.guard.gold, cinnabar: YP.guard.cinnabar, stall: YP.guard.stall };
  // 写回
  ypCfgSet(c);
}
// 保存执行类开关（只认高级 / 魂 / 自动升高级 / 自动开写）
function ypExecSave() {
  // 配置
  const c = ypCfg();
  // 逐项写回
  c.onlyHi = YP.onlyHi; c.allowSoul = YP.allowSoul; c.autoBookUp = YP.autoBookUp; c.autoBookWrite = YP.autoBookWrite;
  // 自动用妖魄补该族妖灵
  c.autoSoul = YP.autoSoul;
  // 批命缺普通残页时自动用魂玉换
  c.autoPageBuy = YP.autoPageBuy;
  // 入器预览的强化 / 深渊加成
  c.estPlus = YP.estPlus; c.estAbyss = YP.estAbyss;
  // 开跑前自检自动降档
  c.autoDown = YP.autoDown;
  // 配置版本：老配置读入时已按新默认保护魂
  c.cfgVer = 2;
  // 逐条档位（自检降档要能跨面板重开生效；预设与续跑记录各自显式写入，不受这里影响）
  c.loSet = [...YP.loSet];
  c.hiSet = [...YP.hiSet];
  // 目标成品种族：跨面板重开仍生效
  c.spGoal = YP.spGoal;
  // 目标条数上限
  c.tgtMaxBasic = YP.tgtMaxBasic;
  c.tgtMaxMi = YP.tgtMaxMi;
  // 秘境默认层数
  c.riftFloor = YP.riftFloor;
  // 终焉循环轮数 / 失败继续
  c.ultraCount = YP.ultra.count;
  c.ultraContFail = YP.ultra.contFail;
  // 自动跳过剧情
  c.ultraSkipStory = YP.ultra.skipStory;
  // 自动凑齐复查间隔
  c.collectMin = YP.collectMin;
  // 落盘
  ypCfgSet(c);
}
// 保存选材策略（口径 + 是否允许少命中）
function ypScoreSave() {
  // 配置
  const c = ypCfg();
  // 口径
  c.scoreMode = YP.scoreMode;
  // 覆盖容忍
  c.allowCoverLoss = YP.allowCoverLoss;
  // 写回
  ypCfgSet(c);
}
// 记一条产出摘要（只留 20 条）
function ypTrace(s, matched) {
  // 空
  if (!s) return;
  // 记一条
  YP.trace.push({ serial: YP.serial, id: s.id, kind: s.kind, matched: !!matched, sk: s.sk.map(x => x.k + (x.hi ? '↑' : '')) });
  // 超了就丢最早
  if (YP.trace.length > 20) YP.trace.shift();
}
// 当前穿戴的同部位装备
function ypWorn(slot) {
  // IAP 不可用
  if (typeof IAP === 'undefined' || !IAP || typeof IAP.equipment !== 'function') return null;
  try {
    // 全部装备
    const eq = IAP.equipment() || {};
    // 戒指两个位
    if (slot === 'ring') return eq.ring1 || eq.ring2 || null;
    // 其余同名
    return eq[slot] || null;
  } catch (e) {
    // 出错当没有
    return null;
  }
}
// 入器预览：按宿主 ilvl 算词条值，并与当前同部位装备对比
function ypCompare(host, spirit) {
  // 缺参数
  if (!host || !spirit) return null;
  // 当前穿戴
  const worn = ypWorn(host.t);
  // 入器后的词条值
  const next = ypPreview(spirit, host);
  // 当前器灵词条值
  const old = [];
  // 有器灵才比
  if (worn && worn.ling && Array.isArray(worn.ling.sk)) {
    // 逐条
    for (const x of worn.ling.sk) {
      // 算值
      let v = 0;
      try { v = yaoLine(x, worn.ling, worn.ilvl || 1).v; } catch (e) { v = 0; }
      // 记下来
      old.push({ k: x.k, hi: x.hi, v });
    }
  }
  // 目标词条逐条对照
  const rows = ypT().map(k => {
    // 新值
    const a = next.find(x => x.k === k);
    // 旧值
    const b = old.find(x => x.k === k);
    // 返回
    return { k, next: a ? a.v : 0, now: b ? b.v : 0 };
  });
  // 总值
  const sumNext = next.reduce((n, x) => n + x.v, 0);
  // 旧总值
  const sumOld = old.reduce((n, x) => n + x.v, 0);
  // 返回
  return { worn, rows, next, old, sumNext, sumOld, better: sumNext >= sumOld };
}
/* ---------- 粘贴装备文本 ---------- */
// 词条名 → 内部 key（AFF 现算，DLC 加的也认；壶里妖灵 sk / 残页表里的特殊词条靠 yaoSkName 反查）
function ypAffByName() {
  // 结果
  const m = new Map();
  // 记一个名字：完整名 + 去空白别名（粘贴解析会把空白全去掉）
  const put = (n, k, short) => {
    // 空名 / 名就是 key：不记
    if (!n || n === k) return;
    // 完整名（先到先得，不覆盖 AFF 的权威映射）
    if (!m.has(n)) m.set(n, k);
    // 去空白别名
    const ns = n.replace(/\s+/g, '');
    // 与完整名不同才记
    if (ns !== n && !m.has(ns)) m.set(ns, k);
    // 需要短名时：取最后一个「· / ・ / :」之后的部分（如「化页·触发 → 冰霜」→「触发 → 冰霜」）
    if (!short) return;
    // 短名
    const s2 = n.split(/[·・:：]/).pop().trim();
    // 短名有效且与完整名不同才记
    if (!s2 || s2 === n) return;
    // 完整短名
    if (!m.has(s2)) m.set(s2, k);
    // 去空白短名
    const s3 = s2.replace(/\s+/g, '');
    // 与短名不同才记
    if (s3 !== s2 && !m.has(s3)) m.set(s3, k);
  };
  // 普通词条表
  if (typeof AFF !== 'undefined') {
    // 逐个
    for (const k of Object.keys(AFF)) {
      // 词条
      const a = AFF[k];
      // 有名字才记
      if (!a || !a.n) continue;
      // AFF 权威，直接覆盖
      m.set(a.n, k);
      // 去空白别名
      const ns = a.n.replace(/\s+/g, '');
      // 与完整名不同才记
      if (ns !== a.n) m.set(ns, k);
    }
  }
  // 壶里妖灵 sk 里的特殊词条（鸣 / 契 / 词条化 / 拓印 / 诀等 x: 前缀），用游戏 yaoSkName 反查中文名
  if (typeof A !== 'undefined' && A.yao && Array.isArray(A.yao.pot)) {
    // 逐只妖灵
    for (const s of A.yao.pot) {
      // 没词条跳过
      if (!s || !Array.isArray(s.sk)) continue;
      // 逐条
      for (const x of s.sk) {
        // 没 key 跳过
        if (!x || !x.k) continue;
        // 取中文名并注册（含短名）
        put(ypKn(x.k), x.k, true);
      }
    }
  }
  // 残页表里的词条（化页 / 契页 / 变页等，壶里不一定有妖灵带），同样反查中文名
  if (typeof A !== 'undefined' && A.yao && A.yao.pages) {
    // 逐 key
    for (const k of Object.keys(A.yao.pages)) {
      // 诀页 / 术页是改已有诀用的，不是能写上去的词条，跳过
      if (/^j[ts]:/.test(k)) continue;
      // 反查名字并注册
      put(ypKn(k), k, true);
    }
  }
  // 诀词条（x:j.时机.术）：从游戏 YAO_MI 枚举，只注册当前能凑出来的，让粘贴「+施放技能时 · 火雨」或短名「+火雨」能反查到 key
  for (const k of ypAllJueKeys()) {
    // 没来源的不注册（粘进来也写不上去）
    if (!ypJueHasSource(k)) continue;
    // 注册全名 + 去空白别名 + 短名（「·」后的术名，如「火雨」）
    put(ypKn(k), k, true);
  }
  // 鸣（x:m.*）：残页里永远没有、只出在魂身上，壶里没魂也必须能按名字反查，否则「鸣十三」这类整段粘贴认不出来
  for (const k of ypAllMingKeys()) {
    // 全名（「鸣十三」）
    put(ypKn(k), k, true);
    // 短名：去掉开头的「鸣」（「十三」）
    const nm = String(ypKn(k) || '');
    // 够长且确实以「鸣」开头
    if (nm.length > 1 && nm.charAt(0) === '鸣') {
      // 去前缀短名（不覆盖已有映射，避免撞普通词条名）
      if (!m.has(nm.slice(1))) m.set(nm.slice(1), k);
    }
  }
  // 常见别名
  m.set('伤害', 'dmgPct');
  m.set('主属性', 'main');
  m.set('全元素伤害', 'ele');
  // 返回
  return m;
}
// 解析粘贴的装备描述
function ypPasteParse(text) {
  // 行
  const lines = String(text || '').split(/\r?\n/).map(s => s.trim()).filter(Boolean);
  // 结果
  const out = { name: '', slot: '', affixes: [], gems: [], unknown: [], keys: [], dup: [] };
  // 反查表
  const names = ypAffByName();
  // 已出现过的 key
  const seen = new Set();
  // 头部行序号（0 名称 / 1 部位）
  let head = 0;
  // 逐行
  for (const raw of lines) {
    // 宝石 / 镶嵌：带冒号且不以数字开头
    if (/[:：]/.test(raw) && !/^[+＋-]?\s*[0-9]/.test(raw)) {
      // 拆名字与数值
      const p = raw.split(/[:：]/);
      // 记一条
      out.gems.push({ name: (p[0] || '').trim(), text: raw });
      // 下一行
      continue;
    }
    // 词条：+90% 伤害 / +263 主属性
    const m = raw.match(/^[+＋-]?\s*([0-9]+(?:\.[0-9]+)?)\s*%?\s*(.+)$/);
    // 命中词条
    if (m) {
      // 去掉括号注释与空白
      const label = m[2].replace(/[（(].*?[)）]/g, '').replace(/\s+/g, '').trim();
      // 反查 key
      const key = names.get(label) || '';
      // 记一条
      out.affixes.push({ raw, label, value: parseFloat(m[1]), key, pct: raw.indexOf('%') >= 0 });
      // 认不出来
      if (!key) out.unknown.push(raw);
      // 同一 key 出现第二次
      else if (seen.has(key)) out.dup.push(label + '→' + key);
      // 记 key
      else { seen.add(key); out.keys.push(key); }
      // 下一行
      continue;
    }
    // 特殊词条：+溢流 / +鸣十三 / +契定数（无数值，靠名称反查；只匹配以 + 开头的行，避免误吃装备名）
    const ms = raw.match(/^[+＋]\s*([^\d+＋].+)$/);
    // 命中特殊词条格式
    if (ms) {
      // 去掉括号注释与空白
      const label = ms[1].replace(/[（(].*?[)）]/g, '').replace(/\s+/g, '').trim();
      // 反查 key（整名认不出时再试「· / :」后的短名，兼容「化页·触发 → 冰霜」）
      const key = names.get(label) || names.get(label.split(/[·・:：]/).pop()) || '';
      // 认不出来：按 unknown 提示，让用户知道这条没识别
      if (!key) {
        // 记一条（value 0 表示无数值）
        out.affixes.push({ raw, label, value: 0, key: '', pct: false });
        // 进 unknown 列表
        out.unknown.push(raw);
        // 下一行
        continue;
      }
      // 同一 key 出现第二次
      if (seen.has(key)) {
        // 记一条
        out.affixes.push({ raw, label, value: 0, key, pct: false });
        // 记重复
        out.dup.push(label + '→' + key);
        // 下一行
        continue;
      }
      // 记一条（value 0 表示无数值，特殊词条没有数值概念）
      out.affixes.push({ raw, label, value: 0, key, pct: false });
      // 记 key
      seen.add(key);
      // 加入目标 keys
      out.keys.push(key);
      // 下一行
      continue;
    }
    // 纯名称行：一行里用逗号 / 顿号 / 空格分隔多个特殊词条，如「鸣十三，熄灯，何时，方舟」
    // 只认没数字、没加号的行，避免吃掉「终焉 · 副手 · 炼妖古壶 · iLv 100」这类头部
    if (!/[0-9]/.test(raw) && !/[+＋]/.test(raw)) {
      // 拆词
      const toks = raw.split(/[，,、;；\/|]+|\s+/).map(x => x.trim()).filter(Boolean);
      // 逐个反查：整名 → 去空白 → 去「鸣」前缀
      const hits = toks.map(t => ({ t, k: names.get(t) || names.get(t.replace(/\s+/g, '')) || names.get(t.replace(/^鸣/, '')) || '' }));
      // 至少认出一个才当词条行；一个都认不出就留给头部逻辑
      if (toks.length && hits.some(h => h.k)) {
        // 逐条写入
        for (const h of hits) {
          // 认不出：记未识别，让用户看到
          if (!h.k) { out.unknown.push(h.t); continue; }
          // 重复：只记重复，不重复加目标
          if (seen.has(h.k)) { out.dup.push(h.t + '→' + h.k); continue; }
          // 记一条（value 0 表示无数值）
          out.affixes.push({ raw: h.t, label: h.t, value: 0, key: h.k, pct: false });
          // 记 key
          seen.add(h.k);
          // 加入目标
          out.keys.push(h.k);
        }
        // 下一行
        continue;
      }
    }
    // 头部
    if (head === 0 && !out.name) out.name = raw;
    else if (head <= 1 && !out.slot) out.slot = raw;
    // 头部前移
    head++;
  }
  // 返回
  return out;
}
/* ---------- 宿主固有属性（不是器灵词条，导入时要剔除） ----------
   数据来源（都来自游戏本体，不是猜的）：
   1) web/js/items.js  genItem()：it.imp 只在 t === 'offhand' 时生成——
        C.offKind === 'orb'   → { k:'dmgPct', v: 4 + ilvl*0.25, rm }
        C.offKind === 'quiver'→ { k:'ias',    v: 6~10 }
        C.offKind === 'shield'→ 不给 imp，只给 armor + block（都不是 AFF 词条）
      其他部位（weapon/ring/amulet/head/chest/legs/hands/feet）根本没有 imp。
   2) web/heroes/*.js 的 offKind：法师/死灵/龙裔/机械 = orb，修士/猎人 = quiver，圣骑/战士 = shield。
   3) dlc/yao/envoy.js:141  registerHero({ id:'envoy', offhands:['陶魂壶','铜魂壶','玉魂壶','炼妖古壶'], offKind:'orb' })
      —— 所以「炼妖古壶」是孟萤的 orb 副手，它那条 +90% 伤害就是 it.imp，不是器灵词条。
   ------------------------------------------------------------ */
// 副手类型 → 固有词条 key
const YP_IMP_KEY = { orb: 'dmgPct', quiver: 'ias' };
// 兜底：孟萤的四个副手（registerHero 里注册的，某些版本 CLASSES 里可能读不到）
const YP_OFF_FALLBACK = { 陶魂壶: 'orb', 铜魂壶: 'orb', 玉魂壶: 'orb', 炼妖古壶: 'orb' };
// 文本部位关键词 → 内部部位
const YP_SLOT_KW = [
  [/副手|法器|盾|箭袋|书|壶/, 'offhand'],
  [/武器|法杖|长剑|短剑|大剑|弓|镰|锤|索|戟|臂炮/, 'weapon'],
  [/戒指/, 'ring'],
  [/护符|项链/, 'amulet'],
  [/头盔|头饰/, 'head'],
  [/胸甲|衣服|衣/, 'chest'],
  [/护腿|裤/, 'legs'],
  [/手套|手甲/, 'hands'],
  [/靴|鞋/, 'feet'],
];
// 从「副手 · 炼妖古壶 · iLv 100」这种行里取部位
function ypSlotOf(text) {
  // 逐条匹配
  for (const [re, t] of YP_SLOT_KW) if (re.test(String(text || ''))) return t;
  // 认不出
  return '';
}
// 副手基名 → 副手类型（先查游戏职业表，再查孟萤兜底表）
function ypOffKind(bname) {
  // 名字
  const nm = String(bname || '').trim();
  // 没名字
  if (!nm) return '';
  // 游戏职业表
  if (typeof CLASSES === 'object' && CLASSES) {
    // 逐职业
    for (const id of Object.keys(CLASSES)) {
      // 该职业
      const c = CLASSES[id];
      // 副手列表里有这个名字
      if (c && Array.isArray(c.offhands) && c.offhands.indexOf(nm) >= 0) return c.offKind || '';
    }
  }
  // 孟萤兜底
  return YP_OFF_FALLBACK[nm] || '';
}
// 从装备名里取基名（灵器名是「霜冠巫妖 · 炼妖古壶」，取最后一段）
function ypBaseName(name) {
  // 分段
  const seg = String(name || '').split(/[·・]/);
  // 取最后一段
  return (seg.length > 1 ? seg[seg.length - 1] : seg[0] || '').replace(/[+＋]\s*\d+\s*$/, '').trim();
}
// 宿主固有属性：给一组「候选 key」判断哪条其实属于装备本身
// 返回 { cut:[{k,why,sure,v}], suspect:[{k,why,sure}] }
function ypHostImp(keys, slot, slotText, bname) {
  // 结果
  const cut = [];
  // 待确认
  const suspect = [];
  // 主灵已选宿主：直接读 it.imp，100% 确定
  const host = YP.hostId ? (ypHosts().find(x => x.id === YP.hostId) || null) : null;
  // 宿主自带固有
  if (host && host.imp && host.imp.k) {
    // 目标里有这条
    if (keys.indexOf(host.imp.k) >= 0) cut.push({ k: host.imp.k, why: '宿主装备固有（it.imp）', sure: true, v: host.imp.v });
    // 返回
    return { cut, suspect };
  }
  // 部位
  const sl = slot || ypSlotOf(slotText);
  // 只有副手有固有词条
  if (sl !== 'offhand') return { cut, suspect };
  // 副手类型
  const kind = ypOffKind(bname);
  // 类型未知就无法判定
  if (!kind) {
    // 有「伤害 / 攻速」这类可疑项就交给用户确认
    for (const k of keys) if (k === 'dmgPct' || k === 'ias') suspect.push({ k, why: '副手可能自带这条固有，但认不出副手类型', sure: false });
    // 返回
    return { cut, suspect };
  }
  // 该类型对应的固有 key
  const ik = YP_IMP_KEY[kind];
  // 盾牌没有固有词条
  if (!ik) return { cut, suspect };
  // 目标里有这条
  if (keys.indexOf(ik) >= 0) cut.push({ k: ik, why: `副手（${kind}）固有 +${ik === 'ias' ? '攻速' : '伤害'}`, sure: false });
  // 返回
  return { cut, suspect };
}
// 灵技上限：cap=16，父母池里带骊珠 x:m.lilong 时 18
// hasLilong 显式传入时与 ypFuseP 同口径；不传才按壶内是否拥有骊珠估算
function ypLineCap(hasLilong) {
  // 平衡
  let cap = 16;
  // 池里有骊珠（显式传入优先）
  const lilong = typeof hasLilong === 'boolean'
    ? hasLilong
    : A.yao.pot.some(s => (s.sk || []).some(x => x.k === 'x:m.lilong'));
  // 加 2
  if (lilong) cap += 2;
  // 返回
  return { cap, lilong };
}
// 条数体检：灵技上限 + 单次现实可保留
function ypCapCheck(keys) {
  // 条数：诀是原地改诀、不占灵技格，不计入上限
  const n = keys.filter(k => !ypIsJue(k)).length;
  // 底子
  const base = ypBase();
  // 单次上限
  const lim = base ? ypFuseLimit(base) : null;
  // 池
  const u = lim ? lim.uMax : 0;
  // 现实保留
  const keep = u ? Math.round(u * .4435) : 0;
  // 骊珠口径：有底子且挑得出材料时看父母池（与 ypFuseP 一致），否则退回壶内估算
  const pick = base ? ypBestMate(ypBestCfg(base)) : null;
  const c = pick ? ypLineCap(ypPool(base, pick.mate).has('x:m.lilong')) : ypLineCap();
  // 估算口径的提示
  const est = pick ? '' : '（按壶内是否拥有骊珠估算）';
  // 文案
  const msg = n > c.cap
    ? `目标 ${n} 条，超过灵技上限 ${c.cap} 条${est}，最多只能 ${c.cap} 条`
    : (keep && n > keep ? `目标 ${n} 条没超上限（${c.cap}${est}），但单次现实可保留约 ${keep} 条（池 ${u} × 0.4435），剩下 ${n - keep} 条得靠分步 / 批命 / 换魂` : '');
  // 返回
  return { n, cap: c.cap, lilong: c.lilong, u, keep, over: n > c.cap, warn: msg };
}

// 从装备名里认出目标种族：灵器名第一段就是器灵种族（如「骸骨君王 · 炼妖古壶」）
function ypSpFromText(text) {
  // 没有种族表
  if (typeof yaoSpecies !== 'function') return '';
  // 按分隔符拆成段
  const segs = String(text || '').split(/[·・+＋]/).map(x => x.replace(/\s+/g, '').trim()).filter(Boolean);
  // 没有可用段
  if (!segs.length) return '';
  // 种族表
  const sps = yaoSpecies();
  // 逐个种族比对 id / 名 / 首领名
  for (const id of Object.keys(sps)) {
    // 种族
    const sp = sps[id];
    // 脏数据
    if (!sp) continue;
    // 命中任一种写法
    if (segs.indexOf(id) >= 0 || segs.indexOf(sp.n) >= 0 || segs.indexOf('首领·' + sp.n) >= 0) return id;
  }
  // 认不出
  return '';
}
// 解析并写入目标，同时存成预设
function ypPasteImport() {
  // 解析
  const p = ypPasteParse(YP.paste);
  // 一条都没认出来
  if (!p.keys.length) {
    // 说明
    YP.pasteMsg = '没识别出词条：请把「+90% 伤害」这类行整段贴进来';
    // 颜色
    YP.noteKind = 'bad';
    // 重画
    ypRender();
    // 结束
    return;
  }
  // 名称 / 部位 / 基名
  const slot = ypSlotOf(p.slot || '') || ypSlotOf(p.name || '');
  const bname = ypBaseName(p.name || p.slot || '');
  // 找出宿主固有的那条（不是器灵词条）
  const imp = ypHostImp(p.keys, slot, p.slot, bname);
  // 保留的 key
  const keep = p.keys.slice();
  // 真被剔掉的
  const cut = [];
  // 待用户确认的
  const sus = imp.suspect.slice();
  // 逐条固有
  for (const c of imp.cut) {
    // 这条在文本里出现几次
    const occ = p.affixes.filter(a => a.key === c.k);
    // 出现 2 次以上：其中一条必然是器灵词条，只剔一条（数值小的那条是 imp）
    if (occ.length >= 2) {
      // 数值最小的一条当固有
      const low = occ.slice().sort((a, b) => a.value - b.value)[0];
      // 记剔除
      cut.push(Object.assign({}, c, { text: low.raw, value: low.value, only: false }));
      // 保留在目标里
      continue;
    }
    // 只出现 1 次：无法判定是固有还是器灵词条，交给用户确认，默认保留
    sus.push(Object.assign({}, c, { text: occ.length ? occ[0].raw : ypKn(c.k), why: c.why + '，但只有这一条，无法判定' }));
  }
  // 存起来给界面用
  YP.pasteCut = cut;
  YP.pasteSuspect = sus;
  // 硬裁：普通 / 秘技上限（配置），不让粘贴直接塞超
  const clip = ypTgtClip(keep);
  // 实际写入的目标
  const keepOk = clip.keep;
  // 写成目标（固有那条已排除）
  YP.targets = new Set(keepOk);
  // 目标变了：后续步骤的 done 作废
  ypTargetChanged();
  // 条数体检
  const cc = ypCapCheck(keepOk);
  // 记下来源与解析明细（诊断日志要用）
  YP.src = 'paste';
  YP.pasteData = p;
  // 清缓存
  YP.why = false; YP.mc = null; YP.mcKey = '';
  // 预设名
  const nm = '粘贴 ' + (p.name ? p.name.replace(/[+＋]\d+\s*$/, '').trim().slice(0, 14) : ypStamp());
  // 配置
  const c = ypCfg();
  // 快照（不存 onlyHi：全局开关载入时不恢复，与 ypPresetAdd 一致）
  const snap = { name: nm, targets: [...YP.targets], kindMin: YP.kindMin, aptMin: YP.aptMin.slice(), useSp: YP.useSp, sp: YP.sp, spGoal: YP.spGoal, plans: [...YP.plans] };
  // 同名覆盖
  const i = c.presets.findIndex(x => x.name === nm);
  // 写入
  if (i >= 0) c.presets[i] = snap; else c.presets.push(snap);
  // 存盘
  ypCfgSet(c);
  // 选中
  YP.presetSel = String(i >= 0 ? i : c.presets.length - 1);
  YP.presetName = nm;
  // 摘要
  YP.pasteMsg = `识别 ${p.affixes.length} 行 → ${keepOk.length} 条目标`
    + (clip.skip.length ? `；⚠ 超出上限（普通 ${clip.limits.basic} / 秘技 ${clip.limits.mi}）未导入 ${clip.skip.length} 条：${clip.skip.slice(0, 3).map(k => ypKn(k)).join('、')}${clip.skip.length > 3 ? ' 等' : ''}` : '')
    + (cut.length ? `；已剔除 ${cut.length} 条宿主固有：${cut.map(x => `${x.text}（${x.why}）`).join('、')}` : '')
    + (sus.length ? `；待确认 ${sus.length} 条：${sus.map(x => x.text).join('、')}` : '')
    + `；宝石 ${p.gems.length} 条（走镶嵌，不参与炼妖、也不吃 ilvl 重算）`
    + (p.dup.length ? `；重复词条已合并：${p.dup.join('、')}` : '')
    + (p.unknown.length ? `；未识别：${p.unknown.join('；')}` : '')
    + (cc.warn ? `；⚠ ${cc.warn}` : '');
  // 目标成品种族：装备名第一段就是器灵种族，识别出来只做“建议”，不覆盖用户手选
  const detectedSp = ypSpFromText(p.name);
  // 种族提示
  let spMsg = '';
  // 当前没指定才自动填，且随时可以在下拉里改 / 清空
  if (detectedSp && !YP.spGoal) {
    // 填上
    YP.spGoal = detectedSp;
    // 清掉旧的选材缓存
    YP.mc = null; YP.mcKey = '';
    // 落盘（下次打开还生效）
    ypExecSave();
    // 说明
    spMsg = `；目标成品种族识别为「${yaoSilentName(detectedSp)}」（可改 / 可清空）`;
  }
  // 已经手选了：保留用户选择，不硬改
  else if (detectedSp && YP.spGoal && detectedSp !== YP.spGoal) {
    // 说明
    spMsg = `；装备名种族是「${yaoSilentName(detectedSp)}」，保留你当前指定的「${yaoSilentName(YP.spGoal)}」`;
  }
  // 没识别也没指定：保持不限种族
  else if (!detectedSp && !YP.spGoal) {
    // 说明
    spMsg = '；未指定目标成品种族（可不指定，按实际炼妖结果再定）';
  }
  // 当前生效的种族（给底子提示用）
  const spGoal = YP.spGoal || '';
  // 导入后自动选底子：先筛掉放不下目标的，再取排序后的第一只非魂（带目标秘技 → 无秘技 → 带非目标秘技）
  const bs = ypBases();
  // 首选
  const topB = bs.find(s => !ypIsSoul(s)) || null;
  // 命中条数
  const topHit = topB ? [...YP.targets].filter(k => topB.sk.some(x => x.k === k)).length : 0;
  // 底子说明
  let baseMsg;
  // 有候选就填：毕业流程会把目标全部写上，底子命中条数只是少花残页
  if (topB) {
    // 填上
    YP.baseId = topB.id;
    // 杂技
    const j = ypBaseJunk(topB);
    // 说明
    baseMsg = `；底子已选「${yaoName(topB)}」（命中 ${topHit}/${YP.targets.size} 条，${j.clean ? '无杂技' : `杂灵技 ${j.ling} / 杂秘技 ${j.mi}`}，可在下拉里改）`;
  }
  // 没有候选就不硬填
  else {
    // 留空
    YP.baseId = '';
    // 说明
    baseMsg = `；壶里没有${spGoal ? `「${yaoSilentName(spGoal)}」种族的` : '可当底子的'}妖灵，底子留空，可去抓捕或用妖魄兑换`;
  }
  // 粘贴的是身上的成品灵器时，提示器灵要先出窍
  const worn = p.name ? ypWornByText(p.name) : null;
  // 提示语
  const wornMsg = worn ? `；这件里的器灵是「${yaoName(worn.ling)}」，要先出窍才能当底子` : '';
  // 写进摘要
  YP.pasteMsg += spMsg + baseMsg + wornMsg;
  // 说明
  YP.note = `已从粘贴文本导入 ${keepOk.length} 条目标（预设「${nm}」）` + baseMsg;
  YP.noteKind = 'good';
  // 重画
  ypRender();
}
// 导入后：被剔除的宿主固有 + 待确认条目
function ypCutBox() {
  // 剔除
  const cut = YP.pasteCut || [];
  // 待确认
  const sus = YP.pasteSuspect || [];
  // 都没有
  if (!cut.length && !sus.length) return '';
  // 上限体检
  const cc = ypCapCheck([...YP.targets]);
  // 返回
  return (cut.length ? `<div class="box good"><div class="t">已剔除 ${cut.length} 条宿主固有（不是器灵词条）</div>
      ${cut.map(x => `<div class="row"><span style="flex:1">${ypEsc(x.text)} <small class="hint">${ypEsc(x.why)}${x.sure ? ' · 确定' : ' · 按部位推断'}</small></span><button class="btn" data-yp="cutadd" data-v="${ypEsc(x.k)}">加回来</button></div>`).join('')}
      <div class="hint">这些来自装备本体（it.imp），入器后依然是装备自己的，不该算进器灵目标</div>
    </div>` : '')
    + (sus.length ? `<div class="box warn"><div class="t">待确认 ${sus.length} 条：既有可能是固有，也可能是器灵词条</div>
      ${sus.map(x => `<div class="row"><span style="flex:1">${ypEsc(x.text)} <small class="hint">${ypEsc(x.why)}</small></span><button class="btn" data-yp="susadd" data-v="${ypEsc(x.k)}">算目标</button><button class="btn danger" data-yp="susdrop" data-v="${ypEsc(x.k)}">排除</button></div>`).join('')}
      <div class="hint">默认保留（宁可多做一条，也不误删）</div>
    </div>` : '')
    + (cc.warn ? `<div class="box ${cc.over ? 'bad' : 'warn'}"><div class="t">${cc.over ? '超出灵技上限' : '条数提醒'}</div><div class="d">${ypEsc(cc.warn)}</div></div>` : '');
}
// 批命加格率（下标 = 当前总条数，灵技与秘技都算）
function ypPAt(n) {
  // 游戏函数优先
  if (typeof yaoBookChance === 'function') return yaoBookChance({ sk: new Array(Math.max(0, n)).fill({ k: '_', hi: 0 }) });
  // 兜底
  const B = [1, 1, 1, 1, .7, .55, .4, .3, .2, .15, .1];
  // 取档
  return B[Math.min(n, 10)];
}
// 画押 ROI：用户公式 (k/n - (k-1)/n) × 1/p = 1/(n·p)，另给累计口径
function ypLockROI() {
  // 底子
  const base = ypBase();
  // 没底子
  if (!base) return null;
  // 目标
  const T = ypT();
  // 已有
  const has = T.filter(k => ypHit(base, k, YP.onlyHi)).length;
  // 当前总条数
  const n = base.sk.length;
  // 当前加格率
  const p = ypPAt(n);
  // 不可算
  if (!n || !(p > 0)) return null;
  // 单次口径（用户给的公式）
  const per = (1 / n) * (1 / p);
  // 累计口径：剩余每一档的期望失败次数 × 每次被顶掉概率 × 重写一次的成本
  let fails = 0;
  // 逐档
  for (let i = Math.max(n, has); i < T.length; i++) {
    // 该档概率
    const pi = ypPAt(i);
    // 有概率才累加
    if (pi > 0) fails += 1 / pi - 1;
  }
  // 累计节省的残页（目标条已在身上 = 会被顶掉，收益满额）
  const written = fails * (1 / n) * (1 / p);
  // 待写入口径：目标还没写上去，失败不会顶掉它，收益按「写入后剩余一半轮次」粗估
  const pending = written / 2;
  // 返回
  return {
    n, p, has, need: T.length, per,
    written, pending,
    cum: written,
    jade: 30, cinnabar: 1,
    // 推荐阈值只看 written 口径
    advice: written >= 10
      ? `建议画押：该条已在身上且是目标，累计约省 ${Math.round(written)} 张残页（待写入的条只有约 ${Math.round(pending)} 张，打折）`
      : `画押不划算：累计只省约 ${Math.round(written)} 张残页`,
    ok: written >= 10,
  };
}
// 骊珠 ROI：带骊珠省多少张，代价是 1 个秘技位
function ypLilongAdvice() {
  // 底子
  const base = ypBase();
  // 没底子
  if (!base) return null;
  // 是否已带
  const has = base.sk.some(x => x.k === 'x:m.lilong');
  // 秘技条数（含骊珠）
  const mi = base.sk.filter(x => ypIsMi(x.k)).length;
  // 带骊珠的期望
  const a = ypBookRatchet(base);
  // 反事实：临时去掉骊珠
  const fake = Object.assign({}, base, { sk: base.sk.filter(x => x.k !== 'x:m.lilong') });
  // 不带的期望
  const b = ypBookRatchet(fake);
  // 省下的张数
  const save = (a && b && a.ok && b.ok) ? Math.max(0, b.pages - a.pages) : 0;
  // 建议
  let advice = '';
  // 已带
  if (has) advice = `已带骊珠：18 格、加格率 +10%，约省 ${save} 张残页`;
  // 未带且秘技目标 ≤3
  else if (mi <= 3) advice = `建议带骊珠：能省约 ${save} 张残页，且只占 1 个秘技位（当前秘技 ${mi} 条）`;
  // 秘技已满
  else advice = `权衡：骊珠省约 ${save} 张残页，但会让秘技从 ${mi} 条挤到 ${mi} 条上限，需要你决定`;
  // 返回
  return { has, mi, save, advice };
}
// 底子起点优势：魂 / 已有高级目标
function ypBaseAdv() {
  // 底子
  const base = ypBase();
  // 没底子
  if (!base) return null;
  // 目标
  const T = ypT();
  // 已命中的目标
  const hit = T.filter(k => ypHit(base, k, YP.onlyHi));
  // 其中已是高级的
  const hi = hit.filter(k => base.sk.some(x => x.k === k && (x.hi || ypIsMi(k))));
  // 魂
  const soul = ypIsSoul(base);
  // 魂的灵技与目标的重合度（只有命中的才算数）
  const soulOverlap = soul ? base.sk.filter(x => !ypIsMi(x.k) && T.indexOf(x.k) >= 0).length : 0;
  // 魂是否值得推荐：重合 ≥2 才划算（少 1 格 + 不能当主灵炼妖）
  const soulOk = soul && soulOverlap >= 2;
  // 升高级要几张（普通 → 高级，1 张/条）
  const upCost = hit.length - hi.length;
  // 说明
  const note = soul
    ? (soulOk
      ? `魂底子：天生 4 条高级 + 1 鸣，命中 ${soulOverlap}/4 条目标 → 省 ${hi.length} 张高级残页；代价是少 1 格、且不能当主灵炼妖`
      : `不推荐用这只魂当底子：4 条灵技只命中 ${soulOverlap} 条目标（需 ≥2），少 1 格又不能炼妖，不划算`)
    : `普通底子：已命中 ${hit.length} 条，其中高级 ${hi.length} 条；需 ${upCost} 张高级残页升满`;
  // 返回
  return { soul, soulOverlap, soulOk, hit: hit.length, hi: hi.length, upCost, note };
}
// 合成奠基 + 批命：合成锁 3 条后，批命只需从 3 条起步
function ypSynthBookCombo() {
  // 底子
  const base = ypBase();
  // 没底子
  if (!base) return null;
  // 直接批命
  const direct = ypBookRatchet(base);
  // 合成起步 3 条的期望（用同样的模拟，起点强制 3）
  const synth = ypBookRatchet(Object.assign({}, base, { sk: [{ k: '_a', hi: 1 }, { k: '_b', hi: 1 }, { k: '_c', hi: 1 }] }));
  // 返回
  const save = (direct && synth && direct.ok && synth.ok) ? Math.max(0, direct.pages - synth.pages) : 0;
  // 底子已有条数（合成等于把这 3 条换成 3 条新的，条数不变）
  const start = base.sk.length;
  // 说明
  const note = start >= 3
    ? `底子已有 ${start} 条，合成本质是「换 3 条」，不会更省；合成的价值是「确定拿到 3 条指定词条」`
    : `底子只有 ${start} 条，先合成锁 3 条能把起步从 ${start} 提到 3，期望 ${direct.pages} → ${synth.pages} 张（省 ${save} 张）`;
  // 返回
  return { direct, synth, save, start, note };
}
// 推荐路线：给推荐卡用，不改状态；传入 d 时复用同一帧的方案数据
function ypRecommend(d0) {
  // 数据
  const d = d0 || ypPlanData();
  // 目标
  const T = ypT();
  // 底子
  const base = d.base;
  // 残页总量
  const stock = ypPageStock();
  // 批命
  const rat = d.ratchet;
  // 炼妖
  const fuseTimes = d.p > 0 ? Math.round(1 / d.p) : 0;
  // 候选
  const opts = [];
  // 批命直写：库存按普通 / 高级分别比（普通只救普通，高级只救高级）
  if (rat && rat.ok) {
    // 残页表
    const P0 = (A.yao && A.yao.pages) || {};
    // 普通 / 高级分开累计
    let sHi = 0, sLo = 0;
    // 逐 key
    for (const k of Object.keys(P0)) { sHi += P0[k][1] || 0; sLo += P0[k][0] || 0; }
    // 预算：期望 ×4 与两类中较紧的 p90 ×1.5 取大，下限 20
    const bud = ypBookBudget(rat);
    // 推入（nLo / nHi 用来决定推荐卡只显示有需求的那一类 p90）
    opts.push({ id: 'book', name: '批命直写', pages: rat.pages, p50: rat.p50, p90: rat.p90, p90Hi: rat.p90Hi, p90Lo: rat.p90Lo, nLo: rat.needLo.length, nHi: rat.needHi.length, budget: bud, jade: 0, ok: !rat.lackPages.length && sHi >= rat.pagesHi && sLo >= rat.pagesLo, reason: rat.why || '残页不足', sort: rat.pages });
  }
  // 炼妖
  if (fuseTimes > 0) opts.push({ id: 'fuse', name: '炼妖单步', times: fuseTimes, jade: fuseTimes * 6, ok: true, sort: fuseTimes * 3 });
  // 合成
  if (d.syn && d.syn.ok) opts.push({ id: 'synth', name: '定向合成', pages: 0, jade: 20, ok: true, sort: 30 });
  // 排序：可行优先，再按代价
  opts.sort((a, b) => (b.ok - a.ok) || (a.sort - b.sort));
  // 首选
  const pick = opts[0] || null;
  // 次优（用来解释「为什么不是它」）
  const alt = opts[1] || null;
  // 对比优势：优先比魂玉，其次比残页 / 次数
  let edge = '';
  // 有首选也有次优才比
  if (pick && alt) {
    // 魂玉差
    const dj = (alt.jade || 0) - (pick.jade || 0);
    // 残页差
    const dp = (alt.pages || 0) - (pick.pages || 0);
    // 次数差
    const dt = (alt.times || 0) - (pick.times || 0);
    // 省钱优先
    if (Math.abs(dj) >= 1) edge = dj > 0 ? `比${alt.name}省 ${ypNum(Math.round(dj))} 魂玉` : `比${alt.name}多 ${ypNum(Math.round(-dj))} 魂玉`;
    // 再比残页
    else if (dp > 0) edge = `比${alt.name}少 ${dp} 张残页`;
    // 再比次数
    else if (dt > 0) edge = `比${alt.name}少 ${dt} 次`;
    // 都不明显就说明两条路线差不多
    else edge = '两条路线代价接近';
  }
  // 画押 / 骊珠 / 底子 / 组合
  const lock = ypLockROI();
  const lilong = ypLilongAdvice();
  const adv = ypBaseAdv();
  const combo = ypSynthBookCombo();
  // 为什么
  const why = pick ? (pick.id === 'book'
    ? (pick.ok ? `底子 ${base ? base.sk.length : 0} 条 → 目标 ${T.length} 条；批命失败只替换一条、条数不掉，所以按棘轮算期望 ${pick.pages} 张` : pick.reason)
    : pick.id === 'fuse'
      ? `目标 ${T.length} 条在单次可保留范围内，词条命中概率 ${ypPct(d.p)}，期望 ${pick.times} 次`
      : `三只共有词条可自动必带，合成能确定拿到 3 条`) : '当前没有任何可行路线';
  // 失败会怎样
  const risk = pick ? (pick.id === 'book'
    ? '每次失败会顶掉一条未画押词条，条数不变，重写即可；模拟已计入反复成本'
    : pick.id === 'fuse'
      ? '每次炼妖独立重掷，可能一条目标都不剩；材料会被消耗'
      : '合成后画押丢失，产出的孩子需要重新画押') : '';
  // 返回
  return { pick, opts, alt, edge, why, risk, lock, lilong, adv, combo, stock, feasible: !!(pick && pick.ok) };
}
// 切到方案页后，把不满足的那一项滚到视野中间并闪一下
function ypScrollFix(anchor) {
  // 根节点
  const r = document.getElementById('yfp');
  // 滚动容器 / 定位点
  const body = r && r.querySelector('.body');
  const el = r && r.querySelector('#ypfix-' + anchor);
  // 缺一个就算了
  if (!body || !el) return;
  // 等一帧，确保刚换的 DOM 已经完成布局
  requestAnimationFrame(() => {
    // 元素相对滚动层的纵向位置（只用 offsetTop，避开 CSS zoom 下的 rect 换算）
    let y = 0, n = el;
    // 逐级累加
    while (n) { y += n.offsetTop; n = n.offsetParent; }
    // 滚动层自身的位置
    let b = 0, m = body;
    // 逐级累加
    while (m) { b += m.offsetTop; m = m.offsetParent; }
    // 目标滚到中间
    const top = body.scrollTop + (y - b) - Math.max(0, (body.clientHeight - el.offsetHeight) / 2);
    // 夹在合法范围内
    body.scrollTop = Math.max(0, Math.min(top, body.scrollHeight - body.clientHeight));
    // 高亮一下
    el.style.boxShadow = '0 0 0 2px #c9a227';
    // 2 秒后还原
    setTimeout(() => { el.style.boxShadow = ''; }, 2000);
  });
}
// 可达性框（局部更新复用）
function ypReachHtml() {
  // 条数
  const n = YP.targets.size;
  // 有来源的条数
  const reachN = ypT().filter(k => ypReach(k)).length;
  // 单次保留上限
  const lim = ypFuseLimit(ypBase());
  // 颜色
  const cls = n && reachN === n && n <= lim.nEff ? 'good' : (n ? 'warn' : '');
  // 说明
  const d = !n ? '先勾目标，或从上面的妖灵一键导入'
    : (reachN < n ? '还有目标没有可用来源，方案页可展开原因与补足建议'
      : (n > lim.nEff ? `有来源，但 ${n} 条超过单次能稳定保留的 ${lim.nEff} 条，方案页会给可压到的条数`
        : '目标都能凑出来，去「方案」选执行方式'));
  // 返回
  return { cls, t: `可达性：${reachN}/${n} 条在壶里有来源`, d };
}
function ypSlotBox() {
  // 宿主
  const hs = ypHostSlots();
  // 占位
  const sb = ypSlotBudget();
  // 返回
  return `<div class="box ${hs.lack.length ? 'warn' : 'good'}">
      <div class="t">宿主部位预检：${hs.total} 件可用${hs.lack.length ? `，缺 ${hs.lack.map(r => r.name).join(' / ')}` : '，4 格齐了'}</div>
      <div class="d">${hs.rows.map(r => `${r.name} ${r.have}/${r.need}`).join(' · ')}${hs.env ? '（孟萤：副手可封）' : '（非孟萤：副手不能封，第 5 件靠孟萤）'}</div>
    </div>
    <div class="box ${sb.over ? 'bad' : ''}">
      <div class="t">占位预算：灵技 ${sb.ling} + 秘技 ${sb.mi} = ${sb.total} / ${sb.cap} 格</div>
      <div class="d">${sb.msg || `秘技占 ${sb.mi} 格（底子永久 ${sb.baseMi} + 本次新增 ${sb.added}，上限 ${sb.miCap}），灵技还能放 ${sb.lingRoom} 条`}</div>
      <div class="hint">按游戏实际上限判断：底子非目标秘技 + 不可压的秘技目标超上限会直接判为不可行；可压的鸣只压鸣位，底子杂灵技会挤占目标格</div>
    </div>`;
}
// 五行只读展示：直接读游戏 yaoItemWx / yaoWuxing，不改推荐、不折进词条估值
function ypWxLine(host, spirit) {
  // 至少要器灵
  if (!spirit) return '';
  // 本件五行只取决于器灵种族
  const own = typeof yaoItemWx === 'function' ? yaoItemWx({ ling: spirit }) : -1;
  // 名字
  const nm = own >= 0 ? ((typeof YAO_WX !== 'undefined' && YAO_WX[own]) || ['木行', '火行', '土行', '金行', '水行'][own] || '') : '';
  // 认不出五行就不显示
  if (!nm) return '';
  // 槽位未定 / 缺游戏函数：降级为只显示五行，不给相邻关系
  if (!host || typeof yaoWuxing !== 'function' || typeof YAO_SLOT_ORDER === 'undefined' || typeof S === 'undefined' || !S || !S.equip) return `五行：${nm}`;
  // 宿主部位 → 槽位
  const t = host.t;
  // 单槽直接对应，戒指按空格优先
  const slot = t === 'weapon' ? 'weapon' : t === 'amulet' ? 'amulet' : t === 'offhand' ? 'offhand'
    : t === 'ring' ? (!S.equip.ring1 ? 'ring1' : (!S.equip.ring2 ? 'ring2' : 'ring1')) : '';
  // 认不出部位：同样只显示五行
  if (!slot) return `五行：${nm}`;
  // 槽位 → 部位类型（用于起名）
  const typeOf = { weapon: 'weapon', amulet: 'amulet', ring1: 'ring', ring2: 'ring', offhand: 'offhand' };
  // 复制一份身上的装备，绝不改真实数据
  const eq = {};
  // 逐槽复制
  for (const k of YAO_SLOT_ORDER) eq[k] = S.equip[k] || null;
  // 把「宿主 + 待入器器灵」放进目标槽
  eq[slot] = Object.assign({}, host, { ling: spirit });
  // 黄龙魂：相生加成 ×1.5（和游戏 yaoMingPre 同判据）
  const huang = YAO_SLOT_ORDER.some(k => eq[k] && eq[k].ling && (eq[k].ling.sk || []).some(x => x.k === 'x:m.huanglong'));
  // 算链（异常就退回只显示五行）
  let wx;
  // 游戏函数可能抛错
  try { wx = yaoWuxing(eq, huang); } catch (e) { return `五行：${nm}`; }
  // 与本件相关的连线
  const rel = (wx.links || []).filter(l => l[0] === slot || l[1] === slot).map(l => {
    // 前后件
    const a = l[0], b = l[1], r = String(l[2] || '');
    // 文案
    let s = '';
    // 本件是被作用的一方
    if (b === slot) s = r.indexOf('sheng') >= 0 ? `与${ypSlotName(typeOf[a])}相生 +8%` : (r.indexOf('ke') >= 0 ? `与${ypSlotName(typeOf[a])}相克 -8%` : '');
    // 本件是作用的一方
    else if (a === slot) s = r.indexOf('sheng') >= 0 ? `生${ypSlotName(typeOf[b])}（对方 +8%）` : (r.indexOf('ke') >= 0 ? `克${ypSlotName(typeOf[b])}（对方 -8%）` : '');
    // 同气
    if (r.indexOf('same') >= 0) s = (s ? s + ' · ' : '') + '同气：灵力 +5%';
    // 返回
    return s;
  }).filter(Boolean);
  // 圆满
  if (wx && wx.ring) rel.push('五行圆满：灵力 +20%');
  // 返回
  return `五行：${nm}${rel.length ? `（${rel.join('；')}）` : ''}`;
}
// 灵力 / 强化 / 试穿：入器后实际生效值，而不是词条裸值
function ypOutBox(host, spirit) {
  // 没有器灵
  if (!spirit) return '';
  // 灵力：每条灵技自带，普通 1、高级 2、秘技 1.5，× 成长 ×10；lingF = 1 + pow/100
  const pow = ypLingPow(spirit);
  // 伤害乘区
  const lingF = 1 + pow / 100;
  // 词条数
  const hi = spirit.sk.filter(x => x.hi).length;
  // 普通条数
  const lo = spirit.sk.length - hi;
  // 预览装备（入器后 aff 由器灵重建）
  let peek = null;
  if (host && typeof yaoItemFix === 'function') {
    try {
      // 深拷贝
      peek = JSON.parse(JSON.stringify(host));
      // 塞器灵
      peek.ling = JSON.parse(JSON.stringify(spirit));
      // 武器带基伤
      if (peek.t === 'weapon') peek.ling.base = { min: host.min || 0, max: host.max || 0 };
      // 重算
      yaoItemFix(peek);
    } catch (e) {
      // 失败就退回裸值
      peek = null;
    }
  }
  // 词条在 +15 后的值
  const rows = ypAffAt(peek ? peek.aff : spirit.sk.map(x => ({ k: x.k, v: 0 })), 15).filter(x => x.raw);
  // 试穿（游戏自算：伤害 / 坚韧 倍率）
  const tryRows = ypTryRows(host, spirit);
  // 试穿结论
  const allGreen = tryRows.length > 0 && tryRows.every(r => r.dmg >= 1.0005 && r.ehp >= .9995);
  const anyRed = tryRows.some(r => r.dmg <= .9995 || r.ehp <= .9995);
  // 强化：从当前 +plus 到 +15
  const plusNow = (host && host.plus) || 0;
  const shard = ypEnhExpect(plusNow, 15, (host && host.r) || 0);
  // 五行只读一行（游戏全量统计里已经算过，这里只展示）
  const wxLine = ypWxLine(host, spirit);
  // 返回
  return `<div class="box ${allGreen ? 'good' : (anyRed ? 'bad' : '')}">
    <div class="t">灵力 +${pow}% → 伤害 ×${lingF.toFixed(3)}</div>
    <div class="d">${lo} 条普通 + ${hi} 条高级，按成长 ${(spirit.g || 1).toFixed(3)} 折算；灵力是独立乘区，和 +15 相乘</div>
    ${wxLine ? `<div class="kv"><span>五行（只读）</span><b>${ypEsc(wxLine)}</b></div>` : ''}
    <div class="kv"><span>+15 强化倍率</span><b>×${ypPlusM(15).toFixed(2)}</b></div>
    <div class="kv"><span>综合伤害乘区</span><b>×${(lingF * ypPlusM(15)).toFixed(3)}</b></div>
    ${rows.length ? `<div class="hint">+15 后各条实际值：${rows.slice(0, 8).map(r => `${ypKn(r.k)} ${r.pct ? r.at + '%' : r.at}`).join(' · ')}${rows.length > 8 ? ' …' : ''}</div>` : ''}
    <div class="kv"><span>+15 还需强化石</span><b>约 ${ypNum(shard)}（当前 +${plusNow}）</b></div>
    ${tryRows.length ? tryRows.map(r => `<div class="kv"><span>试穿 ${ypEsc(ypSlotName(r.sl))}</span><b>伤害 ×${r.dmg.toFixed(3)} · 坚韧 ×${r.ehp.toFixed(3)}</b></div>`).join('') : '<div class="hint">试穿数据取不到（游戏函数未暴露或没有可放格子）</div>'}
    <div class="hint">${allGreen ? '试穿全绿：可以封进去再强化' : (anyRed ? '有红项：先别封，继续养妖灵或换宿主' : '试穿持平：看坚韧决定')}</div>
  </div>`;
}
// 第一步：目标
function ypStepTarget() {
  // 数据
  const d = ypPlanData();
  // 候选池（入口按钮只显示数量，完整列表在弹窗里）
  const pool = ypTargetPool();
  // 词条统计（复用候选池已经算好的结果）
  const stat = pool.stat;
  // 已选目标
  const sel = [...YP.targets];
  // 目标上限（配置）
  const L = ypTgtLimits();
  // 已选普通 / 秘技计数
  const sn = ypTgtCount(YP.targets);
  // 基础 / 特殊分组
  const selBasic = sel.filter(k => !ypIsSpecial(k));
  const selSpecial = sel.filter(k => ypIsSpecial(k));
  // 当前底子只取一次，避免批量判断重复扫壶
  const baseNow = ypBase();
  // 鸣 -> 魂只数只扫一遍壶，供可写数量与已选标签复用
  const mingMap = ypMingCountMap(baseNow);
  // 可写的特殊词条数量
  const spOk = pool.special.filter(k => ypPickAvail(k, baseNow, mingMap).ok).length;
  // 种族列表
  const sps = typeof yaoSpecies === 'function' ? Object.values(yaoSpecies()).filter(s => !s.ming) : [];
  // 种族选项
  const spOpt = sps.map(s => `<option value="${ypEsc(s.id)}"${YP.sp === s.id ? ' selected' : ''}>${ypEsc(s.n)}${Number.isFinite(s.wx) ? ` · ${ypWxName(s.wx)}` : ''}</option>`).join('');
  // 目标成品种族选项（驱动底子 / 材料筛选）
  const spGoalOpt = sps.map(s => `<option value="${ypEsc(s.id)}"${YP.spGoal === s.id ? ' selected' : ''}>${ypEsc(s.n)}${Number.isFinite(s.wx) ? ` · ${ypWxName(s.wx)}` : ''}</option>`).join('');
  // 预设
  const pre = ypPresets();
  // 预设选项
  const preOpt = pre.map((p, i) => `<option value="${i}"${String(YP.presetSel) === String(i) ? ' selected' : ''}>${ypEsc(p.name)}（${p.targets ? p.targets.length : 0}条）</option>`).join('');
  // 可达目标数
  const reachN = [...YP.targets].filter(k => d.cov.union.has(k)).length;
  // 可达性提示（只算一次，模板里复用）
  const rh = ypReachHtml();
  // 返回
  return `<div class="grid">
  <div>
    <h3>粘贴装备文本（最快）</h3>
    <textarea data-yp="paste" rows="6" placeholder="把装备描述整段粘进来，例如：
骸骨君王 · 炼妖古壶 +15
终焉 · 副手 · 炼妖古壶 · iLv 100
+104% 伤害
+288% 冰霜伤害
鸣十三，熄灯，何时，方舟" style="width:100%;box-sizing:border-box;font:inherit;background:#101418;color:#dfe6ee;border:1px solid #2c3540;border-radius:4px;padding:6px">${ypEsc(YP.paste)}</textarea>
    <div class="row">
      <button class="btn pri" data-yp="pastego">解析并导入</button>
      <span class="hint">基础属性行按名称反查；特殊词条名可整行逗号分隔（鸣十三 / 十三 都认）</span>
    </div>
    ${YP.pasteMsg ? `<div class="hint">${ypEsc(YP.pasteMsg)}</div>` : ''}
    ${ypCutBox()}
    <h3 style="margin-top:9px">目标预设</h3>
    <div class="row"><select data-yp="preset" style="flex:1"><option value="">选择预设…</option>${preOpt}</select>
      <button class="btn" data-yp="presetload">载入</button></div>
    <div class="row"><input data-yp="presetname" placeholder="新预设名" value="${ypEsc(YP.presetName)}" style="flex:1">
      <button class="btn" data-yp="presetsave">保存当前</button>
      <button class="btn danger" data-yp="presetdel">删除</button></div>
    <div class="hint">预设含词条集合 + 附加条件 + 方案勾选，保存在本地配置；载入不会改底子与宿主。</div>
  </div>
  <div>
    <h3>已选目标 <span class="cnt">${sel.length}</span> <span class="hint">基础 ${selBasic.length} · 特殊 ${selSpecial.length}</span></h3>
    <div class="row"><span class="nm">目标上限</span>
      <span class="hint">普通</span><input data-yp="tgtmaxbasic" type="number" min="1" max="12" style="width:4.2em" value="${L.basic}">
      <span class="hint">秘技</span><input data-yp="tgtmaxmi" type="number" min="1" max="4" style="width:4.2em" value="${L.mi}">
      <span class="hint">当前 ${sn.basic}/${L.basic} · ${sn.mi}/${L.mi}；超出后选择器里的项会灰掉</span></div>
    <div class="addrow">
      <button class="btn pri addbtn" data-yp="pickopen" data-v="basic">+ 基础词条${pool.basic.length ? `<small>${pool.basic.length}</small>` : ''}</button>
      <button class="btn addbtn" data-yp="pickopen" data-v="special">+ 特殊词条${spOk ? `<small>可写 ${spOk}</small>` : ''}</button>
    </div>
    <div class="hint">基础来自装备 / 壶内，特殊按残页写入。</div>
    ${sel.length ? `<div class="tgtgroups">
      ${selBasic.length ? `<div class="tgtgroup"><div class="tgthead"><span>基础</span><b class="n">${selBasic.length}</b></div><div class="chipwrap">${selBasic.map(k => ypTargetChip(k, stat, baseNow, mingMap)).join('')}</div></div>` : ''}
      ${selSpecial.length ? `<div class="tgtgroup"><div class="tgthead"><span>特殊</span><b class="n">${selSpecial.length}</b></div><div class="chipwrap">${selSpecial.map(k => ypTargetChip(k, stat, baseNow, mingMap)).join('')}</div></div>` : ''}
    </div>` : `<div class="box"><div class="t">还没有目标</div><div class="d">点上面的按钮添加，或把装备描述整段粘到左上角（基础属性行、特殊词条名、鸣的名字都能识别）。</div></div>`}
  </div>
  <div>
    <h3>附加要求（可选）</h3>
    <div class="row"><label class="sw"><input type="checkbox" data-yp="hi"${YP.onlyHi ? ' checked' : ''}>只认高级灵技</label><span class="hint">只作新勾选词条的默认档位；已勾选的用已选目标各自档位，不随开关变</span></div>
    <div class="row"><button class="btn" data-yp="retier" ${YP.targets.size ? '' : 'disabled'} title="把已勾词条一次性改成当前开关对应的档位">按当前开关重刷档位</button><span class="hint">全部按「${YP.onlyHi ? '需高级' : '普通即可'}」重算，会改变批命预算</span></div>
    <div class="row"><span class="nm">品阶</span>
      <select data-yp="kind">
        <option value="-1"${YP.kindMin < 0 ? ' selected' : ''}>不限</option>
        <option value="1"${YP.kindMin === 1 ? ' selected' : ''}>幼灵以上</option>
        <option value="2"${YP.kindMin === 2 ? ' selected' : ''}>异色</option>
      </select></div>
    <div class="row"><span class="nm">资质 ≥</span>
      <input data-yp="apt" data-i="0" type="number" style="width:4.5em" value="${YP.aptMin[0] || ''}" placeholder="攻">
      <input data-yp="apt" data-i="1" type="number" style="width:4.5em" value="${YP.aptMin[1] || ''}" placeholder="御">
      <input data-yp="apt" data-i="2" type="number" style="width:4.5em" value="${YP.aptMin[2] || ''}" placeholder="灵"></div>
    <div class="hint">只校验目标词条用到的维度：进攻类看攻资、生存类看御资、其余看灵资；没填的维度不参与。</div>
    <div class="row"><label class="sw"><input type="checkbox" data-yp="usesp"${YP.useSp ? ' checked' : ''}>限制种族（未指定目标成品种族时生效）</label></div>
    ${YP.useSp ? `<div class="row"><select data-yp="sp" style="flex:1"><option value="">选择种族…</option>${spOpt}</select></div>` : ''}
    <div class="row"><span class="nm">目标成品种族</span><select data-yp="spgoal" style="flex:1"><option value="">不指定（按限制种族 / 五行筛）</option>${spGoalOpt}</select></div>
    <div class="hint">指定后，底子 / 材料 / 定向合成 / 妖魄兑换都只认这个种族，保证成品种族与五行正确；粘贴装备文本会自动从这里识别种族。</div>
    ${YP.spGoal ? (() => {
      // 目标种族的底子候选
      const bs = ypBases();
      // 无杂技的候选数
      const clean = bs.filter(s => ypBaseJunk(s).clean).length;
      // 首领种族必带天生秘技
      const boss = String(YP.spGoal).indexOf('首领·') === 0;
      // 说明
      return `<div class="hint"${clean ? '' : ' style="color:#f0d070"'}>目标种族「${ypEsc(yaoSilentName(YP.spGoal))}」候选底子 ${bs.length} 只，其中无杂技 ${clean} 只${bs.length && !clean ? `：该族底子都自带非目标词条，毕业会按实际格位压鸣位${boss ? '（首领种必带 1 条天生秘技，1 契 + 3 鸣通常只能排 2 鸣）' : ''}` : ''}</div>`;
    })() : ''}
    <div class="row"><span class="nm">五行</span><select data-yp="wx" style="flex:1"><option value="-1"${YP.wx < 0 ? ' selected' : ''}>不限</option>${[0, 1, 2, 3, 4].map(w => `<option value="${w}"${YP.wx === w ? ' selected' : ''}>${ypWxName(w)}行</option>`).join('')}</select></div>
    <div class="hint">五行由种族固定（种族下拉里已标出，如「骸骨君王 · 金」）；它只影响入器后的灵器五行环，<b>不改变炼妖结果</b>。筛选会同时限制底子候选、材料与定向合成。</div>
    <div class="box ${rh.cls}" data-yp-reach>
      <div class="t">${rh.t}</div>
      <div class="d">${rh.d}</div>
    </div>
  </div>
</div>`;
}
// 目标候选池：壶内词条 + 残页表 + 可凑出的诀，按基础 / 特殊拆开
function ypTargetPool() {
  // 壶内词条统计
  const stat = ypAffixStat();
  // 残页表
  const pages = ypPages();
  // 全部诀；缺页的由选择器灰显，不再直接隐藏
  const jueKeys = ypAllJueKeys();
  // 全部鸣：残页里永远没有，只能从魂身上来，必须单独枚举，否则壶里没魂时选不到
  const mingKeys = ypAllMingKeys();
  // 合并去重；jt/js 是页 key，不是可选目标
  const all = [...new Set([...stat.keys(), ...Object.keys(pages), ...jueKeys, ...mingKeys])].filter(k => !/^j[ts]:/.test(k));
  // 基础 / 特殊
  const basic = [], special = [];
  // 逐个分类
  for (const k of all) (ypIsSpecial(k) ? special : basic).push(k);
  // 返回
  return { basic, special, stat, pages };
}
// 已选目标的一个标签：基础可切档位，特殊显示类型与缺页状态，右侧删除
function ypTargetChip(k, stat, base, mingMap) {
  // 是否基础词条
  const basic = ypTargetKind(k) === 'basic';
  // 壶内统计
  const o = stat.get(k) || { n: 0, hi: 0 };
  // 特殊词条的可写状态：复用外部底子与鸣统计，避免每颗标签重复扫壶
  const av = basic ? null : ypPickAvail(k, base, mingMap);
  // 悬停说明：基础看持有量，特殊看残页需求
  const tip = basic
    ? `${o.n ? `持有 ${o.n}` : '未持有'}${o.hi ? ` · 高 ${o.hi}` : ''}`
    : av.text;
  // 档位：基础可点切换，特殊只显示类型
  const tier = basic
    ? `<button class="tier" data-yp="tier" data-v="${ypEsc(k)}" title="点击切换：需高级 / 普通即可">${ypHiReq(k) ? '高' : '普'}</button>`
    : `<span class="kind">${ypEsc(ypKindLabel(k))}</span>`;
  // 缺页的特殊词条描红
  const miss = !basic && !av.ok ? ' miss' : '';
  // 返回
  return `<span class="chip tgt${miss}" title="${ypEsc(k)} · ${ypEsc(tip)}">
    <span class="nm">${ypEsc(ypKn(k))}</span>${tier}<button class="del" data-yp="targetdel" data-v="${ypEsc(k)}" title="移出目标">×</button>
  </span>`;
}
// 已选摘要（标题栏右侧）：最多列 4 个名字，剩下的用「等 N 条」收掉
function ypPickSelTx() {
  // 草稿
  const pd = YP.picker.draft;
  // 上限
  const L = ypTgtLimits();
  // 计数
  const n = ypTgtCount(pd);
  // 名字
  const names = [...pd].map(k => ypEsc(ypKn(k)));
  // 摘要
  const sum = names.length ? `${names.slice(0, 4).join('、')}${names.length > 4 ? ` 等 ${names.length} 条` : ''}` : '还没选';
  // 返回（普通 / 秘技分别显示上限，超了标红）
  const lim = `<span${n.basic > L.basic || n.mi > L.mi ? ' style="color:#f08a9a"' : ''}>普通 ${n.basic}/${L.basic} · 秘技 ${n.mi}/${L.mi}</span>`;
  // 返回
  return `已选 <b>${pd.size}</b> 条（${lim}）：${sum}`;
}
// 基础词条的类别中文名（列表里当「类型」列显示）
function ypCatLabel(k) {
  // 类别
  const c = ypCat(k);
  // 映射
  return ({ off: '攻击', def: '防御', fx: '特效' })[c] || '特效';
}
// 某条基础词条在壶里的单条数值范围（只用于悬停预览）
function ypAffValRange(k) {
  // 最小 / 最大
  let lo = Infinity, hi = -Infinity;
  // 扫壶
  for (const s of (A.yao.pot || [])) {
    // 逐条
    for (const x of (s.sk || [])) {
      // 命中且带数值
      if (x.k !== k || !Number.isFinite(x.v)) continue;
      // 更新区间
      if (x.v < lo) lo = x.v;
      if (x.v > hi) hi = x.v;
    }
  }
  // 没有数值
  if (!Number.isFinite(lo)) return '';
  // 单值 / 区间
  return lo === hi ? `+${ypV1(lo)}` : `+${ypV1(lo)} ~ +${ypV1(hi)}`;
}
// 特殊词条来源说明（可折叠）
function ypSrcHelpHtml() {
  // 展开状态
  const open = !!YP.picker.help;
  // 入口
  const line = `<button class="srcline" data-yp="pickhelp">这些特殊词条怎么获得？${open ? ' ▴' : ' ▾'}</button>`;
  // 收起只留一行
  if (!open) return line;
  // 展开
  return line + `<div class="srcbox">
    <div><b>化</b>（词条化 / 元素化 / 状态化）：用「化页」残页批命写入。</div>
    <div><b>契</b>：用「契页」残页批命写入。</div>
    <div><b>变</b>：用「变页」残页批命写入。</div>
    <div><b>诀</b>：1 张诀页（时机）+ 1 张术页（术）合出一条诀，改诀只吃普通残页。</div>
    <div><b>鸣</b>：只出在魂身上，残页抽不到；把带这条鸣的魂当副灵「夺魂」抢过来（每次 25%，失败只损失魂）。</div>
    <div><b>秘技</b>：用「秘技页」残页批命写入；秘技上限 ${ypMiCap()} 条，契 / 变 / 化 / 诀 / 鸣都算在这 ${ypMiCap()} 条里。</div>
    <div><b>拓印</b>：不是残页词条，也不进目标；在「拓印」页拿背包里的上古 / 太古传奇灵器当料，花魂玉刻到已装备灵器的器灵上（魂玉 太古 60 / 上古 120，同名不叠加、有生效上限）。</div>
    <div class="hint">残页来源：普通残页＝刷图掉落 / 超度妖灵 / 12 魂玉换随机一张；高级（朱批）残页＝精英 / 秘境 / 幽冥掉落，普通残页不能升成高级。</div>
  </div>`;
}
// 词条选择器：标题栏放 Tab 与已选摘要，列表一行一条
function ypPickerHtml() {
  // 状态
  const p = YP.picker;
  // 草稿总数
  const n = p.draft.size;
  // 当前 Tab
  const basic = p.tab === 'basic';
  // 返回
  return `<div class="ypmask" data-yp="pickclose">
    <div class="ypmodal" data-yp="pickstop">
      <div class="pickhead">
        <span class="ico">${basic ? '灵' : '秘'}</span>
        <div class="ttl"><b>添加词条</b></div>
        <div class="seg">
          <button class="tab${basic ? ' on' : ''}" data-yp="picktab" data-v="basic">基础词条</button>
          <button class="tab${basic ? '' : ' on'}" data-yp="picktab" data-v="special">特殊词条</button>
        </div>
        <span class="sel" data-yp-pickn>${ypPickSelTx()}</span>
        <button class="btn icon" data-yp="pickclose" title="关闭">×</button>
      </div>
      ${basic ? ypPickBasicHtml() : ypPickSpecialHtml()}
      <footer><span class="hint">保存后写回第 1 步目标</span><span class="sp" style="margin-left:auto"></span><button class="btn" data-yp="pickcancel">放弃</button><button class="btn pri" data-yp="pickconfirm" data-yp-pickbtn>${n ? `保存目标（${n} 条）` : '清空目标'}</button></footer>
    </div>
  </div>`;
}
// 选择器「已选置顶」开关：默认关闭，点选不跳位；开启后已选排到最前
function ypPinPill() {
  // 当前是否开启
  const on = !!YP.picker.pinSel;
  // 返回按钮
  return `<button class="pill${on ? ' on' : ''}" data-yp="pickpin" style="margin-left:auto" title="默认关闭：点选后不改变列表顺序；开启后已选词条排到最前">已选置顶：${on ? '开' : '关'}</button>`;
}
// 基础词条选择区
function ypPickBasicHtml() {
  // 状态
  const p = YP.picker;
  // 候选池
  const pool = ypTargetPool();
  // 搜索词
  const q = p.q.trim();
  // 过滤：名字 / key / 类型名（搜「攻击」= 整类攻击词条）
  let list = pool.basic.filter(k => !q || ypKn(k).indexOf(q) >= 0 || String(k).indexOf(q) >= 0 || ypCatLabel(k).indexOf(q) >= 0);
  // 分类过滤（点了小分类才细化）
  if (p.cat !== 'all') list = list.filter(k => ypCat(k) === p.cat);
  // 排序：默认按持有数、名字；只有开启「已选置顶」才把选中的排最前
  list.sort((a, b) => {
    // 开启时才按选中状态前置，避免点选后列表跳动
    if (p.pinSel) {
      // 已选优先
      const sa = p.draft.has(a) ? 0 : 1, sb = p.draft.has(b) ? 0 : 1;
      // 选中状态不同
      if (sa !== sb) return sa - sb;
    }
    // 持有数
    const x = pool.stat.get(a) || { n: 0 }, y = pool.stat.get(b) || { n: 0 };
    // 数量降序，再按名字
    return y.n - x.n || String(ypKn(a)).localeCompare(String(ypKn(b)));
  });
  // 上限
  const L = ypTgtLimits();
  // 草稿里的普通条数
  const bN = ypTgtCount(p.draft).basic;
  // 普通已满
  const full = bN >= L.basic;
  // 行
  const rows = list.map(k => {
    // 壶内统计
    const o = pool.stat.get(k) || { n: 0, hi: 0 };
    // 草稿里已选
    const on = p.draft.has(k);
    // 已达上限且未选：灰掉不可加
    const dis = !on && full;
    // 类型
    const cat = ypCatLabel(k);
    // 数值区间
    const val = ypAffValRange(k);
    // 悬停预览：数量 + 单条数值
    const tip = `${ypKn(k)}（${cat}）\n${o.n ? `壶里持有 ${o.n} 条${o.hi ? `，其中高级 ${o.hi} 条` : ''}` : '壶里没有带这条的妖灵'}${val ? `\n单条数值 ${val}` : ''}\n${dis ? `已达普通上限 ${L.basic} 条，先取消一条再加` : '点一下加入目标，再点一次取消'}`;
    // 返回
    return `<div class="pk${on ? ' on' : ''}${dis ? ' dis' : ''}" data-yp="picktoggle" data-v="${ypEsc(k)}" data-tip="${ypEsc(tip)}">
      <span class="nm">${ypEsc(ypKn(k))}</span><span class="kd">${cat}</span><span class="qt${o.n ? ' ok' : ''}">${o.n ? `持有 ${o.n}` : '未持有'}</span>
    </div>`;
  }).join('');
  // 返回
  return `<div class="pickbar">
    <div class="sbox"><span class="sico">⌕</span>
      <input class="search" data-yp="pickq" placeholder="搜索词条名 / 类型…" value="${ypEsc(p.q)}">
      ${p.q ? '<button class="sclr" data-yp="pickclear" title="清空搜索">×</button>' : ''}
    </div>
    <div class="filters"><span class="flabel">类型</span>
      ${[['all', '全部'], ['off', '攻击'], ['def', '防御'], ['fx', '特效']].map(([v, n]) => `<button class="pill${p.cat === v ? ' on' : ''}" data-yp="pickcat" data-v="${v}">${n}</button>`).join('')}
      ${ypPinPill()}
      <span class="flabel" style="margin-left:8px">共 ${list.length} 条</span>
    </div>
  </div>
  <div class="picklist">${rows || '<div class="empty">没有匹配的基础词条</div>'}</div>`;
}
// 特殊词条选择区：全部 / 化 / 契 / 变 / 诀 / 鸣 / 秘技
function ypPickSpecialHtml() {
  // 状态
  const p = YP.picker;
  // 候选池
  const pool = ypTargetPool();
  // 当前底子只取一次，避免每个候选都扫壶
  const base = ypBase();
  // 子类（「全部」放在最前：搜索时先在整个大分类里找）
  const subs = [['all', '全部'], ['hua', '化'], ['qi', '契'], ['bian', '变'], ['jue', '诀'], ['ming', '鸣'], ['mi', '秘技']];
  // 当前子类
  const sub = p.sub && p.sub !== '' ? p.sub : 'all';
  // 搜索词
  const q = p.q.trim();
  // 候选：全部 = 所有特殊词条；点了子类才缩小范围
  let list = sub === 'all' ? pool.special.slice() : pool.special.filter(k => ypTargetKind(k) === sub);
  // 搜索：名字 / key / 类型名（搜「契」= 全部契）
  if (q) list = list.filter(k => ypKn(k).indexOf(q) >= 0 || String(k).indexOf(q) >= 0 || ypKindLabel(k).indexOf(q) >= 0);
  // 鸣 -> 魂只数只扫一遍壶，排序与行渲染共用
  const mingMap = ypMingCountMap(base);
  // 逐条预计算来源状态：排序比较器里只读结果，不再扫壶
  const avMap = new Map();
  // 逐条候选
  for (const k of list) avMap.set(k, ypPickAvail(k, base, mingMap));
  // 排序：默认按来源、类型、名字；只有开启「已选置顶」才把选中的排最前
  list.sort((a, b) => {
    // 开启时才按选中状态前置，避免点选后列表跳动
    if (p.pinSel) {
      // 已选优先
      const sa = p.draft.has(a) ? 0 : 1, sb = p.draft.has(b) ? 0 : 1;
      // 选中状态不同
      if (sa !== sb) return sa - sb;
    }
    // 来源状态：直接读预计算结果
    const oa = avMap.get(a), ob = avMap.get(b);
    // 有来源优先
    if (oa.ok !== ob.ok) return oa.ok ? -1 : 1;
    // 同状态按类型名、再按词条名
    return String(ypKindLabel(a)).localeCompare(String(ypKindLabel(b))) || String(ypKn(a)).localeCompare(String(ypKn(b)));
  });
  // 子类按钮
  const tabs = subs.map(([v, n]) => {
    // 该子类数量
    const cnt = v === 'all' ? pool.special.length : pool.special.filter(k => ypTargetKind(k) === v).length;
    // 返回
    return `<button class="pill${sub === v ? ' on' : ''}" data-yp="picksub" data-v="${v}">${n}${cnt ? `<small>${cnt}</small>` : ''}</button>`;
  }).join('');
  // 上限
  const L = ypTgtLimits();
  // 草稿里的秘技条数
  const miN = ypTgtCount(p.draft).mi;
  // 秘技已满
  const full = miN >= L.mi;
  // 行：缺来源的整行标红，默认就列出来
  const rows = list.map(k => {
    // 来源状态：直接读预计算结果
    const av = avMap.get(k);
    // 草稿里已选
    const on = p.draft.has(k);
    // 已达上限且未选：灰掉不可加
    const dis = !on && full;
    // 类型
    const kd = ypKindLabel(k);
    // 悬停预览
    const tip = `${ypKn(k)}（${kd}）\n${av.tip || av.text}\n${dis ? `已达秘技上限 ${L.mi} 条，先取消一条再加` : '点一下加入目标，再点一次取消'}`;
    // 返回
    return `<div class="pk${av.ok ? '' : ' bad'}${on ? ' on' : ''}${dis ? ' dis' : ''}" data-yp="picktoggle" data-v="${ypEsc(k)}" data-tip="${ypEsc(tip)}">
      <span class="nm">${ypEsc(ypKn(k))}</span><span class="kd">${kd}</span><span class="qt ${av.ok ? 'ok' : 'bad'}">${ypEsc(av.text)}</span>
    </div>`;
  }).join('');
  // 返回
  return `<div class="pickbar">
    <div class="sbox"><span class="sico">⌕</span>
      <input class="search" data-yp="pickq" placeholder="搜索词条名 / 类型（如 鸣、诀）…" value="${ypEsc(p.q)}">
      ${p.q ? '<button class="sclr" data-yp="pickclear" title="清空搜索">×</button>' : ''}
    </div>
    <div class="filters"><span class="flabel">类型</span>${tabs}${ypPinPill()}<span class="flabel" style="margin-left:8px">共 ${list.length} 条</span></div>
    ${ypSrcHelpHtml()}
  </div>
  <div class="picklist">${rows || '<div class="empty">没有匹配的特殊词条</div>'}</div>`;
}
// 可行结论 + 可展开原因
// 缺口对应的下一步：能跳到对应块就跳，跳不过去给操作指引
function ypGapBtn(g) {
  // 高级残页 / 朱批 / 只有普通版 → 跳到方案页的批命块看缺口
  if (/高级残页|朱批|只有普通|升成高级/.test(g)) return '<button class="btn pri" data-yp="collectstart" title="自动刷幽冥凑残页，够量即停">一键刷资源</button>';
  // 普通残页 → 刷图 / 超度 / 魂玉换，都只能拿随机词条的普通残页
  if (/普通残页|残页/.test(g)) return '<button class="btn pri" data-yp="collectstart" title="自动刷幽冥凑普通残页，够量即停">一键刷资源</button>';
  // 魂玉
  if (/魂玉/.test(g)) return '<button class="btn pri" data-yp="collectstart" title="自动刷幽冥凑魂玉，够量即停">一键刷资源</button>';
  // 材料 / 来源
  if (/材料|来源/.test(g)) return '<button class="btn" data-yp="gapgo" data-v="target" title="回目标页调整，或去炼妖壶里补材料">去补材料</button>';
  // 其他
  return '<button class="btn" data-yp="why">看原因</button>';
}
// 续跑条：进度按读档后妖灵的实际状态算
function ypResumeBar() {
  // 壶里最接近完成的半成品
  const best = ypResumeBest();
  // 没手动换过底子时，直接提示已自动接上
  if (best && (!YP.baseId || YP.baseId === best.s.id)) {
    // 还缺的名字
    const miss = best.miss.slice(0, 5).map(ypKn).join('、') + (best.miss.length > 5 ? '…' : '');
    // 返回
    return `<div class="box warn" style="margin:6px 8px 0">
      <div class="row" style="align-items:center"><span style="flex:1">已自动选中壶里最接近完成的「${ypEsc(yaoName(best.s))}」：已带 <b>${best.hit}</b>/${best.total}${miss ? `，还缺 ${ypEsc(miss)}` : ''}；点下一步接着用这只，不会把已写好的普通词条重来。要换一只用下方「底子」下拉。</span>
        <button class="btn pri" data-yp="resume">继续这只</button></div>
      <div class="hint">选择口径：命中数最多（最接近完成）优先；同分优先上次那只；自带非目标秘技的底子按选材口径排除，不会因为续跑又选回来。</div>
    </div>`;
  }
  // 续跑信息
  const r = ypResumeInfo();
  // 没有（妖灵不在 / 已补齐）：连同入口一起隐藏
  if (!r) return '';
  // 当前实际选中的底子
  const cur = ypBase();
  // 底子还在，但当前选的是另一只
  const other = !!cur && cur.id !== r.rec.baseId;
  // 目标变化的两种文案：条数变了 vs 只改档位
  const changeTx = !r.changed ? '' : ((r.addN + r.delN) > 0
    ? `上次目标是 ${r.oldN} 条，当前是 ${r.curN} 条，已写条数按当前目标重算为 <b>${r.hit}/${r.total}</b>`
    : `目标条数不变（${r.total} 条），但有 ${r.tierN} 条档位变化，已写条数按当前档位重算为 <b>${r.hit}/${r.total}</b>`);
  // 标题：目标变过 / 底子换成另一只，都要问清楚
  const head = other
    ? `上次的底子「${ypEsc(yaoName(r.s))}」还在，当前选的是「${ypEsc(yaoName(cur))}」${changeTx ? `；${changeTx}` : ''}，是否用「${ypEsc(yaoName(r.s))}」继续？`
    : (r.changed
      ? `${changeTx}，是否继续？`
      : `上次停在 <b>${r.hit}</b>/${r.total}「${ypEsc(yaoName(r.s))}」，继续？`);
  // 画押提示：失败不会顶掉画押位
  const lock = r.s.lock ? `<div class="hint">底子已画押「${ypEsc(ypKn(r.s.lock))}」，批命失败不会顶掉它。</div>` : '';
  // 返回
  return `<div class="box warn" style="margin:6px 8px 0">
    <div class="row" style="align-items:center"><span style="flex:1">${head}</span>
      <button class="btn pri" data-yp="resume">${other ? '用这只继续' : '继续'}</button><button class="btn" data-yp="resumex">忽略</button></div>
    ${lock}
    <div class="hint">进度按读档后的妖灵重新统计，不用面板旧快照；目标改过就按当前目标算；换目标后交集 < 2 条或 < 30% 时不会出现。</div>
  </div>`;
}
// 方案页主入口
function ypStepPlan(d0) {
  // 数据
  const d = d0 || ypPlanData();
  // 底子
  const base = d.base;
  // 当前推荐材料（用于材料行的炼妖期望）
  const mate = d.pick && d.pick.mate;
  // 底子已带几条目标
  const hitN = base ? ypMateHitN(base) : 0;
  // 底子选项
  // 底子候选：已按目标种族 + 无杂技优先排序；多给一些选项，方便手动挑同族基材
  const baseList = ypBases();
  // 选项（带杂技标注）
  const baseOpt = baseList.slice(0, 60).map(s => {
    // 杂技
    const j = ypBaseJunk(s);
    // 档位：带目标秘技 > 无秘技 > 带非目标秘技
    const tier = ypBaseTier(s);
    // 档位标注
    const tierTag = tier === 0 ? ' · 带目标秘技' : (tier === 1 ? ' · 无秘技' : ' · 带非目标秘技');
    // 杂技标注
    const tag = j.clean ? ' · 无杂技' : ` · 杂灵技${j.ling}/杂秘技${j.mi}`;
    // 魂不能当主灵
    const soulTag = ypIsSoul(s) ? ' · 魂（不能当主灵）' : '';
    // 返回
    return `<option value="${ypEsc(s.id)}"${base && base.id === s.id ? ' selected' : ''}>${ypEsc(yaoName(s))} · ${s.sk.length}条 · ${ypKind(s.kind)}${tierTag}${tag}${soulTag}</option>`;
  }).join('');
  // 合成说明
  const synDesc = d.syn.ok
    ? `必定命中（100%）：自动必带 ${d.syn.best.auto.length} 条 + 手选 ${d.syn.best.manual.length} 条；成品资质 攻${d.syn.best.exApt[0]} 御${d.syn.best.exApt[1]} 灵${d.syn.best.exApt[2]} · 成长 ${d.syn.best.exG.toFixed(3)}；${ypNum(d.scost.jade)} 魂玉 + ${ypNum(d.scost.gold)} 金币；画押会丢`
    : `不可行：${d.syn.reason}`;
  // 批命候选
  const able = d.book.filter(x => x.has);
  // 批命说明
  const bookDesc = able.length
    ? `有残页：${able.map(x => ypKn(x.k)).join('、')}；当前 ${base ? base.sk.length : 0} 条，加格率 ${Math.round((able[0].chance || 0) * 100)}%；消耗 1 张残页，失败会顶掉一条未画押词条`
    : '没有对应残页（或目标都已在身上）';
  // 画押候选（未锁时给下拉，选项里带两档残页数量）
  const lockCand = base && !base.lock ? ypLockCand(base) : [];
  // 画押成本
  const lockCost = (typeof YAO_BAL !== 'undefined' && YAO_BAL.jade && YAO_BAL.jade.lock) || 30;
  // 自动建议
  const lockAuto = lockCand[0] ? lockCand[0].k : '';
  // 画押下拉：自动 / 不画押 / 逐条候选
  const lockSel = lockCand.length ? `<div class="row" style="align-items:center;gap:6px;margin-top:4px"><span class="hint">锁哪条</span><select data-yp="lockpick">
    <option value=""${YP.lockPick ? '' : ' selected'}>自动 · 建议「${ypEsc(ypKn(lockAuto))}」</option>
    <option value="none"${YP.lockPick === 'none' ? ' selected' : ''}>不画押</option>
    ${lockCand.map(c => `<option value="${ypEsc(c.k)}"${YP.lockPick === c.k ? ' selected' : ''}>「${ypEsc(ypKn(c.k))}」${c.k === lockAuto ? ' · 建议' : ''} · 朱批 ${c.hi} / 普通 ${c.lo}</option>`).join('')}
  </select><span class="hint">按「补回来最难」排序：需要的档位残页越少越靠前</span></div>` : '';
  // 画押说明
  const lockDesc = (d.lock ? `可锁「${ypKn(d.lock)}」；${lockCost} 魂玉 + 1 朱砂，之后 100% 继承、不被批命顶掉` : (base && base.lock ? `已画押「${ypKn(base.lock)}」` : (YP.lockPick === 'none' ? '已选择不画押' : `暂无可锁目标或资源不足（${lockCost} 魂玉 + 1 朱砂）`))) + lockSel;
  // 单步凑不齐时的推进材料（只算一次，模板里复用）
  const pgm = (!d.pick || !(d.pick.p > 0)) && d.base ? ypProgressMate(ypProgCfg(d.base)) : null;
  // 炼妖说明
  const fuseDesc = d.p > 0
    ? `单次 ${ypPct(d.p)}，期望 ${d.need.toFixed(1)} 次 / ${ypNum(d.need * d.cost.jade)} 魂玉 / ${ypNum(d.need * d.cost.gold)} 金币；材料够 ${d.mats} 次`
    : (d.cov.lack.filter(k => !ypLackAlt(k, d.base)).length ? '壶里没有目标来源，单次恒为 0' : `单步凑不齐，改为分步合并（这一步能补 ${pgm ? pgm.gain : 0} 条）`);
  // 兑换说明
  const spDesc = d.spId ? `召出「${ypEsc((yaoSilentName(d.spId)))}」：妖魄 ${d.soul}/${d.essence}（每次 10）` : '没有限制种族，可跳过';
  // 缺口
  const gaps = ypGaps(base, d.pick ? d.pick.mate : null, d.p, d.ratchet);
  // 可 100% 升高级的条目
  const ups = ypBookUp(base);
  // 批命直写预估（复用方案数据）
  const rat = d.ratchet;
  // 残页总量
  const pageStock = ypPageStock();
  // 底子占位预算（只读展示）
  const sbNow = base ? ypSlotBudget() : null;
  // 无关秘技数（预算里的永久杂秘技）
  const extraMi = sbNow ? sbNow.baseMi : 0;
  // 底子资质估计（只读）
  const aptCeil = ypBaseAptCeil(base);
  // 材料池体检
  const pst = ypPoolStat();
  // 组合判定
  const combo = ypCombo(d);
  // 方案块
  const plans = [
    ypPlanRow('sp', '妖魄兑换定种族', `<span class="hint">${d.spId ? (d.soul >= d.essence ? '可兑换 ✓' : '妖魄不足') : '未启用种族'}</span>`, spDesc),
    ypPlanRow('book', '批命直写词条', `<span class="hint">${able.length ? '可用 ✓' : '无残页'}</span>`, bookDesc),
    ypPlanRow('lock', '画押保底', `<span class="hint">${d.lock ? '可画押 ✓' : '跳过'}</span>`, lockDesc),
    ypPlanRow('synth', '定向合成收尾', `<span class="hint">${d.syn.ok ? '100% ✓' : '不可行'}</span>`, synDesc),
    ypPlanRow('fuse', '炼妖兜底重掷', `<span class="hint">${d.p > 0 ? ypPct(d.p) : (d.cov.lack.length ? '不可行' : '分步可行')}</span>`, fuseDesc),
  ].join('');
  // 安全阀
  const gd = YP.guard;
  // 返回
  return `<div class="grid">
  <div>
    ${ypGradBox()}
    <div class="hint">一键毕业会自动写灵技 / 契、升高级、夺魂补鸣、入器；条件不足时底部「下一步」不可点，按上方清单补齐即可。</div>
    <div class="hint">策略：先写普通灵技（便宜、可补），再写契；升高级不会顶词条，夺魂补鸣只加不顶。稀缺秘技尽量放在最后写，必要时画押保护。</div>
  </div>
  <div id="yp-base-block">
    <h3>底子与目标装备</h3>
    <div class="row"><span class="nm">底子</span><select data-yp="base" style="flex:1">${baseOpt || '<option>没有可用主灵</option>'}</select></div>
    ${YP.replan ? `<div class="hint" style="color:#8fd6a4">已按新底子重算：推荐 ${ypEsc(((ypRecommend(d) || {}).pick || {}).name || '—')}</div>` : ''}
    ${base ? `<div class="hint">底子 ${ypAptSpans(ypAptExpParts(base.apt, mate ? mate.apt : null))}<span style="display:inline-block;white-space:nowrap">；成长 ${(+base.g || 0).toFixed(3)}</span>${base && mate ? `<span class="help" data-tip="这对父母：${ypEsc(ypScoreLine(base, mate))}">?</span>` : ''}</div>` : ''}
    ${base && YP.spGoal && base.sp !== YP.spGoal ? `<div class="hint" style="color:#f0d070">底子种族「${ypEsc(yaoSilentName(base.sp))}」≠ 目标成品种族「${ypEsc(yaoSilentName(YP.spGoal))}」：毕业流程不含炼妖，成品种族不会改变；炼妖时孩子种族为父母各 50%，双亲都为目标种族才是 100%。</div>` : ''}
    ${!baseList.length ? `<div class="hint" style="color:#f0d070">壶里没有能放下当前目标的${YP.spGoal ? `「${ypEsc(yaoSilentName(YP.spGoal))}」种族` : ''}底子：候选可能都自带非目标秘技，或目标超过格位。先去抓捕 / 用妖魄兑换同族，或减少秘技目标 / 清掉「目标成品种族」。</div>` : ''}
    ${(() => {
      // 更干净的底子建议
      const ca = ypBaseCleanAdvice();
      // 没有就不显示
      return ca ? `<div class="hint" style="color:#f0d070">当前底子有 ${ca.curJunk.junk} 条非目标词条（杂秘技 ${ca.curJunk.mi}）；「${ypEsc(yaoName(ca.best))}」${ca.bestTier === 0 ? '档位更优（带目标秘技）' : (ca.bestTier === 1 ? '档位更优（无秘技）' : '更干净')}（杂灵技 ${ca.bestJunk.ling} / 杂秘技 ${ca.bestJunk.mi}），可切换 <button class="btn" data-yp="basepick" data-v="${ypEsc(ca.best.id)}">换底子</button></div>` : '';
    })()}
    ${base && sbNow ? `<div class="hint">底子永久杂秘技 ${extraMi} 条、杂灵技 ${sbNow.junkLing || 0} 条；目标灵技 + 秘技 = ${sbNow.total}/${sbNow.cap}，灵技还能放 ${sbNow.lingRoom} 条（杂灵技会再挤占）。</div>` : ''}
    ${base && aptCeil ? `<div class="hint">按壶内同族资质前 3 只 ×1.025 估计：单步定向合成后资质约 攻${aptCeil[0]} / 御${aptCeil[1]} / 灵${aptCeil[2]}（封顶 3000）。</div>` : ''}
    ${base && mate ? `<div class="hint">材料 ${ypEsc(yaoName(mate))} ${ypAptSpans(ypAptExpParts(mate.apt, base.apt))}</div>` : ''}
    ${(() => {
      // 数值更高的底子建议
      const va = ypBaseValAdvice();
      // 没有就不显示
      return va ? `<div class="hint" style="color:#f0d070">已选「${ypEsc(yaoName(va.cur))}」，但「${ypEsc(yaoName(va.best))}」的数值系数高 ${va.diff}%，可切换 <button class="btn" data-yp="basepick" data-v="${ypEsc(va.best.id)}">切换</button></div>` : '';
    })()}
    <div class="row" id="ypfix-host"><span class="nm">宿主</span><select data-yp="host" style="flex:1">${ypHostOption()}</select></div>
    <div class="hint">${ypHosts().length ? `背包里有 ${ypHosts().length} 件可用白装；入器需 10 魂玉` : '没有可用白装（武器 / 戒指 / 护符，未封过器灵）'}</div>
    ${ypSlotBox()}
    <h3 style="margin-top:8px">秘境 / 终焉</h3>
    ${ypRiftBox()}
    ${ypDropInfoBox()}
    ${ypCollectBox()}
    ${ypUltraBox()}
    <h3 style="margin-top:8px">资源安全阀</h3>
    <div class="row"><label class="sw"><input type="checkbox" data-yp="guardon"${gd.on ? ' checked' : ''}>低于下限自动停止</label></div>
    <div class="row"><span class="nm">魂玉 ≥</span><input data-yp="guard" data-k="jade" type="number" style="width:5em" value="${gd.jade}"></div>
    <div class="row"><span class="nm">金币 ≥</span><input data-yp="guard" data-k="gold" type="number" style="width:6em" value="${gd.gold}"></div>
    <div class="row"><span class="nm">朱砂 ≥</span><input data-yp="guard" data-k="cinnabar" type="number" style="width:4em" value="${gd.cinnabar}"></div>
    <div class="row"><span class="nm">连续无进展</span><input data-yp="guard" data-k="stall" type="number" style="width:4em" value="${gd.stall}"><span class="hint">次后停止</span></div>
    <div class="hint">达到任一条件就停下并进结果页说明<span class="help" data-tip="默认：魂玉 120、金币 6000、朱砂不检查、40 次无新增目标词条。">?</span></div>
    <h3 style="margin-top:8px">诊断</h3>
    <div class="row"><button class="btn" data-yp="diag">保存日志</button><span class="hint">导出目标 / 概率中间量 / 不可行原因链</span></div>
    <div class="hint">优先写入游戏 logs 目录；写不了就下载到系统下载目录；再不行复制到剪贴板。</div>
    ${YP.diag ? `<div class="hint">${ypEsc(YP.diag)}</div>` : ''}
  </div>
</div>`;
}
// 种族名，取不到就回显 id
function yaoSilentName(id) {
  // 种族表
  const sp = typeof yaoSpecies === 'function' ? yaoSpecies()[id] : null;
  // 返回
  return sp ? sp.n : id;
}
// 宿主选项
function ypHostOption() {
  // 全部宿主
  const hosts = ypHosts();
  // 没有
  if (!hosts.length) return '<option value="">没有可用宿主</option>';
  // 当前选中
  const cur = (YP.hostId && hosts.find(x => x.id === YP.hostId)) || hosts[0];
  // 返回
  return hosts.slice(0, 40).map(it => `<option value="${ypEsc(it.id)}"${cur && cur.id === it.id ? ' selected' : ''}>${ypEsc(it.name || it.bname || '装备')} · ${ypSlotName(it.t)} · ilvl ${it.ilvl || 1}</option>`).join('');
}
// 第二步：过程
function ypStepRun(d0) {
  // 数据
  const d = d0 || ypPlanData();
  // 组合判定
  const combo = ypCombo(d);
  // 方案顺序
  const on = ['sp', 'book', 'lock', 'synth', 'fuse'].filter(id => YP.plans.has(id)).map(id => YPM[id]).join(' → ') || '（未勾选任何方案）';
  // 实时消耗
  const j = Math.max(0, YP.jade0 - A.yao.jade);
  // 金币
  const g = Math.max(0, YP.gold0 - S.gold);
  // 状态
  const state = YP.running ? '炼妖中' : (YP.attempts ? '已暂停' : '未开始');
  // 蒙特卡洛诊断（精确模式为 null）
  const mc = d.pick && d.pick.mate ? ypMCDiag(d.base, d.pick.mate) : null;
  // 算法文案：蒙特卡洛带上抽样次数与标准误
  const algoTx = !(d.pick && d.pick.mate) ? '—' : (ypProbMethod(d.base, d.pick.mate) === 'exact' ? '精确超几何' : `蒙特卡洛 ${mc ? mc.runs : 400} 次${mc ? ` ±${(mc.se * 100).toFixed(1)}%` : ''}`);
  // 误差过大提示：标准误超过抽样概率的 30%（提示旁给出提高精度的按钮）
  const mcLow = !!(mc && mc.p > 0 && mc.se > mc.p * 0.3);
  // 提示文案
  const mcWarn = mcLow ? '样本偏少，建议增加抽样次数或换精确模式（目标与池再收紧一些）' : '';
  // 预计还需次数
  const etaN = d.p > 0 ? Math.ceil(1 / d.p) : 0;
  // 当前池
  const pool = d.pick && d.pick.mate ? ypPool(d.base, d.pick.mate) : ypPool(d.base, null);
  // 上限
  const capNow = pool.has('x:m.lilong') ? 18 : 16;
  // 安全阀
  const gd = YP.guard;
  // 已写条数：按底子当前实际带的目标条数算（读实时状态，不用旧快照）
  const hitNow = d.base ? ypT().filter(k => ypHit(d.base, k, YP.onlyHi)).length : 0;
  // 还差哪几条（默认收起，展开才列名字）
  const missKeys = d.base ? ypT().filter(k => !ypHit(d.base, k, YP.onlyHi)) : ypT();
  // 已消耗残页：与本轮开始时比
  const usedPages = Math.max(0, (YP.pages0 || 0) - ypPageStock());
  // 实测每次耗时（暂停时间不计入）
  const per = YP.t0 && YP.attempts > (YP.a0 || 0) ? (Date.now() - YP.t0) / (YP.attempts - (YP.a0 || 0)) : 0;
  // 期望还需次数
  const remN = d.p > 0 ? Math.max(0, Math.ceil(1 / d.p) - YP.attempts) : 0;
  // 预计剩余时间：实测速度 × 期望剩余次数（单步概率为 0 时如实说明）
  const etaWall = !YP.t0 ? '未开始' : (d.p <= 0 ? '单步无法达成' : (remN <= 0 ? '期望次数已够' : (per > 0 ? `约 ${ypDur(remN * per)}` : '采样中')));
  // 批命缺口：只在勾了批命、还有没写的目标时显示（不拦执行）
  let gapTx = '';
  // 有底子、有缺口、勾了批命
  if (d.base && missKeys.length && YP.plans.has('book')) {
    // 批命预估（一帧内已有就复用）
    const rat = d.ratchet || ypBookRatchet(d.base);
    // 预计总需求
    const need = rat && rat.pages ? rat.pages : 0;
    // 现有（只算缺口条目当前需要的档位；诀用 jt+js 普通档合计）
    const have = missKeys.reduce((n, k) => n + (ypIsJue(k) ? ypKeyPageLo(k) : ypPageN(k, ypHiReq(k) ? 1 : 0)), 0);
    // 有预估才显示
    if (need > 0) gapTx = `<div class="kv"><span>批命缺口</span><b>预计还需 ${need} 张（本轮已消耗 ${usedPages}，现有 ${have}，还差 ${Math.max(0, need - have)}）</b></div>`;
  }
  // 返回
  return `<div class="grid">
  <div>
    ${ypGradProgressBox()}
    ${ypGoalBox()}
    ${(YP.grad.on || YP.grad.paused || YP.grad.phase) ? '' : `<h3>当前方案组合</h3>
    <div class="box"><div class="d">${on}</div></div>
    <div class="box ${combo.ok ? 'good' : 'bad'}"${combo.ok ? '' : ' style="cursor:pointer" data-yp="gotofix" data-v="why" title="点这里去「方案」页定位这一项"'}>
      <div class="t">${combo.ok ? '可达成 ✓' : '无法达成 ✗'}</div>
      <div class="d">${combo.ok ? combo.how : combo.why}</div>
      ${combo.ok ? '' : '<div class="hint">点击展开逐条原因并定位到方案页</div>'}
    </div>`}
    <h3 style="margin-top:8px">本轮</h3>
    <div class="kv"><span>已写条数</span><b data-yp-hit>${hitNow} / ${ypT().length}</b></div>
    <div class="row" style="margin:-2px 0 2px"><button class="btn" data-yp="miss" style="font-size:.8em" title="展开 / 收起还差哪几条"><span data-yp-miss>还差 ${missKeys.length} 条</span> ${YP.missOpen ? '▾' : '▸'}</button><span class="hint">只统计目标词条</span></div>
    ${YP.missOpen ? `<div class="hint" style="margin:-2px 0 3px">${missKeys.length ? '还差：' + ypEsc(missKeys.map(k => ypKn(k)).join(' · ')) : '已齐，可以去入器'}</div>` : ''}
    <div class="kv"><span>已消耗</span><b data-yp-used>残页 ${usedPages} 张 · 魂玉 ${ypNum(j)}${g ? ` · 金币 ${ypNum(g)}` : ''}</b></div>
    <div class="kv"><span>预计剩余</span><b data-yp-eta>${etaWall}</b></div>
    ${gapTx}
    <div class="kv"><span>状态</span><b>${state}</b></div>
    <div class="kv"><span>本段 / 累计</span><b>${YP.segDone}/${YP_CHUNK} · ${YP.attempts}/${YP.limit}</b></div>
    <div class="kv"><span>本段未存档</span><b>${YP.unsaved} 次（毕业单步存 / 异色料 5 次 / 普通料 20 次）</b></div>
  </div>
  <div>
    <h3>当前数据（只读）</h3>
    <div class="kv"><span title="只算目标词条是否在父母池内，不含品阶/资质门槛">词条命中</span><b>${ypPct(d.p)}</b></div>
    <div class="kv"><span>概率算法</span><b>${algoTx}<span class="help" data-tip="池 ≤ 单次上限时用精确超几何；超过上限改用蒙特卡洛（默认 400 次，可一键提到 4000 次）并给出标准误。">?</span></b></div>
    ${mcWarn ? `<div class="hint" style="color:#f0d070">${ypEsc(mcWarn)}${ypMCRuns < 4000 ? ` <button class="btn" data-yp="mchi" style="font-size:.8em">提高精度（4000 次）</button>` : '（已用 4000 次）'}</div>` : ''}
    <div class="kv"><span>期望次数</span><b>${d.p > 0 ? d.need.toFixed(1) : (d.base ? '不可单步达成' : '—')}</b></div>
    ${d.base && !(d.p > 0) ? '<div class="hint">当前没有能一步补齐全部目标的材料；执行会自动改用推进材料或批命直写，读数只反映「一步齐」的概率。</div>' : ''}
    <div class="kv"><span>期望魂玉 / 金币</span><b>${d.p > 0 ? ypNum(d.need * d.cost.jade) + ' / ' + ypNum(d.need * d.cost.gold) : '—'}</b></div>
    <div class="kv"><span>目标 / 底子 / 材料</span><b>${ypT().length} 条 · ${d.base ? ypEsc(yaoName(d.base)) : '—'} · ${d.mats}</b></div>
    <div class="hint">安全阀${gd.on ? '已开' : '已关'}<span class="help" data-tip="魂玉 ≥ ${gd.jade}、金币 ≥ ${gd.gold}${gd.cinnabar ? `、朱砂 ≥ ${gd.cinnabar}` : ''}、连续 ${gd.stall} 次无进展就停。">?</span></div>
    <div class="hint">要改目标或方案，点「1 目标」「2 方案」回去；执行会在后台继续，过程页只是停止刷新。只有点「停止」才结束本轮。</div>
    <div class="hint">池 ${pool.size} 条；保留条数 ≈ round(池 × 0.4435)，上限 ${capNow} 条。</div>
  </div>
</div>`;
}
// 入器预览的倍率拆分
// 强化 / 深渊乘区拆分（展示用；公式与 items.js plusM、abyss_etch.js abyssItemMul 一致）
function ypMulParts(it) {
  // 强化等级：>0 按实际；0 或读不到按满值 15 假设
  const plusRaw = it && Number.isFinite(it.plus) ? it.plus : null;
  const plus = plusRaw > 0 ? plusRaw : 15;
  const plusMax = !(plusRaw > 0);
  // 深渊数据：优先游戏 abyssOf
  const ab = it ? (typeof abyssOf === 'function' ? abyssOf(it) : (it.abyss || null)) : null;
  // 实际阶数
  const lvRaw = ab && Number.isFinite(ab.lv) ? ab.lv : 0;
  // 阶数：>0 按实际；未蚀刻或读不到按满值 5 阶假设
  const lv = lvRaw > 0 ? lvRaw : 5;
  const abyssMax = !(lvRaw > 0);
  // 腐化「贪婪」条数（每条让深渊加成翻倍）
  const greed = ab && Array.isArray(ab.caff) ? ab.caff.filter(k => k === 'greed').length : 0;
  // 深渊倍率：实际阶数走游戏函数，假设满值按同一公式算
  const step = (typeof ABYSS_ETCH === 'object' && ABYSS_ETCH && Number.isFinite(ABYSS_ETCH.step)) ? ABYSS_ETCH.step : .06;
  const abyssMul = (!abyssMax && typeof abyssItemMul === 'function') ? abyssItemMul(it) : 1 + step * lv * (1 + greed);
  // 强化倍率（与 items.js plusM 的强化部分一致）
  return { plus, plusMax, lv, abyssMax, greed, plusMul: ypPlusM(plus), abyssMul };
}
// 倍率展示：最多两位小数，去掉多余的 0
function ypM2(n) {
  // 两位后收尾
  return (Math.round(n * 100) / 100).toFixed(2).replace(/0$/, '').replace(/\.0$/, '');
}
// 勾选项文案：写清用的是实际值还是满值假设
function ypMulLabel(p, kind) {
  // 强化
  if (kind === 'plus') return p.plusMax ? `+15（×${ypM2(p.plusMul)}，满值假设）` : `+${p.plus}（×${ypM2(p.plusMul)}）`;
  // 深渊（贪婪会翻倍加成）
  return `${p.lv} 阶（×${ypM2(p.abyssMul)}${p.greed ? '，含贪婪' : ''}${p.abyssMax ? '，满值假设' : ''}）`;
}
// 第四步：结果
function ypStepResult(d0) {
  // 结果
  const res = YP.result;
  // 毕业汇总（有就先放最上面）
  const grad = ypGradResultBox();
  // 没有产出
  if (!res) return `${grad}<h3>结果</h3><div class="hint">还没有产出。回到「过程」开始一轮，或点下面的「再来一轮」。</div>`;
  // 活着的孩子
  const spirit = yaoFind(res.child.id) || res.child;
  // 宿主
  const hosts = ypHosts();
  // 选定宿主
  const host = (YP.hostId && hosts.find(x => x.id === YP.hostId)) || hosts[0];
  // 最终判定
  const goal = ypGoal(spirit, host);
  // 方案下一轮建议（复用整窗渲染传下来的）
  const d = d0 || ypPlanData();
  // 缺口：已经达成就不念缺口
  const gaps = goal.ok ? [] : ypGaps(spirit, null, 0, d.ratchet);
  // 入器对比
  const cmp = ypCompare(host, spirit);
  // 宿主乘区（强化 / 深渊）
  const mp = cmp ? ypMulParts(host) : null;
  // 旧装备乘区
  const mw = cmp ? ypMulParts(cmp.worn) : null;
  // 按勾选叠加：强化 × 深渊
  const nextMul = mp ? (YP.estPlus ? mp.plusMul : 1) * (YP.estAbyss ? mp.abyssMul : 1) : 1;
  // 旧装备按同样的勾选算
  const nowMul = mw ? (YP.estPlus ? mw.plusMul : 1) * (YP.estAbyss ? mw.abyssMul : 1) : 1;
  // 展示一个乘完的值
  const mv = (v, m) => v ? ypV1(v * m) : '—';
  // 假设说明：实际 / 满值 / 未计入都写明
  const asm = [];
  if (mp) {
    // 强化
    if (!YP.estPlus) asm.push('强化未计入');
    else if (mp.plusMax) asm.push('宿主未强化，强化按 +15 满值假设计算');
    else asm.push(`宿主实际强化 +${mp.plus}`);
    // 深渊
    if (!YP.estAbyss) asm.push('深渊未计入');
    else if (mp.abyssMax) asm.push('宿主未蚀刻深渊，深渊按 5 阶满值假设计算');
    else asm.push(`宿主实际深渊 ${mp.lv} 阶${mp.greed ? '（含贪婪）' : ''}`);
    // 当前列的算法
    if (cmp.worn && cmp.old.length && (YP.estPlus || YP.estAbyss)) asm.push('当前列按旧装备自身的强化 / 深渊计算');
  }
  // 对比块：没有宿主时也把勾选项画出来，但禁用并说明原因
  const cmpBox = !cmp ? `<div class="box"><div class="t">入器预览</div>
    <div class="row">
      <label class="sw"><input type="checkbox" disabled>计入强化 +15（×2.2，满值假设）</label>
      <label class="sw"><input type="checkbox" disabled>计入深渊（未选宿主，不可用）</label>
    </div>
    <div class="hint">没有可用宿主，无法预览入器效果；深渊加成需要宿主才能读阶数与蚀刻，因此不按默认值计算。</div>
  </div>` : `<div class="box ${cmp.better ? 'good' : 'warn'}">
    <div class="t">入器预览：${ypEsc(ypSlotName(host.t))} · ilvl ${host.ilvl || 1}</div>
    <div class="row">
      <label class="sw"><input type="checkbox" data-yp="estplus"${YP.estPlus ? ' checked' : ''}>计入强化 ${ypMulLabel(mp, 'plus')}</label>
      <label class="sw"><input type="checkbox" data-yp="estabyss"${YP.estAbyss ? ' checked' : ''}>计入深渊 ${ypMulLabel(mp, 'abyss')}</label>
    </div>
    <div class="d">${cmp.worn ? `当前穿戴：${ypEsc(cmp.worn.name || cmp.worn.bname || '已穿戴')}${cmp.worn.ling ? '' : '（没有器灵词条）'}` : '当前该部位空着'}</div>
    ${cmp.rows.length ? cmp.rows.map(r => `<div class="kv"><span>${ypEsc(ypKn(r.k))}</span><b>${mv(r.now, nowMul)} → ${mv(r.next, nextMul)}</b></div>`).join('') : '<div class="hint">目标词条为空</div>'}
    <div class="hint">目标词条总值 ${mv(cmp.sumOld, nowMul)} → ${mv(cmp.sumNext, nextMul)}，${cmp.better ? '不比当前差' : '低于当前装备，入器会顶掉现有器灵'}。</div>
    ${asm.length ? `<div class="hint">${asm.join('；')}。</div>` : ''}
    <div class="hint">数值 = 裸值 × 强化 × 深渊；只影响这里显示，不改评分、排序与执行。</div>
  </div>`;
  // ETA
  const etaN = d.p > 0 ? Math.ceil(1 / d.p) : 0;
  // 返回
  return `${grad}<div class="grid">
  <div>
    ${ypCard(res)}
    ${YP.soulBuy.n ? `<div class="hint">本轮兑换消耗：${YP.soulBuy.n} 只 / ${YP.soulBuy.soul} 妖魄</div>` : ''}
    ${YP.pageBuy.n ? `<div class="hint">本轮兑换残页：${YP.pageBuy.n} 张 / ${YP.pageBuy.jade} 魂玉</div>` : ''}
    <h3 style="margin-top:6px">能否入器成目标装备</h3>
    <div class="box ${goal.ok ? 'good' : 'bad'}"><div class="t">${goal.ok ? '可以入器 ✓' : '还不能入器 ✗'}</div><div class="d">
      ${goal.miss.length ? '缺词条：' + goal.miss.map(k => ypKn(k)).join('、') + '<br>' : ''}
      ${goal.spOk ? '' : '种族不符<br>'}
      ${goal.kindOk ? '' : '品阶不够<br>'}
      ${goal.aptOk ? '' : '资质不够<br>'}
      ${hosts.length ? '' : '没有可用的白色宿主装备（武器 / 戒指 / 护符，未封过器灵）<br>'}
      ${goal.jadeOk ? '' : '魂玉不够入器（需要 ' + ((YAO_BAL && YAO_BAL.jade && YAO_BAL.jade.imbue) || 10) + '）<br>'}
      ${goal.bindOk ? '' : '这只誓约之魂和别的角色立过约，不能入器<br>'}
    </div></div>
    <div class="row"><span class="nm">宿主</span><select data-yp="host" style="flex:1">${ypHostOption()}</select></div>
    ${cmpBox}
    ${ypOutBox(host, spirit)}
    <div class="row">
      <button class="btn ${YP.confirm && YP.confirm.act === 'imbue' ? 'danger' : ''}" data-yp="imbue" data-yp-confirm="imbue" ${(!hosts.length || (YP.confirm && YP.confirm.act === 'imbue' && ypArmLeft())) ? 'disabled' : ''}>${YP.confirm && YP.confirm.act === 'imbue' ? (ypArmLeft() ? `确认（${ypArmLeft()}s）` : '点击确认入器') : '入器'}</button>
      <button class="btn" data-yp="keep" ${(!res || !yaoFind(res.child.id)) ? 'disabled title="还没有可收藏的产出"' : ''}>收藏产出</button>
      <button class="btn" data-yp="yaopen" title="去炼妖壶 → 壶中 → 筛选「收藏」找产物">打开炼妖壶</button>
    </div>
  </div>
  <div>
    <h3>缺口与下一步</h3>
    ${gaps.length ? `<div class="box warn">${gaps.map(g => `<div class="row" style="align-items:flex-start"><span class="d" style="flex:1">· ${ypEsc(g)}</span>${ypGapBtn(g)}</div>`).join('')}</div>` : '<div class="hint">没有明显缺口。</div>'}
    <div class="box"><div class="t">下一轮建议</div><div class="d">
      ${d.syn.ok ? '· 定向合成可 100% 收尾<br>' : `· 合成：${d.syn.reason}<br>`}
      ${d.lock ? `· 画押「${ypKn(d.lock)}」可保住这条<br>` : ''}
      ${d.p > 0 ? `· 炼妖单次 ${ypPct(d.p)}，预计还需约 ${etaN} 次 / ${ypNum(etaN * d.cost.jade)} 魂玉<br>` : (d.cov.lack.filter(k => !ypLackAlt(k, d.base)).length ? '· 炼妖：壶里没有目标来源<br>' : '· 炼妖：单步凑不齐，可「以此结果继续炼」分步合并<br>')}
    </div></div>
    ${ypHist()}
  </div>
</div>`;
}
// 执行中的目标达成度：N/M 条 + 进度条 + 还差哪几条 + 残页/预计 + 最近被顶掉什么
function ypGoalBox() {
  // 底子
  const base = ypBase();
  // 目标
  const T = ypT();
  // 已有
  const hit = base ? T.filter(k => ypHit(base, k, YP.onlyHi)) : [];
  // 还差
  const miss = base ? T.filter(k => !ypHit(base, k, YP.onlyHi)) : T;
  // 比例
  const pct = T.length ? Math.round(hit.length / T.length * 100) : 0;
  // 批命预估
  const rat = ypBookRatchet(base);
  // 残页总量
  const stock = ypPageStock();
  // 最近被顶掉
  const ev = (YP.lastEvict || []).map(k => ypKn(k)).join('、');
  // 最近新加
  const ad = (YP.lastAdd || []).map(k => ypKn(k)).join('、');
  // 返回
  return `<div class="box ${miss.length ? '' : 'good'}">
    <div class="t">目标 ${hit.length}/${T.length} 条 ${miss.length ? '' : '· 已齐'}</div>
    <div class="prog" style="margin:4px 0"><i style="width:${pct}%"></i></div>
    <div class="d">${miss.length ? '还差：' + ypEsc(miss.map(k => ypKn(k)).join(' · ')) : '全部命中，可以去入器'}</div>
    ${rat && rat.ok ? `<div class="d">残页剩余 <b>${stock}</b> 张 · 预计共 <b>${rat.pages}</b> 张（中位 ${rat.p50} / 90% ${rat.p90}）</div>` : ''}
    <div class="d">${ad ? `最近 + ${ypEsc(ad)}` : ''}${ev ? `${ad ? ' · ' : ''}最近被顶掉：${ypEsc(ev)}` : ''}${!ad && !ev ? '还没有写入记录' : ''}</div>
  </div>`;
}
/* ---------- 概率对照实验（仅供测试存档，结束时全部还原） ---------- */
// 实验快照：壶数组浅拷贝 + 资源 + RNG + 图鉴 / 日志
function ypExpSnap() {
  // 返回快照（壶里元素会被批命原地改，必须深拷贝，不能只拷贝数组）
  return {
    // 游戏随机数状态
    rng: A.yao.rng,
    // 壶：深拷贝，保证批命改过 sk 的个体也能还原
    pot: JSON.parse(JSON.stringify(A.yao.pot || [])),
    // 残页表
    pages: JSON.parse(JSON.stringify(A.yao.pages || {})),
    // 魂玉
    jade: A.yao.jade,
    // 金币
    gold: S.gold,
    // 图鉴
    seen: JSON.parse(JSON.stringify(A.yao.seen || {})),
    // 熔炼日志
    log: JSON.parse(JSON.stringify(A.yao.log || {})),
  };
}
// 还原快照：壶、资源、RNG、图鉴、日志全部回到实验前
// 返回 true 表示还原并校验通过；false 表示异常或校验不过，调用方必须停止实验
function ypExpRestore(s) {
  // 异常保护：还原失败不能静默，否则中间态可能被下一次存档写进正式档
  try {
    // 壶
    A.yao.pot = JSON.parse(JSON.stringify(s.pot));
    // 残页
    A.yao.pages = JSON.parse(JSON.stringify(s.pages));
    // 资源
    A.yao.jade = s.jade; S.gold = s.gold;
    // 随机数状态：不推进正式存档的随机序列
    A.yao.rng = s.rng;
    // 图鉴与日志
    A.yao.seen = JSON.parse(JSON.stringify(s.seen));
    A.yao.log = JSON.parse(JSON.stringify(s.log));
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
  const pages0 = JSON.parse(JSON.stringify(A.yao.pages || {}));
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
    A.yao.pages = JSON.parse(JSON.stringify(pages0));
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
    // 资源类卡点：残页 / 魂玉，可以一键自动凑齐
    const autoIds = hard.filter(x => /^page/.test(x.id)).map(x => x.id);
    // 缺鸣 / 缺魂不能被自动凑齐，单独提示
    const soulMiss = hard.filter(x => /^ming:/.test(x.id));
    // 需要先改目标 / 底子的卡点
    const setupMiss = hard.filter(x => /^(base|miover|ling0|qi0)$/.test(x.id));
    // 自动凑齐能不能解决当前卡点
    const canAuto = !!R.base && autoIds.length > 0 && !setupMiss.length;
    // 缺的资源名
    const missTx = hard.filter(x => /^page/.test(x.id)).map(x => x.title).join('；');
    // 下一步按钮：资源不足时直接变成「一键刷资源」
    const nextBtn = canAuto
      ? `<button class="btn pri" data-yp="collectstart"${YP.collect.on ? ' disabled' : ''} title="自动刷缺的残页 / 魂玉，够量即停">${YP.collect.on ? '自动凑齐中…' : '下一步：一键刷资源'}</button>`
      : `<button class="btn pri" data-yp="gradnext"${ready ? '' : ' disabled'} title="${ypEsc(why || '开始一键毕业')}">下一步：执行</button>`;
    // 底部提示：不只报缺什么，还要说点哪里
    const guideNote = ready
      ? '确认方案与安全阀，再点下一步执行'
      : (canAuto
        ? `还缺 ${missTx}；点「下一步：一键刷资源」会自动刷幽冥凑齐，够量即停${soulMiss.length ? `；缺魂（${soulMiss.map(x => x.title).join('、')}）仍需按上方缺口按钮手动刷` : ''}${YP.collect.on ? '；自动凑齐运行中，进度见上方「自动凑齐资源」卡' : ''}`
        : (!R.base
          ? '先在下方「底子」下拉里选一只主灵，再点下一步'
          : (setupMiss.length
            ? `先按提示处理：${setupMiss.map(x => x.title).join('；')}；回「1 目标」调整后再来`
            : (soulMiss.length
              ? `缺 ${soulMiss.map(x => x.title).join('、')}：自动凑齐只补残页 / 魂玉，魂要按上方缺口按钮去对应玩法刷`
              : '条件不足：按上方清单补齐后再点下一步'))));
    // 有错误提示时先保留错误，再接可操作指引
    const footNote = (!ready && YP.noteKind === 'bad' && YP.note) ? `${YP.note}；${guideNote}` : (ready ? (YP.note || guideNote) : guideNote);
    // 返回
    return `<footer>
    <span class="note ${YP.noteKind}">${ypEsc(footNote)}</span>
    <div class="fbtns">
      <button class="btn" data-yp="go" data-v="1">上一步</button>
      <button class="btn" data-yp="diag">保存日志</button>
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
/* ---------- 拓印模式：复用游戏 yaoTuoFits / yaoTuoCheck / yaoTuo，不改游戏本体 ---------- */
// 目标灵器：身上 + 背包里所有带妖灵（ling）的装备
function ypTuoHosts() {
  // 结果
  const out = [];
  // 身上的灵器
  for (const it of Object.values(S.equip || {})) if (it && it.ling) out.push(it);
  // 背包里的灵器
  for (const it of (S.inv || [])) if (it && it.ling) out.push(it);
  // 返回
  return out;
}
// 料清单：直接复用游戏 yaoTuoFits（r===3 且上古/太古且未锁），不自己重写条件
// 背包里的可拓印传奇：只用于选料展示，不算「同名已生效」
function ypTuoMats() {
  // 游戏函数不在就返回空
  if (typeof yaoTuoFits !== 'function') return [];
  // 过滤背包里的可拓印传奇
  return (S.inv || []).filter(lg => yaoTuoFits(lg));
}
// 料档位名：太古优先（primal 也可能带 anc）
function ypTuoTier(lg) {
  // 太古
  if (lg && lg.primal) return '太古';
  // 上古
  if (lg && lg.anc) return '上古';
  // 兜底
  return '传奇';
}
// 料将获得的拓印词条名（读游戏 LEG 表，固定映射 x:t.传奇key）
function ypTuoAffName(lg) {
  // 传奇定义
  const L = (typeof LEG !== 'undefined' && lg) ? LEG[lg.leg] : null;
  // 有名用名
  return L ? L.name : ((lg && lg.leg) || '');
}
// 料将获得的词条描述（读游戏 LEG 表）
function ypTuoAffDesc(lg) {
  // 传奇定义
  const L = (typeof LEG !== 'undefined' && lg) ? LEG[lg.leg] : null;
  // 有描述用描述
  return L ? (L.desc || '') : '';
}
// 魂玉成本：优先用游戏 yaoTuoCost（太古 60 / 上古 120）
function ypTuoJade(lg) {
  // 游戏函数在就用
  if (typeof yaoTuoCost === 'function') return yaoTuoCost(lg);
  // 兜底
  return lg && lg.primal ? 60 : 120;
}
// 目标灵器是否已装备（只有已装备的灵器，拓印才可能生效）
function ypTuoEquipped(it) {
  // 没传
  if (!it) return false;
  // 身上每个栏位
  return Object.values(S.equip || {}).some(x => x && x.id === it.id);
}
// 把魔盒槽位的值解析成传奇 key：字符串直接用；对象取 .leg；其余按物品 id 在已装备 / 背包里反查
function ypTuoCubeLeg(v) {
  // 字符串：就是传奇 key
  if (typeof v === 'string') return v;
  // 对象：优先 .leg，其次 .k
  if (v && typeof v === 'object') return v.leg || v.k || '';
  // 数字 / 其他：按物品 id 反查（只在值不是 key 时才查，避免把背包里的传奇都算成已生效）
  if (v != null) {
    // id 统一成字符串比较
    const id = String(v);
    // 先看已装备
    const eq = Object.values(S.equip || {}).find(x => x && String(x.id) === id);
    // 再看背包
    const it = eq || (S.inv || []).find(x => x && String(x.id) === id);
    // 找到灵器就取它的传奇 key
    if (it && it.leg) return it.leg;
  }
  // 认不出
  return '';
}
// 魔盒里的灵器是否有无法解析的部件（结构变化时用于状态行显式提示）
function ypTuoCubeBad() {
  // 魔盒
  const cube = (S && S.cubeEq) || null;
  // 逐栏位
  for (const v of Object.values(cube || {})) {
    // 空栏跳过
    if (!v) continue;
    // 解析成传奇 key（字符串 / 对象 .leg / 物品 id 反查）
    const k = ypTuoCubeLeg(v);
    // 认不出 key，或传奇表里没有
    if (!k || (typeof LEG !== 'undefined' && !LEG[k])) return true;
  }
  // 都能解析
  return false;
}
// 当前已生效的拓印传奇 key（按装备栏顺序、同件按词条顺序，只算前 max 个）
// 生效来源只有：身上装备 + 魔盒槽位；背包里的传奇只是「可用的料」，不算已生效
function ypTuoActiveLegs() {
  // 结果
  const out = [];
  // 上限：优先读游戏平衡表，兜底 1
  const max = (typeof YAO_MING_BAL !== 'undefined' && YAO_MING_BAL.tuo && YAO_MING_BAL.tuo.max) || 1;
  // 栏位顺序：优先用游戏 SLOTS，兜底常见顺序
  const order = (typeof SLOTS !== 'undefined' && Array.isArray(SLOTS)) ? SLOTS : ['weapon', 'offhand', 'helm', 'shoulders', 'armor', 'gloves', 'belt', 'pants', 'boots', 'ring1', 'ring2', 'amulet'];
  // 逐栏位
  for (const sl of order) {
    // 这件灵器
    const it = S.equip && S.equip[sl];
    // 没有妖灵就跳过
    if (!it || !it.ling) continue;
    // 游戏判定这件灵器上生效的拓印（已含沉睡 / 乡愁 / 职业 / 路线过滤）
    const keys = typeof yaoTuoKeys === 'function'
      ? yaoTuoKeys(it)
      : (it.ling.sk || []).filter(x => String(x.k).indexOf('x:t.') === 0).map(x => String(x.k).slice(4));
    // 逐条
    for (const k of keys) {
      // 到上限就停
      if (out.length >= max) return out;
      // 记下来
      out.push(k);
    }
  }
  // 魔盒槽位：S.cubeEq 存的是传奇 key，不是物品 id；不要再回背包找同名物品
  const cube = (S && S.cubeEq) || null;
  // 逐魔盒栏位
  for (const v of Object.values(cube)) {
    // 到上限就停
    if (out.length >= max) return out;
    // 解析成传奇 key（字符串 / 对象 .leg / 物品 id 反查）
    const k = ypTuoCubeLeg(v);
    // 结构不认识或传奇表里没有：跳过（由 ypTuoCubeBad 在状态行显式提示）
    if (!k || (typeof LEG !== 'undefined' && !LEG[k])) continue;
    // 同名不重复记
    if (out.indexOf(k) < 0) out.push(k);
  }
  // 返回
  return out;
}
// 拓印效果是否生效：返回空串 = 生效，否则给原因（只做提示，不改变 yaoTuoCheck）
function ypTuoLiveWhy(host, lg) {
  // 传奇定义
  const L = (typeof LEG !== 'undefined' && lg) ? LEG[lg.leg] : null;
  // 表里没有
  if (!L) return '词条表里没有这件传奇';
  // 器灵沉睡：全身秘技都不生效
  if (typeof yaoAsleep === 'function' && yaoAsleep()) return '器灵沉睡中，拓印不生效';
  // 目标灵器带乡愁：其他秘技不生效
  if (typeof yaoMingHasIt === 'function' && yaoMingHasIt(host, 'u_village')) return '目标灵器带乡愁，其他秘技不生效';
  // 外职业：刻上也不生效（S.cls 缺失时按未知放行，避免老存档全被误判）
  if (L.cls && S.cls && L.cls !== S.cls) return '职业不符，刻上也不生效';
  // 路线未解锁：刻上也不生效
  if (L.cls && typeof routeAvailable === 'function' && !routeAvailable(L.cls, L.route)) return '路线未解锁，刻上也不生效';
  // 目标灵器没装备：装备后才可能生效
  if (!ypTuoEquipped(host)) return '目标灵器未装备，装备后才生效';
  // 已生效的拓印
  const act = ypTuoActiveLegs();
  // 同名已生效：不叠加
  if (act.indexOf(lg.leg) >= 0) return '同名拓印已生效，不叠加';
  // 已有占位拓印：本次刻上不生效
  const max = (typeof YAO_MING_BAL !== 'undefined' && YAO_MING_BAL.tuo && YAO_MING_BAL.tuo.max) || 1;
  if (act.length >= max) return '已有生效拓印，本次刻上不生效';
  // 生效
  return '';
}
// 把游戏 yaoTuoCheck 的原因归成短标签（只做归类，不重写判定）
function ypTuoWhyTag(why) {
  // 可拓印
  if (!why) return '';
  // 已拓印过这件
  if (why.indexOf('拓印过') >= 0) return '已拓印过';
  // 秘技满 4 条
  if (why.indexOf('秘技') >= 0) return '秘技已满 4 条';
  // 灵技满
  if (why.indexOf('灵技') >= 0) return '灵技已满';
  // 魂玉不足
  if (why.indexOf('魂玉') >= 0) return '魂玉不足';
  // 其他原样
  return why;
}
// 组装当前目标灵器下的料行（含可拓印判定、筛选、排序）
function ypTuoRows(host) {
  // 全部料 + 可拓印判定（复用 game yaoTuoCheck，空串 = 可拓印）
  let rows = ypTuoMats().map(lg => {
    // 判定结果
    const why = host && typeof yaoTuoCheck === 'function' ? yaoTuoCheck(host.id, lg.id) : '先选一件目标灵器';
    // 效果是否生效（职业 / 路线 / 装备栏 / 同名 / 占位 / 沉睡 / 乡愁）
    const liveWhy = host && !why ? ypTuoLiveWhy(host, lg) : '';
    // 一行
    return { lg, why, liveWhy, ok: !why, live: !why && !liveWhy };
  });
  // 档位筛选
  if (YP.tuoTier === 'anc') rows = rows.filter(r => r.lg.anc && !r.lg.primal);
  else if (YP.tuoTier === 'primal') rows = rows.filter(r => !!r.lg.primal);
  // 状态筛选：可拓印 = 能刻且会生效
  if (YP.tuoState === 'ok') rows = rows.filter(r => r.live);
  else if (YP.tuoState === 'no') rows = rows.filter(r => !r.live);
  // 档位序：太古在前
  const tr = lg => lg.primal ? 0 : 1;
  // 排序
  if (YP.tuoSort === 'tier') rows.sort((a, b) => tr(a.lg) - tr(b.lg) || ypTuoJade(a.lg) - ypTuoJade(b.lg));
  else if (YP.tuoSort === 'name') rows.sort((a, b) => String(ypTuoAffName(a.lg)).localeCompare(String(ypTuoAffName(b.lg))));
  else rows.sort((a, b) => ypTuoJade(a.lg) - ypTuoJade(b.lg) || tr(a.lg) - tr(b.lg));
  // 返回
  return rows;
}
// 目标灵器还能不能继续拓印：返回原因（空串 = 还能拓印）
// 只看结构：已有拓印词条（同一件只取第 1 个生效）或秘技名额已满
function ypTuoHostDone(h) {
  // 没灵器
  if (!h || !h.ling) return '';
  // 已有 x:t.* 拓印词条：再刻不会生效，视为已经拓印过
  if ((h.ling.sk || []).some(x => String(x && x.k).indexOf('x:t.') === 0)) return '已拓印过';
  // 秘技上限
  const miCap = (typeof YAO_MI_MAX !== 'undefined') ? YAO_MI_MAX : 4;
  // 秘技数
  const mi = typeof yaoMiCount === 'function' ? yaoMiCount(h.ling) : (h.ling.sk || []).filter(x => ypIsMi(x.k)).length;
  // 秘技已满：拓印要占 1 个秘技名额
  if (mi >= miCap) return '秘技已满';
  // 还能拓印
  return '';
}
// 目标灵器是否有至少 1 件能刻的料（复用游戏 yaoTuoCheck，空串 = 能刻）
function ypTuoHostHasMat(h, mats) {
  // 没有目标或没有判定函数：当作没有
  if (!h || typeof yaoTuoCheck !== 'function') return false;
  // 逐件料
  for (const lg of (mats || [])) {
    // 有一件能刻就够
    if (!yaoTuoCheck(h.id, lg.id)) return true;
  }
  // 一件都刻不了
  return false;
}
// 底子资质估计：壶内同族资质前 3 只，每维取最大 ×1.025（定向合成单步期望，封顶 3000）
function ypBaseAptCeil(base) {
  // 没有底子或没有壶
  if (!base || !A || !A.yao || !A.yao.pot) return null;
  // 同族且可作材料（誓约魂不能炼）
  const list = A.yao.pot.filter(s => s && s.sp === base.sp && !s.bind && s.apt);
  // 一只都没有
  if (!list.length) return null;
  // 按三维和取前 3
  const top = list.slice().sort((a, b) => (b.apt[0] + b.apt[1] + b.apt[2]) - (a.apt[0] + a.apt[1] + a.apt[2])).slice(0, 3);
  // 每维最大 ×1.025
  return [0, 1, 2].map(i => Math.min(3000, Math.round(Math.max(...top.map(s => s.apt[i] || 0)) * 1.025)));
}
// 执行一次拓印（游戏 yaoTuo 内部会二次校验 + 刷新属性 + 存档）
function ypTuoGo(lgId) {
  // 已在执行：防双击重入
  if (YP.tuoBusy) return;
  // 冷却中：两次确认点击太近，直接忽略（防双击绕过两段确认）
  if (Date.now() - (YP.tuoCool || 0) < 500) return;
  // 目标灵器
  const host = ypTuoHosts().find(x => x.id === YP.tuoHost);
  // 没目标
  if (!host) { YP.tuoNote = '先选一件目标灵器'; YP.tuoNoteKind = 'bad'; YP.tuoArm = ''; ypRender(); return; }
  // 料还在背包里
  const lg = (S.inv || []).find(x => x.id === lgId);
  // 料没了
  if (!lg) { YP.tuoNote = '这件料已经不在背包里了'; YP.tuoNoteKind = 'bad'; YP.tuoArm = ''; ypRender(); return; }
  // 效果复核：不生效的料不执行（按钮本来不渲染，这里兜底）
  const liveWhy = ypTuoLiveWhy(host, lg);
  // 不生效
  if (liveWhy) { YP.tuoNote = '不执行：' + liveWhy; YP.tuoNoteKind = 'warn'; YP.tuoArm = ''; ypRender(); return; }
  // 先记名字（执行后 lg 会被吞掉，引用还在但列表已移除）
  const lgName = ypItemLabel(lg), aff = ypTuoAffName(lg), jade = ypTuoJade(lg), hostName = ypItemLabel(host);
  // 置忙，直到执行与重画结束
  YP.tuoBusy = true;
  // 出错也要收尾
  try {
    // 调游戏执行（内部自带前置校验与存档）
    const r = typeof yaoTuo === 'function' ? yaoTuo(host.id, lg.id) : { err: '游戏没有 yaoTuo' };
    // 失败
    if (r && r.err) { YP.tuoNote = '拓印失败：' + r.err; YP.tuoNoteKind = 'bad'; }
    // 成功
    else {
      // 存档失败标记：yaoTuo 内部已 save，这里再显式 save 一次并检查返回值
      let saveBad = false;
      // 存档异常不影响已经完成的拓印，但必须提示玩家
      try { if (typeof save === 'function' && save() === false) saveBad = true; } catch (e) { saveBad = true; }
      // 文案
      YP.tuoNote = `已拓印：${hostName} ← ${aff}（吞掉「${lgName}」，魂玉 -${jade}）` + (saveBad ? '；⚠ 存档失败，请手动备份存档' : '');
      // 颜色
      YP.tuoNoteKind = saveBad ? 'warn' : 'good';
      // 写游戏日志，便于事后核对
      if (typeof log === 'function') log(`[yao_fast_fuse] 拓印 ${hostName} ← ${aff}（${lgName}，魂玉 -${jade}）${saveBad ? ' 存档失败' : ''}`);
    }
  } finally {
    // 清选中（料可能已被吞掉）
    YP.tuoPick = '';
    // 清待确认
    YP.tuoArm = '';
    // 确认态一起清掉，避免倒计时定时器残留
    ypArmClear();
    // 清忙
    YP.tuoBusy = false;
    // 记冷却时间
    YP.tuoCool = Date.now();
    // 重画
    ypRender();
  }
}
// 拓印页：顶部选目标灵器，中间卡片网格选料，底部固定详情与确认
function ypTuoPage() {
  // 操作提示（拓印成功 / 失败都靠它反馈）
  const noteHtml = YP.tuoNote ? `<div class="note ${YP.tuoNoteKind}">${ypEsc(YP.tuoNote)}</div>` : '';
  // 全部目标灵器（身上 + 背包里带妖灵的装备）
  const hostsAll = ypTuoHosts();
  // 没有灵器
  if (!hostsAll.length) return `<div class="box warn"><div class="t">没有可拓印的目标灵器</div><div class="d">拓印是给「带妖灵的灵器」刻上传奇特效。先给一件灵器入器（植入妖灵），再回来拓印。</div></div>${noteHtml}`;
  // 全部料（先算出来，目标过滤要用）
  const all = ypTuoMats();
  // 至少还有一件灵器没拓印过、秘技也没满
  const hosts = hostsAll.filter(h => !ypTuoHostDone(h));
  // 全都被排除：说明原因，不再显示空下拉（保留刚才的拓印提示）
  if (!hosts.length) return `<div class="box warn"><div class="t">没有可再拓印的目标灵器</div><div class="d">${hostsAll.length} 件带妖灵的灵器都已拓印过或秘技已满（拓印要占 1 个秘技名额，同一件只取第 1 个生效）。</div></div>${noteHtml}`;
  // 勾了「只显示有材料」时，再按「至少有 1 件能刻的料」过滤
  const hostsShow = YP.tuoOnlyMat ? hosts.filter(h => ypTuoHostHasMat(h, all)) : hosts;
  // 过滤后一件不剩：保留勾选框，方便直接取消过滤
  if (!hostsShow.length) return `<div class="box"><div class="t">没有有材料的目标灵器</div><div class="d">当前背包里没有能刻到这些灵器上的料。</div>
    <label class="hint" style="display:inline-flex;align-items:center;gap:4px;cursor:pointer"><input type="checkbox" data-yp="tuoonlymat" checked>只显示有材料</label></div>${noteHtml}`;
  // 当前目标（记住的目标被过滤掉就落回第一件可选）
  let host = hostsShow.find(x => x.id === YP.tuoHost);
  // 兜底第一件
  if (!host) { host = hostsShow[0]; YP.tuoHost = host.id; }
  // 目标灵器是否已装备（只有已装备才可能生效）
  const hostEq = !!ypTuoEquipped(host);
  // 目标灵器的总条数
  const hostTotal = (host.ling.sk || []).length;
  // 秘技数
  const hostMi = typeof yaoMiCount === 'function' ? yaoMiCount(host.ling) : (host.ling.sk || []).filter(x => ypIsMi(x.k)).length;
  // 灵技数
  const hostLing = Math.max(0, hostTotal - hostMi);
  // 灵技上限
  const hostCap = typeof yaoLineCap === 'function' ? yaoLineCap(host.ling) : 16;
  // 当前筛选/排序后的行
  const rows = ypTuoRows(host);
  // 已隐藏的灵器数（已拓印过 / 秘技已满）
  const hostHideN = hostsAll.length - hosts.length;
  // 勾了「只显示有材料」时，再隐藏没有可刻料的灵器数
  const matHideN = YP.tuoOnlyMat ? hosts.length - hostsShow.length : 0;
  // 选中的料不在当前筛选里就清掉，避免详情指向看不见的料
  if (YP.tuoPick && !rows.some(r => r.lg.id === YP.tuoPick)) { YP.tuoPick = ''; YP.tuoArm = ''; }
  // 选中的行
  const sel = rows.find(r => r.lg.id === YP.tuoPick) || null;
  // 能刻的件数（游戏 yaoTuoCheck 通过）
  const fitN = all.reduce((n, lg) => n + ((typeof yaoTuoCheck === 'function' && !yaoTuoCheck(host.id, lg.id)) ? 1 : 0), 0);
  // 能刻且会生效的件数（职业 / 路线 / 装备栏 / 同名 / 占位都通过）
  const liveN = all.reduce((n, lg) => n + ((typeof yaoTuoCheck === 'function' && !yaoTuoCheck(host.id, lg.id) && !ypTuoLiveWhy(host, lg)) ? 1 : 0), 0);
  // 秘技上限
  const miCap = (typeof YAO_MI_MAX !== 'undefined') ? YAO_MI_MAX : 4;
  // 目标灵器下拉：灵技按游戏口径 = 总条数 - 秘技数，秘技单独显示（只列还能拓印的）
  const hostOpt = hostsShow.map(h => {
    // 总条数
    const total = (h.ling.sk || []).length;
    // 秘技数
    const mi = typeof yaoMiCount === 'function' ? yaoMiCount(h.ling) : (h.ling.sk || []).filter(x => ypIsMi(x.k)).length;
    // 灵技数（游戏卡片口径）
    const ling = Math.max(0, total - mi);
    // 灵技上限
    const cap = typeof yaoLineCap === 'function' ? yaoLineCap(h.ling) : 16;
    // 是否已装备
    const eq = ypTuoEquipped(h) ? '已装备' : '背包';
    // 返回
    return `<option value="${ypEsc(h.id)}"${h.id === host.id ? ' selected' : ''}>${ypEsc(ypItemLabel(h))} · ${eq} · 灵技 ${ling}/${cap} · 秘技 ${mi}/${miCap}</option>`;
  }).join('');
  // 分段按钮（档位 / 状态 / 排序共用；第三项可选 title）
  const seg = (arr, cur, act) => arr.map(([v, n, t]) => `<button class="btn${cur === v ? ' pri' : ''}" data-yp="${act}" data-v="${v}"${t ? ` title="${ypEsc(t)}"` : ''}>${n}</button>`).join('');
  // 料卡片网格：整卡只负责选中，执行统一放到底部详情
  const cards = rows.map(r => {
    // 料
    const lg = r.lg;
    // 是否是当前选中
    const picked = YP.tuoPick === lg.id;
    // 将获得的词条名 / 描述
    const an = ypTuoAffName(lg), ad = ypTuoAffDesc(lg);
    // L1：能不能刻（游戏 yaoTuoCheck 的结论）
    const l1 = r.ok ? '' : ypTuoWhyTag(r.why);
    // L2：能刻的前提下会不会生效
    const l2 = r.ok ? (r.liveWhy || '') : '';
    // 状态行以 L1 为准；L1 不通过时不显示 L2 原因
    const stat = l1 ? `不能刻：${l1}` : (l2 ? `能刻 · ${l2}` : '能刻 · 会生效');
    // 卡片左侧色条：会生效 good，能刻但不生效 warn，不能刻 bad
    const cls = r.live ? ' good' : (r.ok ? ' warn' : ' bad');
    // 悬停提示：状态 + 完整词条（卡片里描述会被省略号截断）
    const tip = stat + '｜获得：' + an + (ad ? ' · ' + ad : '');
    // 返回
    return `<div class="tuocard${cls}${picked ? ' sel' : ''}" data-yp="tuosel" data-v="${ypEsc(lg.id)}" title="${ypEsc(tip)}">
      <div class="t">${ypEsc(ypItemLabel(lg))}<span class="tag">${ypTuoTier(lg)}</span></div>
      <div class="d">获得：<b>${ypEsc(an)}</b>${ad ? ' · ' + ypEsc(ad) : ''}</div>
      <div class="f"><span class="tag ${r.live ? 'ok' : (r.ok ? 'warn' : 'miss')}">${ypEsc(stat)}</span><span class="tag">魂玉 ${ypTuoJade(lg)}</span></div>
    </div>`;
  }).join('');
  // 待确认倒计时（只对当前选中的料有效）
  const leftTuo = sel && YP.tuoArm === sel.lg.id ? ypArmLeft() : 0;
  // 底部详情 / 确认区
  const detail = sel ? (() => {
    // 料
    const lg = sel.lg;
    // 词条预览
    const an = ypTuoAffName(lg), ad = ypTuoAffDesc(lg);
    // 是否已进入 3 秒确认
    const armed = YP.tuoArm === lg.id;
    // L1：不能刻的原因（空 = 能刻）
    const l1 = sel.ok ? '' : ypTuoWhyTag(sel.why);
    // L2：能刻但不生效的原因（空 = 会生效）
    const l2 = sel.ok ? (sel.liveWhy || '') : '';
    // 详情配色
    const cls = sel.live ? 'good' : (sel.ok ? 'warn' : 'bad');
    // 返回
    return `<div class="box ${cls}">
      <div class="t">已选：${ypEsc(ypItemLabel(lg))}<span class="tag">${ypTuoTier(lg)}</span></div>
      <div class="d">获得词条：<b>${ypEsc(an)}</b>${ad ? ' —— ' + ypEsc(ad) : ''}</div>
      <div class="d">消耗：魂玉 ${ypTuoJade(lg)} · 吞掉这件料 · 占 1 个秘技名额 + 1 条词条位。</div>
      <div class="d">不能刻：<b>${ypEsc(l1 || '无')}</b></div>
      <div class="d">能刻但不生效：<b>${sel.ok ? ypEsc(l2 || '无') : '—（当前不能刻）'}</b></div>
      ${armed ? `<div class="row"><span class="hint" style="flex:1">确认后会立即写入游戏，无法撤销</span><button class="btn" data-yp="tuocancel">取消</button><button class="btn pri" data-yp="tuo" data-yp-confirm="tuo" data-v="${ypEsc(lg.id)}"${leftTuo ? ' disabled' : ''}>${leftTuo ? `确认（${leftTuo}s）` : '点击确认拓印'}</button></div>`
        : (sel.live ? `<div class="row"><span class="hint" style="flex:1">第一次点只进入确认，不会执行</span><button class="btn pri" data-yp="tuo" data-v="${ypEsc(lg.id)}">拓印到「${ypEsc(ypItemLabel(host))}」</button></div>` : '')}
    </div>`;
  })() : `<div class="box"><div class="d">点上方卡片选择要拓印的料；只有「会生效」的料才显示执行按钮。</div></div>`;
  // 组合完整页面（紧凑版：目标 + 过滤同一行，说明压成一行小字）
  return `<div class="tuohead">
    <div class="row"><span class="nm">目标灵器</span><select data-yp="tuohost">${hostOpt}</select>
      <label class="hint tuoopt"><input type="checkbox" data-yp="tuoonlymat"${YP.tuoOnlyMat ? ' checked' : ''}>只显示有材料</label></div>
    <div class="hint">当前：<b>${ypEsc(ypItemLabel(host))}</b> · ${hostEq ? '已装备（可生效）' : '未装备（不会生效）'} · 灵技 ${hostLing}/${hostCap} · 秘技 ${hostMi}/${miCap}${hostHideN || matHideN ? ` · 已隐藏 ${hostHideN} 件已拓印/满秘技${matHideN ? `、${matHideN} 件无材料` : ''}` : ''}</div>
    <div class="hint tuo-rule">拓印会吞料并占 1 个秘技名额 + 1 条词条位；同一件只取第 1 个生效，未生效也会扣魂玉。</div>
    ${noteHtml}
  </div>
  <div class="tuobar">
    <span class="nm">档位</span>${seg([['all', '全部'], ['anc', '上古'], ['primal', '太古']], YP.tuoTier, 'tuotier')}
    <span class="nm">状态</span>${seg([['all', '全部'], ['ok', '可拓印'], ['no', '不可']], YP.tuoState, 'tuostate')}
    <span class="nm">排序</span>${seg([['jade', '魂玉↑', '按魂玉消耗从低到高（默认）'], ['tier', '档位', '太古在前'], ['name', '按词条名', '按获得的词条名排序；再点一次恢复魂玉排序']], YP.tuoSort, 'tuosort')}
  </div>
  <div class="hint">共 ${all.length} 件料：能刻 <b>${fitN}</b>，会生效 <b>${liveN}</b>；点卡片看详情。</div>
  ${ypTuoCubeBad() ? '<div class="hint" style="color:#f0d070">⚠ 魔盒里有无法识别的部件，魔盒内的同名拓印冲突可能无法判断；请以游戏原生拓印界面为准。</div>' : ''}
  ${cards ? `<div class="tuogrid">${cards}</div>` : `<div class="box"><div class="d">${all.length ? '当前筛选下没有符合条件的料。' : '背包里没有可拓印的上古 / 太古传奇。'}</div></div>`}
  ${detail}`;
}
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
  // 悬浮条模式：只留一条，不挡游戏
  if (YP.mini && YP.running) {
    // 只画悬浮条
    root.innerHTML = `<div class="minibar"><span>炼妖</span><b data-yp-mm></b><span data-yp-pg></span><span class="p" data-yp-progress></span>
      <button class="btn" data-yp="mini">展开</button>
      <button class="btn" data-yp="pause">暂停</button>
      <button class="btn danger" data-yp="stop">停止</button></div>`;
    // 刷一次进度
    ypProgress();
    // 结束
    return;
  }
  // 记录正文滚动位置
  const body = root.querySelector('.body');
  // 位置
  const top = body ? body.scrollTop : 0;
  // 顶栏只留「够不够」：不再铺材料数字，避免占纵向空间
  const hBase = ypBase();
  // 已选目标
  const hT = ypT();
  // 还缺的目标词条
  const hMiss = hBase ? hT.filter(k => !ypHit(hBase, k, YP.onlyHi)) : hT;
  // 够不够 / 缺哪几类
  const hRes = !hT.length
    ? '词条：未选目标'
    : (!hBase ? `词条：已选 ${hT.length} 类，未选底子` : (hMiss.length ? `词条：缺 ${hMiss.length} 类（${hMiss.slice(0, 3).map(ypKn).join('、')}${hMiss.length > 3 ? '…' : ''}）` : '词条：已齐'));
  // 自动凑齐状态也放进顶栏
  const res = hRes + (YP.collect.on ? ' · 自动凑齐中' : '');
  // 步骤按钮（拓印模式只留返回炼妖；炼妖模式四步 + 拓印入口，执行中不显示避免打断）
  const steps = YP.tuoMode
    ? `<button class="btn" data-yp="mode" data-v="lian">← 返回炼妖</button>`
    : [[1, '目标'], [2, '方案'], [3, '过程'], [4, '结果']].map(([v, n]) => `<button class="btn${YP.step === v ? ' on' : ''}${YP.step !== v && YP.reached >= v ? ' done' : ''}" data-yp="go" data-v="${v}" title="切到第 ${v} 步">${v} ${n}</button>`).join('') + (YP.running ? '' : `<button class="btn" data-yp="mode" data-v="tuo" title="打开拓印清单">拓印</button>`);
  // 计算阶段：先画一帧进度条，再让出事件循环做实际重算
  const busyPage = `<div class="box"><div class="t">计算中…</div><div class="pbar"><i style="width:${Math.max(8, YP.calcP || 10)}%"></i></div><div class="d">正在重算选材 / 批命 / 合成 / 胜率</div></div>`;
  // 方案数据：方案 / 过程 / 结果页共用一份，避免同帧重复重算（拓印模式不需要）
  const pd = (!YP.tuoMode && (YP.step === 2 || YP.step === 3 || YP.step === 4)) ? ypPlanData() : null;
  // 页面（拓印模式走拓印页；计算中只画进度条，避免同步重算时没有反馈）
  const page = YP.tuoMode ? ypTuoPage() : (YP.step === 2 && YP.calcBusy ? busyPage : YP.step === 1 ? ypStepTarget() : YP.step === 2 ? ypStepPlan(pd) : YP.step === 3 ? ypStepRun(pd) : ypStepResult(pd));
  // 内容
  root.innerHTML = `<div class="mask" data-yp="close"></div><div class="win">
    <header><b>${YP.tuoMode ? '拓印清单' : '炼妖方案'}</b><div class="steps">${steps}</div><span class="res">${res}</span>
      ${(!YP.tuoMode && YP.running && YP.step !== 3) ? '<button class="btn pri" data-yp="go" data-v="3" title="执行在后台继续，过程页只是停止刷新">执行中 · 回过程页</button>' : ''}
      ${(!YP.tuoMode && YP.running) ? '<button class="btn" data-yp="mini">收起</button>' : ''}
      <button class="btn" data-yp="refresh" title="重新读取魂玉 / 金币 / 朱砂 / 壶与残页，清掉旧缓存">刷新资源</button>
      <button class="btn" data-yp="close">×</button></header>
    ${(!YP.tuoMode && !YP.running) ? ypResumeBar() : ''}
    <div class="body">${YP.tuoMode ? '' : (YP.step === 2 ? '' : ypSelfLine() + ypSelfList())}${page}</div>
    ${YP.tuoMode ? '' : ypFoot(pd)}
    ${YP.picker.open && !YP.tuoMode ? ypPickerHtml() : ''}
  </div>`;
  // 恢复正文滚动
  const b2 = root.querySelector('.body');
  // 有就还原
  if (b2 && top) b2.scrollTop = top;
}
// 节流重画：80ms 内的多次调用合并成一次，避免档位连点时整页反复重画
function ypRenderSoon() {
  // 已经排队就复用，不重复排
  if (ypRTimer) return;
  // 排队一次
  ypRTimer = setTimeout(() => {
    // 清标记
    ypRTimer = 0;
    // 面板还开着才重画
    if (YP.open) ypRender();
  }, 80);
}
// 清掉节流重画的排队
function ypRenderSoonClear() {
  // 没有排队就返回
  if (!ypRTimer) return;
  // 取消并清零
  clearTimeout(ypRTimer); ypRTimer = 0;
}
// 打开
function ypOpen() {
  // DLC 没加载
  if (typeof yaoActive !== 'function' || !yaoActive()) return;
  // 没账号
  if (typeof A === 'undefined' || !A || !A.yao) return;
  // 样式
  ypStyle();
  // 根节点
  let root = document.getElementById('yfp');
  // 没有就建
  if (!root) {
    // 建
    root = document.createElement('div');
    // id
    root.id = 'yfp';
    // 挂到 body
    document.body.appendChild(root);
  }
  // 打开
  YP.open = true;
  // 显示
  root.classList.add('on');
  // 重画
  ypRender();
  // 滚到结果
  ypScroll();
}
// 关闭
function ypClose(keepGrad) {
  // 关面板顺手收起 ? 浮层
  YP.tipPin = null; ypTipHide();
  // 关面板时收起词条选择器
  YP.picker.open = false; YP.picker.draft = new Set();
  // 关面板后自检记录转为「上次」，下次打开仍能看到
  if (YP.selfCheck.downgrades.length) YP.selfCheck.live = false;
  // 关面板只暂停，不结束本轮（停止必须由用户点「停止」）
  if (YP.running) ypPauseNow();
  // 一键毕业默认随面板暂停；keepGrad=true 时（开终焉循环）保留后台继续跑
  if (YP.grad.on && !keepGrad) ypGradPause('关闭面板');
  // 取消还没执行的搜索防抖，避免关面板后又重画
  if (ypQTimer) { clearTimeout(ypQTimer); ypQTimer = 0; }
  // 取消排队中的档位合并重画
  ypRenderSoonClear();
  // 关面板时若还在拼音合成，标记一并清掉，避免下次打开搜索被卡住
  ypImeOn = false;
  // 兜底：没在跑但有未落盘的改动，关面板前补存一次
  if (YP.dirty) {
    // 存档
    ypSaveGame();
    // 清脏
    YP.dirty = false;
  }
  // 关面板后不保留内存里的本轮：重开只走续跑入口，避免内存状态和存档状态打架
  YP.result = null;
  YP.last = null;
  YP.attempts = 0;
  YP.segDone = 0;
  YP.t0 = 0;
  YP.a0 = 0;
  YP.pages0 = 0;
  YP.jade0 = 0;
  YP.gold0 = 0;
  // 回到目标页
  YP.step = 1;
  // 一键毕业暂停中：重开直接落到过程页，方便点「继续毕业」
  if (YP.grad.paused) YP.step = 3;
  // 退出拓印模式，下次打开回到炼妖
  YP.tuoMode = false;
  // 清拓印选中、待确认与提示
  YP.tuoPick = ''; YP.tuoArm = ''; YP.tuoNote = '';
  // 关面板：自动凑齐也停（内部开刷关面板时用 busyClose 跳过）
  if (YP.collect.on && !YP.collect.busyClose) ypCollectStop('面板已关闭', false, true);
  // 状态
  YP.open = false;
  // 悬浮关掉
  YP.mini = false;
  // 批命直写进度兜底归零：关面板即停止写入，重开后不该再有进度条
  YP.bw = 0; YP.bwN = 0;
  // 作废已排队的批写作业（含预算 90% 暂停态），确保关面板后绝不会再写一张
  ypBookTok++;
  // 预算询问态一并作废：重开面板不自动恢复本轮
  YP.bwAsk = false; ypBookJob = null;
  // 不可逆确认态与倒计时定时器一起清掉
  ypArmClear();
  // 根节点
  const root = document.getElementById('yfp');
  // 隐藏
  if (root) root.classList.remove('on');
  // 重画（停止后的说明要落下来）
  if (root) ypRender();
}
// 切换
function ypToggle() {
  // 开着就关
  if (YP.open) ypClose();
  // 否则开
  else ypOpen();
}
// 滚到结果卡片
function ypScroll() {
  // 找卡片
  const el = document.querySelector('#yfp [data-yp-result]');
  // 没有
  if (!el) return;
  // 滚进视野
  if (el.scrollIntoView) el.scrollIntoView({ block: 'nearest' });
}
// 单步炼一次
function ypStepOnce() {
  // 炼妖在跑时不接单步：事件委托可能绕过按钮 disabled
  if (YP.running) { YP.note = '炼妖进行中，先暂停再单步'; YP.noteKind = 'bad'; ypRender(); return; }
  // 底子
  const base = ypBase();
  // 没勾炼妖
  if (!YP.plans.has('fuse')) { YP.note = '「炼妖」方案没勾选'; YP.noteKind = 'bad'; ypRender(); return; }
  // 没底子 / 目标
  if (!base || !ypT().length) return;
  // 挑材料
  const pick = ypBestMate(ypBestCfg(base));
  // 单步凑不齐时的推进材料
  const prog = (!pick || !(pick.p > 0)) ? ypProgressMate(ypProgCfg(base)) : null;
  // 优先用能一次命中的材料
  const mate = (pick && pick.p > 0 && pick.mate) ? pick.mate : (prog ? prog.mate : null);
  // 没材料
  if (!mate) { YP.note = '没有可用材料'; YP.noteKind = 'bad'; ypRender(); return; }
  // 条数超过单次上限：单步也救不了
  if ((!pick || !(pick.p > 0)) && ypT().length > ypFuseLimit(base).nEff) {
    // 说明
    YP.note = `目标 ${ypT().length} 条超过单次保留上限 ${ypFuseLimit(base).nEff} 条，先压目标`;
    // 颜色
    YP.noteKind = 'bad';
    // 重画
    ypRender();
    // 结束
    return;
  }
  // 费用
  const cost = ypFuseCostSafe();
  // 不够
  if (A.yao.jade < cost.jade || S.gold < cost.gold) { YP.note = '魂玉或金币不够'; YP.noteKind = 'bad'; ypRender(); return; }
  // 首次单步要建基线
  if (!YP.attempts) { YP.jade0 = A.yao.jade; YP.gold0 = S.gold; YP.baseId = base.id; YP.serial = 0; }
  // 炼
  const r = yaoFuse(base.id, mate.id);
  // 出错
  if (!r || r.err) { YP.note = (r && r.err) || '炼妖失败'; YP.noteKind = 'bad'; ypRender(); return; }
  // 记录
  YP.last = r;
  // 次数 / 序号
  YP.attempts++; YP.serial++;
  // 底子
  YP.baseId = r.child.id;
  // 壶内容变了
  ypPotDirty();
  // 命中
  if (ypMatch(r.child, YP.onlyHi, ypSpReq())) {
    // 说明
    YP.note = `命中目标 · 共炼 ${YP.attempts} 次`; YP.noteKind = 'good';
    // 卡片
    ypSetResult(ypMakeResult(r.child, '命中目标', true));
    // 记产出
    ypTrace(r.child, true);
    // 收藏
    if (YP.autoKeep) ypKeep(r.child);
    // 音效
    if (typeof sfx === 'function') sfx('legend');
    // 进结果页
    YP.step = 4;
  } else {
    // 说明
    YP.note = ''; YP.noteKind = '';
    // 卡片
    ypSetResult(ypMakeResult(r.child, '单步', false));
    // 记产出
    ypTrace(r.child, false);
  }
  // 存档（单步本来就少见，直接存）
  ypSaveGame();
  // 重画
  ypRender();
  // 滚到结果
  ypScroll();
}

/* ---------- 事件 ---------- */
// 目标 / 底子 / 只认高级任一变化：后续步骤的 done 作废，方案需要重算
function ypTargetChanged() {
  // 第 2/3/4 步的绿色 done 标记清掉
  YP.reached = 1;
  // 方案页顶部提示「目标已改，方案已重算」
  YP.replan = true;
  // 清掉已不在目标里的档位标记
  for (const k of [...YP.loSet]) if (!YP.targets.has(k)) YP.loSet.delete(k);
  for (const k of [...YP.hiSet]) if (!YP.targets.has(k)) YP.hiSet.delete(k);
  // 旧模拟与二次确认态一并作废
  YP.mc = null; YP.mcKey = ''; YP.arm = '';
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
  // 清本轮
  YP.result = null; YP.baseId = null; YP.mateId = null;
  // 计数
  YP.attempts = 0; YP.segDone = 0; YP.dirty = false;
  // 上一条
  YP.last = null;
  // 说明
  YP.note = ''; YP.noteKind = '';
  // 悬浮关掉
  YP.mini = false;
  // 回第一步
  YP.step = 1;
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
  t.style.cssText = 'position:fixed;z-index:2147483000;display:none;padding:8px 10px;border-radius:8px;background:#252232;border:1px solid #4a455e;color:#ddd9e8;font:12px/1.5 "Microsoft YaHei",sans-serif;box-shadow:0 6px 18px rgba(0,0,0,.45);white-space:pre-line;word-break:break-word;pointer-events:none';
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
  // 最大宽度
  t.style.maxWidth = Math.min(320, window.innerWidth - 16) + 'px';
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
  // 没动作
  if (!el) return;
  // 动作
  const act = el.getAttribute('data-yp');
  // 值
  const v = el.getAttribute('data-v') || '';
  // 输入 / 下拉交给 input / change
  if (act === 'q' || act === 'pickq' || act === 'apt' || act === 'kind' || act === 'sp' || act === 'limit' || act === 'base' || act === 'host' || act === 'plan' || act === 'preset' || act === 'presetname' || act === 'guardon' || act === 'guard' || act === 'paste' || act === 'tuohost') return;
  // 实验执行中：只允许收起 / 展开面板（关面板会在下一帧中止实验并还原快照）
  if (YP.expBusy && act !== 'expprobe' && act !== 'mini' && act !== 'close') return;
  // 目标组：选择器 / 目标 / 自检 / 预设，命中即结束
  if (ypClickTarget(act, v, el)) return;
  // 方案组：配置 / 概率 / 实验，命中即结束
  if (ypClickPlan(act, v, el)) return;
  // 执行组：开跑 / 停止 / 结果操作，命中即结束
  if (ypClickRun(act, v, el)) return;
  // 一键毕业组，命中即结束
  if (ypClickGrad(act, v, el)) return;
  // 拓印组，命中即结束
  if (ypClickTuo(act, v, el)) return;
}
// 勾选类配置：动作名 → 运行时字段，统一走「写回 + 存档 + 重画」
const YP_CLICK_BOOL = new Map([['autobookup', 'autoBookUp'], ['autosoul', 'autoSoul'], ['autopagebuy', 'autoPageBuy'], ['estplus', 'estPlus'], ['estabyss', 'estAbyss'], ['autobookwrite', 'autoBookWrite']]);

// 目标组：选择器 / 目标 / 自检 / 预设 / 底子
function ypClickTarget(act, v, el) {
  // 分发
  switch (act) {
    // 打开词条选择器
    case 'pickopen': {
      // 打开
      YP.picker.open = true;
      // 入口决定 Tab
      YP.picker.tab = v === 'special' ? 'special' : 'basic';
      // 清搜索与筛选：子类回到「全部」，进来先看整个大分类
      YP.picker.q = ''; YP.picker.cat = 'all'; YP.picker.sub = 'all'; YP.picker.help = false;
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
    // 已选置顶开关：默认关，点一下展开成开启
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
      // 切换
      if (pd.has(v)) pd.delete(v); else if (ypTgtCanAdd(pd, v)) pd.add(v);
      // 就地更新标签选中态
      if (el && el.classList) el.classList.toggle('on', pd.has(v));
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
      // 目标步骤
      const n = Math.max(1, Math.min(4, +v || 1));
      // 离开过程页不再暂停：执行在后台继续，过程页只是不再刷新
      // 清确认
      YP.arm = '';
      // 记到过的最远步骤
      const from = YP.step;
      if (n > YP.reached) YP.reached = n;
      // 切页
      YP.step = n;
      // 从配置回到方案：所有概率/方案都是这一帧重算的，给个明确提示
      if (n === 2 && from !== 2) { YP.note = '方案已重算'; YP.noteKind = 'good'; ypCalcThenRender(); return true; }
      // 重画
      ypRender();
      return true;
    }
    // 重新配置：清掉本轮，回第一步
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
    case 'basepick': YP.baseId = v; YP.mateId = null; YP.arm = ''; ypTargetChanged(); ypRender(); return true;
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
    case 'base': YP.baseId = v; YP.mateId = null; YP.arm = ''; ypRender(); return true;
    // 选材料
    case 'mate': YP.mateId = YP.mateId === v ? null : v; ypRender(); return true;
    // 清空目标
    case 'cleartgt': YP.targets.clear(); ypTargetChanged(); ypReset(); return true;
    // 未命中
    default: return false;
  }
}

// 方案组：配置开关 / 概率 / 实验
function ypClickPlan(act, v, el) {
  // 自动凑齐资源：开始
  if (act === 'collectstart') { ypCollectStart(); return true; }
  // 自动凑齐资源：手动停止
  if (act === 'collectstop') { ypCollectStop('手动停止', false); return true; }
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
      YP.scoreMode = 'growth'; YP.gMin = 1.1; YP.gHard = false;
      // 秘境层数与终焉循环
      YP.riftFloor = 0; YP.ultra.count = 1; YP.ultra.contFail = true; YP.ultra.skipStory = true; YP.collectMin = 10;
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
      if (v === 'book') { YP.step = 2; YP.why = false; YP.note = '高级残页（朱批）没有兑换，只能靠精英 / 秘境 / 幽冥掉落；朱批可把已有的普通灵技升成高级，把这条降为普通也能继续写'; YP.noteKind = ''; ypRender(); ypScrollFix('book'); return true; }
      // 普通残页：刷图 / 超度 / 魂玉换
      if (v === 'pages') { YP.step = 2; YP.why = false; YP.note = '普通残页：刷图掉落 / 超度妖灵，也可以用魂玉换随机普通残页'; YP.noteKind = ''; ypRender(); ypScrollFix('book'); return true; }
      // 魂玉：去方案页的宿主行
      if (v === 'host') { YP.step = 2; ypRender(); ypScrollFix('host'); return true; }
      // 材料 / 目标：回第一步
      YP.step = 1;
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
      // 有就直接接着用这只
      if (best) {
        // 设底子
        YP.baseId = best.s.id;
        // 回过程页
        YP.step = 3; YP.why = false;
        // 提示
        YP.note = `续跑：接着用壶里最接近完成的「${yaoName(best.s)}」，已带 ${best.hit}/${best.total} 条`;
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
      // 恢复底子
      YP.baseId = r.rec.baseId;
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
      // 切换
      YP.mini = !YP.mini;
      // 收起时如果还没跑，直接开跑
      if (YP.mini && !YP.running) { ypStart(); return true; }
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
    // 再来一轮：回到第一步重新配置（不是直接复用旧底子开跑）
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
    // 停止终焉自动循环（战斗中会在当前局打完后停）
    case 'ultrastop': ypUltraStop('手动停止'); return true;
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
  // 选择器搜索：合并连续输入，重画后把焦点放回末尾
  if (act === 'pickq') {
    // 记内容
    YP.picker.q = el.value || '';
    // 中文合成中：只记值不重画，等 compositionend 再落列表
    if (ypImeOn) { if (ypQTimer) { clearTimeout(ypQTimer); ypQTimer = 0; } return; }
    // 清旧防抖
    if (ypQTimer) clearTimeout(ypQTimer);
    // 防抖重画
    ypQTimer = setTimeout(ypPickSearchFlush, 80);
    // 结束
    return;
  }
  // 预设名字：只记下来，不重画（保住焦点）
  if (act === 'presetname') { YP.presetName = el.value || ''; return; }
  // 粘贴文本：只记下来，不重画（否则光标会跳）
  if (act === 'paste') { YP.paste = el.value || ''; return; }
  // 资质下限
  if (act === 'apt') {
    // 第几项
    const i = +el.getAttribute('data-i') || 0;
    // 记值
    YP.aptMin[i] = Math.max(0, Math.floor(+el.value || 0));
    // 资质下限变了，最优材料缓存必须作废
    ypBestCk = ''; ypBestVal = null;
    // 清模拟
    YP.mc = null;
    // 重画
    ypRender();
    // 找回同一个输入框
    const j = root && root.querySelector(`[data-yp="apt"][data-i="${i}"]`);
    // 聚焦
    if (j) j.focus();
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
  // 秘境默认层数：0 = 按目标神兽最佳层
  if (act === 'riftfloor') {
    // 0~999
    YP.riftFloor = Math.min(999, Math.max(0, Math.floor(+el.value || 0)));
    // 落盘
    ypExecSave();
    // 重画
    ypRender();
    // 结束
    return;
  }
  // 自动凑齐复查间隔：1~60 分钟
  if (act === 'collectmin') {
    // 夹住范围
    YP.collectMin = Math.min(60, Math.max(1, Math.floor(+el.value || 10)));
    // 运行中改间隔：按新间隔重排，仍然只有一条定时器
    if (YP.collect.on) ypCollectSchedule(Math.max(1000, YP.collectMin * 60000));
    // 落盘
    ypExecSave();
    // 重画
    ypRender();
    // 结束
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
  // 目标上限：普通 / 秘技，写配置
  if (act === 'tgtmaxbasic' || act === 'tgtmaxmi') {
    // 普通上限 1~12
    if (act === 'tgtmaxbasic') YP.tgtMaxBasic = Math.min(12, Math.max(1, Math.floor(+el.value || 12)));
    // 秘技上限 1~4
    else YP.tgtMaxMi = Math.min(4, Math.max(1, Math.floor(+el.value || 4)));
    // 落盘
    ypExecSave();
    // 新上限
    const L = ypTgtLimits();
    // 已选计数
    const n = ypTgtCount(YP.targets);
    // 已选超过新上限：提示但不清空，让用户自己删
    if (n.basic > L.basic || n.mi > L.mi) {
      // 说明
      YP.note = `已选 ${n.basic} 普通 / ${n.mi} 秘技，超过新上限 ${L.basic} / ${L.mi}；先删掉多余的再继续`;
      // 颜色
      YP.noteKind = 'warn';
    }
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
  // 只认高级：全局开关只作为「之后新勾选词条」的默认档位
  // 按当前开关重刷全部已勾词条的档位
  if (act === 'retier') {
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
    // 结束
    return;
  }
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
  if (act === 'usesp') { YP.useSp = !!el.checked; YP.mc = null; ypRender(); return; }
  // 自动收藏
  if (act === 'auto') { YP.autoKeep = !!el.checked; ypRender(); return; }
  // 成长硬门槛
  if (act === 'ghard') { YP.gHard = !!el.checked; YP.mc = null; ypRender(); return; }
  // 允许消耗魂：手动改开关即可
  if (act === 'allowsoul') { YP.allowSoul = !!el.checked; YP.mc = null; ypExecSave(); ypRender(); return; }
  // 选材策略：growth 成长优先 / legacy 旧口径
  if (act === 'scoremode') { YP.scoreMode = el.value === 'legacy' ? 'legacy' : 'growth'; YP.mc = null; YP.mcKey = ''; ypScoreSave(); ypRender(); return; }
  // 是否允许为成长少命中一条目标
  if (act === 'coverloss') { YP.allowCoverLoss = !!el.checked; YP.mc = null; YP.mcKey = ''; ypScoreSave(); ypRender(); return; }
  // 成长下限
  if (act === 'gmin') { YP.gMin = Math.max(0, +el.value || 0); YP.mc = null; ypRender(); return; }
  // 方案勾选
  if (act === 'plan') {
    // 勾上
    if (el.checked) YP.plans.add(el.getAttribute('data-v'));
    // 取消
    else YP.plans.delete(el.getAttribute('data-v'));
    // 清模拟
    YP.mc = null; YP.mcKey = '';
    // 重画
    ypRender();
    return;
  }
  // 种族
  if (act === 'sp') { YP.sp = el.value || ''; YP.mc = null; ypRender(); return; }
  // 目标成品种族：硬筛选底子 / 材料 / 合成 / 兑换
  if (act === 'spgoal') {
    // 记值
    YP.spGoal = el.value || '';
    // 选材缓存全部作废
    YP.mc = null; YP.mcKey = ''; ypBestCk = ''; ypBestVal = null;
    // 落盘
    ypExecSave();
    // 重画
    ypRender();
    return;
  }
  // 五行（只筛选，不影响炼妖判定）
  if (act === 'wx') { YP.wx = +el.value; YP.mc = null; ypBestCk = ''; ypBestVal = null; ypRender(); return; }
  // 画押选条
  if (act === 'lockpick') { YP.lockPick = el.value; ypRender(); return; }
  // 品阶
  if (act === 'kind') { YP.kindMin = +el.value; YP.mc = null; ypRender(); return; }
  // 上限
  if (act === 'limit') { YP.limit = +el.value || 200; ypRender(); return; }
  // 底子
  if (act === 'base') { YP.baseId = el.value; YP.mateId = null; YP.arm = ''; ypTargetChanged(); ypRender(); return; }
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
  b.innerHTML = '<span style="display:flex;width:100%;height:100%;align-items:center;justify-content:center;font-size:12px;font-weight:700">策</span>';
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
  // 目标条数上限：老配置没有就用 12 / 4
  YP.tgtMaxBasic = Math.min(12, Math.max(1, Math.floor(+cfg.tgtMaxBasic || 12)));
  YP.tgtMaxMi = Math.min(4, Math.max(1, Math.floor(+cfg.tgtMaxMi || 4)));
  // 秘境默认层数：0 = 按目标神兽最佳层
  YP.riftFloor = Math.min(999, Math.max(0, Math.floor(+cfg.riftFloor || 0)));
  // 终焉循环轮数：老配置没存过就用 1
  YP.ultra.count = (cfg.ultraCount === undefined) ? 1 : Math.min(999, Math.max(0, Math.floor(+cfg.ultraCount || 0)));
  // 终焉循环：失败也继续
  YP.ultra.contFail = cfg.ultraContFail !== false;
  // 终焉循环：自动跳过剧情（老配置默认开）
  YP.ultra.skipStory = cfg.ultraSkipStory !== false;
  // 自动凑齐复查间隔（分钟）
  YP.collectMin = Math.min(60, Math.max(1, Math.floor(+cfg.collectMin || 10)));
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
  // 悬浮显示（徽标 + 词条选择器里带 data-tip 的行）
  document.addEventListener('mouseover', e => {
    // 目标元素
    const h = e.target && e.target.closest ? (e.target.closest('#yfp .help') || e.target.closest('#yfp [data-tip]')) : null;
    // 没被点击固定才跟随
    if (h && YP.tipPin !== h) ypTipShow(h);
  });
  // 移出隐藏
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
  });
  // 事件委托
  document.addEventListener('click', e => { const r = document.getElementById('yfp'); if (r && r.contains(e.target)) ypClick(e); });
  // 输入
  document.addEventListener('input', e => { const r = document.getElementById('yfp'); if (r && r.contains(e.target)) ypInput(e); });
  // 中文输入法开始合成：标记合成中并取消待执行的搜索重画
  document.addEventListener('compositionstart', e => {
    // 目标
    const el = e.target;
    // 只处理选择器搜索框
    if (!el || !el.getAttribute || el.getAttribute('data-yp') !== 'pickq') return;
    // 合成中
    ypImeOn = true;
    // 清掉待执行的重画，避免合成途中断掉候选
    if (ypQTimer) { clearTimeout(ypQTimer); ypQTimer = 0; }
  }, true);
  // 中文输入法合成结束：落值后再重画一次（此时 value 才是最终文本）
  document.addEventListener('compositionend', e => {
    // 目标
    const el = e.target;
    // 只处理选择器搜索框
    if (!el || !el.getAttribute || el.getAttribute('data-yp') !== 'pickq') return;
    // 结束合成
    ypImeOn = false;
    // 记最终内容
    YP.picker.q = el.value || '';
    // 清旧防抖
    if (ypQTimer) clearTimeout(ypQTimer);
    // 合成本身也会触发 input，这里留一拍再重画，保证拿到最终文本
    ypQTimer = setTimeout(ypPickSearchFlush, 80);
  }, true);
  // 下拉
  document.addEventListener('change', e => { const r = document.getElementById('yfp'); if (r && r.contains(e.target)) ypChange(e); });
  // 读档后清状态，避免面板还指着旧 id
  if (typeof IAP !== 'undefined' && IAP && typeof IAP.on === 'function') {
    // 监听读档
    IAP.on('afterLoad', () => {
      // 停
      YP.running = false;
      // 清定时器
      ypClearTimer();
      // 读档后停掉自动凑齐，避免旧角色的定时器继续跑
      if (YP.collect.on) ypCollectStop('读档', false, true);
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
      // 清模拟
      YP.mc = null; YP.mcKey = ''; YP.arm = '';
      // 清拓印状态：旧存档的灵器 / 料 id 都不能再用
      YP.tuoHost = ''; YP.tuoArm = ''; YP.tuoArmAt = 0; YP.tuoNote = ''; YP.tuoBusy = false; YP.tuoCool = 0;
      // 一键毕业会话态全部作废：底子 id、阶段与汇总都可能指向旧存档
      ypGradReset();
      // 选择器显式整体重置：旧存档的搜索 / Tab / 草稿 / 已选置顶都不复用
      YP.picker = { open: false, tab: 'basic', sub: 'all', q: '', cat: 'all', help: false, pinSel: false, draft: new Set() };
      // 读档后作废排队中的档位合并重画
      ypRenderSoonClear();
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
      // 有面板就重画
      if (YP.open) ypRender();
    });
  }
  // 日志
  if (typeof log === 'function') log('yao_plan_fuse ' + YP_VER + ' 已加载');
}

// 启动
ypInit();
