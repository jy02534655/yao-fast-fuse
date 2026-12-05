'use strict';

// 成长 / 资质门槛回归：不连接游戏、不修改真实存档
const vm = require('vm');
const { loadSource } = require('./load-source');

let failures = 0;
function check(ok, text) {
  console.log(`${ok ? 'OK' : 'FAIL'} ${text}`);
  if (!ok) failures++;
}

const storage = new Map();
const ctx = {
  console,
  setTimeout: () => 1,
  clearTimeout: () => {},
  setInterval: () => 1,
  clearInterval: () => {},
  localStorage: {
    getItem: key => storage.has(key) ? storage.get(key) : null,
    setItem: (key, value) => storage.set(key, String(value)),
    removeItem: key => storage.delete(key),
  },
  A: { yao: { pot: [], pages: {}, jade: 999999 } },
  S: { gold: 999999, equip: {}, inv: [] },
  yaoNoSave: 0,
};
vm.createContext(ctx);
vm.runInContext(loadSource(), ctx, { filename: 'src-bundle.js' });

const basic = vm.runInContext(`(() => {
  // 每个场景独立配置，避免全局状态互相污染
  YP.aptMin = [1300, 0, 1100];
  YP.gMin = 1.2;
  YP.growDone = false;
  const low = { apt: [1180, 9999, 1000], g: 1.05 };
  const ok = { apt: [1300, 1, 1100], g: 1.05 };
  const missing = ypQualityMissing(low);
  const text = ypQualityText(low);
  const before = ypQualityOk(ok);
  YP.growDone = true;
  const growBlocked = !ypQualityOk(ok);
  const growMissing = ypQualityMissing(ok);
  YP.gMin = 0;
  const zeroOff = ypQualityOk(ok);
  YP.growDone = false;
  YP.aptMin = [0, 0, 0];
  const noLimits = ypQualityOk(low);
  return {
    types: missing.map(x => x.type + ':' + x.i),
    text,
    before,
    growBlocked,
    growTypes: growMissing.map(x => x.type),
    zeroOff,
    noLimits,
  };
})()`, ctx);
check(basic.types.join(',') === 'apt:0,apt:2', '资质下限覆盖所有已填维度，包括目标词条未使用的维度');
check(basic.text.includes('攻资 1180/1300') && basic.text.includes('灵资 1200/1100') === false, '品质说明显示真实缺口，达标维度不重复报警');
check(basic.before && basic.growBlocked && basic.growTypes.join(',') === 'g', '成品成长开关启用后，词条与资质之外再检查成长');
check(basic.zeroOff && basic.noLimits, '成长线为 0 或资质均留空时保持不限制');

const materials = vm.runInContext(`(() => {
  // 主灵与一只低资质、高成长材料
  const base = { id: 'base', kind: 1, sp: 'ghost', g: 1.2, apt: [1500, 1500, 1500], sk: [] };
  const mate = { id: 'mate', kind: 1, sp: 'ghost', g: 1.3, apt: [500, 500, 500], sk: [], keep: false, lock: null };
  YP.kindMin = 0;
  YP.allowSoul = true;
  YP.useSp = false;
  YP.wx = '';
  YP.gHard = false;
  YP.gMin = 1.1;
  YP.aptMin = [1300, 1300, 1300];
  // 材料自身资质低不等于不能当父母
  const mateOk = ypMatOk(mate, base);
  const why = ypMatWhy(mate, base);
  const expectedApt = ypFuseApt(base.apt, mate.apt);
  const expectedG = ypFuseG(base.g, mate.g);
  const expectedQuality = ypQualityMissing({ g: expectedG }, expectedApt);
  // 开启材料成长硬排除后，低成长仍可被过滤
  mate.g = 0.8;
  YP.gHard = true;
  const growRejected = !ypMatOk(mate, base);
  return { mateOk, why, expectedApt, expectedG, expectedQuality: expectedQuality.map(x => x.type), growRejected };
})()`, ctx);
check(materials.mateOk && materials.why === '', '低资质材料不再被错误当成不可用材料');
check(Array.isArray(materials.expectedApt) && materials.expectedG === 1.25, '选材使用炼妖后的期望资质与平均成长');
check(materials.growRejected, '可选的材料成长硬排除仍然有效');

