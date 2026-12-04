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

// 设置退出码
process.exitCode = failed;
// 结束输出
if (!failed) console.log('通过：词条悬停预览在缺少官方函数时仍有数值');
