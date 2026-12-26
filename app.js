/* Browser Pareto explorer: source-of-truth datasets are built by web/build_site.py. */
'use strict';
const $=id=>document.getElementById(id);
const palette={'OpenAI':'#198c75','Anthropic':'#db8655','Google':'#588bc6','Microsoft':'#a576d1','GitHub':'#825bdf','xAI':'#718c9d','Alibaba':'#c49c40','DeepSeek':'#d06565','Moonshot AI':'#c55f96','MiniMax':'#b58645','Z.ai':'#be6565','ByteDance':'#ce8552'};
const $ns='http://www.w3.org/2000/svg';
let publicDB=null, privateDB=null, privateView=false;
const CODING_AGENTS=['All','Copilot','Kiro','Claude Code','Codex'];
let codexRunsOnly=false;
let db=null, platform='All', chartId='', chosen=new Set(), expanded=new Set(), labelMode='on', bounds=null, limits=null, costScale='linear', sidebarWidth=275, sidebarHidden=false, sidebarScroll=0;
let rangeMode='pareto', pointMode='all', paretoLabelsOnly=false, sweetSpotEnabled=false, autoBounds=null, draggingAxis=false, previewFrame=0, lastPreviewAt=0;
let showReferences=true,benchmarkIntent=null;
const versionPreferences=new Map();
const costDecimals=x=>Math.abs(x)<1e-9?0:Math.abs(x)<0.1?3:2;
const money=x=>'$'+Number(x).toLocaleString('en-US',{maximumFractionDigits:costDecimals(x),minimumFractionDigits:0});
const shortCost=x=>Number(Number(x).toFixed(costDecimals(x)));
const pct=x=>Number(x).toLocaleString('en-US',{maximumFractionDigits:1});
const fmt=x=>Number(x).toLocaleString('en-US',{maximumFractionDigits:2});
const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;','"':'&quot;',"'":'&#39;'}[c]));
const key=m=>m.provider+'\0'+m.model;
const vendorCompare=(a,b)=>a.localeCompare(b);
const familyRanks={
 OpenAI:['astra','sol','terra','luna','codex','nano','mini'],
 Anthropic:['fable','opus','sonnet','haiku'],
 Google:['neon','argon','carbon','hydrogen','pro','flash','nano'],
 Microsoft:['mai code','mai code flash'],
 GitHub:['fusion']
};
function modelSortInfo(m){
 const name=m.model.toLowerCase().replace(/-/g,' ');
 const family=(familyRanks[m.provider]||[]).filter(f=>name.includes(f)).sort((a,b)=>b.length-a.length)[0];
 const rank=family?(familyRanks[m.provider].indexOf(family)):999;
 const version=name.match(/\d+(?:\.\d+)*/)?.[0]?.split('.').map(Number)||[];
 const fallback=name.replace(/\d+(?:\.\d+)*/g,'').replace(/\s+/g,' ').trim();
 return {rank,family:family||fallback,version};
}
function modelCompare(a,b){
 const v=vendorCompare(a.provider,b.provider);if(v)return v;
 const x=modelSortInfo(a),y=modelSortInfo(b);
 const f=x.rank-y.rank||x.family.localeCompare(y.family);if(f)return f;
 for(let i=0;i<Math.max(x.version.length,y.version.length);i++){const d=(y.version[i]||0)-(x.version[i]||0);if(d)return d}
 return a.model.localeCompare(b.model,undefined,{numeric:true});
}
const pinnedLegend=new Set();
// Leave all models in data.json for price/promotion monitoring, but only
// show models with valid benchmark score and task cost in the filter tree.
const scoredModelCache=new Map();
function eligibleScoredKeys(){
 if(!scoredModelCache.has(platform)){
  const keys=new Set();
  for(const c of charts())for(const p of c.points){
   if(Number.isFinite(p.score)&&Number.isFinite(p.cost))keys.add(key(p));
  }
  scoredModelCache.set(platform,keys);
 }
 return scoredModelCache.get(platform);
}
function publiclyScored(m){return Boolean(publicDB?.charts.some(c=>c.platforms?.includes(platform)&&c.points.some(p=>key(p)===key(m))));}
function privateCatalogEntry(m){if(!privateView)return false;const pub=publicDB.catalog.find(x=>key(x)===key(m));const a=m.platforms?.[platform],b=pub?.platforms?.[platform];return !publiclyScored(m)||!b||JSON.stringify(a?.rate)!==JSON.stringify(b.rate)||a?.status!==b.status;}
// Derived views keep the original cross-agent dataset intact. A reference is
// a measured result from another harness, never an estimated native score.
const indexViewCache=new WeakMap();
const indexViewId=(agent,c)=>'agent_index_'+agent.toLowerCase().replace(/[^a-z0-9]+/g,'_')+'_'+String(c.version).replace(/[^a-z0-9]+/gi,'_');
const nativeIndexHarness=(agent,p)=>({
 Copilot:['github copilot','github copilot cli','copilot cli','copilot-cli'],
 Kiro:['kiro','kiro cli','kiro-cli'],
 'Claude Code':['claude code','claude-code'],
 Codex:['codex','codex cli','codex-cli','openai codex','openai codex cli']
}[agent]||[]).includes(String(p.harness||'').trim().toLowerCase());
const variantKey=p=>key(p)+'\0'+String(p.effort||'default').toLowerCase();
function eligibleReferenceModel(m,agent){
 const info=m.platforms?.[agent];
 return !!info&&!/historical|retired|end of life|\beol\b|deprecated|unverified/i.test(info.status||'');
}
function indexViews(dataset,agent,locked=false){
 if(agent==='All')return [];
 let cache=indexViewCache.get(dataset);if(!cache){cache=new Map();indexViewCache.set(dataset,cache)}
 const tag=agent+'|'+locked;if(cache.has(tag))return cache.get(tag);
 const allowed=new Set(dataset.catalog.filter(m=>eligibleReferenceModel(m,agent)).map(key));
 const views=(locked?dataset.locked_charts||[]:dataset.charts).filter(c=>c.benchmark==='AA Coding Agent Index'&&c.platforms.includes('All')).flatMap(c=>{
  if(locked)return [{...c,id:indexViewId(agent,c),reference_source_id:c.id,platforms:[agent],agent_index:true,models:(c.models||[]).filter(m=>allowed.has(key(m))),private:true,locked:true,points:[],label:c.benchmark+' v'+c.version}];
  const measured=c.points.filter(p=>Number.isFinite(p.score)&&Number.isFinite(p.cost)&&(!p.measurement_version||String(p.measurement_version)===String(c.version)));
  const native=measured.filter(p=>nativeIndexHarness(agent,p));
  const nativeVariants=new Set(native.map(variantKey));
  const refs=measured.filter(p=>!nativeIndexHarness(agent,p)&&allowed.has(key(p))&&!nativeVariants.has(variantKey(p))).map(p=>({...p,reference:true,reference_for:agent}));
  if(!native.length&&!refs.length)return [];
  return [{...c,id:indexViewId(agent,c),reference_source_id:c.id,platforms:[agent],agent_index:true,separate_agents:true,points:[...native.map(p=>({...p,reference:false})),...refs],coverage_note:'Solid: measured in '+agent+'. Hollow: same-version result in another agent for an available model, not measured in '+agent+'. Reference values and original costs are excluded from Pareto and Sweet Spot.'}];
 });
 cache.set(tag,views);return views;
}
function indexNativeKeys(){return new Set(charts().filter(c=>c.agent_index).flatMap(c=>c.points.filter(p=>!p.reference).map(key)))}
function referenceLabel(p){if(p.members)return 'Reference mean ('+p.members.length+' measured results; not '+p.reference_for+')';return p.reference?'Reference ('+p.harness+'; not '+p.reference_for+')':'Measured in '+p.harness}
function seriesLabel(p,c){return p.model+(c.separate_agents&&!c.agent_index&&p.harness?' / '+p.harness:'')}
function catalogs(){const keys=eligibleScoredKeys(),native=indexNativeKeys();return db.catalog.filter(m=>(m.platforms?.[platform]||native.has(key(m)))&&keys.has(key(m)));}
function crossAgentBenchmark(benchmark,version){return benchmark.startsWith('Harness Hub ')||benchmark==='AA Coding Agent Index'||benchmark==='Terminal-Bench 4.1 per trial'||(benchmark==='Terminal-Bench'&&String(version)==='4.1')}
function platformMeasurement(benchmark,agent,p){
 if(agent==='All'){const h=String(p.harness||'').trim().toLowerCase();return !!h&&!['unspecified','unknown','benchmark reference'].includes(h)&&!['not specified','model evaluation','release comparison','third-party snapshot'].some(x=>h.includes(x));}
 if(benchmark.startsWith('Harness Hub ')||['AA Coding Agent Index','Terminal-Bench 4.1 per trial'].includes(benchmark))return false;
 const h=String(p.harness||'').trim().toLowerCase();
 if(benchmark==='AA Intelligence Index')return ['','aa model evaluation','aa model evaluation; not platform-native','official aa model evaluation (not platform-native)'].includes(h);
 if(agent==='Copilot'&&['DeepSWE','Terminal-Bench'].includes(benchmark)&&h==='github benchmarks (third-party snapshot)')return true;
 return ({Copilot:['github copilot','github copilot cli','copilot cli','copilot-cli'],Kiro:['kiro','kiro cli','kiro-cli'],'Claude Code':['claude code','claude-code'],Codex:['codex','codex cli','codex-cli']}[agent]||[]).includes(h);
}
function enforceAgentScope(d){
 d.charts=d.charts.flatMap(c=>c.platforms.flatMap(agent=>{
  if(crossAgentBenchmark(c.benchmark,c.version)!==(agent==='All'))return [];
  const points=c.points.filter(p=>platformMeasurement(c.benchmark,agent,p));
  if(!points.length)return [];
  return [{...c,platforms:[agent],points,separate_agents:agent==='All'}];
 }));
 return d;
}
function charts(){const available=[...db.charts.filter(c=>c.platforms?.includes(platform)),...indexViews(db,platform)];const locked=[...(publicDB.locked_charts||[]).filter(c=>c.platforms?.includes(platform)).map(c=>({...c,private:true,locked:true,points:[],label:`${c.benchmark} v${c.version}`})),...indexViews(publicDB,platform,true)].filter(c=>!available.some(a=>a.id===c.id));return privateView&&available.length?available:[...available,...locked];}
function chart(){return charts().find(c=>c.id===chartId)||charts()[0];}
// Historical measurements stay immutable; only documented model-cost discounts
// with an explicit undiscounted benchmark baseline may change plotted costs.
let priceView='current';
const pricePointCache=new WeakMap();
function pricingDay(){const parts=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Taipei',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date());const part=t=>parts.find(p=>p.type===t).value;return part('year')+'-'+part('month')+'-'+part('day')}
function platformPromos(){return (db.promos||[]).filter(p=>platform==='All'?(p.platform||'Copilot')==='Copilot'&&p.label==='Copilot Fusion':(p.platform||'Copilot')===platform)}
function promotionFor(model){return platformPromos().find(p=>p.models?.includes(model)||p.label===model)}
function promoState(p,day=pricingDay()){
 if(p.regular_from&&day>=p.regular_from||p.until&&day>p.until)return 'expired';
 if(p.start&&day<p.start)return 'upcoming';
 return p.until?'active':'conditional';
}
// Only apply a uniform task-cost discount to a documented regular-price basis.
// AA Coding Agent Index and the official Terminal-Bench 4.1 Fusion result use
// list API rates (GitHub's 2026-12-04 comparison); historic pre-adjusted rows
// explicitly carry their original estimate. Other billing schemes are not inferred.
function canAdjustPoint(p,promo,c){
 if(p.reference||!promo||p.model!=='Copilot Fusion'||!Number.isFinite(p.base_cost)||p.base_cost<0)return false;
 if(p.discount<1&&platform!=='All')return true;
 if(!['github copilot','github copilot cli','copilot cli','copilot-cli'].includes(String(p.harness||'').trim().toLowerCase()))return false;
 const source=String(p.source||'');
 return (c.benchmark==='AA Coding Agent Index'&&['2.0','2.1'].includes(String(c.version))&&source.startsWith('https://artificialanalysis.ai/'))||
 (['Terminal-Bench','Terminal-Bench 4.1 per trial'].includes(c.benchmark)&&String(c.version)==='4.1'&&(source.startsWith('https://www.tbench.ai/')||source.startsWith('https://github.com/harbor-framework/terminal-bench/')));
}
function effectivePoint(p,promo,mode,day,c){
 if(!canAdjustPoint(p,promo,c)||mode==='snapshot')return p;
 const factor=mode==='current'&&promoState(promo,day)==='active'?(promo.factor??p.discount):1;
 if(!Number.isFinite(factor)||factor<=0||factor>1)return p;
 return {...p,cost:p.base_cost*factor,discount:factor};
}
function isCodexRun(harness){return ['codex','codex cli','openai codex','openai codex cli'].includes(String(harness||'').trim().toLowerCase().replaceAll('-',' '));}
// Aggregate only borrowed measurements of the same exact model and effort.
// All-agent charts and native measurements remain individual measured results.
function aggregateReferences(points){
 const refs=new Map(),out=[];
 for(const p of points){if(!p.reference){out.push(p);continue}const k=variantKey(p);if(!refs.has(k))refs.set(k,[]);refs.get(k).push(p)}
 for(const members of refs.values()){
  if(members.length===1){out.push(members[0]);continue}
  const mean=field=>members.reduce((sum,p)=>sum+Number(p[field]),0)/members.length;
  out.push({...members[0],score:mean('score'),cost:mean('cost'),base_cost:mean('cost'),harness:'Reference mean',discount:1,members});
 }
 return out;
}
function rawPoints(points){return points.flatMap(p=>p.members||[p]);}
function viewPoints(){
 const c=chart(),day=pricingDay(),stamp=priceView+'|'+platform+'|'+day+'|'+codexRunsOnly;
 const cached=pricePointCache.get(c);if(cached?.stamp===stamp)return cached.points;
 const measured=(codexRunsOnly?c.points.filter(p=>isCodexRun(p.harness)):c.points).map(p=>effectivePoint(p,promotionFor(p.model),priceView,day,c));
 const points=c.agent_index?aggregateReferences(measured):measured;
 pricePointCache.set(c,{stamp,points});return points;
}
function scored(){return viewPoints().filter(p=>chosen.has(key(p)));}
function priceTerms(p){
 const state=promoState(p),period=p.regular_from?'regular rates from '+p.regular_from:p.until?'through '+p.until:'no offer end date published';
 return p.discount+' · '+period+' · '+state+(p.detail?' · '+p.detail:'');
}
function pointPriceNote(p){
 const offer=promotionFor(p.model);if(!offer)return '';
 if(canAdjustPoint(p,offer,chart()))
  return 'Regular estimate '+money(p.base_cost)+' · '+(p.discount<1?'−'+fmt((1-p.discount)*100)+'% applied':'No discount applied')+' · '+priceTerms(offer)+(priceView==='snapshot'?' · Historical estimate':'');
 return priceTerms(offer)+' · Not applied to the plotted reference cost';
}
function rateText(r){
 if(!r)return 'Unknown';
 return [r.input,r.cached_input,r.output].map(x=>x==null?'—':money(x)).join(' / ');
}
function renderPromotions(){
 const el=$('promo-line');el.replaceChildren();
 const offers=platformPromos();
 for(const offer of offers){
  const row=document.createElement('div');const link=sourceLink({label:offer.label,url:offer.source});
  row.append(link,document.createTextNode(': '+priceTerms(offer)));
  for(const [model,r] of Object.entries(offer.rates||{})){
   const line=document.createElement('small');line.style.display='block';line.textContent=model+' — promo '+rateText(r.promotional)+'; regular '+rateText(r.regular)+' USD/M (input / cached input / output)';row.append(line);
  }
  if(offer.expiry_source)row.append(document.createTextNode(' · '),sourceLink({label:'Credit expiry terms',url:offer.expiry_source}));
  el.append(row);
 }
 if(!offers.length)el.textContent='No verified promotional terms for this version.';
}
function visible(){
 const base=scored(), unique=new Set(frontier(base));
 return base.filter(p=>(showReferences||!p.reference)&&(pointMode==='all'||unique.has(p))&&p.cost>=bounds.xmin-1e-8&&p.cost<=bounds.xmax+1e-8&&p.score>=bounds.ymin-1e-8&&p.score<=bounds.ymax+1e-8);
}
function newestFirst(a,b){return String(b.snapshot).localeCompare(String(a.snapshot))||Number(Boolean(b.coverage_default))-Number(Boolean(a.coverage_default))||String(b.version).localeCompare(String(a.version),undefined,{numeric:true})||String(a.id).localeCompare(String(b.id))}
function latestChart(list){const available=list.filter(c=>!c.locked);return [...(available.length?available:list)].sort(newestFirst)[0]}
function preferredChart(benchmark,version){const siblings=charts().filter(c=>c.benchmark===benchmark);const wanted=versionPreferences.get(benchmark)??version;return siblings.find(c=>String(c.version)===String(wanted))||latestChart(siblings)}
function defaultChart(){const list=charts().filter(c=>!c.locked);return latestChart(list.filter(c=>c.benchmark===(platform==='All'?'AA Coding Agent Index':'AA Intelligence Index')))||latestChart(list.filter(c=>c.benchmark===list[0]?.benchmark))||latestChart(charts())}
function setAutoRangeFromSelection(){rangeReset();}
function numericEquals(a,b){return Math.abs(a-b)<=Math.max(1e-6,Math.abs(b)*1e-6)}
const preferenceKey='coding-agent-pareto.sidebar.v1';
const mobileLayout=matchMedia('(max-width:780px)');
let mobileSidebarHidden=true;
const exclusionKey='coding-agent-pareto.model-exclusions.v1';
// Browser URL records the shared view; excluded model choices stay private in localStorage.
function getExclusions(){try{const v=JSON.parse(localStorage.getItem(exclusionKey)||'{}');return new Set(v[platform]||[])}catch{return new Set()}}
function saveExclusions(){try{const all=JSON.parse(localStorage.getItem(exclusionKey)||'{}');all[platform]=catalogs().filter(m=>!chosen.has(key(m))).map(key);localStorage.setItem(exclusionKey,JSON.stringify(all))}catch{}}
// Only nondefault choices become URL parameters. A clean homepage is always the latest version.
function writeQuery(){
 if(!db||!location.protocol.startsWith('http'))return;
 const q=new URLSearchParams(),defaultPlatform='All';
 const defaultForPlatform=defaultChart();
 const c=chart();
 if(platform!==defaultPlatform)q.set('agent',platform);
 if(platform==='All'&&codexRunsOnly)q.set('harness','Codex');
 if(c.benchmark!==defaultForPlatform?.benchmark||codexRunsOnly)q.set('benchmark',c.benchmark);
 if(c.id!==latestChart(charts().filter(x=>x.benchmark===c.benchmark))?.id)q.set('version',c.version);
 if(c.locked){const qs=q.toString();history.replaceState(null,'',location.pathname+(qs?'?'+qs:'')+location.hash);return;}
 if(costScale!=='linear')q.set('scale',costScale);
 if(labelMode!=='on')q.set('labels','off');
 if(rangeMode!=='pareto')q.set('range',rangeMode);
 if(pointMode!=='all')q.set('points',pointMode);
 if(paretoLabelsOnly)q.set('paretoLabels','1');
 if(sweetSpotEnabled)q.set('sweetSpot','1');
 if(priceView!=='current')q.set('price',priceView);
 if(!showReferences)q.set('references','off');
 for(const a of ['x','y'])for(const side of ['min','max']){
   const field=a+side,v=bounds[field],d=autoBounds[field];
   if(!numericEquals(v,d))q.set(field,String(Number(v.toPrecision(6))));
 }
 const qs=q.toString();history.replaceState(null,'',location.pathname+(qs?'?'+qs:'')+location.hash);
}
function restoreQuery(q){
 codexRunsOnly=platform==='All'&&q.get('harness')==='Codex';
 const legacy=q.get('snapshot');const target=charts().find(c=>c.id===(db.chart_aliases?.[legacy]||legacy)||c.reference_source_id===(db.chart_aliases?.[legacy]||legacy)&&!!legacy)||
     (q.has('version')?charts().find(c=>c.benchmark===(q.get('benchmark')||chart()?.benchmark)&&String(c.version)===q.get('version')):null)||
     (q.has('benchmark')?latestChart(charts().filter(c=>c.benchmark===q.get('benchmark'))):null);
 if(target){chartId=target.id;renderVersionOptions();}
 benchmarkIntent=q.get('benchmark')||chart()?.benchmark||null;
 if(q.has('version')&&chart()?.benchmark)versionPreferences.set(chart().benchmark,q.get('version'));
 showReferences=q.get('references')!=='off';
 costScale=q.get('scale')==='log'?'log':'linear';
 document.querySelector(`input[name="cost-scale"][value="${costScale}"]`).checked=true;
 rangeMode=q.get('range')==='all'?'all':'pareto';$('range-mode').checked=rangeMode==='pareto';
 pointMode=q.get('points')==='pareto'?'pareto':'all';$('point-mode').checked=pointMode==='pareto';
 labelMode=(q.get('labels')==='off'||q.get('labels')==='none')?'none':'on';$('label-mode').checked=labelMode==='on';
 paretoLabelsOnly=q.get('paretoLabels')==='1';$('pareto-labels').checked=paretoLabelsOnly;
 sweetSpotEnabled=q.get('sweetSpot')==='1';
 priceView=['regular','snapshot'].includes(q.get('price'))?q.get('price'):'current';
 rangeReset();
 if(chart().locked){renderAll();writeQuery();return;}
 for(const side of ['min','max'])for(const a of ['x','y']){
  const field=a+side,v=Number(q.get(field));if((field==='xmin'&&costScale==='linear')||!q.has(field)||!Number.isFinite(v))continue;
  bounds[field]=Math.max(limits[a+'min'],Math.min(limits[a+'max'],v));
 }
 if(bounds.xmin>=bounds.xmax||bounds.ymin>=bounds.ymax)rangeReset();
 syncAxisInputs();renderAll();writeQuery();
}

function restoreSidebar(){try{const v=JSON.parse(localStorage.getItem(preferenceKey)||'{}');sidebarWidth=Math.min(620,Math.max(210,Number(v.width)||275));sidebarHidden=Boolean(v.hidden);sidebarScroll=Math.max(0,Number(v.scroll)||0)}catch{}applySidebar()}
function applySidebar(){const layout=$('layout'),hidden=mobileLayout.matches?mobileSidebarHidden:sidebarHidden;layout.style.setProperty('--sidebar-width',sidebarWidth+'px');layout.classList.toggle('sidebar-hidden',hidden);$('show-filters').hidden=!hidden;$('show-filters').setAttribute('aria-expanded',String(!hidden));$('hide-filters').textContent=mobileLayout.matches?'Close':'◀';$('sidebar-resizer').setAttribute('aria-valuenow',String(sidebarWidth));}
function storeSidebar(){try{localStorage.setItem(preferenceKey,JSON.stringify({width:sidebarWidth,hidden:sidebarHidden,scroll:sidebarScroll}))}catch{}}
function bindSidebar(){restoreSidebar();let scrollTimer;$('filters').addEventListener('scroll',()=>{clearTimeout(scrollTimer);scrollTimer=setTimeout(()=>{sidebarScroll=$('filters').scrollTop;storeSidebar()},120)});$('hide-filters').addEventListener('click',()=>{if(mobileLayout.matches)mobileSidebarHidden=true;else sidebarHidden=true;applySidebar();storeSidebar();renderContent();if(mobileLayout.matches)$('show-filters').focus({preventScroll:true})});$('show-filters').addEventListener('click',()=>{if(mobileLayout.matches)mobileSidebarHidden=false;else sidebarHidden=false;applySidebar();storeSidebar();renderContent()});mobileLayout.addEventListener('change',()=>{applySidebar();renderContent()});const grip=$('sidebar-resizer');let startX=0,startW=0;
 grip.addEventListener('pointerdown',e=>{if(matchMedia('(max-width:780px)').matches)return;startX=e.clientX;startW=sidebarWidth;grip.setPointerCapture(e.pointerId);grip.classList.add('dragging')});
 grip.addEventListener('pointermove',e=>{if(!grip.hasPointerCapture(e.pointerId))return;sidebarWidth=Math.min(620,Math.max(210,startW+e.clientX-startX));applySidebar()});
 grip.addEventListener('pointerup',e=>{if(grip.hasPointerCapture(e.pointerId))grip.releasePointerCapture(e.pointerId);grip.classList.remove('dragging');storeSidebar();renderContent()});
 grip.addEventListener('keydown',e=>{if(e.key==='ArrowLeft'||e.key==='ArrowRight'){e.preventDefault();sidebarWidth=Math.min(620,Math.max(210,sidebarWidth+(e.key==='ArrowRight'?20:-20)));applySidebar();storeSidebar()}});
}
function scaleValue(a,v){return a==='x'&&costScale==='log'?Math.log10(Math.max(v,limits.xmin)):v}
function unscaleValue(a,v){return a==='x'&&costScale==='log'?10**v:v}
function logFloor(){
 const ps=rawPoints(scored()).filter(p=>p.cost>0);const all=ps.length?ps:rawPoints(viewPoints()).filter(p=>p.cost>0);
 return Math.max(0.000001,Math.min(...all.map(p=>p.cost))*.93);
}
function rangeReset(){
 if(chart().locked){limits={xmin:costScale==='log'?.001:0,xmax:1,ymin:0,ymax:100};bounds={...limits};autoBounds={...bounds};return;}
 const all=viewPoints();const selected=scored();
 if(!all.length){limits={xmin:costScale==='log'?.001:0,xmax:1,ymin:0,ymax:100};bounds={...limits};autoBounds={...bounds};syncAxisInputs();return;}
 const costs=rawPoints(all).map(p=>p.cost).filter(x=>x>0),scores=rawPoints(all).map(p=>p.score);
 const costHigh=Math.max(1,...costs),scoreLow=Math.min(...scores),scoreHigh=Math.max(...scores);
 limits={xmin:costScale==='log'?logFloor():0,xmax:Number((costHigh*1.07).toPrecision(6)),ymin:0,ymax:100};
 const base=selected.length?selected:all;
 const native=frontier(base);
 // Reference points never enlarge a native Pareto viewport. Where there is no
 // native result, use the reference envelope only to position the viewport,
 // never to create a native frontier. Visibility toggles don't recalculate axes.
 const viewportFront=native.length?native:upperFrontier(base);
 const focus=rangeMode==='pareto'&&viewportFront.length?viewportFront:rawPoints(base);
 const fcost=focus.map(p=>p.cost),fscores=focus.map(p=>p.score);
 const lo=Math.min(...fcost),hi=Math.max(...fcost),ys=Math.min(...fscores),yh=Math.max(...fscores);
 const costSpan=Math.max(hi-lo,hi*.02,.01);const ySpan=Math.max(yh-ys,2);
 let xmin=costScale==='log'?Math.max(limits.xmin,lo/(10**.06)):0;
 let xmax=Math.min(limits.xmax,hi+costSpan*.045);
 if(xmax-xmin<.00001)xmax=Math.min(limits.xmax,xmin+.01);
 bounds={xmin,xmax,ymin:Math.max(0,Math.floor(ys-ySpan*.07)),ymax:Math.min(100,Math.ceil(yh+ySpan*.07))};
 autoBounds={...bounds};syncAxisInputs();
}
function syncAxisInputs(){if(costScale==='linear')bounds.xmin=0;const fixed=costScale==='linear'||Boolean(chart()?.locked);for(const id of ['x-min','x-min-value','x-min-grip']){$(id).disabled=fixed;$(id).title=costScale==='linear'?'Linear cost axis starts at $0':'';}for(const a of ['x','y']){
  const min=scaleValue(a,limits[a+'min']),max=scaleValue(a,limits[a+'max']),step=a==='x'&&costScale==='log'?0.001:a==='x'?Math.max(.001,(max-min)/2000):.1;
  for(const side of ['min','max']){const slider=$(a+'-'+side);slider.min=min;slider.max=max;slider.step=step;slider.value=scaleValue(a,bounds[a+side]);$(a+'-'+side+'-value').value=a==='x'?shortCost(bounds[a+side]):Number(bounds[a+side].toFixed(1));}
  const span=Math.max(1e-9,max-min),lo=100*(scaleValue(a,bounds[a+'min'])-min)/span,hi=100*(scaleValue(a,bounds[a+'max'])-min)/span;
  $(a+'-dual').style.setProperty('--lo',Math.max(0,Math.min(100,lo))+'%');$(a+'-dual').style.setProperty('--hi',Math.max(0,Math.min(100,hi))+'%');
  for(const side of ['min','max']){const g=$(a+'-'+side+'-grip');g.setAttribute('aria-valuemin',String(limits[a+'min']));g.setAttribute('aria-valuemax',String(limits[a+'max']));g.setAttribute('aria-valuenow',String(Number(bounds[a+side].toPrecision(7))));g.setAttribute('aria-valuetext',a==='x'?money(bounds[a+side]):fmt(bounds[a+side])+' percent');}
 }}
function updateRangeReadout(){
 $('axis-summary').textContent=`${money(bounds.xmin)}–${money(bounds.xmax)} (${costScale}) · ${pct(bounds.ymin)}–${pct(bounds.ymax)}%`;
}
function queueGraphPreview(){
 if(previewFrame)return;
 previewFrame=requestAnimationFrame(now=>{
   previewFrame=0;
   if(now-lastPreviewAt<40)return;
   lastPreviewAt=now;
   graph(visible());updateRangeReadout();
 });
}
function commitAxisChange(){draggingAxis=false;renderContent();writeQuery();}
function bindAxes(){for(const a of ['x','y'])for(const side of ['min','max']){
 const number=$(a+'-'+side+'-value'),grip=$(a+'-'+side+'-grip');let pointerActive=false;
 const on=(value,drag=false)=>{if(chart()?.locked||(a==='x'&&side==='min'&&costScale==='linear'))return;let n=Number(value);if(!Number.isFinite(n))return;
  const minimum=scaleValue(a,limits[a+'min']),maximum=scaleValue(a,limits[a+'max']);
  let v=Math.max(minimum,Math.min(maximum,scaleValue(a,n)));
  const minGap=a==='y'?.1:Math.max((maximum-minimum)*0.0001,0.000001);
  if(side==='min')v=Math.min(v,scaleValue(a,bounds[a+'max'])-minGap);
  else v=Math.max(v,scaleValue(a,bounds[a+'min'])+minGap);
  bounds[a+side]=unscaleValue(a,Math.max(minimum,Math.min(maximum,v)));
  if(drag){draggingAxis=true;syncAxisInputs();queueGraphPreview();}
  else{syncAxisInputs();commitAxisChange();}
 };
 number.addEventListener('change',()=>on(number.value));
 const pointerValue=e=>{const box=$(a+'-dual').getBoundingClientRect();let f=a==='x'||mobileLayout.matches?(e.clientX-box.left)/box.width:(box.bottom-e.clientY)/box.height;
   f=Math.max(0,Math.min(1,f));return unscaleValue(a,scaleValue(a,limits[a+'min'])+f*(scaleValue(a,limits[a+'max'])-scaleValue(a,limits[a+'min'])))};
 grip.addEventListener('pointerdown',e=>{if(grip.disabled)return;pointerActive=true;grip.setPointerCapture(e.pointerId);on(pointerValue(e),true);e.preventDefault()});
 grip.addEventListener('pointermove',e=>{if(pointerActive)on(pointerValue(e),true)});
 grip.addEventListener('pointerup',e=>{if(!pointerActive)return;pointerActive=false;if(grip.hasPointerCapture(e.pointerId))grip.releasePointerCapture(e.pointerId);commitAxisChange()});
 grip.addEventListener('pointercancel',()=>{if(pointerActive){pointerActive=false;commitAxisChange()}});
 grip.addEventListener('keydown',e=>{const d=a==='x'?Math.max(.001,(limits.xmax-limits.xmin)/100):1;let n=bounds[a+side];
 if(e.key==='Home')n=limits[a+'min'];else if(e.key==='End')n=limits[a+'max'];
 else if(e.key==='ArrowLeft'||e.key==='ArrowDown')n=costScale==='log'&&a==='x'?n/1.2:n-d;
 else if(e.key==='ArrowRight'||e.key==='ArrowUp')n=costScale==='log'&&a==='x'?n*1.2:n+d;
 else return;e.preventDefault();on(n)});
 }}
function setCostScale(mode,skipQuery=false){if(!['log','linear'].includes(mode))return;costScale=mode;
 document.querySelector(`input[name="cost-scale"][value="${mode}"]`).checked=true;
 $('scale-explainer').textContent=mode==='log'?'Logarithmic: equal distance represents equal cost ratios.':'Linear: starts at $0; equal distance represents equal USD costs.';
 rangeReset();renderContent();if(!skipQuery)writeQuery();
}
function resolvePlatform(q){
 const b=q.get('benchmark'),legacy=q.get('snapshot'),target=db.chart_aliases?.[legacy]||legacy;
 if(q.get('harness')!=='Codex'&&b==='AA Coding Agent Index'&&CODING_AGENTS.includes(q.get('agent')))return q.get('agent');
 if(q.get('harness')==='Codex'||(b&&[...db.charts,...(db.locked_charts||[])].some(c=>c.benchmark===b&&c.platforms.includes('All')&&(!q.has('version')||String(c.version)===q.get('version')))))return 'All';
 if(b==='AA Coding Agent Index'||b==='Terminal-Bench 4.1 per trial'||(b==='Terminal-Bench'&&q.get('version')==='4.1')||(target&&[...db.charts,...(db.locked_charts||[])].some(c=>c.id===target&&c.platforms.includes('All'))))return 'All';
 return CODING_AGENTS.includes(q.get('agent'))?q.get('agent'):'All';
}
function choosePlatform(name,skipQuery=false){if(!db||!CODING_AGENTS.includes(name))return;const previous=chart();const wanted=benchmarkIntent||previous?.benchmark;const previousVersion=previous?.benchmark===wanted?previous.version:undefined;if(!skipQuery&&!benchmarkIntent&&wanted)benchmarkIntent=wanted;if(name!==platform){pinnedLegend.clear();codexRunsOnly=false;}platform=name;
 if(!charts().length){platform='All';codexRunsOnly=false;}
 const excluded=getExclusions();chosen=new Set(catalogs().filter(m=>!excluded.has(key(m))).map(key));expanded=new Set();$('model-search').value='';
 document.querySelectorAll('.platform-btn').forEach(b=>{b.classList.toggle('active',b.dataset.platform===platform);b.setAttribute('aria-pressed',b.dataset.platform===platform?'true':'false');});
 $('platform-full').value=platform;$('platform-heading').textContent=platform==='Copilot'?'GitHub Copilot':platform==='All'?'All coding agents':platform;
 chartId=(skipQuery?defaultChart():preferredChart(wanted,previousVersion)||defaultChart()).id;renderBenchmarkOptions();rangeReset();renderAll();if(!skipQuery)writeQuery();requestAnimationFrame(()=>{$('filters').scrollTop=sidebarScroll});}
function renderTree(){const locked=Boolean(chart()?.locked);const treeModels=locked?(codexRunsOnly?[]:chart().models).map(m=>({...m,country:publicDB.catalog.find(x=>key(x)===key(m))?.country||'—'})):catalogs();const host=$('providers'),s=$('model-search').value.trim().toLowerCase(),oldScroll=$('filters').scrollTop;
 let prs=[...new Set(treeModels.map(m=>m.provider))].sort((a,b)=>a.localeCompare(b));
 host.replaceChildren(...prs.filter(pr=>{const models=treeModels.filter(m=>m.provider===pr);return !s||pr.toLowerCase().includes(s)||models.some(m=>m.model.toLowerCase().includes(s))}).map(pr=>{
  const models=treeModels.filter(m=>m.provider===pr).sort(modelCompare);const sel=locked?0:models.filter(m=>chosen.has(key(m))).length;
  const country=models[0]?.country||'Unknown';const section=document.createElement('section');section.className='company';
  const head=document.createElement('div');head.className='company-head';
  const exp=document.createElement('button');exp.className='expand';exp.type='button';exp.textContent=expanded.has(pr)?'▾':'▸';exp.setAttribute('aria-label','Expand '+pr);exp.addEventListener('click',()=>{expanded.has(pr)?expanded.delete(pr):expanded.add(pr);renderTree()});
  const chk=document.createElement('input');chk.type='checkbox';chk.disabled=locked;chk.checked=sel===models.length;chk.indeterminate=sel>0&&sel<models.length;chk.setAttribute('aria-label','All models for '+pr);chk.addEventListener('change',()=>{models.forEach(m=>chk.checked?chosen.add(key(m)):chosen.delete(key(m)));saveExclusions();rangeReset();renderAll();writeQuery()});
  const name=document.createElement('span');name.className='company-name';name.textContent=pr;
  const countryTag=document.createElement('span');countryTag.className='country';countryTag.textContent=country;
  const count=document.createElement('span');count.className='company-count';count.textContent=sel+'/'+models.length;
  head.append(exp,chk,name,countryTag,count);section.append(head);
  const children=document.createElement('div');children.className='children';children.hidden=!(expanded.has(pr)||Boolean(s));
  for(const m of models.filter(m=>!s||pr.toLowerCase().includes(s)||m.model.toLowerCase().includes(s))){const row=document.createElement('label');row.className='child';const cb=document.createElement('input');cb.type='checkbox';cb.disabled=locked;cb.checked=!locked&&chosen.has(key(m));cb.setAttribute('aria-label','Model '+m.model);cb.addEventListener('change',()=>{cb.checked?chosen.add(key(m)):chosen.delete(key(m));saveExclusions();rangeReset();renderAll();writeQuery()});const title=document.createElement('span');title.textContent=((locked||privateCatalogEntry(m))?'🔒 ':'')+m.model;title.title=(locked||privateCatalogEntry(m))?m.model+' · Private view only or additional details':m.model;row.append(cb,title);children.append(row)}
  section.append(children);return section;
 }));
 $('filter-total').textContent=locked?'🔒':chosen.size+'/'+treeModels.length;
 $('filters').scrollTop=oldScroll;
}
function svg(tag,attrs={},parent){const e=document.createElementNS($ns,tag);for(const [k,v] of Object.entries(attrs))e.setAttribute(k,String(v));if(parent)parent.append(e);return e}
function txt(parent,x,y,s,attrs={}){const t=svg('text',{x,y,...attrs},parent);t.textContent=s;return t}
function upperFrontier(points){let high=-Infinity;return [...points].sort((a,b)=>a.cost-b.cost||b.score-a.score).filter(p=>{if(p.score>high+1e-8){high=p.score;return true}return false})}
function frontier(points){return upperFrontier(points.filter(p=>!p.reference))}

// Supported efficient points only: remove below-chord points on the upper concave hull.
// A point is a Sweet Spot if it maximizes score - lambda * cost for any
// lambda in [2m, 10m], m = whole-front average marginal score per dollar.
// This policy is scale invariant in raw units, not dependent on plot zoom or log display.
function sweetSpot(points){
 const f=frontier(points.filter(p=>Number.isFinite(p.cost)&&Number.isFinite(p.score)));
 if(f.length<=2)return f;
 const first=f[0],last=f[f.length-1],dc=last.cost-first.cost,ds=last.score-first.score;
 if(!(dc>0&&ds>0))return f;
 const slope=(a,b)=>(b.score-a.score)/ds/((b.cost-a.cost)/dc);
 const hull=[];
 for(const p of f){
  while(hull.length>=2&&slope(hull[hull.length-2],hull[hull.length-1])<=slope(hull[hull.length-1],p)+1e-10)hull.pop();
  hull.push(p);
 }
 if(hull.length<=2)return hull;
 const good=hull.filter((p,i)=>{
  const incoming=i?slope(hull[i-1],p):Infinity;
  const outgoing=i+1<hull.length?slope(p,hull[i+1]):0;
  return Math.max(2,outgoing)<=Math.min(10,incoming)+1e-10;
 });
 // If the policy finds no interior trade-off, don't imply an extreme is the sole knee.
 return good.some(p=>p!==first&&p!==last)?good:hull;
}
function vendorShape(provider){
 const providers=['OpenAI','Anthropic','Google','xAI','Microsoft','GitHub','Alibaba','DeepSeek','Moonshot AI','MiniMax','Z.ai','ByteDance'];
 return ['circle','square','triangle','diamond','hexagon','cross','pentagon','star','chevron','octagon','triangle-down','plus'][Math.max(0,providers.indexOf(provider))%12];
}
function markerPath(shape,x,y,r=8){
 const reg=(n,turn=-Math.PI/2)=>Array.from({length:n},(_,i)=>[x+Math.cos(turn+2*Math.PI*i/n)*r,y+Math.sin(turn+2*Math.PI*i/n)*r]).map(([a,b],i)=>(i?'L':'M')+a.toFixed(2)+','+b.toFixed(2)).join(' ')+'Z';
 if(shape==='square')return `M${x-r},${y-r}h${2*r}v${2*r}h${-2*r}Z`;
 if(shape==='triangle')return reg(3);
 if(shape==='triangle-down')return reg(3,Math.PI/2);
 if(shape==='diamond')return reg(4,0);
 if(shape==='pentagon')return reg(5);
 if(shape==='hexagon')return reg(6,Math.PI/6);
 if(shape==='octagon')return reg(8,Math.PI/8);
 if(shape==='star')return Array.from({length:10},(_,i)=>[x+Math.cos(-Math.PI/2+i*Math.PI/5)*(i%2?r*.5:r),y+Math.sin(-Math.PI/2+i*Math.PI/5)*(i%2?r*.5:r)]).map(([a,b],i)=>(i?'L':'M')+a.toFixed(2)+','+b.toFixed(2)).join(' ')+'Z';
 if(shape==='cross'||shape==='plus')return `M${x-r*.3},${y-r}h${r*.6}v${r*.7}h${r*.7}v${r*.6}h${-r*.7}v${r*.7}h${-r*.6}v${-r*.7}h${-r*.7}v${-r*.6}h${r*.7}Z`;
 if(shape==='chevron')return `M${x-r},${y-r*.5}L${x},${y+r*.45}L${x+r},${y-r*.5}L${x+r*.55},${y-r}L${x},${y-r*.05}L${x-r*.55},${y-r}Z`;
 return reg(12);
}
function modelHue(provider,model){let h=2166136261;for(const c of provider+' '+model){h=Math.imul(h^c.charCodeAt(0),16777619)}return (Math.abs(h>>>0)%360);}
function baseColor(p){return `hsl(${modelHue(p.provider,p.model)},68%,55%)`}
function pointColor(p,low,high){const rank=(p.score-low)/Math.max(1,high-low);return `hsl(${modelHue(p.provider,p.model)},76%,${Math.round(37+30*rank)}%)`}
// Connect known effort levels in semantic order, not input order or measured price.
const effortOrder=['non-reasoning','low','standard','medium','high','xhigh','max','persistent'];
function orderedEfforts(points){
 return points.filter(p=>effortOrder.includes(p.effort)).sort((a,b)=>effortOrder.indexOf(a.effort)-effortOrder.indexOf(b.effort)||a.cost-b.cost||b.score-a.score);
}
function resetHighlight(s){
 s.classList.remove('frontier-active','sweet-active','series-active','sweet-emphasis','mixed-active');
 s.querySelectorAll('.faded-series,.emphasis-series,.mixed-dim,.mixed-bright').forEach(x=>x.classList.remove('faded-series','emphasis-series','mixed-dim','mixed-bright'));
}
function highlight(s,hover=null){
 resetHighlight(s);
 const entries=s.legendEntries;if(!entries){s.classList.toggle('sweet-emphasis',s.classList.contains('sweet-enabled'));return}
 const ids=new Set();let pareto=false,sweet=false;
 const add=t=>{if(!t)return;if(t.kind==='pareto')pareto=true;else if(t.kind==='sweet')sweet=true;else for(const id of t.ids)ids.add(id)};
 for(const [k,t] of entries)if(k==='sweet'?sweetSpotEnabled:pinnedLegend.has(k))add(t);
 add(hover);
 const hasSeries=ids.size>0, mixed=Number(hasSeries)+Number(pareto)+Number(sweet)>1;
 if(!hasSeries&&!pareto&&!sweet)return;
 if(mixed){
  s.classList.add('mixed-active');
  for(const group of s.querySelectorAll('[data-series]')){
   const full=ids.has(group.dataset.series);
   for(const e of group.querySelectorAll('.svg-point,.svg-label,.label-leader,.effort-connector')){
    const active=full||(pareto&&e.classList.contains('frontier-member'))||(sweet&&e.classList.contains('sweet-member'));
    e.classList.toggle('mixed-bright',active);e.classList.toggle('mixed-dim',!active);
   }
  }
  for(const [selector,active] of [['.svg-frontier',pareto],['.svg-sweet',sweet]])for(const e of s.querySelectorAll(selector)){e.classList.toggle('mixed-bright',active);e.classList.toggle('mixed-dim',!active)}
 }else if(hasSeries){
  s.classList.add('series-active');
  for(const group of s.querySelectorAll('[data-series]')){const active=ids.has(group.dataset.series);group.classList.toggle('faded-series',!active);group.classList.toggle('emphasis-series',active)}
 }else if(pareto)s.classList.add('frontier-active');
 else s.classList.add('sweet-emphasis','sweet-active');
}
function clearSeries(s){highlight(s)}
function showSeries(s,series){highlight(s,{kind:'series',ids:Array.isArray(series)?series:[series]})}
function showFrontier(s){hideTip();highlight(s,{kind:'pareto'})}
function showSweetSpot(s){hideTip();highlight(s,{kind:'sweet'})}
function bindLegend(s,el,k,target){
 s.legendEntries.set(k,target);
 const pressed=()=>k==='sweet'?sweetSpotEnabled:pinnedLegend.has(k);
 const sync=()=>{el.setAttribute('aria-pressed',String(pressed()));el.classList.toggle('legend-selected',pressed());if(k==='sweet')el.classList.toggle('sweet-selected',pressed())};
 const hover=()=>{hideTip();highlight(s,target)};
 const clear=()=>clearSeries(s);
 const toggle=()=>{if(k==='sweet'){sweetSpotEnabled=!sweetSpotEnabled;s.classList.toggle('sweet-enabled',sweetSpotEnabled);writeQuery()}else if(pressed())pinnedLegend.delete(k);else pinnedLegend.add(k);sync();s.relayoutLabels?.();clear()};
 sync();el.title=[el.title,'Hover to preview; click to pin or unpin (multiple selections allowed)'].filter(Boolean).join('\n');
 el.addEventListener('mouseenter',hover);el.addEventListener('mouseleave',clear);el.addEventListener('focus',hover);el.addEventListener('blur',clear);el.addEventListener('click',toggle);el.addEventListener('keydown',e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();toggle()}});
}
function bindHighlight(el,activate,clear){el.addEventListener('mouseenter',activate);el.addEventListener('mouseleave',clear);el.addEventListener('focus',activate);el.addEventListener('blur',clear);el.addEventListener('click',activate);el.addEventListener('keydown',e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();activate(e)}})}
function placeChartLabels(items, plot, mobile, points, focused=false) {
 const gap=mobile?15:17, top=plot.y+gap, bottom=plot.y+plot.h-5, left=plot.x+3, right=plot.x+plot.w-3;
 const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
 const sort=(a,b)=>a.y-b.y||a.x-b.x||a.label.localeCompare(b.label);
 const front=items.filter(a=>a.isFront).sort(sort), other=items.filter(a=>!a.isFront).sort(sort);
 const placed=[];
 const overlap=(a,b)=>a.lx<b.lx+b.w+4&&a.lx+a.w+4>b.lx;
 const boxContains=(p,l)=>p.x>l.lx-5&&p.x<l.lx+l.w+5&&p.y>l.ly-gap+3&&p.y<l.ly+7;
 const end=(l)=>({x:clamp(l.x,l.lx,l.lx+l.w),y:clamp(l.y,l.ly-gap+4,l.ly+2)});
 const crosses=(a,b)=>{
  const e=end(a),f=end(b),side=(p,q,r)=>(q.x-p.x)*(r.y-p.y)-(q.y-p.y)*(r.x-p.x);
  return side(a,e,b)*side(a,e,f)<-1e-6&&side(b,f,a)*side(b,f,e)<-1e-6;
 };
 // Reserve an ordered row for each frontier label, so nearby frontier points never swap vertical order.
 const ordered=!focused&&front.length>0&&(front.length-1)*gap<=bottom-top;
 const rows=[];
 if(ordered){
  for(let i=0;i<front.length;i++)rows.push(Math.max(top+i*gap,Math.min(bottom-(front.length-1-i)*gap,front[i].y+4)));
  for(let i=1;i<rows.length;i++)rows[i]=Math.max(rows[i],rows[i-1]+gap);
 }
 function place(a,row){
  if(a.w>right-left)return;
  const ideal=clamp(a.y+4,top,bottom);
  const ys=[ideal,top,bottom];
  for(let d=gap;d<=bottom-top+gap;d+=gap)ys.push(clamp(ideal-d,top,bottom),clamp(ideal+d,top,bottom));
  const xs=[a.x+9,a.x-a.w-9,a.x-a.w/2].map(v=>clamp(v,left,right-a.w));
  // Selected labels can also use adjacent columns and the free space on either side.
  if(focused)for(const d of [20,48,90,a.w/2,a.w])xs.push(clamp(a.x+9+d,left,right-a.w),clamp(a.x-a.w-9-d,left,right-a.w));
  let best=null, score=Infinity;
  function search(baselines,columns,allowOverlap=false){
   for(const ly of new Set(baselines))for(const lx of new Set(columns)){
    const c={...a,lx,ly};
    const collisions=placed.filter(b=>overlap(c,b)&&Math.abs(c.ly-b.ly)<gap);
    if(collisions.length&&!allowOverlap)continue;
    const inverted=placed.filter(b=>overlap(c,b)&&(c.y-b.y)*(c.ly-b.ly)<0).length;
    const covered=points.filter(p=>boxContains(p,c)).length;
    const crossing=placed.filter(b=>crosses(c,b)).length;
    const e=end(c), distance=Math.hypot(e.x-a.x,e.y-a.y);
    const area=collisions.reduce((sum,b)=>sum+Math.max(0,Math.min(c.lx+c.w,b.lx+b.w)-Math.max(c.lx,b.lx))*Math.max(0,gap-Math.abs(c.ly-b.ly)),0);
    const cost=distance+Math.abs(ly-ideal)*.25+covered*35+crossing*(focused?250:1000)+inverted*(focused?70:120)+(lx<a.x?1:0)+collisions.length*10000+area*10;
    if(cost<score){best=c;score=cost}
   }
  }
  search(row==null?ys:[row],xs);
  // A reserved frontier row is a preference, never a reason to drop a label.
  if(!best&&row!=null)search(ys,xs);
  if(!best&&focused){
   const gridX=[left,right-a.w],gridY=[...ys];
   for(let x=left;x<=right-a.w;x+=Math.max(12,Math.round(a.w/4)))gridX.push(x);
   for(let y=top;y<=bottom;y+=gap)gridY.push(y);
   for(const b of placed){gridX.push(clamp(b.lx-a.w-4,left,right-a.w),clamp(b.lx+b.w+4,left,right-a.w));gridY.push(clamp(b.ly-gap,top,bottom),clamp(b.ly+gap,top,bottom))}
   search(gridY,gridX);
   // On extremely small/dense plots prefer the least-overlapping label to silently dropping it.
   if(!best)search(gridY,gridX,true);
  }
  if(best)placed.push(best);
 }
 front.forEach((a,i)=>place(a,ordered?rows[i]:null));other.forEach(a=>place(a,null));
 return placed.map(a=>({...a,end:end(a)}));
}
function graph(points){
 const host=$('chart-area');hideTip();host.replaceChildren();$('price-control').replaceChildren();$('price-control').hidden=true;
 if(!points.length&&!chart().agent_index){host.innerHTML='<p class="empty">No measured points in this range. Widen the axes or choose another benchmark.</p>';$('chart-legend').replaceChildren();return}
 const fs=Boolean(document.fullscreenElement||$('chart-card').classList.contains('fullscreen-fallback'));
 const mobile=mobileLayout.matches;
 const w=mobile?Math.max(240,Math.round(host.clientWidth)||320):Math.max(300,Math.round(host.clientWidth)||1200),height=mobile?Math.max(260,Math.min(430,Math.round(w*.85))):fs?Math.max(160,Math.round(host.clientHeight)||600):Math.max(430,Math.min(720,Math.round(w*.52)));
 const plot=mobile?{x:43,y:15,w:w-57,h:height-49}:fs?{x:49,y:10,w:w-62,h:height-42}:{x:67,y:19,w:w-83,h:height-54};
 const s=svg('svg',{viewBox:`0 0 ${w} ${height}`,role:'img','aria-label':chart().label+' interactive plot',preserveAspectRatio:'xMidYMid meet'},host);
 svg('rect',{x:plot.x,y:plot.y,width:plot.w,height:plot.h,class:'svg-panel'},s);
 const xp=x=>plot.x+(scaleValue('x',x)-scaleValue('x',bounds.xmin))/(scaleValue('x',bounds.xmax)-scaleValue('x',bounds.xmin))*plot.w;
 const yp=y=>plot.y+plot.h-(y-bounds.ymin)/(bounds.ymax-bounds.ymin)*plot.h;
 const niceStep=v=>{const m=10**Math.floor(Math.log10(Math.max(v,1e-10)));return [1,2,2.5,5,10].map(k=>k*m).find(k=>k>=v)||10*m};
 let ticks=[];
 if(costScale==='log'){
  for(let e=Math.floor(Math.log10(bounds.xmin))-1;e<=Math.ceil(Math.log10(bounds.xmax))+1;e++)for(const factor of [1,2,5]){
    const v=factor*10**e;if(v>=bounds.xmin-1e-9&&v<=bounds.xmax+1e-9)ticks.push(v)
  }
  ticks=ticks.filter((v,i,arr)=>i===0||xp(v)-xp(arr[i-1])>66)
 }else{const step=niceStep((bounds.xmax-bounds.xmin)/(mobile?4:7));for(let v=Math.ceil(bounds.xmin/step)*step;v<=bounds.xmax+1e-9;v+=step)ticks.push(v)}
 for(const v of ticks){const x=xp(v);svg('line',{x1:x,x2:x,y1:plot.y,y2:plot.y+plot.h,class:'svg-grid'},s);txt(s,x,plot.y+plot.h+24,money(v),{'text-anchor':'middle',class:'svg-tick'})}
 const ystep=niceStep((bounds.ymax-bounds.ymin)/(mobile?5:7));
 for(let v=Math.ceil(bounds.ymin/ystep)*ystep;v<=bounds.ymax+1e-9;v+=ystep){const y=yp(v);svg('line',{x1:plot.x,x2:plot.x+plot.w,y1:y,y2:y,class:'svg-grid'},s);txt(s,plot.x-11,y+4,pct(v)+'%',{'text-anchor':'end',class:'svg-tick'})}
 
 const scoreAll=scored();const hi=Math.max(...scoreAll.map(p=>p.score)),lo=Math.min(...scoreAll.map(p=>p.score));
 const front=new Set(frontier(scoreAll));const best=points.filter(p=>front.has(p)).sort((a,b)=>a.cost-b.cost);
 const sweet=new Set(sweetSpot(scoreAll));const sweetVisible=points.filter(p=>sweet.has(p)).sort((a,b)=>a.cost-b.cost);
 s.classList.toggle('sweet-enabled',sweetSpotEnabled&&sweetVisible.length>0);
 s.classList.toggle('sweet-emphasis',sweetSpotEnabled&&sweetVisible.length>0);
 if(best.length>1){
  const d=best.map((p,i)=>(i?'L':'M')+xp(p.cost).toFixed(2)+','+yp(p.score).toFixed(2)).join(' ');
  svg('path',{d,class:'svg-frontier','pointer-events':'none'},s);
  const hit=svg('path',{d,class:'frontier-hit',fill:'none',stroke:'transparent','stroke-width':15,'pointer-events':'stroke',tabindex:0,role:'button','aria-label':'Highlight Pareto frontier'},s);
  bindHighlight(hit,()=>showFrontier(s),()=>clearSeries(s));
 }
 // Draw the gold Sweet Spot line above the Pareto line but below the original points and labels.
 if(sweetVisible.length>1){
  const d=sweetVisible.map((p,i)=>(i?'L':'M')+xp(p.cost).toFixed(2)+','+yp(p.score).toFixed(2)).join(' ');
  svg('path',{d,class:'svg-sweet','pointer-events':'none'},s);
  const hit=svg('path',{d,class:'sweet-hit',fill:'none',stroke:'transparent','stroke-width':13,tabindex:0,role:'button','aria-label':'Highlight Sweet Spot'},s);
  bindHighlight(hit,()=>showSweetSpot(s),()=>clearSeries(s));
 }
 const groups=new Map();for(const p of points){const k=key(p)+(chart().separate_agents?'\0'+(p.reference?'Reference series':p.harness||''):'');if(!groups.has(k))groups.set(k,[]);groups.get(k).push(p)}
 const representatives=new Map();if(chart().agent_index)for(const p of [...points].sort((a,b)=>Number(!!a.reference)-Number(!!b.reference)||a.cost-b.cost||b.score-a.score)){const k=variantKey(p);if(!representatives.has(k))representatives.set(k,p)}
 if(!points.length)txt(s,plot.x+plot.w/2,plot.y+plot.h/2,!showReferences?'Reference points hidden. Click Reference to show them.':'No points in range. Pareto-only points require native results.',{'text-anchor':'middle',class:'svg-axislabel'});
 const layers=svg('g',{class:'series-root'},s),labelItems=[];
 // A reference mean is the plotted default. Hover/focus expands actual source
 // markers; click/tap pins the expansion until deselected. Original results
 // beyond the current axes remain in the mean's tooltip; never change bounds.
 let expansion=null,expandedPoint=null,pinnedPoint=null,closeTimer;
 function closeExpansion(){clearTimeout(closeTimer);expansion?.remove();expansion=null;expandedPoint=null;pinnedPoint=null;hideTip();clearSeries(s)}
 function leaveExpansion(){clearTimeout(closeTimer);if(!pinnedPoint)closeTimer=setTimeout(()=>{if(s.isConnected)closeExpansion()},450)}
 function reveal(p,id,event){
  clearTimeout(closeTimer);if(expandedPoint!==p){
   expansion?.remove();expandedPoint=p;expansion=svg('g',{class:'reference-expanded','data-reference-variant':variantKey(p)},s);
   const x=xp(p.cost),y=yp(p.score),col=pointColor(p,lo,hi);
   for(const m of p.members){
    if(m.cost<bounds.xmin||m.cost>bounds.xmax||m.score<bounds.ymin||m.score>bounds.ymax)continue;
    const mx=xp(m.cost),my=yp(m.score),shape=vendorShape(m.provider),r=mobile?5:4.8;
    svg('line',{x1:x,y1:y,x2:mx,y2:my,stroke:col,'stroke-dasharray':'3 3','stroke-opacity':.75,'pointer-events':'none'},expansion);
    const attrs={fill:'var(--plot)',stroke:col,'stroke-width':2,class:'reference-member',tabindex:0,role:'button','aria-label':m.model+' '+m.effort+', '+m.harness+': '+fmt(m.score)+'%, '+money(m.cost)};
    const child=shape==='circle'?svg('circle',{cx:mx,cy:my,r,...attrs},expansion):svg('path',{d:markerPath(shape,mx,my,r),...attrs},expansion);
    const hit=svg('circle',{cx:mx,cy:my,r:mobile?11:9,fill:'transparent',class:'reference-member-hit'},expansion);
    for(const target of [child,hit]){
     target.addEventListener('mouseenter',e=>{clearTimeout(closeTimer);showTip(m,e)});target.addEventListener('focus',e=>{clearTimeout(closeTimer);showTip(m,e)});
     target.addEventListener('mousemove',moveTip);target.addEventListener('mouseleave',leaveExpansion);target.addEventListener('blur',leaveExpansion);
     target.addEventListener('click',e=>{e.stopPropagation();pinnedPoint=p;clearTimeout(closeTimer);showTip(m,e)});
    }
   }
  }
  showSeries(s,id);showTip(p,event)
 }
 s.addEventListener('click',e=>{if(!e.target.closest('.reference-average,.point-hit,.reference-expanded'))closeExpansion()});
 s.addEventListener('keydown',e=>{if(e.key==='Escape')closeExpansion()});
 for(const [id,series] of groups){
  const ordered=orderedEfforts(series);const p0=series[0];
  const family=svg('g',{'data-series':id,class:'model-series'},layers);
  const col=baseColor(p0);family.style.color=col;
  if(ordered.length>1)svg('path',{d:ordered.map((p,i)=>(i?'L':'M')+xp(p.cost).toFixed(2)+','+yp(p.score).toFixed(2)).join(' '),class:'effort-connector',stroke:col,...(p0.reference?{'stroke-dasharray':'3 4'}:{})},family);
  for(const p of series){const x=xp(p.cost),y=yp(p.score),col=pointColor(p,lo,hi),shape=vendorShape(p.provider);
    const radius=mobile?5:4.8,isFront=front.has(p),isSweet=sweet.has(p),memberClass=(isFront?' frontier-member':'')+(isSweet?' sweet-member':''),pointClass='svg-point'+memberClass+(p.reference?' reference-point':'')+(p.members?' reference-average':'');
    const d=shape==='circle'?null:markerPath(shape,x,y,radius);
    const hit=svg('circle',{cx:x,cy:y,r:mobile?10:8,fill:'transparent',class:'point-hit'+memberClass,'aria-hidden':'true'},family);
    const attrs={fill:p.reference?'none':col,stroke:p.reference?col:'var(--plot)',...(p.reference?{style:'stroke:'+col+';fill:none'}:{}),'stroke-width':p.reference?2:.8,class:pointClass,tabindex:0,role:'button','aria-label':`${p.model} ${p.effort}: score ${p.score}, cost ${p.cost}${p.reference?', '+referenceLabel(p):''}`};
    const dot=d?svg('path',{d,...attrs},family):svg('circle',{cx:x,cy:y,r:radius,...attrs},family);
    for(const target of [dot,hit]){
     if(p.members){
      const activate=e=>{if(pinnedPoint&&pinnedPoint!==p)return;reveal(p,id,e)};
      bindHighlight(target,activate,leaveExpansion);
      const toggle=e=>{e.stopPropagation();if(pinnedPoint===p){closeExpansion();return}pinnedPoint=p;reveal(p,id,e)};
      target.addEventListener('click',toggle);target.addEventListener('keydown',e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();toggle(e)}});
     }else{bindHighlight(target,e=>{showSeries(s,id);showTip(p,e)},()=>{if(!pinnedPoint){clearSeries(s);hideTip()}})}
     target.addEventListener('mousemove',moveTip)
    }
    if(labelMode==='none'||paretoLabelsOnly&&!front.has(p)||chart().agent_index&&representatives.get(variantKey(p))!==p)continue;
    const label=p.model+(p.effort&&p.effort!=='default'?' / '+p.effort:'')+(chart().separate_agents&&!chart().agent_index?' · '+p.harness:'');
    const node=txt(family,0,0,label,{class:'svg-label'+memberClass,fill:col,visibility:'hidden'});
    labelItems.push({x,y,label,node,family,col,isFront,isSweet,id});
  }
 }
 // Reflow labels only when a persistent legend selection changes, never on hover.
 // Keep every label node available even if the full dense layout cannot fit it.
 s.relayoutLabels=()=>{
  const ids=new Set();let pareto=false,sweet=false;
  for(const [k,t] of s.legendEntries||[]){
   if(!(k==='sweet'?sweetSpotEnabled:pinnedLegend.has(k)))continue;
   if(t.kind==='pareto')pareto=true;else if(t.kind==='sweet')sweet=true;else for(const id of t.ids)ids.add(id);
  }
  const focused=ids.size>0||pareto||sweet;
  const active=a=>!focused||ids.has(a.id)||(pareto&&a.isFront)||(sweet&&a.isSweet);
  for(const a of labelItems){
   a.node.setAttribute('visibility','hidden');a.node.style.removeProperty('font-size');a.node.style.removeProperty('font-weight');
   a.leader?.remove();a.leader=null;
  }
  const selected=labelItems.filter(active);
  for(const a of selected){
   // Reserve bold text width so highlighting does not cause overlaps.
   a.node.style.fontWeight='800';
   a.w=Math.ceil(a.node.getComputedTextLength())+6;
   const maxWidth=plot.w-6;
   if(focused&&a.w>maxWidth&&maxWidth>8){
    const size=parseFloat(getComputedStyle(a.node).fontSize)||13;
    a.node.style.fontSize=Math.max(1,size*(maxWidth-6)/Math.max(1,a.w-6))+'px';
    a.w=Math.min(maxWidth,Math.ceil(a.node.getComputedTextLength())+6);
   }
   a.node.style.removeProperty('font-weight');
  }
  const obstacles=focused?selected.map(a=>({x:a.x,y:a.y})):points.map(p=>({x:xp(p.cost),y:yp(p.score)}));
  for(const a of placeChartLabels(selected,plot,mobile,obstacles,focused)){
   a.node.setAttribute('x',a.lx+2);a.node.setAttribute('y',a.ly);a.node.removeAttribute('visibility');
   const dx=a.end.x-a.x,dy=a.end.y-a.y,dist=Math.hypot(dx,dy);
   if(dist>11){
    const r=mobile?5:4.8;
    const leader=svg('line',{x1:a.x+dx*r/dist,y1:a.y+dy*r/dist,x2:a.end.x,y2:a.end.y,stroke:a.col,'stroke-width':.8,'stroke-opacity':.8,'pointer-events':'none',class:'label-leader'+(a.isFront?' frontier-member':'')+(a.isSweet?' sweet-member':'')});
    a.family.insertBefore(leader,a.node);
    labelItems.find(item=>item.node===a.node).leader=leader;
   }
  }
 };
 const legend=$('chart-legend');legend.replaceChildren();s.legendEntries=new Map();const providers=[...new Set(points.map(p=>p.provider))].sort(vendorCompare);
 const makeLegend=(label,title)=>{const group=document.createElement('span');group.className='legend-section';const h=document.createElement('b');h.textContent=title;group.append(h);legend.append(group);return group};
 const vendorLegend=makeLegend('vendor','Vendors');if(chart().agent_index&&chart().points.some(p=>p.reference)){const ref=document.createElement('button');ref.type='button';ref.className='legend-item reference-toggle';ref.id='reference-toggle';ref.textContent='○ Reference (other agent; excluded from Pareto)';ref.setAttribute('aria-pressed',String(showReferences));ref.title='Toggle reference points without changing the axis range';ref.addEventListener('click',()=>{showReferences=!showReferences;renderContent();writeQuery();$('reference-toggle')?.focus()});vendorLegend.append(ref)}for(const pr of providers){const e=document.createElement('span');e.className='legend-item';const sample=document.createElementNS($ns,'svg');sample.setAttribute('viewBox','0 0 28 28');const shape=vendorShape(pr);const p=points.find(x=>x.provider===pr);if(shape==='circle')svg('circle',{cx:14,cy:14,r:8,fill:baseColor(p)},sample);else svg('path',{d:markerPath(shape,14,14,9),fill:baseColor(p)},sample);e.append(sample,document.createTextNode(pr));e.tabIndex=0;e.setAttribute('role','button');e.setAttribute('aria-label','Highlight '+pr);bindLegend(s,e,'vendor:'+pr,{kind:'series',ids:[...groups].filter(([,ps])=>ps[0].provider===pr).map(([id])=>id)});vendorLegend.append(e)}
 if(best.length>1){const item=document.createElement('span');item.className='legend-item pareto-legend';item.tabIndex=0;item.setAttribute('role','button');item.setAttribute('aria-label','Highlight Pareto frontier');item.textContent='Pareto';bindLegend(s,item,'pareto',{kind:'pareto'});vendorLegend.append(item)}
 if(sweetVisible.length){
  const item=document.createElement('span');item.className='legend-item sweet-legend'+(sweetSpotEnabled?' sweet-selected':'');item.tabIndex=0;item.setAttribute('role','button');item.setAttribute('aria-label','Highlight Sweet Spot');item.setAttribute('aria-pressed',String(sweetSpotEnabled));item.title='Hover to highlight; click to pin or unpin';item.textContent='Sweet Spot';
  bindLegend(s,item,'sweet',{kind:'sweet'});
  vendorLegend.append(item)
 }
 if(chart().separate_agents&&platform==='All'){const agentLegend=makeLegend('agents','Agents');for(const h of [...new Set(points.map(p=>p.harness))].sort()){const e=document.createElement('span');e.className='legend-item';e.textContent=h;e.tabIndex=0;e.setAttribute('role','button');e.setAttribute('aria-label','Highlight agent '+h);bindLegend(s,e,'agent:'+h,{kind:'series',ids:[...groups].filter(([,ps])=>ps[0].harness===h).map(([id])=>id)});agentLegend.append(e)}}
 const modelLegend=makeLegend('models','Models'),modelGroups=new Map();
 for(const [id,series] of groups){const k=chart().agent_index?key(series[0]):id;let entry=modelGroups.get(k);if(!entry)modelGroups.set(k,entry={ids:[],points:[]});entry.ids.push(id);entry.points.push(...series);}
 for(const [id,entry] of [...modelGroups].sort((a,b)=>modelCompare(a[1].points[0],b[1].points[0])||a[0].localeCompare(b[0]))){const p=entry.points.find(p=>!p.reference)||entry.points[0],e=document.createElement('span');e.className='legend-item';const sw=document.createElementNS($ns,'svg');sw.setAttribute('viewBox','0 0 28 28');const shape=vendorShape(p.provider),attrs={fill:p.reference?'none':baseColor(p),stroke:p.reference?baseColor(p):'none','stroke-width':p.reference?3:0};if(shape==='circle')svg('circle',{cx:14,cy:14,r:8,...attrs},sw);else svg('path',{d:markerPath(shape,14,14,9),...attrs},sw);e.append(sw,document.createTextNode(seriesLabel(p,chart())+(p.discount<1?' −'+fmt((1-p.discount)*100)+'%':'')));
  const h=[...new Set(rawPoints(entry.points).filter(q=>q.reference).map(q=>q.harness))];
  e.title=[pointPriceNote(p),chart().agent_index?(entry.points.some(q=>!q.reference)?'Native: '+platform:'')+(h.length?' · Reference from '+h.join(', '):''):''].filter(Boolean).join(' · ');
  e.tabIndex=0;e.setAttribute('role','button');e.setAttribute('aria-label','Highlight '+seriesLabel(p,chart()));bindLegend(s,e,'model:'+id,{kind:'series',ids:entry.ids});modelLegend.append(e)}
 s.relayoutLabels();clearSeries(s);
 if(chart().points.some(p=>canAdjustPoint(p,promotionFor(p.model),chart()))){
  const label=document.createElement('label');label.className='legend-item';label.title='Recalculate costs and frontier for the documented Fusion discount; snapshot preserves original estimates.';label.append(document.createTextNode('Price '));
  const select=document.createElement('select');select.id='price-view';select.setAttribute('aria-label','Promotion price view');
  for(const [value,name] of [['current','Current'],['regular','No promo'],['snapshot','Snapshot']]){const opt=document.createElement('option');opt.value=value;opt.textContent=name;select.append(opt)}
  select.value=priceView;select.addEventListener('change',()=>{priceView=select.value;rangeReset();renderAll();writeQuery()});label.append(select);$('price-control').replaceChildren(label);$('price-control').hidden=false;
 }
}
function costLabel(c){
 if(c.cost_unit==='USD/test')return 'Reported cost / test';
 if(c.cost_unit==='USD/trial')return 'Average cost / trial';
 if(c.cost_unit==='USD/full_submission_rounded')return 'Official total run cost (rounded)';
 return 'Estimated cost / task';
}
function showTip(p,event){const el=$('tooltip');el.hidden=false;if(p.members){el.innerHTML=`<strong>${esc(p.model)} / ${esc(p.effort)}</strong><small>${esc(referenceLabel(p))}</small><div>Mean score <b>${fmt(p.score)}%</b> · Mean cost <b>${money(p.cost)}</b></div><small>Arithmetic mean of results from other agents; not a measured ${esc(p.reference_for)} result. Click to pin.</small>${p.members.map(m=>'<small>'+esc(m.harness)+' · '+fmt(m.score)+'% · '+money(m.cost)+(m.cost<bounds.xmin||m.cost>bounds.xmax||m.score<bounds.ymin||m.score>bounds.ymax?' (outside axes)':'')+'</small>').join('')}`;moveTip(event);return}el.innerHTML=`<strong>${chart().private?'🔒 Private · ':''}${esc(p.model)} / ${esc(p.effort)}</strong><small>${esc(p.provider)} · ${esc(p.country||'Unknown')} · ${esc(p.harness||'benchmark reference')}</small>${p.reference?'<small>○ '+esc(referenceLabel(p))+' · original benchmark cost</small>':''}<div>Score <b>${fmt(p.score)}%</b> · ${costLabel(chart())} <b>${money(p.cost)}</b></div><small>${p.trial_count?`${p.trial_count} trials · ${money(p.total_cost_usd)} reported total`:`Estimate factor: ×${fmt(p.discount||1)}`}</small>${p.measurement_version?'<small>Source v'+esc(p.measurement_version)+' · '+esc(p.measurement_snapshot)+(p.measurement_patch_verified?'':' · patch unspecified')+'</small>':''}${pointPriceNote(p)?'<small>'+esc(pointPriceNote(p))+'</small>':''}`;moveTip(event)}
function moveTip(event){const b=$('tooltip');if(b.hidden)return;const x=event.clientX??innerWidth/2,y=event.clientY??innerHeight/2;b.style.left=Math.max(5,Math.min(innerWidth-b.offsetWidth-5,x+12))+'px';b.style.top=Math.max(5,Math.min(innerHeight-b.offsetHeight-5,y+14))+'px'}
function hideTip(){$('tooltip').hidden=true}
function renderCodexControls(){
 const route=$('codex-run-links'), summary=$('codex-run-filter');
 $('catalog-heading').textContent=platform==='All'?'Selected model catalog':platform+' model catalog';
 route.hidden=platform!=='Codex';
 summary.hidden=platform!=='All'||!codexRunsOnly;
}
function renderTables(points){const sorted=rawPoints(points).sort((a,b)=>a.cost-b.cost);
 $('rows').replaceChildren(...sorted.map(p=>{const tr=document.createElement('tr');for(const val of [p.provider+' · '+(p.country||'Unknown'),(chart().private?'🔒 ':'')+p.model+' / '+p.effort+(chart().separate_agents?' · '+p.harness:'')+(p.reference?' · Reference':''),fmt(p.score),money(p.cost)]){const td=document.createElement('td');td.textContent=val;tr.append(td)}return tr}));$('table-meta').textContent=points.length+' visible';
 renderCatalog();
}
function rateDetails(r){
 const result=[];
 const decimal=v=>Number.isFinite(v)?'$'+Number(v).toLocaleString('en-US',{maximumFractionDigits:6}):'—';
 if(r.credits_multiplier!=null){
  result.push('Default: ×'+r.credits_multiplier+' Kiro credits');
  if(r.long_credits_multiplier!=null)result.push('Above '+fmt(r.context_threshold_tokens/1000)+'K tokens: ×'+r.long_credits_multiplier);
 }else if(r.input!=null&&r.output!=null){
  const tiers=r.rate_tiers?.length?r.rate_tiers:[r];
  for(const t of tiers){
   const val=(k,alt)=>t[k]??t[alt];
   const term=(t.tier||'Default')+(t.threshold&&t.threshold!=='Not applicable'?' ('+t.threshold+')':'');
   const fields=[['Input',val('input','input_usd_per_m')],['Cache read',val('cached_input','cached_input_usd_per_m')],['Cache write (5m where applicable)',t.cache_write??t.cache_write_5m??t.cache_write_5m_usd_per_m],['Output',val('output','output_usd_per_m')]];
   if(t.cache_write_1h_usd_per_m!=null)fields.splice(3,0,['1h cache write',t.cache_write_1h_usd_per_m]);
   result.push(term+' · '+fields.map(([label,v])=>label+' '+decimal(v)).join(' / ')+' USD / 1M tokens');
  }
 }return result;
}
function catalogRateCell(td,summary,r){
 const lines=rateDetails(r);if(!lines.length){td.textContent=summary;return}
 const details=document.createElement('details'),caption=document.createElement('summary');caption.textContent=summary;caption.title=lines.join('\n');details.append(caption);
 for(const line of lines){const item=document.createElement('small');item.textContent=line;item.style.display='block';details.append(item)}
 td.append(details);
}
function renderCatalog(){
 const scoredKeys=new Set(chart().points.filter(p=>!p.reference).map(key)),refKeys=new Set(chart().points.filter(p=>p.reference).map(key));
 const selectedKeys=new Set(catalogs().filter(m=>chosen.has(key(m))).map(key));
 const models=(platform==='All'?db.catalog.filter(m=>selectedKeys.has(key(m))):db.catalog.filter(m=>eligibleReferenceModel(m,platform)||selectedKeys.has(key(m))||platform==='Codex'&&m.platforms?.Codex)).sort((a,b)=>a.provider.localeCompare(b.provider)||a.model.localeCompare(b.model));
 $('catalog-rows').replaceChildren(...models.map(m=>{const tr=document.createElement('tr'),info=m.platforms[platform]||{},r=info.rate||{};
  let price=platform==='Codex'?[r.credit_input,r.credit_cached_input,r.credit_output].map(x=>Number.isFinite(x)?fmt(x):'—').join(' / ')+' credits / 1M tokens':r.credits_multiplier!=null?'×'+r.credits_multiplier+' credits':r.input!=null&&r.output!=null?money(r.input)+' / '+money(r.output):'—';let promo=(r.promo_end?'until '+r.promo_end:'')+(r.tier==='promotional'?' · Promo':'');
  const offer=promotionFor(m.model);if(offer){promo=priceTerms(offer);const rates=offer.rates?.[m.model];if(rates){const active=promoState(offer)==='active';price=rateText(active?rates.promotional:rates.regular)+' (input/cache/output)'}}
  if(!promo)promo=info.status||(indexNativeKeys().has(key(m))?'Historical native measurement; current availability unverified':'—');let column=0;for(const val of [m.provider+' · '+m.country,(platform!=='Codex'&&privateCatalogEntry(m)?'🔒 ':'')+m.model,chart().locked?(chart().models.some(x=>key(x)===key(m))?'🔒 Sign in':'—'):scoredKeys.has(key(m))?(chart().private?'🔒 Scored':'Scored'):refKeys.has(key(m))?'○ Reference only':'No score',price,promo]){const td=document.createElement('td');if(column===3)catalogRateCell(td,val,r);else td.textContent=val;column++;tr.append(td)}return tr}));$('catalog-meta').textContent=models.length+' models'+(platform==='Codex'?' · uncached / cached / output':'');
}
function renderContent(){if(!db)return;const c=chart();if(c.locked){renderLockedContent(c);return;}const ps=visible();graph(ps);$('point-count').textContent=`${ps.length} / ${scored().length} scored points visible`;$('axis-summary').textContent=`${money(bounds.xmin)}–${money(bounds.xmax)} (${costScale}) · ${pct(bounds.ymin)}–${pct(bounds.ymax)}%`;renderTables(ps);
 $('cost-axis-label').textContent=`${costLabel(c)} (USD, ${costScale})`;
 $('cost-table-label').textContent=costLabel(c);
 const src=c.cost_basis||'Benchmark task cost';$('platform-note').textContent=c.agent_index?`${ps.filter(p=>!p.reference).length} native / ${ps.filter(p=>p.reference).length} reference points visible. Hollow points use same-version scores and costs; multiple other-agent results of the same model/effort are averaged for display. Hover or tap to expand; table/CSV retains original results, not ${platform} billing or measurements. ${!scored().some(p=>!p.reference)?'No native result in this version; reference-only viewport, no native Pareto or Sweet Spot. ':''}`+src:platform==='All'?src+' · Each point is the measured model, effort and agent.':platform==='Codex'?'Model-only evaluation, not a Codex harness run. Chart: benchmark USD/task. Catalog: ChatGPT credits per 1M tokens.':(c.cost_unit==='USD/trial'||c.cost_unit==='USD/test')?src:c.cost_unit==='USD/full_submission_rounded'?'Terminal-Bench v4.1: official full-run cost rounded to $100; NOT USD/task. Agent may differ from selected platform.':(platform==='Kiro'?'Kiro credits are model multipliers; plotted task costs use benchmark reference estimates.':platform==='Claude Code'?'Claude Code uses Anthropic models; plotted costs are AA benchmark estimates.':'Benchmark USD/task estimates; only explicitly documented Fusion price adjustments affect plotted costs. Other offers are listed below, not assumed to be task costs.')+' · '+src;
}
function setLockedControls(locked){
 $('chart-card').classList.toggle('locked-chart',locked);
 for(const e of document.querySelectorAll('.axis-x input,.axis-y input,.range-grip,input[name="cost-scale"],#label-mode,#range-mode,#point-mode,#pareto-labels,#reset-range,#select-all,#exclude-china,#export-kind,#export-action'))e.disabled=locked;
 $('mobile-legend').disabled=locked;
 if(locked)for(const a of ['x','y'])for(const side of ['min','max']){$(a+'-'+side+'-value').value='';const g=$(a+'-'+side+'-grip');for(const k of ['aria-valuemin','aria-valuemax','aria-valuenow','aria-valuetext'])g.removeAttribute(k)}
 else syncAxisInputs();
}
function renderLockedContent(c){
 hideTip();const host=$('chart-area');host.replaceChildren();$('price-control').replaceChildren();$('price-control').hidden=true;
 const box=document.createElement('div');box.className='locked-message';box.id='locked-message';
 const title=document.createElement('strong');title.textContent='🔒 Sign in to view benchmark data';
 const text=document.createElement('span');text.textContent=platform==='Codex'?'Model-only benchmark values are private. The Codex catalog below uses public OpenAI documentation.':'Scores and costs are private.';
 const button=document.createElement('button');button.type='button';button.id='unlock-chart';button.className='subtle';button.textContent=privateDB?'Show private':'Sign in';button.onclick=()=>privateDB?$('public-only').click():$('private-login').click();
 box.append(title,text);if(location.hostname==='coding-agent-pareto.christorng.idv.tw')box.append(button);host.append(box);
 const legend=$('chart-legend');legend.replaceChildren();
 function section(title,items,model){const group=document.createElement('span');group.className='legend-section';const b=document.createElement('b');b.textContent=title;group.append(b);for(const m of items){const e=document.createElement('span');e.className='legend-item locked-legend-item';e.setAttribute('aria-disabled','true');e.title='Sign in to view data';if(model){const sw=document.createElement('i');sw.style.background=baseColor(m);e.append(sw)}else{const sample=document.createElementNS($ns,'svg');sample.setAttribute('viewBox','0 0 28 28');const shape=vendorShape(m.provider);if(shape==='circle')svg('circle',{cx:14,cy:14,r:8,fill:baseColor(m)},sample);else svg('path',{d:markerPath(shape,14,14,9),fill:baseColor(m)},sample);e.append(sample)}e.append(document.createTextNode('🔒 '+(model?m.model:m.provider)));group.append(e)}legend.append(group)}
 if(!codexRunsOnly){section('Vendors',[...new Map(c.models.map(m=>[m.provider,m])).values()].sort(modelCompare),false);section('Models',[...c.models].sort(modelCompare),true);}
 $('point-count').textContent='🔒 Login required';$('axis-summary').textContent='';$('cost-axis-label').textContent='Cost (USD)';$('cost-table-label').textContent='Cost';
 $('rows').replaceChildren();$('catalog-rows').replaceChildren();$('table-meta').textContent='Sign in to view values';$('catalog-meta').textContent='Sign in to view data';if(platform!=='All')renderCatalog();$('platform-note').textContent=platform==='Codex'?'ChatGPT credits and benchmark USD costs are separate.':platform==='All'?'':'Official platform prices are public; benchmark scores and measured task costs require sign-in.';$('chart-meta').textContent=c.snapshot+' · '+c.label+' · Login required';
}
function renderBenchmarkOptions(){
 const benchmarks=[...new Set(charts().map(c=>c.benchmark))];const sel=$('benchmark-picker');sel.replaceChildren();
 const aa=document.createElement('optgroup');aa.label='Artificial Analysis (AA)';
 const others=document.createElement('optgroup');others.label='Other benchmarks';
 for(const b of benchmarks){const o=document.createElement('option');o.value=b;o.textContent=(charts().filter(c=>c.benchmark===b).every(c=>c.private)?'🔒 ':'')+b;(b.startsWith('AA ')?aa:others).append(o)}
 if(aa.children.length)sel.append(aa);if(others.children.length)sel.append(others);renderVersionOptions();
}
function renderVersionOptions(){const c=chart();$('benchmark-picker').value=c.benchmark;const siblings=charts().filter(x=>x.benchmark===c.benchmark).sort(newestFirst);const sel=$('version-picker');sel.replaceChildren(...siblings.map(x=>{const o=document.createElement('option');o.value=x.id;o.textContent=(x.private?'🔒 ':'')+`v${x.version} (${x.snapshot})`+(x.coverage_default?' · API patch unspecified':'');return o}));sel.value=c.id;}
function sourceLink(x){const a=document.createElement('a');a.href=x.url;a.textContent=x.label;a.target='_blank';a.rel='noopener';return a;}
function renderSources(){const c=chart(),bs=$('benchmark-sources'),ps=$('pricing-sources');bs.replaceChildren();ps.replaceChildren();
 const bSources=c.sources||[],costs=(db.platform_sources||{})[platform]||{};ps.parentElement.hidden=platform==='All';
 for(const entry of bSources){if(entry.url)bs.append(sourceLink(entry));}
 if(c.id==='fusion_terminal_bench_40')bs.append(sourceLink({label:'Newer official independent Terminal-Bench 4.1 leaderboard (historical chart remains v4.0)',url:'https://www.tbench.ai/?efforts=all&version=4.1'}));
 for(const entry of costs.links||[]){if(entry.url)ps.append(sourceLink(entry));}
 const meta=document.createElement('span');meta.className='source-meta';meta.textContent=`Saved price snapshot: ${costs.snapshot||'unknown'} · ${costs.update_method||'manual review required'}`;ps.append(meta);
 const audit=db.audit;
 if(audit){
  const note=document.createElement('span');note.className='source-meta';
  note.textContent=`Verification: ${audit.directly_checked}/${audit.primary_total} first-stage sources directly checked (${audit.snapshot_date}); incomplete coverage, not a full-source certification. `;
  ps.append(note,sourceLink({label:'Source-by-source audit and limits',url:audit.source}));
 }
 const review=db.reviewed_updates?.at(-1);
 if(review){
  const note=document.createElement('p');note.className='source-note';
  note.textContent=`Latest incremental platform review (${review.reviewed_on}): ${review.scope} `;
  ps.append(note,sourceLink({label:'Reviewed changes',url:review.url}));
 }
}
function renderAll(){if(!db)return;renderCodexControls();const c=chart();$('catalog-rows').closest('section').hidden=platform==='All';setLockedControls(Boolean(c.locked));renderTree();$('private-badge').hidden=!c.private;$('private-chart-badge').hidden=!c.private;$('chart-title').textContent=c.label;$('chart-title').title=c.label;$('benchmark-picker').value=c.benchmark;$('version-picker').value=c.id;$('chart-meta').textContent=c.snapshot+' · '+c.label+' · '+(codexRunsOnly?viewPoints().length:c.points.length)+' scored records in this version'+(c.coverage_note?' · '+c.coverage_note:'')+(c.id.includes('_aa_free_')&&db.aa_free_coverage?.public_methodology?' · Official methodology v'+db.aa_free_coverage.public_methodology.version+' (reviewed '+db.aa_free_coverage.public_methodology.reviewed_on+'); API patch version not verified.':'');
 renderPromotions();
 const original=codexRunsOnly?null:db.static_charts?.[c.id];for(const opt of $('export-kind').options)if(opt.value.startsWith('original'))opt.disabled=!original?.[opt.value.split('-')[1]];
 if(!original&&$('export-kind').value.startsWith('original'))$('export-kind').value='view-png';
 $('asset-links').replaceChildren();if(original){for(const ext of ['png','svg']){let a=document.createElement('a');a.href=original[ext];a.textContent='Original two-panel '+ext.toUpperCase();a.target='_blank';a.rel='noopener';$('asset-links').append(a)}}let gha=document.createElement('a');gha.href='https://github.com/ChrisTorng/coding-agent-pareto/actions';gha.textContent='GHA artifacts';gha.target='_blank';gha.rel='noopener';$('asset-links').append(gha);
 renderSources();renderContent();}
