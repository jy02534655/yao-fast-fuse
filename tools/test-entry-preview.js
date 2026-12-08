// 词条悬停预览回归：没有官方 yaoLine 时也必须给出普通 / 高级数值，特殊词条显示机制说明
const fs = require('fs');
const path = require('path');
const vm = require('vm');

// 仓库根目录
const ROOT = path.resolve(__dirname, '..');
// 共用源码加载器（包含 ui.css 注入）
const { loadSource } = require('./load-source');
// 完整源码
const src = loadSource();
// 最小沙箱
const ctx = {
  console,
  setTimeout,
  clearTimeout,
  setInterval: () => 1,
  clearInterval: () => {},
  localStorage: { getItem: () => null, setItem: () => {} },
  A: { yao: { pot: [], pages: {} } },
  S: {},
  yaoNoSave: 0,
};
// 创建上下文
vm.createContext(ctx);
// 执行源码
vm.runInContext(src, ctx);
// 注入测试数据：不提供 yaoLine / yaoItemFix，强制走内置公式
const result = vm.runInContext(`(() => {
  // 普通百分比输出词条
  AFF = {
    dmgPct: { n: '伤害', p: 1, cat: 'off', cap: 10, f: ilvl => ilvl * 0.04 },
    flat: { n: '攻击', p: 0, cat: 'off', f: ilvl => ilvl * 2 },
  };
  // 保证没有官方公式可借用
  yaoLine = undefined;
  yaoItemFix = undefined;
  // 特殊词条描述
  yaoMiDesc = k => k === 'x:m.test' ? '测试鸣：击杀后触发效果' : '';
  // 普通词条预览
  const pct = ypEntryEffect('dmgPct', null, null);
  // 固定值词条预览
  const flat = ypEntryEffect('flat', null, null);
  // 特殊词条预览
  const mi = ypEntryEffect('x:m.test', null, null);
  // 直接取计算结果，验证高级高于普通
  const lo = ypAffPreviewOne('dmgPct', 0, null, null);
  const hi = ypAffPreviewOne('dmgPct', 1, null, null);
  // 返回
  return { pct, flat, mi, lo: lo && lo.v, hi: hi && hi.v };
})()`, ctx);

// 失败标记
let failed = 0;
// 断言函数
function check(ok, msg) {
  // 输出
  console.log(`${ok ? 'OK' : 'FAIL'} ${msg}`);
  // 记录失败
  if (!ok) failed = 1;
}

// 百分比预览必须有具体数值而不是空字符串
check(/入器预估：普通 \+\d/.test(result.pct), '百分比词条显示入器预计数值');
// +15 行必须存在
check(/强化 \+15：普通 \+\d/.test(result.pct), '显示强化 +15 后预计数值');
// 固定值不能误带 %
check(/入器预估：普通 \+\d+(?:\.\d+)? \/ 高级/.test(result.flat), '固定值词条显示数字且不带百分号');
// 高级数值应高于普通
check(result.hi > result.lo, `高级预计值高于普通（${result.lo} → ${result.hi}）`);
// 特殊词条应显示游戏机制描述
check(result.mi.includes('测试鸣'), '特殊词条显示机制说明');

// 基础词条选择器不再展示恒为空的“特效”分类；实际有 fx 数据时才显示“其他”
const cats = vm.runInContext(`(() => {
  // 选择器停在基础页
  YP.picker.tab = 'basic';
  YP.picker.q = '';
  YP.picker.cat = 'all';
  // 固定候选池，避免依赖真实存档
  ypTargetPool = () => ({ basic: ['dmgPct', 'flat'], special: [], stat: new Map(), pages: {} });
  ypBase = () => null;
  ypTgtCanAdd = () => true;
  ypPickCardState = k => ({ on: false, dis: false, reason: '点一下加入目标' });
  // 渲染基础选择区
  return ypPickBasicHtml();
})()`, ctx);
check(!cats.includes('>特效<'), '基础词条不再显示“特效”空分类');
check(cats.includes('>攻击<') && cats.includes('>防御<'), '基础词条保留攻击 / 防御分类');

