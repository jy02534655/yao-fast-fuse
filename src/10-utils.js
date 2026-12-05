/* ---------- 小工具 ---------- */
// 转义 HTML
function ypEsc(s) {
  // 统一转字符串
  return String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
}
// 深拷贝纯数据：只接受 JSON 可序列化的对象 / 数组，语义与原先的 JSON 往返完全一致
function ypClone(v) {
  // JSON 往返：不支持函数与循环引用，这与原来的写法一致
  return JSON.parse(JSON.stringify(v));
}
// 解析终焉自动循环轮数：缺字段 / 非数字回退默认轮数，0 是合法值（持续到手动停）
function ypUltraCount(v) {
  // 转成数字
  const n = +v;
  // 没存过（undefined / null / 空串）或不是数字，统一按默认轮数
  if (v === undefined || v === null || v === '' || !isFinite(n)) return YP_ULTRA_DEF;
  // 取整并限制在 0~999
  return Math.min(999, Math.max(0, Math.floor(n)));
}
// 手填秘境层数口径：0 = 自动推荐；其余按 1~999 的整数保存
// 不强制 10 的倍数：游戏里普通层也能出神兽（8%），心愿满后任意够格层仍必出
function ypRiftFloorClamp(v) {
  // 转成数字并向下取整；空值按 0（自动）处理
  const n = Math.floor(+(v == null ? 0 : v));
  // 非数字回落到 0，避免 NaN 写进配置
  if (!isFinite(n)) return 0;
  // 夹在 0~999
  return Math.min(999, Math.max(0, n));
}
// 建议层向下取整到 10 的倍数：不足 10 取 10，且不低于安全下限（目标界起始层）
// 只用于自动推荐值；手填层数仍走 ypRiftFloorClamp，原样生效
function ypRiftSnapFloor(v, low) {
  // 转成数字并向下取整；空值按 0 处理
  const n = Math.floor(+(v == null ? 0 : v));
  // 非数字按 0 处理
  const x = isFinite(n) ? n : 0;
  // 向下取到最近的 10 的倍数（646 → 640、650 → 650）
  const snap = Math.floor(x / 10) * 10;
  // 不足 10 层按 10 层算
  const base = Math.max(10, snap);
  // 安全下限也不能低于 10
  const safe = Math.max(10, Math.floor(+(low == null ? 0 : low)) || 0);
  // 返回不低于安全下限的建议层
  return Math.max(base, safe);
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
// 目标选择器的只读上限：普通 12、秘技 4；与某只底子的实际容量分开计算
function ypTgtLimits() {
  // 返回游戏目标规则上限，不再允许本地配置缩小
  return { basic: 12, mi: 4 };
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
// 词条数值格式化：游戏里百分比词条带 %，固定值词条直接显示数字
function ypAffNumText(k, v) {
  // 非数字不编造
  if (!Number.isFinite(v)) return '—';
  // 词条定义
  const a = (typeof AFF !== 'undefined' && AFF && AFF[k]) || {};
  // 百分比保留一位，固定值同样保留一位但去掉多余 .0
  return `+${ypV1(v)}${a.p ? '%' : ''}`;
}
// 内置入器数值公式：仅在游戏 yaoLine / yaoItemFix 都不可用时兜底，口径与 yaoLine 一致
function ypAffLineFallback(k, hi, L, ilvl) {
  // 词条定义
  const a = (typeof AFF !== 'undefined' && AFF && AFF[k]) || null;
  // 没有数值函数就无法估算
  if (!a || typeof a.f !== 'function') return null;
  // 游戏平衡表
  const B = (typeof YAO_BAL !== 'undefined' && YAO_BAL && YAO_BAL.line) || {};
  // 攻击 / 防御 / 特效对应资质维度 0 / 1 / 2
  const cat = a.cat === 'off' ? 0 : a.cat === 'def' ? 1 : 2;
  // 资质读取边界
  const lo = Number.isFinite(B.aptLo) ? B.aptLo : 0.7;
  // 资质上界
  const hiApt = Number.isFinite(B.aptHi) ? B.aptHi : 1.2;
  // 基准资质
  const aptBase = Number.isFinite(B.apt) ? B.apt : 1300;
  // 当前资质数组，缺维按基准资质
  const aptArr = L && Array.isArray(L.apt) ? L.apt : [1000, 1000, 1000];
  // 资质系数夹在游戏上下限之间
  const apt = Math.min(hiApt, Math.max(lo, (Number(aptArr[cat]) || aptBase) / aptBase));
  // 成长系数
  const g = L && Number.isFinite(+L.g) ? +L.g : 1;
  // 档位系数：普通 / 高级
  const tier = Array.isArray(B.tier) ? (Number(B.tier[hi ? 1 : 0]) || (hi ? 0.7 : 0.45)) : (hi ? 0.7 : 0.45);
  // 官方 court 系数
  const court = Number.isFinite(B.court) ? B.court : 1.43;
  // 基础函数值
  let v = a.f(ilvl) * court * tier * apt * g;
  // 封顶词条按游戏 cap 截断，高级使用 capHi 或 1.25 倍
  if (a.cap) {
    // 高级上限倍率
    const capHi = Number.isFinite(a.capHi) ? a.capHi : 1.25;
    // 截断
    v = Math.min(v, a.cap * (hi ? capHi : 1));
  }
  // 百分比保留一位小数，固定值取整且至少为 1
  v = a.p ? Math.round(v * 10) / 10 : Math.max(1, Math.round(v));
  // 返回与 yaoLine 相同的核心字段
  return { k, v, hi: hi ? 1 : 0 };
}
// 构造一条只含目标词条的临时器灵，供官方 yaoItemFix 真实重算入器数值
function ypPreviewSpirit(k, hi, base) {
  // 沿用当前底子的资质成长；没有底子用标准值
  const src = base || { apt: [1000, 1000, 1000], g: 1 };
  // 临时器灵不写回存档
  return { id: '__yp_preview__', sp: src.sp || '', apt: src.apt.slice(), g: src.g || 1, sk: [{ k, hi: hi ? 1 : 0 }] };
}
// 用官方入器修复函数计算单条词条：能读到与游戏装备提示一致的 aff 数值
function ypAffByItemFix(k, hi, base, host) {
  // 没有官方函数时跳过
  if (typeof yaoItemFix !== 'function') return null;
  // 优先用用户已选宿主；没有宿主时构造一个非法但足够参与词条计算的最小装备
  const fakeHost = host || { id: '__yp_host__', t: 'weapon', ilvl: 100, plus: 0, aff: [], ling: null };
  try {
    // 深拷贝避免污染真实宿主
    const item = ypClone(fakeHost);
    // 放入临时器灵
    item.ling = ypPreviewSpirit(k, hi, base);
    // 武器需要基伤字段，缺失时补 0，避免官方函数访问 undefined
    if (item.t === 'weapon') item.ling.base = { min: item.min || 0, max: item.max || 0 };
    // 重算装备词条
    yaoItemFix(item);
    // 找到目标词条；特殊词条不产生普通 aff
    const aff = (item.aff || []).find(x => x && x.k === k);
    // 返回数值
    return aff && Number.isFinite(+aff.v) ? { v: +aff.v, ilvl: item.ilvl || fakeHost.ilvl || 100 } : null;
  } catch (e) {
    // 构造装备不完整时可能抛错，交给下一条公式路径
    return null;
  }
}
// 单词条入器预览：官方入器重算 → 官方 yaoLine → 内置公式
function ypAffPreviewOne(k, hi, base, host) {
  // 先走最贴近游戏真实装备的路径
  const fixed = ypAffByItemFix(k, hi, base, host);
  // 成功就直接用
  if (fixed) return fixed;
  // 装备等级：宿主实际 ilvl 优先，否则用 100 级标准值
  const ilvl = host && Number.isFinite(+host.ilvl) ? +host.ilvl : 100;
  // 官方逐行公式
  if (typeof yaoLine === 'function') {
    try {
      // 当前底子或标准资质成长
      const L = base || { apt: [1000, 1000, 1000], g: 1 };
      // 计算
      const line = yaoLine({ k, hi: hi ? 1 : 0 }, L, ilvl);
      // 有效才返回
      if (line && Number.isFinite(+line.v)) return { v: +line.v, ilvl };
    } catch (e) { /* 继续走内置公式 */ }
  }
  // 内置公式兜底
  const fb = ypAffLineFallback(k, hi, base, ilvl);
  // 返回
  return fb ? { v: fb.v, ilvl } : null;
}
// 词条效果说明：特殊词条显示机制，普通灵技显示官方口径的入器预计数值
function ypEntryEffect(k, base0, host0) {
  // 特殊词条优先用游戏机制描述
  if (ypIsMi(k)) {
    // 游戏描述函数存在时直接复用
    if (typeof yaoMiDesc === 'function') {
      try {
        // 取描述
        const desc = yaoMiDesc(k);
        // 有描述就返回；没有时继续尝试普通 AFF 文案
        if (desc) return desc;
      } catch (e) { /* 继续尝试其它来源 */ }
    }
    // 特殊词条没有通用数值公式，不能编造伤害数字
    return '特殊词条：按游戏内机制生效，无数值化的入器属性预览';
  }
  // 普通灵技定义未就绪时给出明确提示，避免空白让人误以为没有效果
  if (typeof AFF === 'undefined' || !AFF || !AFF[k]) return '暂时读不到词条定义（游戏数据尚未加载）';
  // 当前底子：显式传 null 表示故意不使用底子
  const base = base0 === undefined && typeof ypBase === 'function' ? ypBase() : base0;
  // 当前宿主：用于官方入器重算与真实装备等级
  let host = host0;
  // 未显式传宿主时读取方案页已选宿主
  if (host0 === undefined && typeof YP !== 'undefined' && YP.hostId && typeof yaoFind === 'function') {
    try { host = yaoFind(YP.hostId); } catch (e) { host = null; }
  }
  // 预览普通 / 高级两档
  const lo = ypAffPreviewOne(k, 0, base, host);
  // 高级档
  const hi = ypAffPreviewOne(k, 1, base, host);
  // 强化 +15 倍率
  const plusM = typeof ypPlusM === 'function' ? ypPlusM(15) : 2.2;
  // 结果行
  const lines = [];
  // 两档都算不出来时才退回文字描述
  if (!lo && !hi) {
    // 游戏文字描述（若当前版本提供）
    const desc = AFF[k].d || AFF[k].desc;
    // 有描述就显示
    if (desc) lines.push(desc);
    // 明确说明数值不可用
    lines.push('这条词条没有可估算的数值，按游戏内实际效果生效');
    // 返回
    return lines.join('\n');
  }
  // 词条名：官方装备提示是“数值 + 词条名”，悬停首行也明确到具体属性
  const name = typeof ypKn === 'function' ? ypKn(k) : ((AFF[k] && AFF[k].n) || k);
  // 入器裸值
  lines.push(`${name} · 入器预估：普通 ${lo ? ypAffNumText(k, lo.v) : '—'} / 高级 ${hi ? ypAffNumText(k, hi.v) : '—'}`);
  // +15 后数值
  lines.push(`${name} · 强化 +15：普通 ${lo ? ypAffNumText(k, lo.v * plusM) : '—'} / 高级 ${hi ? ypAffNumText(k, hi.v * plusM) : '—'}`);
  // 估算基准
  lines.push(`基准：ilvl ${(lo || hi).ilvl || 100}，${host ? '当前宿主' : '未选宿主'}；${base ? '沿用当前底子资质 / 成长' : '标准资质 1000 / 成长 1.0'}`);
  // 返回
  return lines.join('\n');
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
// 文本输入统一截断：所有 input / textarea / 粘贴解析都走这一处
function ypLimitText(v) {
  // 转字符串兜底
  const s = String(v == null ? '' : v);
  // 超限只保留前 YP_INPUT_MAX 字
  return s.length > YP_INPUT_MAX ? s.slice(0, YP_INPUT_MAX) : s;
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
// 炼妖材料的种族 + 五行过滤：目标成品种族与手动材料种族都适用于合成 / 炼妖
function ypRaceOk(s, c) {
  // 种族
  const sp = ypSpReq(c);
  // 有种族要求：种族已经唯一确定五行，不再叠加五行过滤，避免旧五行值把候选筛空
  if (sp) return s.sp === sp;
  // 没有种族要求时才看五行
  return ypWxOk(s, c);
}
// 一键毕业选底只受手动「材料种族 / 五行」约束；spGoal 是炼妖目标，不是毕业硬门槛
// 毕业不改变种族，选中异族时由体检给出软提醒，不能因此让整个底子列表为空
function ypBaseRaceOk(s) {
  // 手动材料种族优先；它原本只用于限制炼妖材料，这里也作为用户明确设置的底子范围
  if (YP.useSp && YP.sp) return s.sp === YP.sp;
  // 未指定材料种族时才看五行；不读取 YP.spGoal
  return ypWxOk(s);
}
// 候选排序用的同族优先键：目标成品种族只影响顺序，不影响是否可选
function ypBaseGoalSpRank(s) {
  // 没设目标种族或已经同族时排前面
  return YP.spGoal && s.sp !== YP.spGoal ? 1 : 0;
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
  // 成品品质：所有已填资质维度 + 可选的成品成长线
  if (!ypQualityOk(s)) return false;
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
// 品质门槛使用的成长线：成长建议线与成品收尾线共用同一个数值输入
function ypQualityGMin(c) {
  // 显式配置有合法值时优先，否则回退全局，兼容只传部分字段的调用方
  const v = c && Number.isFinite(+c.gMin) ? +c.gMin : YP.gMin;
  // 下限夹到非负
  return Math.max(0, Number(v) || 0);
}
// 成品成长硬条件是否启用：勾选“成品达标才收尾”且成长线大于 0
function ypGrowDoneOn(c) {
  // 显式布尔值优先；缺字段时回退全局开关，避免旧配置对象意外绕过
  const on = c && typeof c.growDone === 'boolean' ? c.growDone : YP.growDone;
  // 开关与下限同时有效才拦截
  return !!on && ypQualityGMin(c) > 0;
}
// 列出当前对象未达到的品质项：资质检查所有已填下限的维度，成长只在 growDone 开启时检查
function ypQualityMissing(s, apt0, c) {
  // 没有对象时由调用方单独处理，这里不伪造品质缺口
  if (!s && !Array.isArray(apt0)) return [];
  // 资质数组优先使用显式传入值，兼容虚拟炼妖结果
  const apt = Array.isArray(apt0) ? apt0 : (s && s.apt);
  // 资质下限配置；显式配置缺 aptMin 时回退全局，兼容只改成长字段的旧测试桩
  const lim = c && Array.isArray(c.aptMin) ? c.aptMin : YP.aptMin;
  // 缺口列表
  const out = [];
  // 三个维度逐一检查：填了哪维就检查哪维，不再受目标词条类别限制
  for (let i = 0; i < 3; i++) {
    // 0 / 空值表示该维不限；没有资质数据时保持兼容，不凭空拦截
    if (lim[i] > 0 && Array.isArray(apt) && !(Number(apt[i]) >= lim[i])) {
      // 记录当前值与下限，供界面显示具体差值
      out.push({ type: 'apt', i, now: Number(apt[i]) || 0, min: lim[i] });
    }
  }
  // 成长线：只有明确作为成品门槛时才检查
  if (ypGrowDoneOn(c)) {
    // 当前成长；缺失按 0 处理，开启门槛后不能放过无数据对象
    const g = Number(s && s.g) || 0;
    // 下限
    const min = ypQualityGMin(c);
    // 低于线就记录
    if (g + 1e-9 < min) out.push({ type: 'g', i: -1, now: g, min });
  }
  // 返回全部缺口
  return out;
}
// 品质是否满足当前成品要求
function ypQualityOk(s, apt0, c) {
  // 没有缺口即通过
  return ypQualityMissing(s, apt0, c).length === 0;
}
// 品质缺口的人类可读说明
function ypQualityText(s, apt0, c) {
  // 维度名称
  const nm = ['攻资', '御资', '灵资'];
  // 把每项缺口拼成“攻资 1180/1300”
  return ypQualityMissing(s, apt0, c).map(x => x.type === 'apt'
    ? `${nm[x.i]} ${Math.round(x.now)}/${x.min}`
    : `成长 ${x.now.toFixed(3)}/${x.min.toFixed(2)}`).join('；');
}
// 资质门槛：保留原函数名，供炼妖、合成和测试统一调用
function ypAptGate(s, apt, c) {
  // 只检查资质，不混入成长
  return ypQualityMissing(s, apt, c).every(x => x.type !== 'apt');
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

