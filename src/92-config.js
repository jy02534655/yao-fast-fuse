/* ---------- 配置持久化 / 导入 / 对比 ---------- */
// localStorage key
const YP_CFG = 'yfp_cfg_v1';
// 读配置
function ypCfg() {
  // 默认（cfgVer 2：魂默认保护）
  const def = { presets: [], guard: null, lastRun: null, scoreMode: 'growth', allowCoverLoss: true, onlyHi: true, allowSoul: false, cfgVer: 2, autoBookUp: true, autoBookWrite: true, autoSoul: true, autoPageBuy: false, estPlus: true, estAbyss: true, autoDown: true, loSet: [], hiSet: [], useSp: false, sp: '', wx: -1, riftFloor: 0, riftMaxFloor: 0, ultraCount: YP_ULTRA_DEF, ultraContFail: true, ultraSkipStory: true };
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
      // 目标选择器上限固定为 12 / 4，不读取旧版本保存的较小上限
      // 附加筛选默认不限；init 时还会做一次范围清洗
      kindMin: Number.isFinite(+(o && o.kindMin)) ? Math.max(-1, Math.min(5, Math.floor(+o.kindMin))) : -1,
      // 资质成品下限已废弃，旧配置中的数值不再载入
      aptMin: [0, 0, 0],
      // 是否启用手动材料种族；必须与具体种族一起持久化
      useSp: (o && o.useSp) === true,
      sp: typeof (o && o.sp) === 'string' ? o.sp : '',
      wx: Number.isFinite(+(o && o.wx)) ? +o.wx : -1,
      // 旧版成长 / 资质门槛已废弃，只保留中性值兼容旧配置结构
      gMin: 0,
      gHard: false,
      growDone: false,
      // 秘境默认层数：0 = 按目标神兽最佳层；非逢十层原样保留，由界面提示
      riftFloor: ypRiftFloorClamp(o && o.riftFloor),
      // 自动选层上限：老配置没有该字段时为 0，保持过去不额外限制的行为
      riftMaxFloor: ypRiftFloorClamp(o && o.riftMaxFloor),
      // 终焉自动循环轮数：0 = 持续到手动停；老配置缺字段按默认轮数，不漂成 0
      ultraCount: ypUltraCount(o && o.ultraCount),
      // 终焉自动循环：失败也继续
      ultraContFail: typeof (o && o.ultraContFail) === 'boolean' ? o.ultraContFail : true,
      // 终焉自动循环：自动跳过剧情（首通结局保留）
      ultraSkipStory: typeof (o && o.ultraSkipStory) === 'boolean' ? o.ultraSkipStory : true,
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
// 壶里值得主动接续的半成品：排除魂与冲突对象，至少完成一半目标；上次中断记录可低于此门槛
let ypResumeCk = '', ypResumeOut = null;
function ypResumeBest() {
  // 目标
  const T = ypT();
  // 没目标
  if (!T.length) return null;
  // 上次记录
  const rec = ypCfg().lastRun;
  // 上次 id
  const recId = (rec && rec.baseId) || '';
  // 同一壶状态 / 目标 / 上次记录下只扫一次（重画会反复问）
  const ck = ypBasesKey() + '|' + recId;
  // 命中缓存
  if (ck === ypResumeCk) return ypResumeOut;
  // 目标集合：一次建好，避免每个候选都重造
  const set = new Set(T);
  // 候选
  const list = [];
  // 遍历已通过「放得下」筛选的底子
  for (const s of ypBases()) {
    // 魂不能当主灵
    if (ypIsSoul(s)) continue;
    // 完整毕业评级：残留灵技、未选秘技、总格 / 鸣位不足的对象都不能作为“可继续”推荐
    // 旧测试环境没有评级函数时，退回原来的非目标秘技过滤，避免推荐逻辑整体失效
    if (typeof ypBaseGradRating === 'function') {
      // 评级不通过就跳过；当前已手动选中的问题底子由 ypResumeBar 的当前底子分支单独显示
      if (!ypBaseGradRating(s).ok) continue;
    } else {
      // 兼容路径：自带非目标秘技按选材口径排除
      let foreign = false;
      // 扫一遍底子词条
      for (const x of (s.sk || [])) if (ypIsMi(x.k) && !set.has(x.k)) { foreign = true; break; }
      // 排除
      if (foreign) continue;
    }
    // 命中数与缺口只扫一遍
    let hit = 0;
    // 缺口
    const miss = [];
    // 逐条目标
    for (const k of T) {
      // 命中
      if (ypHit(s, k, YP.onlyHi)) hit++;
      // 还缺
      else miss.push(k);
    }
    // 一条没写 / 已经完成，都不需要续跑
    if (hit <= 0 || hit >= T.length) continue;
    // 全壶主动推荐至少完成一半，避免把 1/16 这种低进度对象称为“最接近完成”
    // 上次中断的对象统一由 ypResumeInfo 校验目标变化后单独询问，不在这里绕过校验
    if (hit < Math.ceil(T.length / 2)) continue;
    // 加入候选，并记录主动推荐所需的最低进度
    list.push({ s, hit, total: T.length, miss, minHit: Math.ceil(T.length / 2) });
  }
  // 没候选
  if (!list.length) { ypResumeOut = null; ypResumeCk = ck; return null; }
  // 有效命中优先；同命中时优先上次那只，再比较干净度，收藏不额外加权
  list.sort((a, b) => (b.hit - a.hit)
    || ((a.s.id === recId) ? -1 : (b.s.id === recId ? 1 : 0))
    || ((a.s.sk || []).length - (b.s.sk || []).length)
    || (a.s.id < b.s.id ? -1 : 1));
  // 写缓存并返回进度最高的候选
  ypResumeOut = list[0]; ypResumeCk = ck;
  // 返回
  return ypResumeOut;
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
  // 完整毕业评级不通过时，也不把上次半成品包装成“可继续”；当前手动选中的问题底子由方案页单独警示
  if (typeof ypBaseGradRating === 'function' && !ypBaseGradRating(s).ok) return null;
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
// 当前目标配置的完整预设快照：手动保存与粘贴自动保存共用，避免字段漂移
function ypPresetSnap(name) {
  // 不存 onlyHi：全局开关是用户偏好，载入时也不恢复，见 ypPresetLoad
  return { name, targets: [...YP.targets], lo: [...YP.loSet], hi: [...YP.hiSet], kindMin: YP.kindMin, useSp: YP.useSp, sp: YP.sp, wx: YP.wx, spGoal: YP.spGoal, plans: [...YP.plans] };
}
// 保存当前为预设
function ypPresetAdd(name) {
  // 名字
  const n = String(name || '').trim();
  // 空名字
  if (!n) { YP.note = '先填一个预设名'; YP.noteKind = 'bad'; ypRender(); return; }
  // 现有配置
  const c = ypCfg();
  // 快照：词条 + 逐条档位 + 附加条件 + 方案勾选
  const snap = ypPresetSnap(n);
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
  // 旧预设中的资质 / 成长门槛不再恢复，统一清空
  YP.aptMin = [0, 0, 0];
  YP.gMin = 0;
  YP.gHard = false;
  YP.growDone = false;
  // 目标与筛选变化后，材料、毕业评级与方案缓存作废
  ypBestCk = ''; ypBestVal = null;
  ypBasesCk = ''; ypResumeCk = ''; YP.replan = true;
  YP.useSp = !!p.useSp;
  YP.sp = p.sp || '';
  // 五行随预设一起恢复；旧预设没有该字段时保留当前设置
  if (Number.isFinite(+p.wx)) YP.wx = +p.wx;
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
  // 预设带的逐条档位和执行开关落盘
  ypExecSave();
  // 成长线、材料硬排除与成品成长门槛也立即落盘，避免载入后刷新页面丢失
  ypScoreSave();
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
  // 目标选择器上限为游戏规则常量，不再持久化或接受旧配置缩小
  delete c.tgtMaxBasic;
  delete c.tgtMaxMi;
  // 附加筛选只保留品阶、材料种族 / 五行；废弃资质门槛不再写回
  c.kindMin = YP.kindMin;
  delete c.aptMin;
  delete c.gMin;
  delete c.gHard;
  delete c.growDone;
  c.useSp = YP.useSp;
  c.sp = YP.sp;
  c.wx = YP.wx;
  // 秘境默认层数：0 = 自动推荐
  c.riftFloor = YP.riftFloor;
  // 秘境选层上限：0 = 不额外限制；必须随默认层一起落盘
  c.riftMaxFloor = YP.riftMaxFloor;
  // 终焉循环轮数 / 失败继续
  c.ultraCount = YP.ultra.count;
  c.ultraContFail = YP.ultra.contFail;
  // 自动跳过剧情
  c.ultraSkipStory = YP.ultra.skipStory;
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
  // 成长硬门槛已删除，清理旧存档字段，避免外部手工配置重新启用
  delete c.gMin;
  delete c.gHard;
  delete c.growDone;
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
      // 没有官方入器函数时旧值按 0 计，仍能显示入器后的词条
      if (typeof yaoLine !== 'function') {
        // 记下来
        old.push({ k: x.k, hi: x.hi, v: 0 });
        // 跳过算值
        continue;
      }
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
