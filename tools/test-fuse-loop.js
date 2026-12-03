// 回归用例：自动炼妖批量循环连续炼两只，验证不再抛 “win is not defined”
// 用法：node tools/test-fuse-loop.js
const fs = require('fs');
const path = require('path');
const vm = require('vm');

// 仓库根目录
const ROOT = path.resolve(__dirname, '..');
// 片段顺序
const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'src/manifest.json'), 'utf8'));
// 拼装源码（与构建同一顺序）
const src = manifest.map(f => fs.readFileSync(path.join(ROOT, 'src', f), 'utf8')).join('\n');
// 最小运行环境：不加载 DOM，ypInit 会直接返回
const ctx = {
  console, setTimeout, clearTimeout, setInterval: () => 1, clearInterval: () => {},
  localStorage: { getItem: () => null, setItem: () => {} },
  A: { yao: { jade: 100000 } }, S: { gold: 100000 },
  // 游戏侧的批量存档开关
  yaoNoSave: 0,
};
vm.createContext(ctx);
vm.runInContext(src, ctx, { filename: 'src-bundle.js' });

// 注入测试桩：只保留 ypTick 的循环与 win 判定
vm.runInContext(`
  // 炼妖次数
  let fuseN = 0;
  // 记录停止原因
  let stopMsg = '';
  // 是否走到命中收尾
  let winCalled = false;
  // 不重画
  ypRender = () => {};
  // 停止只记录
  ypStop = (m) => { stopMsg = m; YP.running = false; };
  // 存档不落盘
  ypSaveGame = () => {};
  // 缓存标记
  ypPotDirty = () => {};
  // 产出摘要
  ypTrace = () => {};
  // 命中收尾：和真实实现一样置为停止，避免继续调度下一拍
  ypWin = () => { winCalled = true; YP.running = false; };
  // 进度刷新依赖 DOM，这里直接跳过
  ypProgress = () => {};
  // 固定费用
  ypFuseCostSafe = () => ({ jade: 0, gold: 0 });
  // 材料配置
  ypBestCfg = () => ({});
  // 总能挑到材料
  ypBestMate = () => ({ p: 1, mate: { id: 'm1', kind: 0 } });
  // 不需要推进材料
  ypProgCfg = () => ({});
  // 没有推进材料
  ypProgressMate = () => null;
  // 主灵始终存在
  yaoFind = (id) => ({ id, sk: [], kind: 0 });
  // 两只不同的结果
  yaoFuse = () => { fuseN++; return { child: { id: 'c' + fuseN, sk: [], kind: 0 } }; };
  // 第二只命中，第一只不命中
  ypMatch = () => fuseN >= 2;
  // 目标集合
  ypT = () => ['k0'];
  // 目标命中数
  ypHit = () => false;
  // 进入运行态
  YP.open = true; YP.running = true; YP.baseId = 'b1';
  YP.targets = new Set(['k0']); YP.plans = new Set(['fuse']);
  YP.limit = 10; YP.attempts = 0; YP.segDone = 0; YP.step = 3;
  YP.segDone = 0; YP.dirty = false; YP.unsaved = 0;
  YP.guard = { on: false }; YP.best = 0; YP.stall = 0;
  // 跑一拍
  ypTick();
  // 结果挂到可读字段
  globalThis.__out = { fuseN, stopMsg, winCalled, running: YP.running };
`, ctx);

// 输出实际结果
const out = ctx.__out;
console.log(`炼妖次数=${out.fuseN} 命中=${out.winCalled} 停止原因=${out.stopMsg || '(无)'}`);
// 断言：必须连续炼两只并命中收尾
if (out.stopMsg.includes('炼妖出错')) {
  console.error('失败：循环把异常吞成了「炼妖出错」');
  process.exit(1);
}
if (out.fuseN !== 2 || !out.winCalled) {
  console.error('失败：没有在第二只命中后正常收尾');
  process.exit(1);
}
console.log('通过：连续炼两只，第二只命中后正常收尾');
