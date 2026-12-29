const nav = document.getElementById("site-nav");
const toggle = document.querySelector(".menu-toggle");
function menu(open) {
  toggle.setAttribute("aria-expanded",String(open));
  nav.classList.toggle("open",open);
}
toggle.addEventListener("click",()=>menu(!nav.classList.contains("open")));
nav.addEventListener("click",()=>menu(false));
document.addEventListener("click",event=>{
  if (!event.target.closest(".site-header")) menu(false);
});
document.addEventListener("keydown",event=>{
  if (event.key==="Escape" && nav.classList.contains("open")) {
    menu(false);
    toggle.focus();
  }
});
matchMedia("(min-width: 901px)").addEventListener("change",()=>menu(false));

const scene = document.getElementById("scene-image");
if (scene) {
  const captions = {
    cloud: "Point cloud of the Vienna State Opera façade",
    rgb: "Input photograph of the Vienna State Opera",
    depth: "Axial depth visualization of the Vienna State Opera"
  };
  const controls = document.querySelectorAll("[data-scene]");
  controls.forEach(button=>button.addEventListener("click",()=>{
    const mode=button.dataset.scene;
    controls.forEach(control=>control.setAttribute("aria-pressed",String(button===control)));
    scene.src="media/opera-"+mode+".png";
    scene.alt=captions[mode];
  }));

  const dialog=document.getElementById("image-viewer");
  const title=document.getElementById("viewer-label");
  const pane=dialog.querySelector(".viewer-content");
  document.querySelectorAll("[data-zoom]").forEach(button=>button.addEventListener("click",()=>{
    const img=document.getElementById(button.dataset.zoom);
    const enlarged=new Image();
    enlarged.src=img.src;
    enlarged.alt=img.alt;
    enlarged.addEventListener("click",()=>enlarged.classList.toggle("full-size"));
    title.textContent=img.alt;
    pane.replaceChildren(enlarged);
    dialog.showModal();
  }));
  document.getElementById("expand-outline").addEventListener("click",()=>{
    title.textContent="Survey outline";
    pane.replaceChildren(document.querySelector(".outline-map").cloneNode(true));
    dialog.showModal();
  });
  document.getElementById("close-viewer").addEventListener("click",()=>dialog.close());
  dialog.addEventListener("close",()=>pane.replaceChildren());
  dialog.addEventListener("click",event=>{
    if(event.target===dialog) dialog.close();
  });
}
