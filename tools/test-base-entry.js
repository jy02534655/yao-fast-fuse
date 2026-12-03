// 底子入口回归：方案页必须存在底子下拉与两个选择入口，目标页的换底指引必须指向方案页
const fs = require('fs');
const path = require('path');
const vm = require('vm');

// 仓库根目录
const ROOT = path.resolve(__dirname, '..');
// 片段清单
const MANIFEST = path.join(ROOT, 'src', 'manifest.json');
// 按清单拼装源码
const parts = JSON.parse(fs.readFileSync(MANIFEST, 'utf8'));
// 拼接后的源码文本
const src = parts.map(n => fs.readFileSync(path.join(ROOT, 'src', n), 'utf8')).join('\n');
// 沙箱：没有 document，ypInit 会直接早退
const ctx = { console, setTimeout, clearTimeout, setInterval: () => 1, clearInterval: () => {},
  localStorage: { getItem: () => null, setItem: () => {} }, A: { yao: {} }, S: {}, yaoNoSave: 0 };
// 建上下文
vm.createContext(ctx);
// 执行源码
vm.runInContext(src, ctx);
// 覆盖用例需要的依赖，避免扫描真实壶
vm.runInContext(`
  YP.step = 1;
  YP.baseId = 'fav1';
  YP.targets = new Set(['k1']);
  ypResumeBest = () => null;
  yaoFind = id => ({ id, keep: true, sk: [] });
  ypCfg = () => ({ lastRun: null });
  yaoName = () => '鬼火';
  ypHit = () => true;
  ypKn = () => 'k1';
  ypBaseFits = () => true;
`, ctx);

// 断言：打印并累计失败
function check(ok, msg) {
  // 输出结果
  console.log(`${ok ? 'OK' : 'FAIL'} ${msg}`);
  // 失败时标记退出码
  if (!ok) process.exitCode = 1;
}

// 目标页：换底指引必须指向方案页
const s1 = vm.runInContext('ypResumeBar()', ctx);
check(s1.includes('2 方案'), '目标页换底指引指向「2 方案」');
check(!s1.includes('下方「底子」'), '目标页不再说「下方」底子下拉');

// 方案页：指引仍指向下方
vm.runInContext('YP.step = 2', ctx);
const s2 = vm.runInContext('ypResumeBar()', ctx);
check(s2.includes('下方「底子」'), '方案页仍提示下方底子下拉');

// 方案页渲染函数：必须带底子下拉和两个选择入口
const plan = vm.runInContext('ypStepPlan.toString()', ctx);
check(plan.includes('data-yp="base"'), '方案页有底子下拉 data-yp="base"');
check(plan.includes('data-yp="favpick"'), '方案页有「从收藏中选择」按钮');
check(plan.includes('data-yp="basepick"'), '方案页有「换底子」按钮');

// 汇总
if (process.exitCode) console.log('失败：底子入口或指引不符合预期');
else console.log('通过：底子入口存在，目标页指引指向方案页');