const graduate = vm.runInContext(`(() => {
  // 最小毕业计划：没有残页、鸣、容量等其它卡点，只保留品质差异
  const base = {
    id: 'grad-quality-base', kind: 1, sp: 'ghost', g: 1.0,
    apt: [1000, 1500, 1500], sk: [{ k: 'dmgPct', hi: 1 }],
  };
  YP.targets = new Set(['dmgPct']);
  YP.aptMin = [1300, 0, 0];
  YP.gMin = 1.2;
  YP.growDone = true;
  ypGradPlan = () => ({
    ling: [], qi: '', mings: [], unsupported: [], foreignMi: [], foreignLing: [],
    foreignLingResidual: [], room: 10, mingShort: 0, miOver: 0, capOver: 0,
    miTotal: 0, miCap: 4, cap: 16,
  });
  ypPages = () => ({});
  ypHosts = () => [{ id: 'host', t: 'weapon' }];
  ypMingSouls = () => [];
  ypMingSrc = () => null;
  ypSlotBudget = () => ({ over: false });
  ypGradBudget = () => ({ key: 'budget', jadeNeed: 0 });
  ypGradMingOdds = () => ({ rows: [], all: 1 });
  const blocked = ypGradReady(base);
  const qualityItem = blocked.items.find(x => x.id === 'quality');
  const rating = ypBaseGradRating(base);
  // 品质达标后同一计划不应再有品质卡点
  base.apt = [1400, 1500, 1500];
  base.g = 1.25;
  const passed = ypGradReady(base);
  const passedItem = passed.items.find(x => x.id === 'quality');
  const passedRating = ypBaseGradRating(base);
  // 收藏 / 全壶候选行也复用同一评级，避免列表说可毕业、开跑却被品质卡住
  A.yao.pot = [base];
  yaoFind = id => id === base.id ? base : null;
  ypIsSoul = () => false;
  const rows = ypBaseChoiceRows([base]);
  return {
    hard: blocked.hard,
    title: qualityItem ? qualityItem.title : '',
    ratingOk: rating.ok,
    ratingReason: rating.reason,
    passedQuality: !passedItem,
    passedRating: passedRating.ok,
    rowRatingOk: rows[0] && rows[0].rating.ok,
  };
})()`, ctx);
check(graduate.hard && graduate.title.includes('攻资 1000/1300') && graduate.title.includes('成长 1.000/1.20'), '毕业体检在开跑前列出资质与成长缺口');
check(!graduate.ratingOk && graduate.ratingReason.includes('品质未达成品要求'), '低品质底子不会进入“可直接毕业”推荐');
check(graduate.passedQuality && graduate.passedRating && graduate.rowRatingOk, '品质达标后体检、候选评级和列表行口径一致');

const preset = vm.runInContext(`(() => {
  // 保存包含成长线与成品开关的预设
  YP.targets = new Set(['dmgPct']);
  YP.loSet = new Set();
  YP.hiSet = new Set();
  YP.plans = new Set();
  YP.aptMin = [1300, 1200, 1100];
  YP.gMin = 1.23;
  YP.gHard = true;
  YP.growDone = true;
  const snap = ypPresetSnap('品质测试');
  // 写入真实配置并选中，随后调用真实预设载入入口
  const cfg = ypCfg();
  cfg.presets = [snap];
  ypCfgSet(cfg);
  YP.presetSel = '0';
  YP.gMin = 1.0;
  YP.gHard = false;
  YP.growDone = false;
  YP.aptMin = [0, 0, 0];
  ypRender = () => {};
  ypTargetChanged = () => {};
  ypExecSave = () => {};
  ypPresetLoad();
  return {
    gMin: YP.gMin,
    gHard: YP.gHard,
    growDone: YP.growDone,
    apt: YP.aptMin.join(','),
  };
})()`, ctx);
check(preset.gMin === 1.23 && preset.gHard && preset.growDone && preset.apt === '1300,1200,1100', '预设快照保存并恢复成长线、材料硬排除、成品开关和三维资质');

