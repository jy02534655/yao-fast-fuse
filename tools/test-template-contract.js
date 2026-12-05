// 模板分层契约：HTML 只放 src/templates，视图 JS 只保留占位与展示逻辑；关键交互标记不能丢失。
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const acorn = require('acorn');
const { loadSource, SRC } = require('./load-source');
const { listTemplateFiles } = require('./template-store');

let failures = 0;
function check(ok, msg) {
  console.log(`${ok ? 'OK' : 'FAIL'} ${msg}`);
  if (!ok) failures++;
}

const templates = listTemplateFiles(SRC);
const templateFiles = [...new Set(templates.map(item => item.file))];
check(templateFiles.length === 7, `HTML 按 7 个视图模块集中管理（实际 ${templateFiles.length} 个文件）`);
check(templates.length >= 100, `模块内命名模板分区完整（${templates.length} 个）`);

const manifest = JSON.parse(fs.readFileSync(path.join(SRC, 'manifest.json'), 'utf8'));
const used = new Set();
const wrongOwnership = [];
for (const name of manifest) {
  const isView = name.startsWith('views/');
  const text = fs.readFileSync(path.join(SRC, name), 'utf8');
  if (!isView) check(!/__YP_HTML__\(/.test(text), `业务分片不直接引用 HTML 模板：${name}`);
  {
    const ast = acorn.parse(text, { ecmaVersion: 2020 });
    let htmlLiterals = 0;
    (function walk(node) {
      if (!node || typeof node !== 'object') return;
      if (node.type === 'TemplateLiteral') {
        const raw = text.slice(node.start, node.end);
        if (/<(?:div|button|span|select|option|table|tr|td|footer|h3|label|input|header)\b/i.test(raw)) htmlLiterals++;
      }
      if (node.type === 'Literal' && typeof node.value === 'string' && /<(?:div|button|span|select|option|footer|header)\b/i.test(node.value)) htmlLiterals++;
      Object.keys(node).forEach(key => {
        if (['loc', 'start', 'end'].includes(key)) return;
        const value = node[key];
        if (Array.isArray(value)) value.forEach(child => child && child.type && walk(child));
        else if (value && value.type) walk(value);
      });
    })(ast);
    check(htmlLiterals === 0, `${isView ? '视图 JS' : '业务分片'}没有内嵌 HTML：${name}（${htmlLiterals}）`);
  }
  if (isView) {
    const group = path.basename(name, '.js');
    for (const match of text.matchAll(/__YP_HTML__\('([^']+)'\)/g)) {
      used.add(match[1]);
      if (!match[1].startsWith(`${group}/`)) wrongOwnership.push(`${name} → ${match[1]}`);
    }
    check(fs.existsSync(path.join(SRC, 'templates', `${group}.html`)), `视图有同名模块模板：${group}.html`);
  }
}
check(used.size === templates.length, `所有模板都被视图引用（${used.size}/${templates.length}）`);
check(wrongOwnership.length === 0, `模板与视图模块同名归属${wrongOwnership.length ? '异常：' + wrongOwnership.join('、') : ''}`);
check(!fs.existsSync(path.join(SRC, 'templates', 'targets', 'ypStepTarget-1.html')), '不再使用一模板一文件的碎片目录');

const allHtml = templates.map(item => fs.readFileSync(item.file, 'utf8')).join('\n');
const expectedEvents = [
  'close', 'refresh', 'go', 'mode', 'base', 'basepick', 'favpick', 'favpickone',
  'picktoggle', 'picksub', 'pickclose', 'pickpin', 'targetdel', 'pastego',
  'pause', 'stop', 'mini', 'selfopen', 'selfundo', 'selfapply', 'selfdown',
  'mifarmstart', 'mifarmstop', 'gradnext', 'gradresume', 'gradstop',
  'ultrastart', 'ultrastop', 'riftfloor', 'tuosel', 'tuo', 'expfuse', 'expbook',
];
for (const name of expectedEvents) {
  check(new RegExp(`data-yp=["']${name}["']`).test(allHtml), `关键事件标记保留：${name}`);
}
// 2.11.0 配置与无宿主流程的关键控件不能在后续模板调整中丢失
for (const name of ['gmin', 'ghard', 'growdone', 'spq', 'spgoalq', 'gradequip']) {
  check(new RegExp(`data-yp=["']${name}["']`).test(allHtml), `配置 / 宿主事件标记保留：${name}`);
}
// 目标上限必须是只读输入，不能重新变成可编辑的 tgtmaxbasic / tgtmaxmi
check(/目标上限（只读）/.test(allHtml) && !/data-yp=["']tgtmaxbasic/.test(allHtml), '目标上限显示为只读规则值');
// 资质框使用统一加宽样式，避免大数值显示不全
check(/ypnum ypnum-apt/.test(allHtml), '资质输入框使用加宽数字样式');
// 宿主准备按钮必须使用装备事件，不能被当成 farm 副本动作
check(/it\.id === 'host'[\s\S]{0,180}data-yp="gradequip"/.test(allHtml), '无宿主卡片提供装备 / 背包入口');
// 目标成品种族不能再被描述为一键毕业底子的硬过滤
check(/不会硬排除一键毕业的底子/.test(allHtml), '目标种族说明明确不排除毕业底子');

const ctx = {
  console, setTimeout, clearTimeout, setInterval: () => 1, clearInterval: () => {},
  localStorage: { getItem: () => null, setItem: () => {} },
  A: { yao: {} }, S: {}, yaoNoSave: 0,
};
vm.createContext(ctx);
vm.runInContext(loadSource(), ctx);
const smoke = vm.runInContext(`(() => {
  const out = {};
  try { out.tag = ypTag('dmgPct', ''); } catch (e) { out.tagError = e.message; }
  try {
    A.yao.pot = [];
    ypAffByName = () => new Map();
    ypPickBasicHtml = () => '';
    ypPickSpecialHtml = () => '';
    out.picker = ypPickerHtml();
  } catch (e) { out.pickerError = e.message; }
  try { out.exp = ypExpHtml(); } catch (e) { out.expError = e.message; }
  try { out.foot = ypFoot(null); } catch (e) { out.footError = e.message; }
  return out;
})()`, ctx);
check(!smoke.tagError && /class="tag/.test(smoke.tag || ''), `通用标签模板可渲染${smoke.tagError ? '：' + smoke.tagError : ''}`);
check(!smoke.pickerError && typeof smoke.picker === 'string', `词条选择器骨架可渲染${smoke.pickerError ? '：' + smoke.pickerError : ''}`);
check(!smoke.expError && /yp-exp|实验/.test(smoke.exp || ''), `实验入口模板可渲染${smoke.expError ? '：' + smoke.expError : ''}`);
check(!smoke.footError && typeof smoke.foot === 'string', `底部操作栏可渲染${smoke.footError ? '：' + smoke.footError : ''}`);

if (failures) {
  console.error(`失败：模板契约有 ${failures} 项问题`);
  process.exitCode = 1;
} else {
  console.log('通过：HTML 全部独立、模板无死文件、关键事件与渲染入口完整');
}
