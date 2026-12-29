(() => {
  const data = window.surveyTimeline;
  if (!data) return;
  const {rows, stems, dots, curve, labels} = data;
  const root = document.getElementById("timeline");
  const $ = selector => root.querySelector(selector);
  const plot = $("#tl-plot"), scroll = $(".tl-scroll"), dialog = $("#tl-detail");
  const query = $(".tl-search input"), period = $("#tl-period"), featured = $("#tl-featured");
  const types = ["View-indexed", "Spatial query", "Regular grid", "Irregular set"];
  const units = ["Image location", "3D point or ray", "Grid cell", "Set element"];
  const dates = ["Before 2024", "2024", "2025 Jan–May", "2025 Jun–Dec", "2026 Jan–May", "2026 Jun–Dec"];
  let active = -1;
  const node = (tag, cls, text) => {
    const el = document.createElement(tag);
    el.className = cls;
    el.textContent = text;
    return el;
  };
  const press = (el, on) => el.setAttribute("aria-pressed",String(on));
  const normal = s => s.toLowerCase().replaceAll("π","pi").replaceAll("³","3").replaceAll("ω","omega").replace(/[^a-z0-9]/g,"");
  const locate = (el,x,y) => {
    el.style.left = (100*x/581.04)+"%";
    el.style.top = (100*y/249.96)+"%";
    return el;
  };
  // The SVG contains only geometry traced from the vector figure. All labels are HTML.
  const svg = (tag, attrs) => {
    const el = document.createElementNS("http://www.w3.org/2000/svg",tag);
    for (const [key,value] of Object.entries(attrs)) el.setAttribute(key,value);
    return el;
  };
  const axis = svg("svg", {viewBox:"0 0 581.04 249.96","aria-hidden":"true"});
  const gradient = svg("linearGradient",{id:"tl-spectrum"});
  ["#e54854","#f68932","#f2c731","#36b569","#15bfd1","#3676e0","#8841ce"].forEach((c,j) =>
    gradient.append(svg("stop",{offset:j/6,"stop-color":c})));
  axis.append(gradient);
  const lines = stems.map(([x1,y1,x2,y2]) => {
    const el = svg("line",{x1,y1,x2,y2,stroke:"#aab8c4","stroke-width":.46});
    axis.append(el);
    return el;
  });
  axis.append(svg("path",{d:curve,fill:"url(#tl-spectrum)"}));
  dots.forEach(([x,y,r,b]) => axis.append(svg("circle",{cx:(x+r)/2,cy:(y+b)/2,r:1.5,fill:"white",stroke:"#304661","stroke-width":.55})));
  plot.append(axis,locate(node("span","tl-side","View-indexed"),5,57),locate(node("span","tl-side","Non-view-indexed"),5,187));
  const eraButtons = labels.map(([x,y,r,b],i) => {
    period.add(new Option(dates[i],i));
    const btn=locate(node("button","tl-era",dates[i]),(x+r)/2,(y+b)/2);
    btn.addEventListener("click",()=>{period.value = period.value===String(i) ? "" : String(i); update();});
    plot.append(btn);
    return btn;
  });
  const typeButtons = ["All",...types].map((label,i)=>{
    const btn=node("button","tl-filter",label);
    btn.dataset.t=i-1;
    btn.addEventListener("click",()=>{active = active===i-1 ? -1 : i-1;update();});
    $(".tl-types").append(btn);
    return btn;
  });
  function details(r) {
    dialog.dataset.t=r.type;
    $("#tl-title").textContent=r.name;
    $("#tl-meta").textContent=[r.venue,r.year].filter(Boolean).join(" ")+" · Reference ["+window.citationLabels[r.ref]+"]";
    $("#tl-mechanism").textContent=types[r.type]+" prediction · "+units[r.type]+(r.note?" · "+r.note:"");
    $(".tl-citation h4").textContent=r.title;
    $(".tl-citation p").textContent=r.authors;
    $("#tl-ref").textContent="View citation";
    $("#tl-ref").href="references.html#ref-"+r.ref;
    $("#tl-paper").href=r.url;
    const results = $("#tl-results");
    results.replaceChildren();
    if (r.settings.length) {
      results.append(node("h4","","Measured configurations"));
      for (const [dataset, group, setup] of r.settings) {
        const link=node("a","tl-benchmark",dataset+" · "+setup+" ↗");
        link.href="#results";
        link.onclick=event=>{
          dialog.close();
          if(!document.querySelector("#result-setup option")) return;
          event.preventDefault();
          document.dispatchEvent(new CustomEvent("timeline-result", {detail:{dataset,group,ref:r.ref}}));
        };
        results.append(link);
      }
    }
    dialog.showModal();
  }
  $(".tl-close").onclick=()=>dialog.close();
  dialog.addEventListener("click",event=>{
    const box=dialog.getBoundingClientRect();
    if (event.clientX<box.left||event.clientX>box.right||event.clientY<box.top||event.clientY>box.bottom) dialog.close();
  });
  const entries=rows.map(r=>{
    const btn=locate(node("button","tl-method",""),r.x,r.y);
    btn.dataset.t=r.type;
    btn.setAttribute("aria-label",r.name+", "+[r.venue,r.year].filter(Boolean).join(" ")+", "+types[r.type]+(r.note?", "+r.note:""));
    btn.setAttribute("aria-haspopup","dialog");
    btn.title=r.title;
    btn.dataset.ref=r.ref;
    if (r.featured) btn.classList.add("tl-highlight");
    const name=node("strong","",r.name);
    if(r.name==="Generative Densification") name.className="tl-double";
    btn.append(name,node("small","",[r.venue,r.year].filter(Boolean).join(" ")));
    if (r.note) btn.append(node("small","tl-note",r.note));
    btn.append(node("span","tl-list-type",types[r.type]));
    btn.onclick=()=>details(r);
    plot.append(btn);
    return {r,btn,key:normal([r.name,r.title,r.authors,r.venue,r.year,r.measured,r.note,window.citationLabels[r.ref]].join(" "))};
  });
  function update() {
    const term=normal(query.value);
    const used=new Set();
    let count=0, first;
    for(const {r,btn,key} of entries) {
      const yes=(active<0||r.type===active)&&(!period.value||r.period===Number(period.value))&&(!featured.checked||r.featured)&&key.includes(term);
      btn.hidden=!yes;
      if(yes) {count++;used.add(r.x);first??=btn;}
    }
    lines.forEach((line,i)=>line.style.opacity=used.has(stems[i][0])?"1":"0");
    typeButtons.forEach((b,i)=>press(b,active===i-1));
    eraButtons.forEach((b,i)=>press(b,String(i)===period.value));
    $("#tl-count").textContent=count+" of "+rows.length+" methods";
    $("#tl-reset").hidden=active<0&&!period.value&&!featured.checked&&!query.value;
    scroll.hidden=!count;
    $(".tl-empty").hidden=!!count;
    if (!root.classList.contains("tl-list") && first && scroll.scrollWidth>scroll.clientWidth) {
      scroll.scrollLeft=(!term&&!period.value)?0:first.offsetLeft-scroll.clientWidth/2;
    }
  }
  function setMode(mode) {
    root.classList.toggle("tl-list",mode==="list");
    root.querySelectorAll("[data-mode]").forEach(b=>press(b,b.dataset.mode===mode));
    update();
  }
  root.querySelectorAll("[data-mode]").forEach(b=>b.onclick=()=>setMode(b.dataset.mode));
  $("#tl-reset").onclick=()=>{active=-1;period.value=query.value="";featured.checked=false;update();};
  query.oninput=update;period.onchange=update;featured.onchange=update;
  $(".tl-fallback").hidden=true;
  $("#timeline-app").hidden=false;
  setMode("chart");
})();
