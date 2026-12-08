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
  // 完整秘技 / 特殊词条表：未在壶内或残页出现的契、变、化也要能按名导入
  if (typeof YAO_MI !== 'undefined' && YAO_MI) {
    // 逐个注册，put 不覆盖 AFF 与前面已有的权威名称
    for (const k of Object.keys(YAO_MI)) put(ypKn(k), k, true);
  }
  // 常见别名
  m.set('伤害', 'dmgPct');
  m.set('主属性', 'main');
  m.set('全元素伤害', 'ele');
  // 返回
  return m;
}
// 特殊词条名称反查：兼容“鸣变化”“变化”和“契：定数”等等价写法
function ypPasteSkillKey(names, text) {
  // 去掉空白与可能的冒号前缀
  const compact = String(text || '').replace(/\s+/g, '').replace(/^(?:鸣|秘技|特殊词条|契|契约)\s*[:：]?/, '');
  // 依次尝试原文、去前缀短名和补回鸣 / 契前缀
  const candidates = [String(text || '').trim(), compact, '鸣' + compact, '契' + compact];
  // 返回第一个已知名称对应的 key
  for (const name of candidates) if (name && names.get(name)) return names.get(name);
  // 都不认识时返回空，由调用方进入未识别提示
  return '';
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
    // “鸣：变化，女王……”是词条名单，不能误当成宝石 / 镶嵌说明
    if (/^(?:鸣|秘技|特殊词条|契|契约)\s*[:：]/i.test(raw) && !/^[+＋-]?\s*[0-9]/.test(raw)) {
      // 去掉分类前缀后按逗号 / 顿号 / 空白拆成单个名称
      const listRaw = raw.replace(/^(?:鸣|秘技|特殊词条|契|契约)\s*[:：]\s*/i, '');
      // 逐个解析名单
      for (const item of listRaw.split(/[，,、;；\/|]+|\s+/).map(x => x.trim()).filter(Boolean)) {
        // 使用统一别名反查
        const key = ypPasteSkillKey(names, item);
        // 未识别的名称保留提示，不影响其他词条导入
        if (!key) { out.unknown.push(item); continue; }
        // 重复词条只记一次
        if (seen.has(key)) { out.dup.push(item + '→' + key); continue; }
        // 记录无数值特殊词条
        out.affixes.push({ raw: item, label: item, value: 0, key, pct: false });
        // 标记已出现并加入目标
        seen.add(key);
        out.keys.push(key);
      }
      // 进入属性区并处理下一行
      head = Math.max(head, 2);
      continue;
    }
    // 宝石 / 镶嵌：带冒号且不以数字开头
    if (/[:：]/.test(raw) && !/^[+＋-]?\s*[0-9]/.test(raw)) {
      // 拆名字与数值
      const p = raw.split(/[:：]/);
      // 记一条
      out.gems.push({ name: (p[0] || '').trim(), text: raw });
      // 下一行
      continue;
    }
    // 装备头部 / 部位 / iLv / 强化等级不是词条，不能进入未识别列表
    if (/i\s*lv|物品等级|装等/i.test(raw) || /^[^+＋-]*[·・][^+＋-]*[·・]/.test(raw)) {
      // 第二行通常是部位与装等，保留给种族 / 部位识别，其余头部文本忽略
      if (head <= 1 && !out.slot && /戒指|护符|武器|副手|头盔|胸甲|护腿|手套|靴/.test(raw)) out.slot = raw;
      // 推进头部序号，避免把后续纯名称行当装备名
      head = Math.max(head, 2);
      // 跳过非词条行
      continue;
    }
    // 词条：+90% 伤害 / +263 主属性；装备导出的 +263 敏捷同样走这里
    const m = raw.match(/^[+＋-]?\s*([0-9]+(?:\.[0-9]+)?)\s*%?\s*(.+)$/);
    // 命中词条
    if (m) {
      // 去掉括号注释与空白
      const label = m[2].replace(/[（(].*?[)）]/g, '').replace(/\s+/g, '').trim();
      // 反查 key；末尾的属性描述可能带「+」或等级后缀，仅用于名称匹配
      const key = names.get(label) || names.get(label.replace(/[+＋]\d+(?:\.\d+)?%?$/, '')) || '';
      // 记一条
      out.affixes.push({ raw, label, value: parseFloat(m[1]), key, pct: raw.indexOf('%') >= 0 });
      // 敏捷 / 力量 / 智力等是装备基础属性，不是炼妖词条，直接忽略且不报警
      if (!key && /^(?:敏捷|力量|智力|体质|精神|耐力|幸运)$/.test(label)) {
        // 不进入目标，也不计为未识别
        head = Math.max(head, 2);
        continue;
      }
      // 其他认不出来的数值行保留提示
      if (!key) out.unknown.push(raw);
      // 同一 key 出现第二次
      else if (seen.has(key)) out.dup.push(label + '→' + key);
      // 记 key
      else { seen.add(key); out.keys.push(key); }
      // 已进入属性区
      head = Math.max(head, 2);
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
      // 拆词：保留“鸣变化”这类连写，再单独尝试去掉开头“鸣”后的短名
      const toks = raw.split(/[，,、;；\/|]+|\s+/).map(x => x.trim()).filter(Boolean);
      // 逐个反查：整名 → 去空白 → 去「鸣」前缀 → “鸣 + 短名”连写
      const hits = toks.map(t => {
        // 统一兼容完整名、短名、鸣变化连写和契省略写法
        const k = ypPasteSkillKey(names, t);
        // 返回原词与 key
        return { t, k };
      });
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
  // 快照与手动预设使用同一结构，保留逐条高级 / 普通例外
  const snap = ypPresetSnap(nm);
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
  // 目标导入后不自动换底：保留玩家已经明确选择的工作对象，否则清空，等待按目标挑底子
  if (YP.baseId && !yaoFind(YP.baseId)) YP.baseId = '';
  // 当前是否已有明确底子
  const hasBase = !!(YP.baseId && yaoFind(YP.baseId));
  // 可直接毕业的候选只用于提示，不写 YP.baseId
  const recB = ypRecommendBases(1)[0];
  // 底子说明
  let baseMsg;
  // 已有明确选择时不覆盖；否则只报告推荐数量，由玩家自己点选
  if (hasBase) {
    // 提示可继续使用或手动更换
    baseMsg = '；目标已导入，沿用当前选中的底子；如需更换，请在方案页手动选择';
  } else if (recB) {
    // 只给候选名字，不自动选定
    baseMsg = `；目标已导入，尚未选底子；可毕业候选建议看看「${yaoName(recB.s)}」，请在方案页或收藏列表中明确选择`;
  } else {
    // 没有可直接毕业候选时也不硬填问题底子
    baseMsg = `；目标已导入，尚未选底子；当前没有可直接毕业的${spGoal ? `「${yaoSilentName(spGoal)}」种族` : ''}候选，请调整目标 / 种族，或在方案页查看被保留的当前问题底子`;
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
  if (d.syn && d.syn.ok) opts.push({ id: 'synth', name: d.syn.best && d.syn.best.metaOk ? '定向合成' : '定向合成（仅词条确定）', pages: 0, jade: 20, ok: true, sort: 30 });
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
    // 同步滚动记忆，下一次整页重绘继续停在定位项附近
    ypRememberBodyTop();
    // 高亮一下
    el.style.boxShadow = '0 0 0 2px #c9a227';
    // 2 秒后还原
    setTimeout(() => { el.style.boxShadow = ''; }, 2000);
  });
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
// 基础词条的类别中文名（列表里当「类型」列显示）
function ypCatLabel(k) {
  // 类别
  const c = ypCat(k);
  // 映射：当前基础词条只有攻击 / 防御两类，fx 只是旧数据兜底，不再作为独立筛选项
  return ({ off: '攻击', def: '防御', fx: '其他' })[c] || '其他';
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
// 选择器卡片的上限状态：未选中且名额已满才禁用，已选中始终允许取消
function ypPickCardState(k) {
  // 当前草稿
  const pd = YP.picker.draft;
  // 是否已选
  const on = pd.has(k);
  // 是否因上限不能新增
  const dis = !on && !ypTgtCanAdd(pd, k);
  // 上限
  const L = ypTgtLimits();
  // 禁用原因按普通 / 秘技分别说明
  const reason = dis ? `已达${ypIsMi(k) ? '秘技' : '普通'}上限 ${ypIsMi(k) ? L.mi : L.basic} 条，先取消一条再加` : '点一下加入目标，再点一次取消';
  // 返回状态与统一提示
  return { on, dis, reason };
}
// 刷新当前列表全部卡片：取消一条后，其他卡片必须立刻解除灰化并恢复可点提示
function ypPickRefreshCards() {
  // 当前弹窗里的全部词条卡片
  const cards = document.querySelectorAll('#yfp .picklist .pk[data-yp="picktoggle"]');
  // 逐个同步，不能只更新刚点击的那一张
  for (const card of cards) {
    // 词条 key
    const k = card.getAttribute('data-v');
    // 最新状态
    const st = ypPickCardState(k);
    // 同步选中与禁用样式
    card.classList.toggle('on', st.on);
    card.classList.toggle('dis', st.dis);
    // 同步无障碍状态，避免读屏仍认为可点
    card.setAttribute('aria-disabled', st.dis ? 'true' : 'false');
    // 原提示由效果、数量 / 来源和最后一行操作说明组成
    const lines = String(card.getAttribute('data-tip') || '').split('\n');
    // 去掉旧的最后一行操作说明
    if (lines.length && /^(已达(?:普通|秘技)上限|点一下加入目标)/.test(lines[lines.length - 1])) lines.pop();
    // 写入最新操作说明
    lines.push(st.reason);
    // 更新悬浮提示
    card.setAttribute('data-tip', lines.filter(Boolean).join('\n'));
  }
}
// 种族名，取不到就回显 id
function yaoSilentName(id) {
  // 种族表
  const sp = typeof yaoSpecies === 'function' ? yaoSpecies()[id] : null;
  // 返回
  return sp ? sp.n : id;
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
