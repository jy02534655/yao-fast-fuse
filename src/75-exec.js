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
// 残页签名：目标涉及的每个页 key 的普通 / 高级张数，供各处缓存键共用（口径必须一致）
function ypPagesSig() {
  // 目标涉及的页 key（诀会展开成 jt / js）
  const need = ypPageNeed([...YP.targets]);
  // 逐页 key
  return Object.keys(need).sort().map(pk => {
    // 这一页的两档
    const p = (A.yao.pages || {})[pk] || [];
    // 页 key + 普通 / 高级张数
    return pk + '=' + (p[0] || 0) + '/' + (p[1] || 0);
  }).join(',');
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
  const pg = ypPagesSig();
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
  // 已经在跑：连点 / 多入口重复触发时不重置进度，也不叠加第二条定时器链
  if (YP.running) return;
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
  // 防重复链：清掉可能还在排队的上一拍，确保同一时间只有一条循环
  if (YP.timer) { clearTimeout(YP.timer); YP.timer = 0; }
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
      // 命中判定：种族 / 五行 + 目标词条（档位按「只认高级」）
      const win = ypMatch(r.child, YP.onlyHi, ypSpReq());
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
  // 已经在跑：连点时不再排第二条链
  if (YP.running) return;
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
