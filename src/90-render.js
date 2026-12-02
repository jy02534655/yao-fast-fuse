/* ---------- 渲染 ---------- */
// 注入样式
function ypStyle() {
  // 已经有
  if (document.getElementById('yfp-style')) return;
  // 建 style
  const st = document.createElement('style');
  // id
  st.id = 'yfp-style';
  // 规则
  st.textContent = `
/* 字号等级：全部用 em 相对 .win 的 12px 基准，随 zoom 一起缩放，不再混用 px
   标题 1.12em / 正文 1em / 次要 .92em / 辅助 .86em / 极小 .8em */
#yfp{position:fixed;inset:0;z-index:2147483000;display:none;--ypz:clamp(1,var(--z,1),2.2);color:#e6e3ee}
#yfp.on{display:block}
/* 悬浮条模式：根节点只铺一层透明层，不能拦截游戏点击，只有悬浮条本身可点 */
#yfp.mini{pointer-events:none;background:none}
#yfp .mask{position:absolute;inset:0;background:rgba(6,5,10,.66)}
#yfp .win{position:relative;width:calc(1000px / var(--ypz));height:calc(88vh / var(--ypz));max-width:calc(96vw / var(--ypz));max-height:calc(92vh / var(--ypz));margin:calc(4vh / var(--ypz)) auto;zoom:var(--ypz);font-family:-apple-system,"Segoe UI","Microsoft YaHei",sans-serif;font-size:var(--fs,12px);line-height:1.5;background:#15141c;border:1px solid #3b3849;border-radius:10px;display:flex;flex-direction:column;box-shadow:0 16px 48px rgba(0,0,0,.65);overflow:hidden}
#yfp header{display:flex;align-items:center;gap:8px;padding:7px 10px;border-bottom:1px solid #2c2a38;background:#1b1a24;flex:none;flex-wrap:wrap}
#yfp header b{font-size:1.12em;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:32%}
#yfp header .sub{color:#8b8799;font-size:.86em}
#yfp header .res{margin-left:auto;display:flex;gap:8px;color:#b9b5c8;font-size:.86em}
#yfp header .res em{color:#f0d070;font-style:normal}
#yfp header>button{flex:0 0 auto;min-height:24px}
#yfp .steps{display:flex;gap:3px;margin-left:4px;flex:1 1 auto;min-width:0;overflow-x:auto;scrollbar-width:none}
#yfp .steps::-webkit-scrollbar{display:none}
#yfp .steps .btn{padding:2px 7px;font-size:.92em;flex:0 0 auto}
#yfp .steps .btn.on{background:#8a6d1f;border-color:#c9a227;color:#fff6d8}
#yfp .body{flex:1;overflow:auto;padding:8px 10px;min-height:0;overscroll-behavior:contain}
#yfp .grid{display:flex;flex-direction:column;gap:10px}
#yfp .grid>div{min-width:0}
#yfp .grid>div+div{border-top:1px dashed #2c2a38;padding-top:9px}
#yfp h3{margin:0 0 5px;font-size:.92em;color:#a9a4bb;font-weight:600;letter-spacing:.04em}
#yfp .hint{color:#7f7a90;font-size:.86em;margin:3px 0}
/* 次要说明的 ? 徽标 */
#yfp .help{display:inline-flex;align-items:center;justify-content:center;width:14px;height:14px;margin-left:4px;border:1px solid #4a455e;border-radius:50%;color:#a9a4bb;font-size:10px;line-height:1;cursor:pointer;vertical-align:middle}
/* 计算进度条 */
#yfp .pbar{height:6px;margin:6px 0;border-radius:3px;background:#242232;overflow:hidden}
#yfp .pbar>i{display:block;height:100%;background:linear-gradient(90deg,#5a8f6a,#8fd6a4);transition:width .2s}
/* 可折叠标题 */
#yfp .foldh{display:flex;align-items:center;gap:6px;cursor:pointer;user-select:none}
#yfp .chips{border:1px solid #262433;border-radius:6px;padding:2px}
#yfp .prog{height:8px;border-radius:4px;background:#262433;overflow:hidden}
#yfp .prog>i{display:block;height:100%;background:linear-gradient(90deg,#c9a227,#e7c964)}
#yfp .chip{display:inline-flex;align-items:center;gap:4px;padding:2px 7px;margin:2px;border:1px solid #3a3650;border-radius:999px;background:#211f2b;color:#cfcbdd;font-size:.86em;cursor:pointer;user-select:none}
#yfp .chip.on{border-color:#c9a227;background:rgba(201,162,39,.18);color:#f4dd8a}
#yfp .btn.done{border-color:#3f7a55;color:#bfe3c9}
#yfp .chips .chip{font-size:.8em;padding:1px 6px;margin:1px}
#yfp .chip small{color:#8d88a0;font-size:.8em}
#yfp .chip.on small{color:#d8c37a}
#yfp .row{display:flex;align-items:center;gap:6px;padding:3px 5px;border-radius:6px;cursor:pointer;font-size:.92em}
#yfp .row:hover{background:#211f2b}
#yfp .row.on{background:rgba(201,162,39,.14);outline:1px solid rgba(201,162,39,.5)}
#yfp .row .nm{flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
#yfp .row .p{color:#8fd6a4;font-size:.86em;font-variant-numeric:tabular-nums}
#yfp .kv{display:flex;justify-content:space-between;font-size:.92em;padding:1px 0;color:#b7b2c6}
#yfp .kv b{color:#ece9f4;font-weight:600;font-variant-numeric:tabular-nums}
#yfp .box{border:1px solid #2f2c3d;border-radius:7px;padding:5px 8px;margin:5px 0;background:#1d1c26}
#yfp .box.good{border-color:rgba(120,220,150,.55);background:rgba(60,160,90,.10)}
#yfp .box.warn{border-color:rgba(240,200,90,.5);background:rgba(180,150,40,.10)}
#yfp .box.bad{border-color:rgba(220,110,130,.5);background:rgba(160,50,70,.10)}
#yfp .box .t{font-weight:600;font-size:.92em;margin-bottom:2px;display:flex;align-items:center;gap:5px}
#yfp .box .d{color:#9d98ad;font-size:.86em;line-height:1.5}
#yfp .btn{background:#262435;border:1px solid #3d3a4f;color:#d9d5e6;border-radius:6px;padding:2px 8px;font-size:.92em;cursor:pointer;min-height:22px}
#yfp .btn:hover{background:#302d42}
#yfp .btn.pri{background:#8a6d1f;border-color:#c9a227;color:#fff6d8}
#yfp .btn.danger{background:#5a2330;border-color:#8d3a4c;color:#ffd9e1}
#yfp .btn:disabled{opacity:.4;cursor:not-allowed}
#yfp .tag{display:inline-block;padding:0 5px;margin:1px;border-radius:4px;font-size:.8em;background:#252333;border:1px solid #3a3750;color:#c8c4d6}
#yfp .tag.hi{border-color:#3f6fa8;color:#9ecbff}
#yfp .tag.tgt{border-color:#c9a227;background:rgba(201,162,39,.16);color:#f6e08f}
#yfp .tag.tgt.hi{border-color:#c9a227;color:#ffe9a3}
#yfp .tag.miss{border-color:#8d3a4c;color:#ff9fb2}
#yfp .tag.ign{border-color:#5a5566;color:#8d88a0;text-decoration:line-through}
#yfp footer{flex:none;display:flex;flex-direction:column;align-items:stretch;gap:6px;padding:7px 10px;border-top:1px solid #2c2a38;background:#1b1a24}
/* 底栏按钮行：按钮多时换行，不挤压提示 */
#yfp .fbtns{display:flex;flex-wrap:wrap;align-items:center;gap:6px;min-width:0}
#yfp .note{display:block;font-size:.92em;color:#a9a4bb;min-width:0;line-height:1.45}
#yfp .note.good{color:#8fd6a4}
#yfp .note.bad{color:#ff9fb2}
#yfp .sp{display:flex;gap:4px;align-items:center;font-size:.92em;color:#b7b2c6}
#yfp select,#yfp input{background:#211f2b;border:1px solid #3a3750;color:#ddd9e8;border-radius:5px;padding:1px 5px;font-size:.92em;outline:none}
#yfp .hist{width:100%;border-collapse:collapse;font-size:.8em}
#yfp .hist td,#yfp .hist th{border-bottom:1px solid #2a2837;padding:2px 4px;text-align:left;color:#b0abbd}
#yfp .hist th{color:#7f7a90;font-weight:500}
#yfp .sw{display:flex;align-items:center;gap:5px;font-size:.92em;color:#b7b2c6;cursor:pointer}
#yfp .plan{border:1px solid #2f2c3d;border-radius:7px;padding:4px 7px;margin:4px 0;background:#1d1c26}
#yfp .plan.off{opacity:.62}
#yfp .plan .t{font-size:.92em;display:flex;align-items:center;gap:6px}
#yfp .plan .d{color:#8d88a0;font-size:.8em;margin-left:1.4em}
#yfp .minibar{position:fixed;right:10px;bottom:10px;zoom:var(--ypz);display:flex;align-items:center;gap:8px;padding:5px 10px;background:#1b1a24;border:1px solid #c9a227;border-radius:8px;box-shadow:0 8px 24px rgba(0,0,0,.6);font:var(--fs,12px)/1.4 -apple-system,"Segoe UI","Microsoft YaHei",sans-serif;color:#e6e3ee;pointer-events:auto}
#yfp .minibar .p{color:#f0d070;font-variant-numeric:tabular-nums}
/* 已选目标：分组标签 */
#yfp h3 .cnt{display:inline-block;min-width:18px;padding:0 6px;margin-left:2px;border-radius:999px;background:#262435;color:#f0d070;font-size:.86em;text-align:center;vertical-align:1px}
#yfp .addrow{display:flex;flex-wrap:wrap;gap:6px;margin:4px 0 2px}
#yfp .addbtn{display:inline-flex;align-items:center;gap:6px;padding:3px 10px}
#yfp .addbtn small{color:#8d88a0;font-size:.8em;font-weight:400}
#yfp .addbtn.pri small{color:#e8d49a}
#yfp .tgtgroups{display:flex;flex-direction:column;gap:6px;margin-top:4px}
#yfp .tgtgroup{border:1px solid #2b2839;border-radius:9px;background:#191823;padding:6px 8px 5px}
#yfp .tgthead{display:flex;align-items:center;gap:6px;font-size:.82em;color:#a9a4bb;letter-spacing:.04em}
#yfp .tgthead .n{min-width:18px;padding:0 6px;border-radius:999px;background:#262435;color:#d9d5e6;font-weight:500;text-align:center;font-variant-numeric:tabular-nums}
#yfp .chipwrap{display:flex;flex-wrap:wrap;gap:5px;padding:4px 0 0}
#yfp .chip .nm{max-width:11em;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
#yfp .chip.tgt{margin:0;padding:2px 4px 2px 9px;gap:6px;border-radius:8px;background:#211f2b}
#yfp .chip.tgt:hover{border-color:#5a556e}
#yfp .chip.tgt .tier{background:#262435;border:1px solid #3d3a4f;border-radius:5px;color:#cfcbdd;font:inherit;font-size:.78em;line-height:1.3;padding:0 5px;cursor:pointer}
#yfp .chip.tgt .tier:hover{border-color:#c9a227;color:#f4dd8a}
#yfp .chip.tgt .kind{color:#8d88a0;font-size:.78em;padding:0 2px;white-space:nowrap}
#yfp .chip.tgt .del{background:none;border:0;color:#7f7a90;font:inherit;font-size:1.05em;line-height:1;padding:0 3px;cursor:pointer}
#yfp .chip.tgt .del:hover{color:#ff9fb2}
#yfp .chip.tgt.miss{border-color:#8d3a4c;background:rgba(141,58,76,.12)}
#yfp .chip.tgt.miss small{color:#ff9fb2}
#yfp .tag.ok{border-color:#3f7a55;color:#bfe3c9}
#yfp .tag.warn{border-color:#8a6d1f;color:#f0d070}
/* 词条选择器弹窗 */
#yfp .ypmask{position:absolute;inset:0;z-index:30;background:radial-gradient(circle at 50% 28%,rgba(34,29,50,.88),rgba(4,3,8,.93));display:flex;align-items:center;justify-content:center;padding:14px}
#yfp .ypmodal{width:820px;max-width:96%;height:min(80vh,680px);max-height:90%;display:flex;flex-direction:column;background:linear-gradient(180deg,#1e1c28,#16151d);border:1px solid #474360;border-radius:14px;box-shadow:0 26px 80px rgba(0,0,0,.8);overflow:hidden}
/* 头部：标题 + 基础/特殊切换 + 已选摘要 + 关闭（省掉独立 Tab 行） */
#yfp .pickhead{display:flex;align-items:center;gap:10px;padding:10px 14px;border-bottom:1px solid #2b2939;background:linear-gradient(180deg,#272435,#1b1a24);flex:none}
#yfp .pickhead .ico{width:24px;height:24px;flex:none;display:flex;align-items:center;justify-content:center;border-radius:8px;font-size:.8em;color:#f4dd8a;background:rgba(201,162,39,.14);border:1px solid rgba(201,162,39,.4)}
#yfp .pickhead .ttl{flex:none}
#yfp .pickhead .ttl b{font-size:1em;color:#efeCF7;letter-spacing:.02em;white-space:nowrap}
#yfp .pickhead .seg{display:flex;gap:4px;flex:none}
#yfp .pickhead .tab{background:#1d1c26;border:1px solid #322f44;border-radius:7px;color:#a9a4bb;padding:3px 11px;font:inherit;font-size:.84em;cursor:pointer;white-space:nowrap}
#yfp .pickhead .tab:hover{color:#e6e3ee;background:#242231}
#yfp .pickhead .tab.on{background:rgba(201,162,39,.17);border-color:#c9a227;color:#f4dd8a}
#yfp .pickhead .sel{flex:1 1 auto;min-width:0;font-size:.8em;color:#a9a4bb;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;text-align:right}
#yfp .pickhead .sel b{color:#f0d070}
#yfp .pickhead .btn.icon{width:24px;height:24px;flex:none;padding:0;border-radius:7px;font-size:1.05em;line-height:1;color:#b7b2c6;background:#262435}
#yfp .pickhead .btn.icon:hover{color:#fff;border-color:#c9a227;background:#2e2b3d}
#yfp .btn.on{background:#8a6d1f;border-color:#c9a227;color:#fff6d8}
/* 搜索（固定宽度，不随窗口缩小）+ 筛选 */
#yfp .ypmodal .pickbar{padding:9px 14px;border-bottom:1px solid #262435;display:flex;flex-direction:column;gap:7px;flex:none;background:#191823}
#yfp .ypmodal .sbox{position:relative;display:flex;align-items:center;width:300px;max-width:100%;flex:none}
#yfp .ypmodal .sbox .sico{position:absolute;left:9px;font-size:.9em;color:#7f7a90;pointer-events:none;line-height:1}
#yfp .ypmodal .pickbar .search{width:300px;max-width:100%;box-sizing:border-box;height:28px;border-radius:8px;background:#211f2b;border:1px solid #3a3750;padding:0 28px 0 26px;font-size:.9em;color:#ddd9e8}
#yfp .ypmodal .pickbar .search::placeholder{color:#7d7890}
#yfp .ypmodal .pickbar .search:focus{border-color:#c9a227;outline:none;background:#252332;box-shadow:0 0 0 2px rgba(201,162,39,.16)}
#yfp .ypmodal .sbox .sclr{position:absolute;right:5px;width:18px;height:18px;padding:0;border:0;border-radius:50%;background:#332f43;color:#c9c4d8;font:inherit;font-size:.85em;line-height:1;cursor:pointer}
#yfp .ypmodal .sbox .sclr:hover{background:#453f58;color:#fff}
#yfp .filters{display:flex;flex-wrap:wrap;align-items:center;gap:5px}
#yfp .flabel{font-size:.78em;color:#7f7a90;margin-right:3px;letter-spacing:.05em}
#yfp .pill{display:inline-flex;align-items:center;gap:4px;background:#211f2b;border:1px solid #353247;border-radius:999px;color:#b7b2c6;font:inherit;font-size:.82em;padding:1px 10px;cursor:pointer}
#yfp .pill:hover{border-color:#5a556e;color:#e6e3ee}
#yfp .pill.on{background:rgba(201,162,39,.16);border-color:#c9a227;color:#f4dd8a}
#yfp .pill small{color:#8d88a0;font-size:.86em}
#yfp .pill.on small{color:#d8c37a}
#yfp .inlinehint{font-size:.8em;color:#8d88a0;background:#1d1c26;border-left:2px solid #4a455e;padding:4px 9px;border-radius:0 5px 5px 0;line-height:1.45}
/* 来源说明（可折叠） */
#yfp .srcline{background:none;border:0;padding:0;font:inherit;font-size:.8em;color:#c9a227;cursor:pointer;text-align:left}
#yfp .srcline:hover{color:#f4dd8a}
#yfp .srcbox{display:flex;flex-direction:column;gap:3px;font-size:.8em;color:#9d98ad;background:#1b1a24;border:1px solid #2f2c3d;border-radius:7px;padding:7px 9px;max-height:9em;overflow:auto}
#yfp .srcbox b{color:#d9d5e6}
#yfp .srcbox .hint{margin:0;color:#7f7a90}
/* 词条列表：多行多列卡片（名称 + 类型 + 数量 / 来源），缺来源整张标红 */
#yfp .ypmodal .picklist{flex:1;overflow:auto;padding:9px 12px;min-height:0;display:flex;flex-wrap:wrap;gap:5px;align-content:flex-start}
#yfp .ypmodal .pk{display:inline-flex;align-items:center;gap:4px;padding:2px 7px;border-radius:5px;border:1px solid #2f2c3d;background:#1d1c26;cursor:pointer;color:#e6e3ee;font-size:.88em;line-height:1.6;max-width:100%}
#yfp .ypmodal .pk:hover{background:#252233;border-color:#4a455e}
#yfp .ypmodal .pk.on{border-color:#c9a227;background:rgba(201,162,39,.15)}
#yfp .ypmodal .pk.on::before{content:'✓';color:#f0d070;font-size:.92em;line-height:1}
#yfp .ypmodal .pk .nm{min-width:0;color:#e6e3ee;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
#yfp .ypmodal .pk.on .nm{color:#f7e9b8}
#yfp .ypmodal .pk .kd{flex:none;font-size:.84em;color:#9d98ad;border:1px solid #3a3650;border-radius:4px;padding:0 4px;line-height:1.4}
#yfp .ypmodal .pk .qt{flex:none;font-size:.84em;color:#8d88a0;font-variant-numeric:tabular-nums;white-space:nowrap}
#yfp .ypmodal .pk .qt.ok{color:#78dc96}
#yfp .ypmodal .pk .qt.bad{color:#ff8fa3}
#yfp .ypmodal .pk.bad{border-color:#8d3a4c;background:#221a20}
#yfp .ypmodal .pk.dis{opacity:.35;cursor:not-allowed;filter:grayscale(.7)}
#yfp .ypmodal .pk.dis:hover{border-color:#2f2c3d;background:#1d1c26}
#yfp .ypmodal .pk.bad:hover{border-color:#b04a60;background:#2a1e26}
#yfp .ypmodal .pk.bad .nm{color:#f3c2cc}
#yfp .ypmodal .pk.bad.on{border-color:#c9a227;background:rgba(201,162,39,.12)}
#yfp .ypmodal .empty{width:100%;padding:22px 0;text-align:center;color:#7f7a90;font-size:.86em}
#yfp .ypmodal .picklist::-webkit-scrollbar{width:8px}
#yfp .ypmodal .picklist::-webkit-scrollbar-thumb{background:#3a3650;border-radius:4px}
#yfp .ypmodal .picklist::-webkit-scrollbar-thumb:hover{background:#4a455e}
#yfp .ypmodal .picklist::-webkit-scrollbar-track{background:transparent}
#yfp .ypmodal footer{flex-direction:row;align-items:center;gap:8px;padding:9px 14px;background:#1a1923;border-top:1px solid #2b2939}
#yfp .ypmodal footer .hint{margin:0}
#yfp .ypmodal footer .btn{padding:4px 14px}
/* 拓印页：筛选条 + 卡片网格 + 底部详情（紧凑） */
#yfp .tuohead .row{padding:1px 2px;gap:5px}
#yfp .tuohead select{flex:1;min-width:0;max-width:62%}
#yfp .tuohead .tuoopt{display:inline-flex;align-items:center;gap:3px;margin:0;font-size:.8em;white-space:nowrap;cursor:pointer}
#yfp .tuohead .tuo-rule{font-size:.78em;line-height:1.3;margin:1px 0}
#yfp .tuobar{display:flex;flex-wrap:wrap;align-items:center;gap:3px;padding:2px 0;border-bottom:1px dashed #2c2a38;margin-bottom:3px}
#yfp .tuobar .nm{color:#8d88a0;font-size:.82em}
#yfp .tuobar .btn{padding:2px 8px}
#yfp .tuogrid{display:grid;grid-template-columns:repeat(auto-fill,minmax(190px,1fr));gap:4px;margin:4px 0}
#yfp .tuocard{display:flex;flex-direction:column;gap:1px;padding:4px 6px;border:1px solid #2f2c3d;border-radius:6px;background:#1d1c26;cursor:pointer}
#yfp .tuocard:hover{background:#252333}
#yfp .tuocard.sel{border-color:#c9a227;background:rgba(201,162,39,.14)}
#yfp .tuocard.good{border-left:3px solid #78dc96}
#yfp .tuocard.warn{border-left:3px solid #f0c85a}
#yfp .tuocard.bad{opacity:.62;border-left:3px solid #8d3a4c}
#yfp .tuocard .t{display:flex;align-items:center;gap:4px;font-size:.86em;font-weight:600;flex-wrap:wrap}
#yfp .tuocard .d{font-size:.76em;color:#9d98ad;line-height:1.3;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
#yfp .tuocard .f{display:flex;gap:3px;flex-wrap:wrap;margin-top:1px}
#yfp .tuocard .tag{font-size:.74em;padding:0 4px;margin:0}
`;
  // 挂到 head
  document.head.appendChild(st);
}
// 词条名 + 高级标记
function ypTag(k, cls) {  // 高级标记
  const hi = cls && cls.indexOf('hi') >= 0;
  // 返回
  return `<span class="tag ${cls || ''}">${ypEsc(ypKn(k))}${hi ? ' ↑' : ''}</span>`;
}
// 结果卡片
function ypCard(res) {
  // 没结果
  if (!res) return '';
  // 词条
  let tags = '';
  // 遍历全部词条
  for (const x of res.child.sk) {
    // 是否目标
    const tgt = res.targets.indexOf(x.k) >= 0;
    // 拼
    tags += ypTag(x.k, [tgt ? 'tgt' : '', x.hi ? 'hi' : ''].filter(Boolean).join(' '));
  }
  // 缺失
  const miss = res.missing.length ? `<div class="hint">还缺：${res.missing.map(k => ypTag(k, 'miss')).join('')}</div>` : '';
  // 品阶
  const kind = ypKind(res.child.kind);
  // 预览
  const host = ypHosts().find(x => x.id === YP.hostId) || ypHosts()[0];
  // 预览值
  const pv = ypPreview(yaoFind(res.child.id) || res.child, host);
  // 预览行
  const pvLine = pv.length && host ? `<div class="hint">按宿主 ilvl ${host.ilvl || 1} 预计：${pv.slice(0, 4).map(x => `${ypEsc(ypKn(x.k))} +${ypV1(x.v)}`).join(' · ')}</div>` : '';
  // 返回
  return `<div class="box ${res.matched ? 'good' : 'warn'}" data-yp-result="1">
    <div class="t">${res.matched ? '✓ 命中目标' : (YP.running ? '上一轮产出' : (res.reason === '本段结束' ? '本段产出' : '本次产出'))}
      <span class="tag">${kind}</span>
      <span class="hint" style="float:right">${res.serial ? '第 ' + res.serial + ' 只' : '初始底子'}</span></div>
    <div class="hint">资质 攻${res.child.apt[0]} 御${res.child.apt[1]} 灵${res.child.apt[2]} · 成长 ${res.child.g.toFixed(3)} · 词条 ${res.child.sk.length} 条</div>
    <div>${tags}</div>
    ${miss}
    ${pvLine}
    <div class="hint">${ypEsc(res.reason)} · 累计 ${res.attempts} 次 · 魂玉 -${ypNum(res.jadeSpent)} · 金币 -${ypNum(res.goldSpent)}${res.child.lock ? ' · 画押 ' + ypEsc(ypKn(res.child.lock)) : ''}</div>
  </div>`;
}
// 最近产出表
function ypHist() {
  // 没记录
  if (!YP.history.length) return '';
  // 倒序
  const list = YP.history.slice().reverse();
  // 行
  const rows = list.map(h => {
    // 摘要
    const sum = h.sk.slice(0, 4).map(x => ypEsc(ypKn(x.k)) + (x.hi ? '↑' : '')).join('、') + (h.sk.length > 4 ? ' …' : '');
    // 返回
    return `<tr><td>${h.serial}</td><td>${ypKind(h.kind)}</td><td>${h.matched ? '✓' : ''}</td><td>${sum}</td></tr>`;
  }).join('');
  // 返回
  return `<h3>最近产出</h3><table class="hist"><tr><th>#</th><th>品阶</th><th></th><th>词条</th></tr>${rows}</table>`;
}
// 方案中文名
const YPM = { sp: '兑换', book: '批命', lock: '画押', synth: '合成', fuse: '炼妖' };
// 方案数据：概率、期望、各方案可行性
function ypPlanData() {
  // 底子
  const base = ypBase();
  // 最优材料：展示口径不做「补缺口」硬门槛，避免没有能一步补齐的材料时读数全空
  const pick = base ? ypBestMate(ypBestCfg(base, true)) : null;
  // 单次概率
  const p = pick ? pick.p : 0;
  // 单次费用
  const cost = ypFuseCostSafe();
  // 期望次数
  const need = p > 0 ? 1 / p : 0;
  // 可用材料数
  const mats = base ? ypMats(base).length : 0;
  // 合成
  const syn = ypSynthPlan();
  // 批命
  const book = base ? ypBookPlan(base) : [];
  // 画押
  const lock = base ? ypLockPlan(base) : null;
  // 种族要求
  const spId = ypSpReq();
  // 该族妖魄
  const soul = spId && A.yao.soul ? (A.yao.soul[spId] || 0) : 0;
  // 兑换需要多少
  const essence = (typeof YAO_BAL !== 'undefined' && YAO_BAL.essence && YAO_BAL.essence.need) || 10;
  // 合成费用
  const scost = typeof yaoSynthCost === 'function' ? yaoSynthCost() : { jade: 20, gold: 0 };
  // 全壶覆盖
  const cov = ypCoverage();
  // 单次保留上限
  const lim = ypFuseLimit(base);
  // 批命直写的真实期望（条数棘轮）
  const ratchet = ypBookRatchet(base);
  // 返回
  return { base, pick, p, cost, need, mats, syn, book, lock, spId, soul, essence, scost, cov, lim, ratchet };
}
// 当前勾选组合能不能达成目标
function ypCombo(d) {
  // 勾选判断
  const on = id => YP.plans.has(id);
  // 参与判定的目标
  const T = ypT();
  // 一条目标都没有
  if (!T.length) {
    // 没勾
    return { ok: false, why: '还没勾选目标词条' };
  }
  // 单次保留上限
  const lim = d.lim || ypFuseLimit(d.base);
  // 魂当底子：只能批命/拓印，炼妖和合成都不吃它
  if (d.base && ypIsSoul(d.base)) {
    // 还缺几条
    const need = T.filter(k => !ypHit(d.base, k, YP.onlyHi));
    // 已齐
    if (!need.length) return { ok: true, how: '魂底子已经带齐目标：先画押关键条，再入器' };
    // 残页够不够
    const pgOk = need.every(k => { const p = (A.yao.pages || {})[k]; return !!(p && (p[0] + p[1] > 0)); });
    // 不可行说明
    return { ok: false, why: `魂不能当主灵炼妖（yao.js:280 直接拒绝），炼妖/合成对这只无效；还缺 ${need.length} 条，${pgOk ? '只能用批命逐条补，失败会顶掉未画押词条' : '其中一部分没有残页，补不齐，换底子或减目标'}` };
  }
  // 合成确定性
  if (on('synth') && d.syn.ok) return { ok: true, how: '定向合成必定带上全部目标（100%）' };
  // 批命直写：条数只增不减（失败只顶掉一条，条数不变），所以按「期望残页」判，不按连乘概率判
  const rat = d.ratchet;
  if (on('book') && rat && rat.ok && ypPageStock() >= rat.pages) {
    return { ok: true, how: `批命直写：条数只增不减，期望 ${rat.pages} 张残页（中位 ${rat.p50} / 90% 分位 ${rat.p90}；普通 p90 ${rat.p90Lo} / 高级 p90 ${rat.p90Hi}），0 魂玉` };
  }
  // 残页不够 / 缺残页：只在「只勾了批命」时直接下结论，否则继续看别的方案
  if (on('book') && rat && rat.ok && YP.plans.size === 1) {
    return { ok: false, why: `批命直写可行，但残页不够：期望 ${rat.pages} 张，现有 ${ypPageStock()} 张，还差 ${rat.pages - ypPageStock()} 张` };
  }
  // 批命不可行的具体原因（缺残页 / 超格）
  if (on('book') && rat && !rat.ok && rat.why && YP.plans.size === 1) {
    return { ok: false, why: rat.why };
  }
  // 兼容旧的连乘口径（只用于展示）
  const able = d.book.filter(x => x.has);
  const miss = d.base ? T.filter(k => !ypHit(d.base, k, YP.onlyHi)) : T;
  // 残页够不够补满
  const bookCover = on('book') && miss.length > 0 && able.length >= miss.length;
  // 连续批命的累计成功率
  const chain = bookCover ? ypBookChain(d.base, miss.length) : 0;
  // 成功率太低就不算「可行」，只在原因里说明
  if (bookCover && chain >= .01) return { ok: true, how: `批命 ${miss.length} 次可补齐（累计成功率约 ${ypPct(chain)}，每次失败会顶掉一条，建议先画押）` };
  // 炼妖：单步就能凑齐
  if (on('fuse') && d.p > 0) return { ok: true, how: `炼妖单次 ${ypPct(d.p)}，期望 ${d.need.toFixed(1)} 次` };
  // 炼妖：单步凑不齐，还要看条数放不放得下
  if (on('fuse') && d.cov && !d.cov.lack.length) {
    // 条数超过单次能稳定保留的上限
    if (T.length > lim.nEff) {
      // 返回不可行，写清数字
      return { ok: false, why: `目标 ${T.length} 条放不下：单次最多稳定保留 ${lim.nEff} 条（底子 ${lim.bN} + 最肥材料 ${lim.mMax}），多轮炼妖的主灵会稳定在 4 条左右` };
    }
    // 这一步先补几条
    const g = d.base ? ypProgressMate(ypProgCfg(d.base)) : null;
    // 还差几条
    const left = d.base ? T.filter(k => !ypHit(d.base, k, YP.onlyHi)).length : T.length;
    // 返回
    return { ok: true, multi: true, how: `分步炼妖：单步只补 ${g ? g.gain : 1} 条，还差 ${left} 条；需要在 ${lim.nEff} 条以内才攒得起来` };
  }
  // 不行：给一句最短的原因
  let why;
  // 两种产出方案都没勾
  if (!on('fuse') && !on('synth')) why = '没勾「炼妖」或「合成」，没有能产出妖灵的方案';
  // 全壶没有来源：只把「残页 / 夺魂都补不了」的算死路；能用残页写、鸣能用魂补的不算
  else if (d.cov && d.cov.lack.length) {
    // 真死路
    const dead = d.cov.lack.filter(k => !ypLackAlt(k, d.base));
    // 都能补：按一键毕业执行
    if (!dead.length) return { ok: true, how: '炼妖材料凑不齐，但缺的条目能用残页写、鸣能用魂夺魂补；按一键毕业执行' };
    // 只列真死路
    why = dead.slice(0, 3).map(k => `「${ypKn(k)}」${ypLackNote(k)}`).join('；') + (bookCover ? `；残页可补，但 ${miss.length} 连批命累计只有 ${ypPct(chain)}` : '');
  }
  // 没材料
  else if (!d.mats) why = '没有可用材料（收藏 / 誓约 / 魂 / 画押 都不参与）';
  // 批命能补但成功率太低
  else if (bookCover) why = `批命虽能补齐 ${miss.length} 条，但连续成功 ${miss.length} 次的累计概率只有 ${ypPct(chain)}`;
  // 目标过多
  else if (T.length > lim.nEff) why = `目标 ${T.length} 条超过单次上限 ${lim.nEff} 条`;
  // 其他
  else why = '勾选的方案在当前库存下达不成目标';
  // 返回
  return { ok: false, why };
}
// 批命某条能把单次概率从多少提到多少
function ypBookGain(base) {
  // 结果
  const out = [];
  // 没底子
  if (!base) return out;
  // 残页
  const P = ypPages();
  // 当前概率
  const before = (ypBestMate(ypBestCfg(base)) || { p: 0 }).p;
  // 缺的目标
  for (const k of ypT()) {
    // 已有就不算
    if (ypHit(base, k, YP.onlyHi)) continue;
    // 残页
    const pg = P[k];
    // 要高级还是普通（逐条判断）
    const needHi = ypHiReq(k) ? 1 : 0;
    // 没有可用残页
    if (!pg || !((pg[needHi] || 0) > 0)) continue;
    // 克隆底子并补上这条
    const clone = { id: base.id, sp: base.sp, kind: base.kind, apt: base.apt, g: base.g, lock: base.lock, sk: base.sk.concat([{ k, hi: needHi }]) };
    // 批命后的概率
    const after = (ypBestMate(ypBestCfg(clone)) || { p: 0 }).p;
    // 记下来
    out.push({ k, before, after, needHi });
  }
  // 返回
  return out;
}
// 不可行的逐条原因 + 可执行建议（带量化）
function ypReasons(d) {
  // 数据
  const D = d || ypPlanData();
  // 主灵
  const base = D.base;
  // 覆盖
  const cov = D.cov;
  // 结果
  const out = [];
  // 没勾目标
  if (!YP.targets.size) out.push({ t: '还没勾选任何目标词条', s: '在「1 目标」页点词条芯片，或粘贴装备文本导入' });
  // 没底子
  if (!base) out.push({ t: '壶里没有可当主灵的妖灵', s: '先留一只没收藏、没誓约的妖灵当主灵' });
  // 没材料
  if (base && !D.mats) out.push({ t: '没有可用材料', s: '收藏 / 誓约 / 魂 / 画押 的妖灵都不参与炼妖；解掉其中一只的限制，或取消种族过滤' });
  // 逐条目标
  for (const k of ypT()) {
    // 全壶记录
    const o = cov.all.get(k);
    // 主灵已有（逐条档位）
    const onBase = !!base && base.sk.some(x => x.k === k && (!ypHiReq(k) || x.hi));
    // 全壶真的没有（cov.all 现在扫全壶，不再只看材料池）
    if (!o) {
      // 诀：残页看 jt+js 两类页的普通档；其余按 pages[k] 分档
      const isJue = ypIsJue(k);
      let lo, hi, tier;
      if (isJue) {
        // 拆成诀页 / 术页
        const ks = ypJuePageKeys(k);
        // 各页普通档张数
        const n0 = ypPageN(ks[0], 0), n1 = ypPageN(ks[1], 0);
        // 合计
        lo = n0 + n1; hi = 0;
        // 两类都有才算够凑这条诀
        tier = (n0 > 0 && n1 > 0) ? `诀页 + 术页共 ${lo} 张，够批命写；` : `诀页 ${n0} 张、术页 ${n1} 张——凑这条诀需要两类页都有货，缺的去刷对应诀页 / 术页；`;
      } else {
        // 这条的残页：按普通 / 高级分档
        const pg = (A.yao && A.yao.pages && A.yao.pages[k]) || null;
        // 普通（生死簿）张数
        lo = pg ? (pg[0] || 0) : 0;
        // 高级（朱批）张数
        hi = pg ? (pg[1] || 0) : 0;
        // 按目标档位写清楚够不够：要高级就不能拿普通的充数
        tier = ypHiReq(k)
          ? (hi > 0 ? `高级残页 ${hi} 张，够批命写；` : `高级残页 0 张、普通 ${lo} 张——普通残页不能升成高级，朱批只能靠精英 / 秘境 / 幽冥掉落，或把这条降为普通；`)
          : (lo > 0 ? `普通残页 ${lo} 张，够批命写；` : `普通残页 0 张、高级 ${hi} 张——高级残页不能当普通用，需刷生死簿残页，或把这条改成高级；`);
      }
      out.push({ t: `「${ypKn(k)}」壶里没有妖灵带这条`, s: `全壶 ${A.yao.pot.length} 只里确实 0 只带这条；${tier}也可以去收带「${ypKn(k)}」的妖灵，或换掉这条目标`, k: ypReasonDownOk(k) ? k : '' });
      // 下一条
      continue;
    }
    // 主灵已经有，来源判断跳过
    if (onBase) continue;
    // 条件过滤后拿不到：逐只查全壶持有者，说清到底为什么用不了
    if (!cov.union.has(k)) {
      // 全壶持有者（不看材料池）
      const hs = ypHoldersOf(k);
      // 能当材料的只数 / 其中带高级的只数
      const okN = hs.filter(x => !x.why).length;
      const hiN = hs.filter(x => x.hi).length;
      // 全是魂
      const soulOnly = hs.length > 0 && hs.every(x => x.why === 'soul');
      // 原因集合
      const rs = new Set(hs.map(x => x.why).filter(Boolean));
      // 建议
      const tip = [];
      // 只在魂身上：普通词条不会随夺魂转移，鸣才有 25%
      if (soulOnly) tip.push(ypIsMing(k) ? '鸣只能靠夺魂：把带这条的魂当副灵（每次 25% 继承），或走「一键毕业」的夺魂阶段' : '魂身上的普通词条不会随夺魂转移，只能靠残页批命');
      // 有可用的但档位不够
      else if (okN > 0) tip.push(`可用 ${okN} 只都只有普通档，把这条降为普通或先用朱批升高级`);
      // 其余按原因给动作
      else {
        // 收藏
        if (rs.has('keep')) tip.push('取消收藏后才能当材料（会被消耗）');
        // 誓约
        if (rs.has('bind')) tip.push('誓约妖灵游戏里不允许炼妖');
        // 画押
        if (rs.has('lock')) tip.push('取消画押后才能当材料');
        // 种族 / 五行
        if (rs.has('race')) tip.push('取消种族 / 五行过滤');
        // 门槛
        if (rs.has('kind') || rs.has('apt') || rs.has('grow')) tip.push('放宽品阶 / 资质 / 成长门槛');
      }
      // 标题按「有没有」区分
      out.push({
        t: hs.length ? `「${ypKn(k)}」壶里有 ${hs.length} 只，但都不能当材料` : `「${ypKn(k)}」壶里没有妖灵带这条`,
        s: hs.length ? `${ypWhyBrief(hs)}${hiN ? `（其中高级 ${hiN} 只）` : ''}；${tip.join('；')}` : '全壶 0 只带这条',
        k: ypReasonDownOk(k) ? k : ''
      });
    }
  }
  // 合成不可行
  if (!D.syn.ok) out.push({ t: `定向合成不可行：${D.syn.reason}`, s: '先合成一次减少缺口，或把目标压到 3 条以内' });
  // 妖魄不够
  if (D.spId && D.soul < D.essence) out.push({ t: `妖魄不够兑换：${D.soul}/${D.essence}`, s: `还差 ${D.essence - D.soul} 妖魄；继续分解同族妖灵，或取消种族限制` });
  // 目标条数超过单次可保留上限
  const lim = D.lim || ypFuseLimit(base);
  if (base && ypT().length > lim.nEff) out.push({ t: `目标 ${ypT().length} 条，超过单次能稳定保留的 ${lim.nEff} 条`, s: `底子 ${lim.bN} 条 + 最肥材料 ${lim.mMax} 条 → 池约 ${lim.uMax} 条；权重 10% 以上的档最多保留 ${lim.nEff} 条，多轮炼妖的主灵会稳定在 4 条左右，攒不到 ${ypT().length} 条` });
  // 单只材料覆盖不足（参考信息）
  if (base && lim.cover < ypT().length) out.push({ t: `最后一步需要主灵 + 材料一次覆盖 ${ypT().length} 条，目前单只材料最多提供 ${lim.cover} 条`, s: `所以要先把其中 ${ypT().length - lim.cover} 条攒到主灵身上；可主灵每次只保留约 ${lim.nEff} 条，这就是卡点` });
  // 批命单条提升
  const gains = ypBookGain(base).filter(g => g.after > 0);
  for (const g of gains) out.push({ t: `批命「${ypKn(g.k)}」后单次概率 ${ypPct(g.before)} → ${ypPct(g.after)}`, s: `消耗 1 张残页；在「2 方案 → 批命」点一下就能升${g.needHi ? '高级' : '格'}，再回来跑` });
  // 缺的词条没有残页
  const missNow = base ? ypT().filter(k => !ypHit(base, k, YP.onlyHi)) : [];
  // 有残页的
  const withPage = D.book.filter(x => x.has);
  // 缺词条且一张残页都没有
  if (missNow.length && !withPage.length) out.push({ t: `缺的 ${missNow.length} 条词条都没有对应残页`, s: '去刷朱批残页，或改为炼妖/合成产出' });
  // 残页够但单条批命救不回来
  if (!gains.length && missNow.length > 1 && withPage.length >= missNow.length) out.push({ t: `批命可逐条补 ${missNow.length} 条，但要连续成功 ${missNow.length} 次`, s: `累计成功率约 ${ypPct(ypBookChain(base, missNow.length))}；从 ${base ? base.sk.length : 0} 条加到 ${(base ? base.sk.length : 0) + missNow.length} 条，每次失败都会顶掉一条已有词条，建议先画押保住一条` });
  // 目标压小后的真实概率
  const trims = ypTrimSuggest(base).slice(0, 2);
  for (const g of trims) out.push({ t: `把目标压到 ${g.n} 条后单次约 ${ypPct(g.p)}`, s: `建议保留：${g.keys.map(k => ypKn(k)).join('、')}；期望约 ${(1 / g.p).toFixed(1)} 次` });
  // 合成可行时给出具体三只
  if (D.syn.ok) out.push({ t: '定向合成可以 100% 收尾', s: `用 ${D.syn.best.trio.map(s => yaoName(s)).join(' / ')} 三只，自动必带 ${D.syn.best.auto.length} 条 + 手选 ${D.syn.best.manual.length} 条` });
  // 魂玉不够单次
  if (D.cost && A.yao.jade < D.cost.jade) out.push({ t: `魂玉不够一次炼妖：${A.yao.jade}/${D.cost.jade}`, s: `先攒到至少 ${D.cost.jade} 魂玉` });
  // 没有任何具体原因
  if (!out.length) out.push({ t: '勾选的方案组合在当前库存下达不成目标', s: '勾上「炼妖」兜底，或点「按推荐勾选」' });
  // 返回
  return out;
}
// 这条目标就地降为普通是否能解决：要高级，且普通残页能写 / 壶里有可用普通版
function ypReasonDownOk(k) {
  // 不需要高级就没有降档一说
  if (!k || !ypHiReq(k)) return false;
  // 普通残页够批命写进去
  if (ypPageN(k, 0) > 0) return true;
  // 壶里有能当主灵或材料的普通版
  const b = ypBase();
  // 可用池
  const list = b ? [b, ...ypMats(b)] : [];
  // 找普通版
  return list.some(s => s && s.sk.some(x => x.k === k && !x.hi));
}
// 降档后的底栏文案：按重算结果区分「已可行」与「仍不可行」
function ypDownNote(k, d) {
  // 组合是否已经可行（ypPlanData 不返回 combo，必须现算）
  const c = ypCombo(d);
  // 重算后的原因
  const nr = ypReasons(d);
  // 仍不可行：直接给下一条与做法
  if (!c.ok && nr.length) return { note: `已把「${ypKn(k)}」降为普通；仍不可行：${nr[0].t}；下一步：${nr[0].s}`, kind: 'warn' };
  // 已可行
  return { note: `已把「${ypKn(k)}」降为普通，方案已重算`, kind: 'good' };
}
// 把单条目标降为普通：语义等同目标页的手动切换，一次只降这一条
function ypDownOne(k) {
  // 降了也没用的不给降，避免白点
  if (!ypReasonDownOk(k)) return false;
  // 只动这一条
  YP.loSet.add(k); YP.hiSet.delete(k);
  // 目标档位变了，方案要重算
  ypTargetChanged();
  // 手动操作：清掉自检自动降档记录，不冒充自检
  YP.selfCheck = { downgrades: [], live: false };
  // 落盘，重开后仍生效
  ypExecSave();
  // 成功
  return true;
}
// 时间戳：20261112_2130
function ypStamp() {
  // 现在
  const d = new Date();
  // 补零
  const p = n => String(n).padStart(2, '0');
  // 返回
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}_${p(d.getHours())}${p(d.getMinutes())}`;
}
// 诊断数据：配置 + 概率中间量 + 各方案可行性 + 最近产出 + 根因
function ypDiag() {
  // 数据
  const d = ypPlanData();
  // 底子
  const base = d.base;
  // 最优材料
  const mate = d.pick ? d.pick.mate : null;
  // 单次概率中间量
  const ft = ypFuseTrace(base, mate);
  // 蒙特卡洛诊断（精确模式下为 null）
  const mcDiag = mate ? ypMCDiag(base, mate) : null;
  // 词条统计
  const stat = ypAffixStat();
  // 残页
  const pages = (A.yao && A.yao.pages) || {};
  // 宿主
  const hosts = ypHosts();
  // 选定宿主
  const host = (YP.hostId && hosts.find(x => x.id === YP.hostId)) || hosts[0] || null;
  // 种族计数
  const bySp = {};
  // 扫可用材料
  for (const s of d.cov.mats) bySp[s.sp] = (bySp[s.sp] || 0) + 1;
  // 组合结论
  const combo = ypCombo(d);
  // 推进材料排行（验证 gain 到底能不能 >1）
  const progTop = base ? ypProgressTop(base, 3) : [];
  // 一次性取最优推进材料，避免重复扫描
  const prog = base ? ypProgressMate(ypProgCfg(base)) : null;
  // 压目标后的真实概率（带期望次数）
  const trims = (base ? ypTrimSuggest(base) : []).map(x => ({ n: x.n, keys: x.keys, p: x.p, mate: x.mate, expect: Math.round(1 / x.p) }));
  // 批命缺几条
  const missN = base ? ypT().filter(k => !ypHit(base, k, YP.onlyHi)).length : 0;
  // 批命累计成功率
  const chain = base && missN > 1 ? ypBookChain(base, missN) : 0;
  // 返回
  return {
    tool: 'yao_plan_fuse',
    uiVersion: YP_VER,
    modVersion: YP_VER,
    generatedAt: new Date().toISOString(),
    game: {
      version: (typeof GAME_VER !== 'undefined' && GAME_VER) || (typeof VERSION !== 'undefined' && VERSION) || 'unknown',
      jade: A.yao.jade,
      gold: S.gold,
      cinnabar: A.yao.cinnabar || 0,
      soul: A.yao.soul || {},
      pot: A.yao.pot.length,
      cap: typeof yaoCap === 'function' ? yaoCap() : 0,
      pages: Object.keys(pages).reduce((n, k) => n + (pages[k][0] || 0) + (pages[k][1] || 0), 0),
    },
    targets: [...YP.targets].map(k => ({
      key: k,
      name: ypKn(k),
      requireHi: ypHiReq(k),
      inPot: stat.has(k) ? stat.get(k).n : 0,
      inPotHi: stat.has(k) ? stat.get(k).hi : 0,
      onBase: !!base && base.sk.some(x => x.k === k),
      union: d.cov.union.has(k),
      pages: pages[k] ? (pages[k][0] || 0) + (pages[k][1] || 0) : 0,
    })),
    settings: {
      onlyHi: YP.onlyHi,
      kindMin: YP.kindMin,
      aptMin: YP.aptMin,
      useSp: YP.useSp,
      sp: YP.sp,
      // 目标成品种族：诊断导出里也要能看出这次锁了哪个族
      spGoal: YP.spGoal,
      plans: ['sp', 'book', 'lock', 'synth', 'fuse'].reduce((o, id) => { o[id] = YP.plans.has(id); return o; }, {}),
      step: YP.step,
      limit: YP.limit,
      autoKeep: YP.autoKeep,
      sortMode: YP.sortMode,
      targetSource: YP.src,
    },
    paste: YP.pasteData ? {
      name: YP.pasteData.name,
      slot: YP.pasteData.slot,
      affixes: YP.pasteData.affixes.length,
      keys: YP.pasteData.keys,
      gems: YP.pasteData.gems,
      dup: YP.pasteData.dup,
      unknown: YP.pasteData.unknown,
      msg: YP.pasteMsg,
    } : null,
    // 宿主固有剔除：dataSource 说明这套判定是从哪儿来的
    inherent: {
      dataSource: 'items.js genItem(): it.imp 只在 t==="offhand" 生成，orb→dmgPct / quiver→ias / shield→无；职业表见 web/heroes/*.js，孟萤见 dlc/yao/envoy.js:141',
      slot: YP.pasteData ? (ypSlotOf(YP.pasteData.slot || '') || ypSlotOf(YP.pasteData.name || '')) : '',
      bname: YP.pasteData ? ypBaseName(YP.pasteData.name || YP.pasteData.slot || '') : '',
      offKind: YP.pasteData ? ypOffKind(ypBaseName(YP.pasteData.name || YP.pasteData.slot || '')) : '',
      cut: (YP.pasteCut || []).map(x => ({ k: x.k, text: x.text, why: x.why, sure: !!x.sure })),
      suspect: (YP.pasteSuspect || []).map(x => ({ k: x.k, text: x.text, why: x.why })),
    },
    capCheck: Object.assign({}, ypCapCheck(ypT())),
    base: base ? { id: base.id, name: yaoName(base), sp: base.sp, kind: base.kind, apt: base.apt, g: base.g, lock: base.lock, sk: base.sk.map(x => x.k + (x.hi ? '↑' : '')) } : null,
    host: host ? { id: host.id, name: host.name || host.bname || '', slot: host.t, ilvl: host.ilvl || 1 } : null,
    // 宿主候选：0 只 = 背包里没有可入器的白装；>0 但 host 为空 = 用户没选
    hostPool: { candidates: hosts.length, picked: YP.hostId || '', reason: hosts.length ? (YP.hostId ? '' : '有候选但未选定') : '背包里没有可入器的宿主（白装 / 无器灵 / 部位合法）' },
    materials: { usable: d.cov.mats.length, bySpecies: bySp, excludedBySpecies: !!ypSpReq() },
    // 部位预检 + 灵技/秘技共用格子预算
    slotBudget: ypSlotBudget(),
    hostSlots: ypHostSlots(),
    // 教程对齐：成长门槛 / 魂保护 / 先升高级
    growth: Object.assign({ gMin: YP.gMin, hard: YP.gHard, allowSoul: YP.allowSoul, scoreMode: YP.scoreMode, allowCoverLoss: YP.allowCoverLoss }, ypPoolStat()),
    bookUpgrade: ypBookUp(base),
    ling: base ? { pow: ypLingPow(base), lingF: 1 + ypLingPow(base) / 100, plusM15: ypPlusM(15) } : null,
    fuse: {
      mateId: mate ? mate.id : null,
      p: d.p,
      // 概率算法：exact = 精确超几何；mc = 池超过上限后的蒙特卡洛
      approxMethod: mate ? ypProbMethod(base, mate) : 'n/a',
      // 蒙特卡洛统计量：mcRuns 抽样次数 / mcSE 标准误（0~1） / mcP 抽样概率
      mcRuns: mcDiag ? mcDiag.runs : 0,
      mcSE: mcDiag ? mcDiag.se : 0,
      mcP: mcDiag ? mcDiag.p : 0,
      expect: d.need,
      cost: d.cost,
      trace: ft,
      limit: d.lim,
      targetCount: ypT().length,
      cover: d.lim.cover,
      fallback: d.p > 0 ? '' : (d.cov.lack.length ? '全壶并集缺目标，无法靠轮次合并' : (ypT().length > d.lim.nEff ? `目标条数 ${ypT().length} > 单次稳定保留 ${d.lim.nEff}，多轮攒不起来` : '单步凑不齐，走分步合并（先补缺口）')),
      progressMate: prog ? { id: prog.mate.id, gain: prog.gain } : null,
      // 推进材料前三名：gain 恒为 1 说明材料词条太散，一次只能补一条
      progressTop: progTop,
      progressGainMax: progTop.length ? progTop[0].gain : 0,
      trim: trims,
    },
    runState: {
      // 炼妖是否在跑
      running: YP.running,
      // 本轮次数
      attempts: YP.attempts,
      // 次数上限
      limit: YP.limit,
      // 本段已炼次数
      segDone: YP.segDone,
      // 本轮最多命中条数
      bestHit: YP.best,
      // 连续没进展次数
      stall: YP.stall,
      // 批命直写预算张数（0 = 没在写）
      bw: YP.bw,
      // 批命直写已写张数
      bwN: YP.bwN,
      // 本轮用魂玉换普通残页的张数与消耗
      pageBuy: { n: YP.pageBuy.n, jade: YP.pageBuy.jade },
      // 定时器只导出是否存在与间隔，不导出函数本身；loop 指明是哪条链
      timer: { on: !!(YP.timer || YP.bw > 0), ms: 0, loop: YP.timer ? 'fuse' : (YP.bw > 0 ? 'book' : 'none') },
      // 当前状态说明与颜色
      note: YP.note,
      noteKind: YP.noteKind,
    },
    guard: {
      on: YP.guard.on,
      jade: YP.guard.jade,
      gold: YP.guard.gold,
      cinnabar: YP.guard.cinnabar,
      stall: YP.guard.stall,
      wouldTrigger: !YP.guard.on ? '' : (A.yao.jade <= YP.guard.jade ? '魂玉低于下限' : (S.gold <= YP.guard.gold ? '金币低于下限' : (YP.guard.cinnabar > 0 && YP.plans.has('lock') && (A.yao.cinnabar || 0) < YP.guard.cinnabar ? '朱砂低于下限' : ''))),
    },
    bookChain: missN > 1 ? {
      missing: missN,
      pages: d.book.filter(x => x.has).length,
      // 现有残页总数（够不够刷完这一串）
      owned: Object.keys(pages).reduce((n, k) => n + (pages[k][0] || 0) + (pages[k][1] || 0), 0),
      chance: chain,
      // 期望批命次数（每次吃 1 张残页）
      expect: chain > 0 ? Math.round(1 / chain) : 0,
      // 这条估算只乘了「加格率」，没算「加出来正好是要的那条」，所以是乐观下界
      note: '这是旧口径（按连续成功连乘），仅作对照；真实机制是条数只增不减，见 bookRatchet',
    } : null,
    // 批命直写的真实期望：失败只替换一条，条数不变
    bookRatchet: d.ratchet ? {
      ok: d.ratchet.ok,
      why: d.ratchet.why,
      pages: d.ratchet.pages,
      p50: d.ratchet.p50,
      p90: d.ratchet.p90,
      cap: d.ratchet.cap,
      room: d.ratchet.room,
      mi: d.ratchet.mi,
      start: d.ratchet.start,
      need: d.ratchet.need,
      stock: ypPageStock(),
      // 未画押条数：画押的那条不会被顶掉，其余都可能被替换
      unlocked: d.base ? d.base.sk.filter(x => x.k !== d.base.lock).length : 0,
      // 只剩 1 条未画押时的边界警告（与 5.2 ⑦ 对应）
      unlockedWarn: (ypBookPlan(d.base) || {}).warn || '',
    } : null,
    // 底子路线建议（与 5.2 ⑥ 对应）：魂底子重合度与省下的高级残页
    baseAdv: (() => {
      // 复用同一套判定
      const a = ypBaseAdv();
      // 没底子
      if (!a) return null;
      // 返回
      return { soul: a.soul, soulOverlap: a.soulOverlap, soulPagesSaved: a.hi, upCost: a.upCost, recommend: a.soul ? a.soulOk : true };
    })(),
    plans: {
      sp: { on: YP.plans.has('sp'), spId: d.spId, soul: d.soul, need: d.essence },
      book: d.book.map(x => ({ key: x.key || x.k, name: ypKn(x.k), hasPage: x.has, needHi: x.needHi, onBase: x.cur })),
      lock: { on: YP.plans.has('lock'), pick: d.lock, jade: A.yao.jade, cinnabar: A.yao.cinnabar || 0 },
      synth: { on: YP.plans.has('synth'), ok: d.syn.ok, reason: d.syn.reason, cost: d.scost, candidates: d.cov.mats.length, autoNeeded: Math.max(0, ypT().length - 3) },
      fuse: { on: YP.plans.has('fuse'), p: d.p, mats: d.mats },
    },
    synthDetail: d.syn.best ? {
      ok: d.syn.ok,
      // true = 只是「最接近」的参考组合，不满足手选上限，不能当真执行
      near: !!d.syn.best.near,
      manualMax: 3,
      ids: d.syn.best.trio.map(s => s.id),
      auto: d.syn.best.auto,
      manual: d.syn.best.manual,
      autoCount: d.syn.best.auto.length,
      manualCount: d.syn.best.manual.length,
      unionSize: new Set(d.syn.best.trio.flatMap(m => m.sk.map(x => x.k))).size,
      candidates: A.yao.pot.filter(s => !s.keep && !s.bind && !(typeof yaoIsSoul === 'function' && yaoIsSoul(s)) && ypRaceOk(s)).length,
      spId: d.syn.best.spId,
    } : { ok: false, reason: d.syn.reason },
    combo,
    reasons: ypReasons(d),
    history: YP.trace.slice(-20),
    lastResult: YP.result ? { id: YP.result.child.id, matched: YP.result.matched, reason: YP.result.reason, attempts: YP.result.attempts, missing: YP.result.missing } : null,
    rootCause: 'v2.2.0–v2.4.1 的六处判定修正（单步 p=0 短路、并集覆盖只是必要条件、平手按池最小、批命优先、modVersion 硬编码、话术与 near 标记）已移入 docs/炼妖方案说明 的版本历史，本字段不再重复长文。',
  };
}
// 导出诊断：优先写日志目录 → 下载 → 剪贴板
function ypDiagSave() {
  // 内容
  const text = JSON.stringify(ypDiag(), null, 2);
  // 文件名
  const name = 'yao_diag_' + ypStamp() + '.json';
  // 落地说明
  let where = '';
  // 1. 直接写 %APPDATA%\IdleAbyssPrincesses\logs
  try {
    // 取 require
    const req = typeof require === 'function' ? require : (typeof window !== 'undefined' && window.require ? window.require : null);
    // 有 node 能力
    if (req && typeof process !== 'undefined' && process.env) {
      // 模块
      const fs = req('fs'), path = req('path'), os = req('os');
      // 应用目录
      const root = process.env.APPDATA || path.join(os.homedir(), 'AppData', 'Roaming');
      // 日志目录
      const dir = path.join(root, 'IdleAbyssPrincesses', 'logs');
      // 建目录
      fs.mkdirSync(dir, { recursive: true });
      // 文件路径
      const file = path.join(dir, name);
      // 写文件
      fs.writeFileSync(file, text, 'utf8');
      // 记录位置
      where = '已写入 ' + file;
    }
  } catch (e) {
    // 写不了就走下一步
    where = '';
  }
  // 2. Blob 下载
  if (!where) {
    try {
      // 内容
      const blob = new Blob([text], { type: 'application/json' });
      // 临时地址
      const url = URL.createObjectURL(blob);
      // 造链接
      const a = document.createElement('a');
      // 指向内容
      a.href = url;
      // 文件名
      a.download = name;
      // 挂上再点
      document.body.appendChild(a);
      // 触发下载
      a.click();
      // 摘掉
      if (a.remove) a.remove(); else document.body.removeChild(a);
      // 释放
      setTimeout(() => URL.revokeObjectURL(url), 4000);
      // 记录位置
      where = '已下载到系统下载目录：' + name;
    } catch (e) {
      // 下载不行就下一步
      where = '';
    }
  }
  // 3. 剪贴板
  if (!where) {
    try {
      // 剪贴板
      const nav = typeof navigator !== 'undefined' ? navigator : null;
      // 新 API
      if (nav && nav.clipboard && nav.clipboard.writeText) nav.clipboard.writeText(text);
      // 老 API
      else {
        // 临时文本框
        const ta = document.createElement('textarea');
        // 内容
        ta.value = text;
        // 挂上
        document.body.appendChild(ta);
        // 选中
        ta.select();
        // 复制
        document.execCommand('copy');
        // 摘掉
        if (ta.remove) ta.remove(); else document.body.removeChild(ta);
      }
      // 记录
      where = '已复制到剪贴板（' + name + '），请粘贴保存';
    } catch (e) {
      // 全都不行
      where = '导出失败：' + ((e && e.message) || e);
    }
  }
  // 记到状态里
  YP.diag = where;
  // 说明
  YP.note = where;
  // 颜色
  YP.noteKind = where.indexOf('导出失败') === 0 ? 'bad' : 'good';
  // 重画
  ypRender();
}

// 方案行
function ypPlanRow(id, name, badge, desc) {
  // 是否勾选
  const on = YP.plans.has(id);
  // 返回
  return `<div class="plan${on ? '' : ' off'}"><div class="t"><label class="sw"><input type="checkbox" data-yp="plan" data-v="${id}"${on ? ' checked' : ''}> ${name}</label>${badge}</div><div class="d">${desc}</div></div>`;
}