function setChart(id,skipQuery=false){id=db.chart_aliases?.[id]||id;if(!charts().some(c=>c.id===id))return;chartId=id;renderVersionOptions();rangeReset();renderAll();if(!skipQuery)writeQuery()}
function save(blob,name){const u=URL.createObjectURL(blob),a=document.createElement('a');a.href=u;a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(u),5000)}
function svgText(){let root=$('chart-area').querySelector('svg');if(!root)return null;let copy=root.cloneNode(true),style=document.createElementNS($ns,'style');const css=getComputedStyle(document.documentElement);
 const plot=css.getPropertyValue('--plot').trim()||'#fff',grid=css.getPropertyValue('--grid').trim()||'#ddd',tick=css.getPropertyValue('--tick').trim()||'#333',border=css.getPropertyValue('--border').trim()||'#ccc',sweetColor=css.getPropertyValue('--sweet-spot').trim()||'#a96d00';
 resetHighlight(copy);copy.querySelectorAll('.point-hit,.frontier-hit,.sweet-hit').forEach(e=>e.remove());copy.querySelectorAll('.svg-point:not(.reference-point)').forEach(e=>e.setAttribute('stroke',plot));
 style.textContent=`.label-leader{pointer-events:none}.effort-connector{fill:none;stroke-width:1.6;stroke-opacity:.53}.svg-panel{fill:${plot};stroke:${border}}.svg-grid{stroke:${grid};stroke-width:1}.svg-label{font:${mobileLayout.matches?11:13}px 'Segoe UI',Arial,sans-serif;paint-order:stroke;stroke:${plot};stroke-width:3px;stroke-linejoin:round}.svg-tick{font:15px Arial;fill:${tick}}.svg-axislabel{font:17px Arial;fill:${tick}}.svg-frontier{stroke:#20b2a4;stroke-width:3;stroke-dasharray:8 5;fill:none} .svg-sweet{fill:none;stroke:${sweetColor};stroke-width:4;stroke-linecap:round;stroke-linejoin:round}.svg-point.sweet-member{stroke:${sweetColor};stroke-width:1.8}.sweet-emphasis .svg-frontier{opacity:.65}.sweet-emphasis .effort-connector{opacity:.35}.sweet-emphasis .svg-point:not(.sweet-member),.sweet-emphasis .svg-label:not(.sweet-member),.sweet-emphasis .label-leader:not(.sweet-member){opacity:.55}.sweet-emphasis .svg-point.sweet-member{stroke:${sweetColor};stroke-width:2.4}.sweet-emphasis .svg-label.sweet-member{font-weight:800}.sweet-emphasis .label-leader.sweet-member{stroke-width:1.2;stroke-opacity:1}`;
 copy.insertBefore(style,copy.firstChild);copy.setAttribute('xmlns',$ns);return new XMLSerializer().serializeToString(copy)}
