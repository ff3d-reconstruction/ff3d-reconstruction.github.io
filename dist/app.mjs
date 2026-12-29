import { filterMethods, filterDatasets, sortRows, csvText, mechanismCodes } from "./table-tools.mjs";

const $ = (id) => document.getElementById(id);
const el = (tag, value, className) => {
  const node = document.createElement(tag);
  if (value != null) node.textContent = value;
  if (className) node.className = className;
  return node;
};
const link = (url, title) => {
  const node = el("a", title);
  node.href = url;
  node.rel = "noopener noreferrer";
  node.target = "_blank";
  return node;
};
const cell = (row, value, css) => {
  const td = el("td", typeof value === "string" ? value : null, css);
  if (value instanceof Node) td.append(value);
  row.append(td);
  return td;
};
const selectOptions = (select, pairs, placeholder) => {
  const entries = placeholder ? [["", placeholder], ...pairs] : pairs;
  select.replaceChildren(...entries.map(([value, label]) => {
    const option = el("option", label);
    option.value = value;
    return option;
  }));
};
const uniquePairs = (values) => [...new Set(values)].sort().map(v => [v, v]);
const pressed = (button, value) => button.setAttribute("aria-pressed", String(value));
const fade = (node) => !matchMedia("(prefers-reduced-motion: reduce)").matches && node.animate?.([{opacity:.57, transform:"translateY(4px)"}, {opacity:1, transform:"translateY(0)"}], {duration:250,easing:"ease-out"});
const typeName = {
  I: "View-indexed", II: "Spatial query", III: "Regular grid", IV: "Irregular set",
};
const mechanismTags = (value) => {
  const group = el("span", null, "mechanism-tags");
  for (const code of mechanismCodes(value)) {
    const tag = el("span", typeName[code], "kind tone-" + code.toLowerCase());
    const shape = el("span", null, "symbol");
    shape.setAttribute("aria-hidden","true");
    tag.prepend(shape);
    group.append(tag);
  }
  return group;
};
const citeLink = (number) => {
  const label = window.citationLabels[number];
  const node = el("a", "[" + label + "]", "cite-marker");
  node.href = "references.html#ref-" + number;
  node.setAttribute("aria-label", "Reference " + label);
  return node;
};

function pageTable(prefix, limit, list, render) {
  let page = 0;
  const prev = $(prefix + "-prev"), next = $(prefix + "-next"), body = $(prefix + "-rows");
  function draw(animate = false) {
    const data = list(), count = Math.ceil(data.length / limit);
    page = Math.max(0, Math.min(page, count - 1));
    body.replaceChildren(...data.slice(page * limit, (page + 1) * limit).map(render));
    if (!data.length) {
      const row = el("tr");
      cell(row, "No matches. Try a different search or filter.").colSpan = 4;
      body.append(row);
    }
    const span = data.length ? "Showing " + (page * limit + 1) + "–" +
      Math.min((page + 1) * limit, data.length) + " of " + data.length : "No matching entries";
    $(prefix + "-count").textContent = span;
    prev.disabled = page === 0;
    next.disabled = page + 1 >= count;
    if (animate) fade(body);
  }
  function turn(delta) {
    page += delta;
    draw(true);
    body.closest(".table-box").scrollIntoView({block:"start"});
  }
  prev.addEventListener("click",()=>turn(-1));
  next.addEventListener("click",()=>turn(1));
  draw();
  return () => { page = 0; draw(true); };
}

