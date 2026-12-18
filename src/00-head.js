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
   · 普通炼妖 / 毕业达标产物按配置收藏；第 1 步提质产物只在本批保护，由玩家手动收藏。
   ============================================================ */

// 界面版本，方便在游戏日志里确认加载的是哪一版
const YP_VER = '2.18.41';
// UI 样式由构建脚本从 src/ui.css 注入；测试直接拼接源码时该占位保持普通字符串
const YP_UI_CSS = '__YP_UI_CSS__';
// 终焉自动循环默认轮数：0 = 持续到手动停，1 = 默认只打一轮（唯一默认值来源）
const YP_ULTRA_DEF = 1;
// 面板所有文本输入 / 粘贴的统一上限（字符数）
const YP_INPUT_MAX = 1000;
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
  // 种族下拉搜索词：只过滤选项，不改变已选种族
  spGoalQ: '',
  spQ: '',
  // 品阶下限：-1 不限 / 1 幼灵以上 / 2 异色
  kindMin: -1,
  // 成品资质下限，[攻, 御, 灵]，0 = 不限；不是材料自身门槛
  aptMin: [0, 0, 0],
  // 目标选择器：打开状态 / 当前 Tab / 特殊子类 / 搜索 / 分类 / 帮助 / 已选置顶 / 草稿
  picker: { open: false, tab: 'basic', sub: 'all', q: '', cat: 'all', help: false, pinSel: true, limit: false, draft: new Set() },
  // 当前底子 id
  baseId: null,
  // 玩家手动指定并要求保持的底子 id；自动推荐 / 炼妖产物不写这里
  basePinnedId: '',
  // 第 1 步候选卡当前展开详情的妖灵 id；空 = 全部收起（仅记录展开，不表示选底）
  baseDetail: '',
  // 默认隐藏有毕业阻断的其他底子；当前已选的问题底子始终保留，便于处理或换目标
  showUnfitBases: false,
  // 是否展开收藏底子列表：只展开，不自动替玩家选择
  favOpen: false,
  // 选底弹窗的本地搜索、排序与品质筛选，不影响目标词条
  basePicker: { q: '', sort: 'grad', qualityOnly: false },
  // 第 1 步批量提质：逐组执行，产物只进入候选列表，不覆盖普通炼妖结果
  quality: {
    // 是否仍在逐组执行
    on: false,
    // 作业令牌：停止或离开页面后，旧定时器不得再合成
    tok: 0,
    // 下一组定时器
    timer: 0,
    // 本次计划每只主灵合成的轮数，每轮消耗 1 只主灵 + 2 只副灵
    goal: 3,
    // 并行主灵数：每只各跑 goal 轮，一次产出多只底子
    parallel: 1,
    // 已执行组数与成功组数
    done: 0,
    ok: 0,
    // 失败次数与停止原因
    fail: 0,
    stop: '',
    // 结构化停止码，与 stop 文案同时写入；空字符串表示未停止
    stopCode: '',
    // 选材倾向：overall 目标优先 / growth 成长 / apt 资质
    mode: 'overall',
    // 本批候选显示排序：grad / growth / apt / hit
    sort: 'grad',
    // 开工时锁定的保留种子，避免执行过程中保护对象随排序变化
    seedIds: [],
    // 用户手动移出的主灵 id；自动补足主灵时跳过，避免移出后被立即补回
    excluded: [],
    // 失效主灵链状态：每项 { idx, id, code }，槽位编号不变，停止后保留失效行等玩家替换；空 = 无失效链
    invalidSeeds: [],
    // 正在替换的主灵槽位号：> 0 时打开全壶选底弹窗表示为该槽位选新主灵；0 = 无替换态
    replaceSeedIdx: 0,
    // 上一批的产物记录（仅用于找回，不再受保护）；会话内有效、不持久化，读档 / 关闭面板时清空
    lastBatchOutputs: [],
    // 种子对应的目标签名；增删目标或切换档位后自动重选
    targetSig: '',
    // 本次面板已经真实提交给合成接口的材料 id，防止壶数据尚未刷新时重复分组
    usedIds: [],
    // 本面板批次产出的候选；同时加入后续组的保护集合；每条记录附 parentMainId（产出时该轮主灵 id）
    outputs: [],
  },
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
  // 当前步骤：0 目标 / 1 提质 / 2 方案 / 3 过程 / 4 结果；首次从目标开始
  step: 0,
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
  // 本轮到过的最远步骤（只用于标签页样式）；初始还没离开过目标页
  reached: 0,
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
  // 最近一次粘贴是否因超出输入上限被截断
  pasteOver: false,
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
  // 旧版成长 / 资质硬门槛已移除，仅保留中性兼容值
  gMin: 0,
  // 不再硬排除低成长材料
  gHard: false,
  // 不再要求成品成长达标才收尾 / 入器
  growDone: false,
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
  // 实验会话令牌：读档后作废旧实验闭包，禁止旧快照还原到新角色
  expTok: 0,
  // 快照还原失败：进入保护态，模组不再主动存档，避免实验中间态落盘
  expRestoreFail: false,
  // 一键毕业：只写已选灵技 / 契 → 升高级 → 夺魂补鸣 → 复核入器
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
    // 目标灵技：仅保存玩家勾选的条目
    ling: [],
    // 目标契：仅保存玩家明确勾选的一条，空 = 不写契
    qi: '',
    // 目标鸣：仅保存玩家勾选的条目，数量受实际秘技 / 总格上限约束
    mings: [],
    // 开跑时的完整目标快照，用于识别会残留到成品的未选秘技
    targetKeys: [],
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
    // 入器前宿主 id / 部位，供入器后核对与定位
    hostId: '',
    hostSlot: '',
    // 开跑时锁定的宿主 id：运行中面板改宿主不影响本轮入器
    hostPick: '',
    // 入器后在装备栏 / 背包中的核对位置；unknown 表示游戏返回成功但未找到
    imbueWhere: '',
    // 结束汇总快照
    result: null,
    // 最近一次重画时间（节流用）
    paint: 0,
  },
  // 秘境默认层：0 = 按目标神兽推荐；大于 0 时仍不低于目标界起始层
  riftFloor: 0,
  // 自动选层上限：0 = 不额外限制；手动默认层和推荐层都不能超过它
  riftMaxFloor: 0,
  // 自动凑秘技：只补目标里缺的秘技（秘技页 / 带鸣的魂），普通残页 / 魂玉不碰
  mi: {
    // 是否在跑
    on: false,
    // 独立资源详情弹窗是否打开；与主面板 / 浮层状态分离
    modalOpen: false,
    // 帮助说明是否展开，默认折叠
    helpOpen: false,
    // 面板关闭后是否保留独立进度浮层
    mini: false,
    // 唯一的下一拍定时器
    timer: 0,
    // 开始时间
    startAt: 0,
    // 内部开终焉关面板时不要停
    busyClose: false,
    // 当前动作：yin / rift / ultra
    mode: '',
    // 状态文案
    status: '',
    // 当前正在补的具体目标 key；总流程切换条目时更新，单条流程固定为该条
    currentKey: '',
    // 本次范围：空 = 全部缺口；否则只补这一条目标
    scopeKey: '',
    // 已尝试次数与初始估算上限；cap 仅用于展示 / 报告，不再提前中断多目标流程
    runs: 0,
    cap: 0,
    // 当前资源路线与库存签名：用于判断一轮结束后是否真的有进展
    progressKey: '',
    invSig: '',
    noProgress: 0,
    noProgressCap: 0,
    // 最近一次完整缺口计划，两次复查之间直接复用，避免每局扫描全部资源
    plan: null,
    // 最近一次完整计划时的已完成局数
    planRuns: 0,
    // 下一次必须完整复查的累计局数
    recheckAt: 0,
    // 手动刷新要求下一拍立即完整复查
    forceCheck: false,
    // 刚完成的一局等待奖励入库 / 存档刷新的拍数
    settle: 0,
    // 是否有一局已提交、尚未做结束复查
    pendingAttempt: false,
    // 最近一次看到的终焉完成轮数，用来把终焉战斗计入总局数
    lastUltraDone: 0,
    // 终焉最近一次完成轮数与库存签名，避免按等待拍数误算空转
    ultraRoundKey: '',
    // 结束报告
    report: null,
    // 结束报告是否已展开看过：已读后仍保留“上次”内容，但不再强制重开回方案页
    reportSeen: false,
    // 临时关掉的自动幽冥 / 自动秘境（结束恢复）
    yinAuto: null,
    riftAuto: null,
    // 本次流程自动买钥匙的数量 / 余烬之魂 / 单次上限
    buyKeys: 0,
    buySouls: 0,
    buyCap: 10,
    buySoulCap: 30,
    // 临时改掉的终焉轮数（结束恢复）
    ultraCount: null,
    // 临时改掉的“失败也继续”（结束恢复）
    ultraContFail: null,
    // 是否是本流程启动的终焉循环
    startedUltra: false,
    // 终焉已请求停止、等待退出后强制完整复查一次
    ultraExitPending: false,
  },
  // 终焉本自动循环：状态全部只在内存里，关面板也继续跑，直到手动停 / 次数到 / 条件失效
  ultra: {
    // 是否正在循环
    on: false,
    // 计划轮数：0 = 持续到手动停止
    count: YP_ULTRA_DEF,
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