async function exportFile(){const k=$('export-kind').value,c=chart();if(c.locked)return;if(k.startsWith('original')){let file=db.static_charts?.[c.id]?.[k.split('-')[1]];if(file){const a=document.createElement('a');a.href=file;a.download=file.split('/').pop();document.body.append(a);a.click();a.remove()}return}
 if(k==='view-csv'){const fields=['provider','country','model','effort','score','cost','base_cost','discount','harness','source','reference','reference_for','measurement_version','measurement_snapshot'];if(c.cost_unit)fields.push('cost_unit');if(c.cost_unit==='USD/trial')fields.push('trial_count','total_cost_usd','agent_version');const escCsv=v=>'"'+String(v??'').replaceAll('"','""')+'"';let csv=[fields.join(','),...rawPoints(visible()).map(p=>fields.map(f=>escCsv(f==='cost_unit'?c.cost_unit:p[f])).join(','))].join('\r\n');save(new Blob([csv],{type:'text/csv;charset=utf-8'}),c.id+(c.private?'-private':'')+'-visible.csv');return}
 const serialized=svgText();if(!serialized)return;if(k==='view-svg'){save(new Blob([serialized],{type:'image/svg+xml'}),c.id+(c.private?'-private':'')+'-visible.svg');return}
 const url=URL.createObjectURL(new Blob([serialized],{type:'image/svg+xml'}));const image=new Image();try{await new Promise((res,rej)=>{image.onload=res;image.onerror=rej;image.src=url});const canvas=document.createElement('canvas');canvas.width=2880;canvas.height=1470;const ctx=canvas.getContext('2d');const bg=getComputedStyle(document.documentElement).getPropertyValue('--plot').trim()||'#fff';ctx.fillStyle=bg;ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(image,0,0,canvas.width,canvas.height);const png=await new Promise(res=>canvas.toBlob(res,'image/png'));if(png)save(png,c.id+(c.private?'-private':'')+'-visible.png')}finally{URL.revokeObjectURL(url)}}