const mateChoice = vm.runInContext(`(() => {
  // 当前底子已无词条缺口，只缺资质：两只材料的词条收益都为 0
  const base = { id: 'qbase', kind: 1, sp: 'ghost', g: 1.2, apt: [1000, 1500, 1500], sk: [{ k: 'dmgPct', hi: 1 }] };
  const low = { id: 'qlow', kind: 1, sp: 'ghost', g: 1.1, apt: [1000, 1000, 1000], sk: [{ k: 'dmgPct', hi: 1 }] };
  const high = { id: 'qhigh', kind: 1, sp: 'ghost', g: 1.4, apt: [3000, 1500, 1500], sk: [{ k: 'dmgPct', hi: 1 }] };
  A.yao.pot = [base, low, high];
  yaoFind = id => A.yao.pot.find(x => x.id === id) || null;
  YP.targets = new Set(['dmgPct']);
  YP.onlyHi = true;
  YP.loSet = new Set();
  YP.hiSet = new Set();
  YP.aptMin = [1300, 0, 0];
  YP.gMin = 1.2;
  YP.growDone = false;
  YP.gHard = false;
  YP.kindMin = 0;
  YP.useSp = false;
  YP.spGoal = '';
  YP.wx = '';
  YP.mateId = '';
  YP.scoreMode = 'growth';
  YP.allowCoverLoss = false;
  YP.allowSoul = true;
  // 概率函数只用于排序：两只都给相同概率，确保比较的是品质而非测试随机值
  ypFuseP = () => 0.5;
  const pick = ypBestMate(ypBestCfg(base));
  const prog = ypProgressMate(ypProgCfg(base));
  return { best: pick && pick.mate.id, bestP: pick && pick.p, progress: prog && prog.mate.id };
})()`, ctx);
check(mateChoice.best === 'qhigh' && mateChoice.progress === 'qhigh', '词条已齐只差资质时，最优与推进推荐都选择能提高期望品质的材料');
check(mateChoice.bestP === 0.5, '品质优先排序不会把缺口数误当成炼妖概率');

const configCancelsGrad = vm.runInContext(`(() => {
  // 模拟缺宿主暂停后修改资质下限
  YP.aptMin = [0, 0, 0];
  YP.grad.on = false;
  YP.grad.paused = true;
  YP.grad.phase = 'imbue';
  YP.grad.tok = 3;
  const el = {
    value: '1300',
    getAttribute: name => name === 'data-yp' ? 'apt' : (name === 'data-i' ? '0' : ''),
  };
  ypNumberCommit(el, false);
  return {
    cancelled: !YP.grad.on && !YP.grad.paused && YP.grad.phase === '' && YP.grad.tok === 4,
    apt: YP.aptMin[0],
    note: YP.note,
  };
})()`, ctx);
check(configCancelsGrad.cancelled && configCancelsGrad.apt === 1300 && configCancelsGrad.note.includes('资质下限已修改'), '暂停中修改资质会作废旧毕业计划并提示重新确认');

const imbueGuard = vm.runInContext(`(() => {
  // 低品质产物 + 可用宿主，若没有品质门禁就会调用游戏入器
  const child = { id: 'qchild', kind: 1, sp: 'ghost', g: 1.0, apt: [900, 1500, 1500], sk: [] };
  YP.result = { child };
  YP.baseId = child.id;
  YP.aptMin = [1300, 0, 0];
  YP.growDone = true;
  YP.gMin = 1.2;
  yaoFind = id => id === child.id ? child : null;
  ypBase = () => child;
  ypHosts = () => [{ id: 'host' }];
  let imbued = 0;
  yaoImbue = () => { imbued++; return { err: null }; };
  ypRender = () => {};
  ypDoImbue();
  return { imbued, note: YP.note, kind: YP.noteKind };
})()`, ctx);
check(imbueGuard.imbued === 0 && imbueGuard.kind === 'bad' && imbueGuard.note.includes('入器已拦截'), '手动入器执行口不能绕过当前品质门槛');

if (failures) {
  console.error(`品质门槛回归失败：${failures} 项`);
  process.exitCode = 1;
} else {
  console.log('通过：成长 / 资质按成品口径检查，毕业不会绕过品质门槛');
}