// 成品装备文本导入：头部和属性描述不能阻断末尾鸣 / 契名单
const paste = vm.runInContext(`(() => {
  // 构造与用户文本同名的鸣 / 契表，验证真实名称反查而非写死业务 key
  YAO_MI = {
    'x:m.tanuki': { kind: 'ming', n: '变化' },
    'x:m.c_queen': { kind: 'ming', n: '女王' },
    'x:m.xiangliu': { kind: 'ming', n: '毒泽' },
    'x:q.dingshu': { kind: 'qi', n: '定数' },
  };
  // 让 ypKn 在测试环境返回表中的中文名
  yaoSkName = k => YAO_MI[k] ? YAO_MI[k].n : k;
  // 普通伤害与暴击伤害用于验证属性行仍能导入
  AFF = Object.assign({}, AFF, {
    critDmg: { n: '暴击伤害', p: 1, cat: 'off', f: () => 1 },
    lightDmg: { n: '闪电伤害', p: 1, cat: 'off', f: () => 1 },
    area: { n: '范围伤害', p: 1, cat: 'off', f: () => 1 },
    eliteDmg: { n: '对精英伤害', p: 1, cat: 'off', f: () => 1 },
    skill: { n: '技能伤害', p: 1, cat: 'off', f: () => 1 },
    physDmg: { n: '物理伤害', p: 1, cat: 'off', f: () => 1 },
    fireDmg: { n: '火焰伤害', p: 1, cat: 'off', f: () => 1 },
    coldDmg: { n: '冰霜伤害', p: 1, cat: 'off', f: () => 1 },
    holyDmg: { n: '神圣伤害', p: 1, cat: 'off', f: () => 1 },
    poisonDmg: { n: '毒素伤害', p: 1, cat: 'off', f: () => 1 },
  });
  // 用户给出的文本格式
  const text = [
    '虚空守望者 · 戒指 +15',
    '戒指 · 戒指 · iLv 100',
    '+263 敏捷',
    '+272% 伤害',
    '+215% 暴击伤害',
    '+234% 闪电伤害',
    '+86% 范围伤害',
    '+107% 对精英伤害',
    '+250% 技能伤害',
    '+234% 物理伤害',
    '+234% 火焰伤害',
    '+234% 冰霜伤害',
    '+234% 神圣伤害',
    '+234% 毒素伤害',
    '鸣变化，女王，毒泽，契定数',
  ].join('\\n');
  const parsed = ypPasteParse(text);
  const colon = ypPasteParse('鸣：变化，女王\\n契：定数');
  return {
    keys: parsed.keys.slice(),
    unknown: parsed.unknown.slice(),
    name: parsed.name,
    slot: parsed.slot,
    colonKeys: colon.keys.slice(),
  };
})()`, ctx);
check(paste.keys.includes('dmgPct') && paste.keys.includes('critDmg') && paste.keys.includes('lightDmg'), '装备文本的普通属性行正常导入');
check(['x:m.tanuki', 'x:m.c_queen', 'x:m.xiangliu', 'x:q.dingshu'].every(k => paste.keys.includes(k)), '末尾鸣变化 / 女王 / 毒泽 / 契定数全部识别');
check(paste.unknown.length === 0, `装备文本全部识别（未识别：${paste.unknown.join('；')}）`);
check(paste.slot.includes('戒指') && !paste.name.includes('iLv'), '装备部位保留且 iLv 行不会误作名称');
check(paste.colonKeys.join(',') === 'x:m.tanuki,x:m.c_queen,x:q.dingshu', '带“鸣：/ 契：”前缀的名单不会误判为宝石');

// 设置退出码
process.exitCode = failed;
// 结束输出
if (!failed) console.log('通过：词条悬停预览在缺少官方函数时仍有数值');