function syncFullscreenButton(){const active=Boolean(document.fullscreenElement||$('chart-card').classList.contains('fullscreen-fallback'));const button=$('fullscreen-toggle');button.textContent=active?'×':'⛶';button.title=active?'Exit fullscreen':'Enter fullscreen';button.setAttribute('aria-label',button.title);}
async function fullscreenToggle(){const card=$('chart-card');if(document.fullscreenElement){await document.exitFullscreen()}else if(card.classList.contains('fullscreen-fallback')){card.classList.remove('fullscreen-fallback')}else{try{if(!card.requestFullscreen)throw Error('Fullscreen unavailable');await card.requestFullscreen()}catch{card.classList.add('fullscreen-fallback')}}syncFullscreenButton();setTimeout(()=>renderContent(),100)}
function attachEvents(){
 $('clear-codex-runs').addEventListener('click',()=>{codexRunsOnly=false;pinnedLegend.clear();rangeReset();renderAll();writeQuery()});
 let lastPricingDay=pricingDay();
 const refreshPricingDay=()=>{const day=pricingDay();if(day===lastPricingDay)return;lastPricingDay=day;if(db&&chart()){hideTip();if(!chart().locked)rangeReset();renderAll();writeQuery()}};
 window.addEventListener('focus',refreshPricingDay);document.addEventListener('visibilitychange',()=>{if(!document.hidden)refreshPricingDay()});setInterval(refreshPricingDay,60000);
 document.querySelectorAll('.platform-btn').forEach(b=>b.addEventListener('click',()=>choosePlatform(b.dataset.platform)));
 $('platform-full').addEventListener('change',e=>choosePlatform(e.target.value));
 $('benchmark-picker').addEventListener('change',e=>{benchmarkIntent=e.target.value;const c=preferredChart(benchmarkIntent);if(c)setChart(c.id)});
 $('version-picker').addEventListener('change',e=>{const c=charts().find(c=>c.id===e.target.value);if(c){benchmarkIntent=c.benchmark;versionPreferences.set(c.benchmark,String(c.version));setChart(c.id)}});
 document.querySelectorAll('input[name="cost-scale"]').forEach(r=>r.addEventListener('change',e=>{if(e.target.checked)setCostScale(e.target.value)}));
 $('label-mode').addEventListener('change',e=>{labelMode=e.target.checked?'on':'none';renderContent();writeQuery()});
 $('pareto-labels').addEventListener('change',e=>{paretoLabelsOnly=e.target.checked;renderContent();writeQuery()});
 $('range-mode').addEventListener('change',e=>{rangeMode=e.target.checked?'pareto':'all';rangeReset();renderContent();writeQuery()});
 $('point-mode').addEventListener('change',e=>{pointMode=e.target.checked?'pareto':'all';renderContent();writeQuery()});
 $('model-search').addEventListener('input',renderTree);
 $('collapse-all').addEventListener('click',()=>{expanded.clear();renderTree()});
 $('expand-all').addEventListener('click',()=>{expanded=new Set((chart().locked?chart().models:catalogs()).map(m=>m.provider));renderTree()});
 function changeSelection(){saveExclusions();rangeReset();renderAll();writeQuery()}
 $('select-all').addEventListener('click',()=>{chosen=new Set(catalogs().map(key));changeSelection()});
 $('exclude-china').addEventListener('click',()=>{chosen=new Set(catalogs().filter(m=>m.country!=='CN').map(key));changeSelection()});
 $('reset-range').addEventListener('click',()=>{rangeReset();renderContent();writeQuery()});
 $('export-action').addEventListener('click',exportFile);
 $('fullscreen-toggle').addEventListener('click',fullscreenToggle);
 for(const id of ['settings','legend']){const button=$('mobile-'+id);button.addEventListener('click',()=>{const open=$('chart-card').classList.toggle('mobile-'+id+'-open');button.setAttribute('aria-expanded',String(open))})}
 document.addEventListener('pointerdown',e=>{if(mobileLayout.matches&&!e.target.closest('.svg-point,.point-hit,.frontier-hit,.legend-item,.reference-expanded')){const s=$('chart-area').querySelector('svg');if(s)clearSeries(s);hideTip()}});
 document.addEventListener('fullscreenchange',()=>{syncFullscreenButton();renderContent()});
 bindAxes();bindSidebar();
 let oldW=0,oldH=0;
 const obs=new ResizeObserver(entries=>{const box=entries[0]?.contentRect;if(!box)return;if(Math.abs(box.width-oldW)<12&&Math.abs(box.height-oldH)<12)return;oldW=box.width;oldH=box.height;if(!draggingAxis)requestAnimationFrame(()=>{if(db)renderContent()})});
 obs.observe($('chart-area'));
}
async function main(){try{
 const res=await fetch('./data.json?v=20261226-rates-v1',{cache:'no-store'});if(!res.ok)throw Error('HTTP '+res.status);
 publicDB=enforceAgentScope(await res.json());db=publicDB;if(!db.catalog?.length||!db.charts?.length)throw Error('Missing catalog data');
 attachEvents();let q=new URLSearchParams(location.search);try{const pending=sessionStorage.getItem('pareto-login-view');if(pending&&!q.size){q=new URLSearchParams(pending);sessionStorage.removeItem('pareto-login-view')}}catch{}
 setupPrivateAccess();
 choosePlatform(resolvePlatform(q),true);
 restoreQuery(q);
 }catch(e){$('chart-area').textContent='Data unavailable: '+e.message;console.error(e)}
}
async function setupPrivateAccess(){
 const login=$('private-login'), toggle=$('public-only');
 // No authentication redirect on anonymous page load.
 const live=location.hostname==='coding-agent-pareto.christorng.idv.tw';
 if(!live){login.hidden=true;return}
 login.onclick=()=>{if(privateDB){if(privateView)selectView(false);privateDB=null;location.href='/cdn-cgi/access/logout';return}try{if(chart()?.locked)sessionStorage.setItem('pareto-login-view',location.search)}catch{}location.href='/api/private/login'};
 function selectView(on,initial=false){const q=new URLSearchParams(location.search);const prev=chart()?.id;privateView=on;db=on?privateDB:publicDB;scoredModelCache.clear();choosePlatform(platform,true);if(initial){restoreQuery(q);}else if(charts().some(c=>c.id===prev))setChart(prev,true);writeQuery();toggle.textContent=on?'Public only':'Show private';}
 toggle.onclick=()=>selectView(!privateView);
 try{const r=await fetch('/api/private/data',{credentials:'same-origin',cache:'no-store',redirect:'manual'});if(!r.ok||!r.headers.get('content-type')?.includes('application/json'))return;const d=await r.json();if(!Array.isArray(d.charts)||!Array.isArray(d.catalog))return;enforceAgentScope(d);const publicById=new Map(publicDB.charts.map(c=>[c.id,c]));const privateIds=new Set(d.charts.map(c=>c.id));d.charts=[...d.charts.map(c=>({...c,private:!publicById.has(c.id)||c.points.some(p=>!publicById.get(c.id).points.some(q=>q.source===p.source&&q.model===p.model&&q.effort===p.effort&&q.harness===p.harness&&q.score===p.score&&q.cost===p.cost))})),...publicDB.charts.filter(c=>!privateIds.has(c.id))];d.static_charts={};d.locked_charts=publicDB.locked_charts;privateDB=d;login.textContent='🔓';login.title='Sign out';login.setAttribute('aria-label','Sign out');toggle.hidden=false;selectView(true,true);}
 catch(e){/* Public view stays usable when the protected endpoint is unavailable. */}
}
window.addEventListener('pageshow',e=>{if(e.persisted)location.reload()});
main();
