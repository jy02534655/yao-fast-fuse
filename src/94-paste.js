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
// 解析粘贴的装备描述：超过统一输入上限先截断，避免一次性贴入把解析 / 预览卡死
function ypPasteParse(text) {
  // 原始文本
  const raw = String(text || '');
  // 是否截断过
  const clipped = raw.length > YP_INPUT_MAX;
  // 行（只按字数截断，不再限制行数）
  const lines = ypLimitText(raw).split(/\r?\n/).map(x => x.trim()).filter(Boolean);
  // 结果
  const out = { name: '', slot: '', affixes: [], gems: [], unknown: [], keys: [], dup: [], clipped };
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
  // 原生粘贴被 maxlength 截断时解析侧看不到原始长度，这里补上标记
  if (YP.pasteOver) p.clipped = true;
  // 标记只服务这次导入
  YP.pasteOver = false;
  // 一条都没认出来
  if (!p.keys.length) {
    // 说明
    YP.pasteMsg = (p.clipped ? `文本过长，只解析前 ${YP_INPUT_MAX} 字；` : '') + '没识别出词条：请把「+90% 伤害」这类行整段贴进来';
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
  YP.pasteMsg = (p.clipped ? `文本过长，只解析前 ${YP_INPUT_MAX} 字；` : '')
    + `识别 ${p.affixes.length} 行 → ${keepOk.length} 条目标`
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
      ${sb.over ? '<div class="hint" style="color:#f0b0b0">超格怎么办：减少秘技目标、换一只没有永久杂秘技的底子，或改用可压鸣的底子；否则「下一步」会一直不可点。</div>' : ''}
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
      peek = ypClone(host);
      // 塞器灵
      peek.ling = ypClone(spirit);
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
    <textarea data-yp="paste" rows="6" maxlength="${YP_INPUT_MAX}" placeholder="把装备描述整段粘进来，例如：
骸骨君王 · 炼妖古壶 +15
终焉 · 副手 · 炼妖古壶 · iLv 100
+104% 伤害
+288% 冰霜伤害
鸣十三，熄灯，何时，方舟" style="width:100%;box-sizing:border-box;font:inherit;background:#101418;color:#dfe6ee;border:1px solid #2c3540;border-radius:4px;padding:6px">${ypEsc(YP.paste)}</textarea>
    <div class="hint" data-yp="pastecount">最多 ${YP_INPUT_MAX} 字；超出会截断</div>
    <div class="row">
      <button class="btn pri" data-yp="pastego">解析并导入</button>
      <span class="hint">基础属性行按名称反查；特殊词条名可整行逗号分隔（鸣十三 / 十三 都认）</span>
    </div>
    ${YP.pasteMsg ? `<div class="hint">${ypEsc(YP.pasteMsg)}</div>` : ''}
    ${ypCutBox()}
    <h3 style="margin-top:9px">目标预设</h3>
    <div class="row"><select data-yp="preset" style="flex:1"><option value="">选择预设…</option>${preOpt}</select>
      <button class="btn" data-yp="presetload">载入</button></div>
    <div class="row"><input data-yp="presetname" maxlength="${YP_INPUT_MAX}" placeholder="新预设名" value="${ypEsc(YP.presetName)}" style="flex:1">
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
      <footer><span class="hint">${p.limit ? `已达 ${YP_INPUT_MAX} 字上限，超出部分已截断` : '保存后写回第 1 步目标'}</span><span class="sp" style="margin-left:auto"></span><button class="btn" data-yp="pickcancel">放弃</button><button class="btn pri" data-yp="pickconfirm" data-yp-pickbtn>${n ? `保存目标（${n} 条）` : '清空目标'}</button></footer>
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
      <input class="search" data-yp="pickq" maxlength="${YP_INPUT_MAX}" placeholder="搜索词条名 / 类型…" value="${ypEsc(p.q)}">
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
      <input class="search" data-yp="pickq" maxlength="${YP_INPUT_MAX}" placeholder="搜索词条名 / 类型（如 鸣、诀）…" value="${ypEsc(p.q)}">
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
  // 高级残页 / 朱批 / 只有普通版 → 跳到方案页的批命块看缺口与获取途径
  if (/高级残页|朱批|只有普通|升成高级/.test(g)) return '<button class="btn" data-yp="gapgo" data-v="book" title="高级残页只能靠精英 / 秘境 / 幽冥掉落；朱批可把已写的普通灵技升成高级，或把这条降为普通">看获取途径</button>';
  // 普通残页 → 秘境 / 幽冥守护者必掉，也可用魂玉换
  if (/普通残页|残页/.test(g)) return '<button class="btn" data-yp="gapgo" data-v="pages" title="普通残页：秘境 / 幽冥守护者每只必掉 2 张（15% 朱批）；幽冥逢十层首领掉本区秘技页">看获取途径</button>';
  // 魂玉 → 幽冥 / 秘境通关、分解灵器
  if (/魂玉/.test(g)) return '<button class="btn" data-yp="gapgo" data-v="host" title="魂玉：幽冥 / 秘境通关、分解灵器；入器固定消耗 10">看获取途径</button>';
  // 材料 / 来源
  if (/材料|来源/.test(g)) return '<button class="btn" data-yp="gapgo" data-v="target" title="回目标页调整，或去炼妖壶里补材料">去补材料</button>';
  // 其他
  return '<button class="btn" data-yp="why">看原因</button>';
}
// 续跑条：进度按读档后妖灵的实际状态算
function ypResumeBar() {
  // 换底子指引：底子下拉只在「方案」页，停在目标页时不能再说「下方」
  const swapHint = YP.step === 1
    ? '想换一只：点上方「2 方案」，在「底子与目标装备」下拉里换，或点「从收藏中选择」。'
    : '想换一只：用下方「底子」下拉的「收藏（优先）」分组，或点「从收藏中选择」。';
  // 续跑文案里的短句：目标页指向方案页，方案页才指向下方
  const swapShort = YP.step === 1
    ? '点上方「2 方案」在「底子与目标装备」里换'
    : '用下方「底子」下拉（收藏分组置顶）手动换';
  // 壶里最接近完成的半成品
  const best = ypResumeBest();
  // 玩家手动指定的收藏底子：直接按这只显示，不再被「最接近完成」盖掉
  const curFav = YP.baseId ? yaoFind(YP.baseId) : null;
  // 指定的是收藏底子
  if (curFav && curFav.keep) {
    // 当前目标
    const T = ypT();
    // 已命中
    const hit = T.filter(k => ypHit(curFav, k, YP.onlyHi)).length;
    // 还缺的名字
    const miss = T.filter(k => !ypHit(curFav, k, YP.onlyHi)).slice(0, 5).map(ypKn).join('、');
    // 放不放得下
    const fit = ypBaseFits(curFav, T);
    // 上次跑过的那只
    const rec = ypCfg().lastRun;
    // 是否是上次那只
    const isLast = !!(rec && rec.baseId === curFav.id);
    // 返回
    return `<div class="box warn" style="margin:6px 8px 0">
      <div class="row" style="align-items:center"><span style="flex:1">${isLast ? '这是上次那只（收藏）' : '当前是收藏底子'}「${ypEsc(yaoName(curFav))}」：已带 <b>${hit}</b>/${T.length}${miss ? `，还缺 ${ypEsc(miss)}` : ''}；点「继续这只」接着写，不会把已写好的词条重来。${fit ? '' : '（这只放不下全部目标，可能需要少写 1 条）'}</span>
        <button class="btn pri" data-yp="resume">继续这只</button></div>
      <div class="hint">${swapHint}</div>
    </div>`;
  }
  // 没手动换过底子时，直接提示已自动接上
  if (best && (!YP.baseId || YP.baseId === best.s.id)) {
    // 上次跑过的那只
    const rec = ypCfg().lastRun;
    // 是否就是上次那只
    const isLast = !!(rec && rec.baseId === best.s.id);
    // 还缺的名字
    const miss = best.miss.slice(0, 5).map(ypKn).join('、') + (best.miss.length > 5 ? '…' : '');
    // 是否收藏
    const fav = !!best.s.keep;
    // 标题：上次那只 / 收藏优先 / 普通半成品
    const lead = isLast ? '这是上次那只' : (fav ? '已自动选中收藏里最接近完成的' : '已自动选中壶里最接近完成的');
    // 收藏标注
    const favTag = fav ? '（收藏）' : '';
    // 续跑文案：上次那只要明确说出来，并提示可以手动换
    const tx = isLast
      ? `这是上次那只「${ypEsc(yaoName(best.s))}」${favTag}：已带 <b>${best.hit}</b>/${best.total}${miss ? `，还缺 ${ypEsc(miss)}` : ''}；点「继续这只」接着写，不会把已写好的普通词条重来。想换一只：${swapShort}。`
      : `${lead}「${ypEsc(yaoName(best.s))}」${favTag}：已带 <b>${best.hit}</b>/${best.total}${miss ? `，还缺 ${ypEsc(miss)}` : ''}；点「继续这只」接着用这只，不会把已写好的普通词条重来。想换一只：${swapShort}。`;
    // 返回
    return `<div class="box warn" style="margin:6px 8px 0">
      <div class="row" style="align-items:center"><span style="flex:1">${tx}</span>
        <button class="btn pri" data-yp="resume">继续这只</button></div>
      <div class="hint">选择口径：收藏优先，其次普通；同档比已命中目标数（最接近完成）；同分优先上次那只；自带非目标秘技的底子按选材口径排除。收藏只保护不被当材料，仍可当主灵批命 / 入器。</div>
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
  // 已通过「放得下全部目标」的 id 集合：选项文案直接查表，不再逐只重算 ypBaseFits
  const fitIds = new Set(baseList.map(s => s.id));
  // 单只选项（带杂技 / 收藏标注）
  const baseOne = s => {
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
    // 收藏标注：告诉玩家这只在收藏里，选中不会被炼妖吃掉
    const favTag = s.keep ? ' · 收藏' : '';
    // 放不下全部目标时明确标注，避免选了之后不知道为什么底部不可点
    const fitTag = fitIds.has(s.id) ? '' : ' · 放不下全部目标';
    // 返回
    return `<option value="${ypEsc(s.id)}"${base && base.id === s.id ? ' selected' : ''}>${ypEsc(yaoName(s))} · ${s.sk.length}条 · ${ypKind(s.kind)}${favTag}${fitTag}${tierTag}${tag}${soulTag}</option>`;
  };
  // 收藏的底子单独置顶：不做格位过滤，玩家可以直接指定收藏里的任意一只
  const baseFav = ypFavBases();
  // 其余底子
  const baseRest = baseList.filter(s => !s.keep).slice(0, 60);
  // 选项：收藏分组在前，普通分组在后
  const baseOpt = (baseFav.length ? `<optgroup label="收藏（优先）">${baseFav.map(baseOne).join('')}</optgroup>` : '') + (baseRest.length ? `<optgroup label="其他底子">${baseRest.map(baseOne).join('')}</optgroup>` : '');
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
    <div class="box" id="ypfix-book"><h3>方案</h3>${plans}</div>
    <div class="hint">一键毕业会自动写灵技 / 契、升高级、夺魂补鸣、入器；条件不足时底部「下一步」不可点，按上方清单补齐即可。</div>
    <div class="hint">策略：先写普通灵技（便宜、可补），再写契；升高级不会顶词条，夺魂补鸣只加不顶。稀缺秘技尽量放在最后写，必要时画押保护。</div>
  </div>
  <div id="yp-base-block">
    <h3>底子与目标装备</h3>
    <div class="row" id="ypfix-base"><span class="nm">底子</span><select data-yp="base" style="flex:1">${baseOpt || '<option>没有可用主灵</option>'}</select>
      <button class="btn" data-yp="favpick" title="从收藏里挑命中目标最多的一只当底子；收藏只保护不被当材料">从收藏中选择</button></div>
    <div class="hint">收藏的底子已置顶（分组「收藏（优先）」），可直接在这里指定；收藏只保护不被当材料，仍可作为主灵批命 / 入器。</div>
    ${base && base.keep && !ypBaseFits(base, ypT()) ? '<div class="hint" style="color:#f0d070">当前是收藏底子，但放不下全部目标：先减少秘技目标 / 换更干净的收藏底子，或接受少写 1 条。</div>' : ''}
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
    ${ypMiBox()}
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