function methodsIndex(data) {
  const query = $("method-query");
  const buttons = [...$("method-types").querySelectorAll("button")];
  let mechanism = "";
  const reset = pageTable("method", 10, () => filterMethods(data, {query:query.value, mechanism}), (r) => {
    const row = el("tr");
    cell(row, r.name).append(citeLink(r.reference_number),
      el("span", [r.venue, r.year].filter(Boolean).join(" · "), "cell-secondary"));
    cell(row, mechanismTags(r.mechanism));
    cell(row, r.settings.join(" / "));
    const links = cell(row);
    if (r.paper) links.append(link(r.paper, "Paper"));
    if (r.source && r.source !== r.paper) {
      links.append(link(r.source, /^https?:\/\/(github\.com|gitlab\.com)\//i.test(r.source) ? "Code" : "Author resource"));
    }
    if (!links.childNodes.length) links.textContent = "NA";
    return row;
  });
  function setType(value) {
    mechanism = value;
    buttons.forEach(button => pressed(button, button.dataset.mechanism === value));
    reset();
  }
  query.addEventListener("input", reset);
  buttons.forEach(button => button.addEventListener("click", () => setType(button.dataset.mechanism)));
  document.querySelectorAll("[data-jump]").forEach(node => node.addEventListener("click", () => {
    query.value = "";
    setType(node.dataset.jump);
  }));
  const chosen = new URLSearchParams(location.search).get("mechanism");
  if (Object.hasOwn(typeName, chosen)) setType(chosen);
}

function datasetIndex(data) {
  const query = $("dataset-query"), task = $("dataset-task"), proj = $("dataset-projection");
  selectOptions(task, uniquePairs(data.map(d => d.domain)), "All tasks");
  selectOptions(proj, uniquePairs(data.flatMap(d => d.projection)), "All observations");
  const reset = pageTable("dataset", 9, () => filterDatasets(data, {
    query:query.value, scene:task.value, projection:proj.value,
  }), (r) => {
    const row = el("tr");
    cell(row, r.paper ? link(r.paper, r.name) : r.name).append(
      ...r.reference_numbers.map(citeLink), el("span", r.domain, "cell-secondary"));
    cell(row, r.scale); cell(row, r.observations); cell(row, r.reference);
    return row;
  });
  query.addEventListener("input", reset);
  [task, proj].forEach(node => node.addEventListener("change", reset));
}

const FIRST_GROUP = {
  DTU:"G:calibrated", RealEstate10K:"N6", ScanNet:"A3", Matterport3D:"P-NVS:native_erp",
};
const METRIC = {
  overall_mm:["Overall (mm)",1,3], accuracy_mm:["Accuracy (mm)",1,3],
  completeness_mm:["Completeness (mm)",1,3],
  fscore_05m:["F-score@5 cm (%)",100,1,true], auc_at_30_pct:["AUC@30° (%)",1,1,true],
  fscore_train_05m:["F-score · train (%)",100,1,true],
  fscore_val_05m:["F-score · validation (%)",100,1,true],
  accuracy_m:["Accuracy (m)",1,3], completeness_m:["Completeness (m)",1,3],
  rotation_deg:["Rotation error (°)",1,2], translation_deg:["Translation direction error (°)",1,2],
  psnr_db:["PSNR (dB)",1,2,true], ws_psnr_db:["WS-PSNR (dB)",1,2,true],
  ssim:["SSIM",1,3,true], lpips:["LPIPS",1,3],
  fusion_fscore_05m:["Fused F-score@5 cm (%)",100,1,true],
  fusion_accuracy_m:["Fused accuracy (m)",1,3], fusion_completeness_m:["Fused completeness (m)",1,3],
  depth_baseline_absrel:["Depth AbsRel",1,3], depth_baseline_mae_m:["Depth MAE (m)",1,3],
  median_total:["Measured pipeline time (s)",1,3], max_peak_allocated_gib:["Peak GPU memory (GiB)",1,2],
  system_params:["Reported parameters (M)",1e-6,2], gaussian_count:["Gaussians (K)",1e-3,1],
  median_depth_prior_generation_s:["Depth prior time (s)",1,3],
  estimated_with_prior_s:["Est. with prior (s)",1,3],
  offline_prior_params:["Prior parameters (M)",1e-6,2],
};
const NOT_QUALITY = new Set(["median_total","max_peak_allocated_gib","system_params","gaussian_count","median_depth_prior_generation_s","estimated_with_prior_s","offline_prior_params"]);
const PERCENT_METRICS = new Set(["fscore_05m", "fusion_fscore_05m", "fscore_train_05m", "fscore_val_05m", "auc_at_30_pct"]);
const valueAt = (row, key) => Number.isFinite(row[key]) ? row[key] * METRIC[key][1] : null;
const formatValue = (row, key) => valueAt(row, key)?.toFixed(METRIC[key][2]) ?? "NA";

function makeScatter(canvas, tip) {
  let marks = [];
  canvas.addEventListener("pointerleave", () => { tip.hidden = true; });
  const showTip = e => {
    const r = canvas.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top;
    const point = marks.map(mark => [mark, (mark.x-x)**2+(mark.y-y)**2])
      .filter(([,d]) => d < 108).sort((a,b) => a[1]-b[1])[0]?.[0];
    tip.hidden = !point;
    if (!point) return;
    tip.textContent = point.text;
    tip.style.left = Math.max(5, Math.min(x+10,r.width-229)) + "px";
    tip.style.top = Math.max(3,y-63) + "px";
  };
  canvas.addEventListener("pointermove",showTip);
  canvas.addEventListener("click",showTip);
  function limits(values) {
    const lo = Math.min(...values), hi = Math.max(...values);
    const margin = hi === lo ? Math.max(.03, Math.abs(hi)*.08) : (hi-lo)*.10;
    return [lo-margin, hi+margin];
  }
  const tick = (v) => Number(v.toPrecision(3)).toString();
  return (rows, cost, score, hidden) => {
    marks = [];
    tip.hidden = true;
    const w = canvas.clientWidth, h = canvas.clientHeight, ratio = devicePixelRatio || 1;
    if (!w || !h || !score) return;
    canvas.width = Math.round(w*ratio); canvas.height = Math.round(h*ratio);
    const c = canvas.getContext("2d");
    c.scale(ratio,ratio);
    const points = rows.map(r => ({row:r,x:valueAt(r,cost),y:valueAt(r,score)}))
      .filter(p => p.x != null && p.y != null);
    if (!points.length) return;
    const left = 51, right = w-22, top = 29, bottom = h-45;
    const xs = points.map(p=>p.x);
    const log = cost === "median_total" && Math.min(...xs)>0 && Math.max(...xs)/Math.min(...xs)>25;
    const conv = (v)=>log ? Math.log10(v) : v;
    const [a,b] = limits(xs.map(conv));
    const [lower, upper] = limits(points.map(p=>p.y));
    const [d,e] = PERCENT_METRICS.has(score)
      ? [Math.max(0, lower), Math.min(100, upper)]
      : [lower, upper];
    const xp = (x)=>left+(right-left)*(conv(x)-a)/(b-a);
    const yp = (y)=>bottom-(bottom-top)*(y-d)/(e-d);
    const line = (x0,y0,x1,y1) => { c.beginPath(); c.moveTo(x0,y0); c.lineTo(x1,y1); c.stroke(); };
    c.font = '13px "DM Sans", sans-serif'; c.fillStyle = "#415f59"; c.strokeStyle = "#dae5df";
    c.textAlign = "left"; c.textBaseline = "middle";
    c.fillText(METRIC[score][0],left,11);
    c.textAlign = "right"; c.textBaseline = "middle";
    for(let i=0;i<=4;i++) {
      const value=d+(e-d)*i/4, y=yp(value);
      line(left,y,right,y); c.fillText(tick(value),left-6,y);
    }
    c.strokeStyle="#8ea69e"; line(left,top,left,bottom); line(left,bottom,right,bottom);
    c.textAlign="center";
    const n = w<420 ? 3 : 4;
    for(let i=0;i<=n;i++) {
      const raw=a+(b-a)*i/n;
      c.fillText(tick(log?10**raw:raw),left+(right-left)*i/n,bottom+12);
    }
    c.fillText(METRIC[cost][0]+(log ? " · log scale":""),
      (left+right)/2,h-10);
    for(const p of points) {
      const r = p.row;
      const active = mechanismCodes(r.mechanism).filter(code => !hidden.has(code));
      if (!active.length) continue;
      const x = xp(p.x), y = yp(p.y);
      active.forEach((code, i) => {
        const cx = x + (i - (active.length-1)/2)*11;
        c.beginPath();
        if (code === "I") c.arc(cx,y,5.6,0,2*Math.PI);
        if (code === "II") {
          c.moveTo(cx,y-7);
          c.lineTo(cx-7,y+5);
          c.lineTo(cx+7,y+5);
        }
        if (code === "III") c.rect(cx-5,y-5,10,10);
        if (code === "IV") {
          c.moveTo(cx,y-7);
          c.lineTo(cx+7,y);
          c.lineTo(cx,y+7);
          c.lineTo(cx-7,y);
        }
        c.closePath();
        c.fillStyle = "#086856";
        c.fill();
        c.strokeStyle = "#fff";
        c.lineWidth = 1.2;
        c.stroke();
      });
      marks.push({x,y,text:r.name+" ("+r.mechanism+")\n"+METRIC[score][0]+": "+formatValue(r,score)+
        "\n"+METRIC[cost][0]+": "+formatValue(r,cost)});
    }
    const description=METRIC[score][0]+" versus "+METRIC[cost][0]+(log?" on a logarithmic cost axis.":".");
    canvas.setAttribute("aria-label",description);
    $("chart-description").textContent=marks.length ? description+" Exact values appear below."
      : "Enable a mechanism available in this setup to show its points. Exact values appear below.";
  };
}

const SETUP_NOTES = {
  "G:calibrated": "Time excludes evaluator-side depth fusion. Separate measurements are in the benchmark records. Errors average distances below 20 mm in each direction.",
  "N6": "ZipSplat uses full capacity (r = 1), retaining one decoding token per input patch without clustering. Six 252 × 252 inputs give 1,944 patches, each producing 32 Gaussians. The count before pruning is 62,208. Camera alignment, scoring resolution and frame selection differ from the published protocol.",
  "A3": "Split F-scores average four official training scans and four validation scans. Individual checkpoint exposure is uncertain. Times include registration for DUSt3R, MASt3R and Pow3R. Depth Anything 3 uses DA3-LARGE-1.1. In the Fast3R run, camera decoding accounts for 52.893 s of the 53.018 s total.",
  "P-NVS:native_erp": "CylinderSplat combines view-indexed and cylindrical-grid-indexed branches. The 0.236 s synthesis time excludes prior generation. Including UniK3D changes the estimated time to 0.340 s and the parameter count from 13.43 M to 372.26 M. PanSplat uses 0.285 s and 50.03 M. Paired symbols indicate a configuration with more than one mechanism.",
  "P-G": "Pose AUC is diagnostic for this fixed-motion setting. All ten pairs share zero relative rotation and the same 2 m translation. A constant baseline that returns the reference motion scores 100%. The geometry evaluation uses the reference baseline for scale alignment.",
};

function resultsExplorer(data) {
  const tabs=[...$("result-tabs").querySelectorAll("button")];
  const setup=$("result-setup"), score=$("result-quality"), cost=$("result-cost");
  const canvas=$("scatter"), plot=makeScatter(canvas,$("chart-tip"));
  const hidden=new Set();
  let dataset="DTU", current=[], ordered=[], metrics=[], sortKey="", direction="";
  const legend=[...document.querySelectorAll(".chart-key li")].map((li,i)=>{
    const key=Object.keys(typeName)[i], btn=el("button",null,"legend-toggle");
    btn.type="button"; btn.append(...li.childNodes); li.replaceChildren(btn); pressed(btn,true);
    btn.addEventListener("click",()=>{
      if(hidden.has(key)) hidden.delete(key); else hidden.add(key);
      pressed(btn,!hidden.has(key)); redraw(true);
    });
    return btn;
  });
  function redraw(animate=false) {
    plot(current,cost.value,score.value,hidden);
    if(animate) fade(canvas);
  }
  function chooseDataset(name, animate=false) {
    dataset=name;
    tabs.forEach(t=>pressed(t,t.dataset.dataset===name));
    selectOptions(setup,[...new Map(data.filter(r=>r.dataset===dataset).map(r=>[r.group,r.setup]))]);
    if([...setup.options].some(o=>o.value===FIRST_GROUP[dataset])) setup.value=FIRST_GROUP[dataset];
    chooseSetup(animate);
  }
  function chooseSetup(animate=true) {
    current=data.filter(r=>r.dataset===dataset && r.group===setup.value);
    metrics=Object.keys(METRIC).filter(k=>current.some(r=>Number.isFinite(r[k])));
    const quality=metrics.filter(k=>!NOT_QUALITY.has(k));
    selectOptions(score,quality.map(k=>[k,METRIC[k][0]]));
    sortKey=quality[0] || "name";
    direction=METRIC[sortKey]?.[3]?"desc":"asc";
    hidden.clear(); legend.forEach(b=>pressed(b,true));
    const r=current[0];
    $("result-meta").textContent=r ? [
      current.length+" configurations",r.samples+" valid samples per configuration",
      r.views+" input views",r.targets?r.targets+" target views":"",
    ].filter(Boolean).join(" · "):"No measurements for this setup.";
    $("result-note").textContent = SETUP_NOTES[setup.value] ??
      "The legend filters the chart. The table retains all results in this setup.";
    drawTable(animate); redraw(animate);
  }
  function drawTable(animate=false) {
    const best = new Map();
    for (const key of metrics) {
      const values = current.map(row=>valueAt(row,key)).filter(v=>v!==null);
      if (values.length < 2 || ["system_params","offline_prior_params","gaussian_count"].includes(key)) continue;
      const optimum = METRIC[key][3] ? Math.max(...values) : Math.min(...values);
      best.set(key,optimum.toFixed(METRIC[key][2]));
    }
    const header=el("tr"), spec=[["name","Method"],...metrics.map(k=>[k,METRIC[k][0]])];
    for (const [key,title] of spec) {
      const th=el("th"); th.scope="col";
      if(key===sortKey) th.setAttribute("aria-sort",direction==="asc"?"ascending":"descending");
      const button=el("button",title+(key===sortKey?(direction==="asc"?" ↑":" ↓"):""),"head-sort");
      button.type="button";
      button.addEventListener("click",()=>{
        direction=sortKey===key?(direction==="asc"?"desc":"asc"):(METRIC[key]?.[3]?"desc":"asc");
        sortKey=key; drawTable(true);
        $("result-head").querySelectorAll("button")[spec.findIndex(pair=>pair[0]===key)]?.focus({preventScroll:true});
      });
      th.append(button); header.append(th);
    }
    $("result-head").replaceChildren(header);
    ordered=sortRows(current,sortKey,direction);
    const body=$("result-rows");
    body.replaceChildren(...ordered.map(r=>{
      const row=el("tr");
      row.dataset.reference = r.reference_number;
      cell(row, r.name).append(citeLink(r.reference_number), mechanismTags(r.mechanism));
      metrics.forEach(k=>{
        const value=formatValue(r,k);
        cell(row,value,best.get(k)===value ? "numerical best-value" : "numerical");
      });
      return row;
    }));
    if(animate) fade(body);
  }
  tabs.forEach(t=>t.addEventListener("click",()=>chooseDataset(t.dataset.dataset,true)));
  setup.addEventListener("change",()=>chooseSetup());
  [cost,score].forEach(n=>n.addEventListener("change",()=>redraw(true)));
  new ResizeObserver(()=>redraw()).observe(canvas);
  $("download-current").addEventListener("click",()=>{
    const columns=["name","mechanism","dataset","group","setup","samples"].map(key=>({key,label:key}));
    columns.push(...metrics.map(key=>({key,label:METRIC[key][0]})));
    const rows=ordered.map(r=>{
      const normalized={...r};
      metrics.forEach(k=>{normalized[k]=valueAt(r,k);});
      return normalized;
    });
    const url=URL.createObjectURL(new Blob([csvText(rows,columns)],{type:"text/csv;charset=utf-8"}));
    const a=el("a"); a.href=url; a.download=dataset.toLowerCase()+"-"+setup.value.replaceAll(":","-")+".csv";
    document.body.append(a); a.click(); a.remove();
    setTimeout(()=>URL.revokeObjectURL(url),1000);
  });
  document.addEventListener("timeline-result", ({detail}) => {
    if (!data.some(r=>r.dataset===detail.dataset && r.group===detail.group && r.reference_number===detail.ref)) return;
    chooseDataset(detail.dataset);
    setup.value=detail.group;
    chooseSetup(false);
    const row=$("result-rows").querySelector('[data-reference="'+detail.ref+'"]');
    row.classList.add("tl-selected");
    row.tabIndex=-1;
    row.focus({preventScroll:true});
    row.scrollIntoView({block:"center",inline:"start"});
  });
  const chosen = new URLSearchParams(location.search).get("benchmark");
  chooseDataset(Object.hasOwn(FIRST_GROUP, chosen) ? chosen : "DTU");
}

function motion() {
  if (!("IntersectionObserver" in window) || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const cards = document.querySelectorAll(".section-intro,.mechanism-card,.download-grid article");
  const observer = new IntersectionObserver((entries) => {
    entries.forEach(entry => {
      if (!entry.isIntersecting) return;
      entry.target.classList.add("shown");
      observer.unobserve(entry.target);
    });
  }, {threshold:.08});
  cards.forEach(card=>{card.classList.add("reveal"); observer.observe(card);});
}

$("copy-bibtex").addEventListener("click",async()=>{
  try {
    await navigator.clipboard.writeText($("bibtex").innerText.trim());
    $("copy-state").textContent="Copied";
  } catch {
    const sel=window.getSelection(), range=document.createRange();
    range.selectNodeContents($("bibtex")); sel.removeAllRanges(); sel.addRange(range);
    $("copy-state").textContent="Selected for copying";
  }
});
motion();

async function start() {
  const response=await fetch("./data/survey.json?v=csur1");
  if(!response.ok) throw new Error("Could not load site data");
  const data=await response.json();
  for(const id of ["methods","datasets","settings","evaluations"]) $("count-"+id).textContent=data.counts[id].toLocaleString("en-US");
  methodsIndex(data.methods);
  datasetIndex(data.datasets);
  resultsExplorer(data.results);
}
start().catch(error=>{
  console.error(error);
  for(const id of ["method-count","dataset-count","result-meta"]) $(id).textContent="Unable to load the interactive data. Use the full CSV downloads.";
});
