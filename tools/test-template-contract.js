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
check(templates.length >= 100, `模块内命名模板分区完整（${templates.length} 个）`);

const manifest = JSON.parse(fs.readFileSync(path.join(SRC, 'manifest.json'), 'utf8'));
// 视图模块与同名 HTML 必须一一对应，数量直接取清单，新增模块时无需修改固定数字
const viewGroups = manifest.filter(name => name.startsWith('views/')).map(name => path.basename(name, '.js')).sort();
const templateGroups = templateFiles.map(file => path.basename(file, '.html')).sort();
check(JSON.stringify(viewGroups) === JSON.stringify(templateGroups), `HTML 与视图模块一一对应（${templateFiles.length} 个文件）`);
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
    for (const match of text.matchAll(/__YP_HTML__\(['"]([^'"]+)['"]\)/g)) {
      used.add(match[1]);
      if (!match[1].startsWith(`${group}/`)) wrongOwnership.push(`${name} → ${match[1]}`);
    }
    check(fs.existsSync(path.join(SRC, 'templates', `${group}.html`)), `视图有同名模块模板：${group}.html`);
  }
}
// 模板正文中可嵌套引用其他模板（如 ypQualityPage-1 引用 seedlist-1），补充扫描
for (const item of templates) {
  for (const match of item.raw.matchAll(/__YP_HTML__\(['"]([^'"]+)['"]\)/g)) {
    used.add(match[1]);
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
  'mifarmstart', 'mifarmone', 'mifarmstop', 'qualitykeep', 'qualitycore', 'gradnext', 'gradresume', 'gradstop',
  'ultrastart', 'ultrastop', 'riftfloor', 'riftmaxfloor', 'tuosel', 'tuo', 'expfuse', 'expbook',
  'miopen', 'miclose', 'mihelp',
];
for (const name of expectedEvents) {
  check(new RegExp(`data-yp=["']${name}["']`).test(allHtml), `关键事件标记保留：${name}`);
}
// 2.11.0 配置与无宿主流程的关键控件不能在后续模板调整中丢失
for (const name of ['spq', 'spgoalq', 'gradequip']) {
  check(new RegExp(`data-yp=["']${name}["']`).test(allHtml), `配置 / 宿主事件标记保留：${name}`);
}
// 目标上限是固定规则，直接显示文本，不再使用只读输入框
const limitRow = allHtml.match(/<span class="nm">目标上限<\/span>[\s\S]{0,260}?<\/div>/)?.[0] || '';
check(/<b class="readonly-value">\$\{L\.basic\}<\/b>/.test(limitRow) && !/只读|data-yp=["']tgtmaxbasic/.test(limitRow), '目标上限以纯文本显示且去掉只读文案');
check(!/成品资质|成品成长|data-yp=["'](?:apt|gmin|ghard|growdone)["']/.test(allHtml), '目标页与结果页移除成品资质 / 成长配置和过期提示');
check(!/data-yp=["']basequality["']/.test(allHtml) && /data-yp=["']qualitysort["']/.test(allHtml), '选底弹窗移除品质筛选，本批候选增加排序');
check(!/@template steps-5/.test(allHtml) && !/data-yp=["']mini["']>收起<\/button>/.test(allHtml), '顶部收起按钮已移除');
check(/下一步：方案/.test(allHtml) && /跳过提质，下一步：方案/.test(allHtml) && !/data-v="2"[^>]*disabled/.test(allHtml), '第0步选底后显示已选好，未选仍可跳过');
check(/const miBox = ypMiBox\(\)/.test(fs.readFileSync(path.join(SRC, 'views', 'graduate.js'), 'utf8')) && /return miBox \+ __YP_HTML__\('graduate\/ypGradBox-[12]'\)/.test(fs.readFileSync(path.join(SRC, 'views', 'graduate.js'), 'utf8')), '自动凑秘技常驻条位于一键毕业资源清单上方');
check(/@template ypMiCompact-1[\s\S]*data-yp="miopen"[\s\S]*@template ypMiModal-1/.test(allHtml) && /ypMiModalHtml\(\)/.test(fs.readFileSync(path.join(SRC, 'templates', 'shell.html'), 'utf8')), '凑秘技常驻条与独立详情弹窗分离');
// 2.13.9：目标页不再重复放入口；方案页只保留毕业资源条，秘境 / 掉落 / 终焉统一收进弹窗
const planHtml = fs.readFileSync(path.join(SRC, 'templates', 'plan.html'), 'utf8');
const shellHtml = fs.readFileSync(path.join(SRC, 'templates', 'shell.html'), 'utf8');
const commonView = fs.readFileSync(path.join(SRC, 'views', 'common.js'), 'utf8');
const uiCss = fs.readFileSync(path.join(SRC, 'ui.css'), 'utf8');
check(!/ypMiEntryHtml|ypMiEntry-1/.test(allHtml + shellHtml + commonView), '删除无调用的目标页凑秘技入口与模板');
check(!/ypRiftBox\(\)|ypDropInfoBox\(\)|ypUltraBox\(\)/.test(planHtml), '方案页不再直接铺开秘境、掉落和终焉配置');
const miModalMatch = allHtml.match(/@template ypMiModal-1([\s\S]*?)@endtemplate ypMiModal-1/);
check(!!miModalMatch && /ypRiftBox\(\)/.test(miModalMatch[1]) && /ypDropInfoBox\(\)/.test(miModalMatch[1]) && /ypUltraBox\(\)/.test(miModalMatch[1]), '秘境选层、掉落说明和终焉循环都位于凑秘技弹窗');
check(/\.yp-mi-modal\{display:flex;flex-direction:column/.test(uiCss) && /\.yp-mi-body\{display:flex;[^}]*flex-direction:column/.test(uiCss) && /\.yp-mi-section\{display:flex;flex-direction:column/.test(uiCss), '凑秘技弹窗与三个配置分区使用纵向布局');
check(/data-yp="qualitycore"/.test(allHtml) && /下批次继续/.test(allHtml) && /type="checkbox"/.test(allHtml), '本批产物提供下批次继续勾选框');
// 第 0 步不展示尚未培养的当前底子；合成区和保护规则必须上下排列，底子卡使用纵向文本布局
check(!/class="quality-now"/.test(allHtml) && !/\.quality-now\{/.test(uiCss), '提质页移除多余当前底子卡');
check(/\.quality-grid\{display:flex;flex-direction:column/.test(uiCss), '批量合成与保护规则纵向排列');
check(/\.basecard\{display:flex;flex-direction:column/.test(uiCss) && /\.basecard \.stat\{[^}]*border:0/.test(uiCss), '候选与选底卡片纵向排列且数值为纯文本样式');
// 宿主准备按钮必须使用装备事件，不能被当成 farm 副本动作
check(/it\.id === 'host'[\s\S]{0,180}data-yp="gradequip"/.test(allHtml), '无宿主卡片提供装备 / 背包入口');
// 目标成品种族不能再被描述为一键毕业底子的硬过滤；2.13.1 起改为按当前覆盖关系说明范围
check(/一键毕业选底不按目标成品种族硬过滤/.test(allHtml), '目标种族说明明确不排除毕业底子');
// 所有弹窗去掉顶部单字图标，顶部摘要只保留条数；特殊词条不再提供「其他」分类
check(!/class="ico">/ .test(allHtml), '弹窗头部不再保留单字图标');
check(!/ypPickSelTx[\s\S]*?等 \$\{names\.length\}/.test(allHtml), '词条顶部摘要不拼接已选名称');
check(!/\[\['other', '其他'\]\]/.test(allHtml), '特殊词条不再显示无实际价值的「其他」过滤');
check(/pinSel: true/.test(fs.readFileSync(path.join(SRC, '00-head.js'), 'utf8')), '已选置顶默认开启');
check(/yp-preset-grid/.test(allHtml) && /yp-guard-row/.test(allHtml), '目标预设与安全阀使用对齐网格');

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
