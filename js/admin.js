/* Panel /admin: formularios para textos, torneos, tienda y galería.
   Parte de lo que se ve hoy en la página (datos.js + lo ya editado) y guarda en /api/contenido. */
(function(){
const $=s=>document.querySelector(s);
const D=DATOS;

/* ---------- estado editable (copia de lo que muestra la página) ---------- */
const st=structuredClone({
  club:{nombre:D.club.nombre,lema:D.club.lema,ciudad:D.club.ciudad},
  clases:{precio:D.clases.precio,nota:D.clases.nota,incluye:D.clases.incluye},
  tienda:{nota:D.tienda.nota,productos:D.tienda.productos},
  torneos:D.torneos,resultados:D.resultados,galeria:D.galeria
});

/* ---------- utilidades ---------- */
const h=(t,a={},...c)=>{const e=document.createElement(t);
  for(const[k,v]of Object.entries(a)){
    if(k==="class")e.className=v;
    else if(k.startsWith("on"))e.addEventListener(k.slice(2),v);
    else if(v!==false&&v!=null)e.setAttribute(k,v)}
  c.flat().forEach(x=>e.append(x&&x.nodeType?x:document.createTextNode(x??"")));return e};

let sucioFlag=false;
function estado(txt,cls=""){const e=$("#estado");e.textContent=txt;e.className=cls}
function sucio(){if(!sucioFlag){sucioFlag=true;estado("Hay cambios sin guardar","warn")}}
function aviso(m){const t=h("div",{class:"toast",role:"status"},m);document.body.append(t);setTimeout(()=>t.remove(),3200)}
window.addEventListener("beforeunload",e=>{if(sucioFlag){e.preventDefault();e.returnValue=""}});

async function api(ruta,{method="GET",body,tipo="application/json"}={}){
  const r=await fetch(ruta,{method,headers:{"X-Admin":"1","Content-Type":tipo},body,credentials:"same-origin"});
  let j={};try{j=await r.json()}catch(e){}
  if(r.status===401&&ruta!=="/api/login"){mostrarLogin();throw new Error(j.error||"Sesión vencida. Entra otra vez.")}
  if(!r.ok)throw new Error(j.error||"No se pudo completar la acción.");
  return j}

/* ---------- campos ---------- */
function campo(lab,obj,key,o={}){
  const tipo=o.tipo||"text";
  const inp=o.area?h("textarea",{rows:o.rows||3,maxlength:o.max}):
    h("input",{type:tipo,maxlength:o.max,placeholder:o.ph||"",min:tipo==="number"?0:null,step:tipo==="number"?"any":null});
  inp.value=obj[key]??"";
  inp.addEventListener("input",()=>{obj[key]=inp.value;sucio()});
  return h("label",{class:"f"+(o.full?" full":"")},lab,inp)}

function lineas(lab,obj,key,o={}){
  const t=h("textarea",{rows:o.rows||5});t.value=(obj[key]||[]).join("\n");
  t.addEventListener("input",()=>{obj[key]=t.value.split("\n").map(x=>x.trim()).filter(Boolean);sucio()});
  return h("label",{class:"f full"},lab,t,o.hint?h("span",{class:"hint"},o.hint):"")}

function lista(lab,obj,key,opciones,o={}){
  const s=h("select");const vals=opciones.map(x=>x[0]);
  if(obj[key]&&!vals.includes(obj[key]))opciones=[...opciones,[obj[key],obj[key]]];
  opciones.forEach(([v,t])=>s.append(h("option",{value:v},t)));
  s.value=obj[key]||opciones[0][0];obj[key]=s.value;
  s.addEventListener("change",()=>{obj[key]=s.value;sucio()});
  return h("label",{class:"f"+(o.full?" full":"")},lab,s)}

/* ---------- imágenes: se reducen en el navegador y se suben al guardarlas ---------- */
async function preparar(file){
  const bmp=await createImageBitmap(file);
  const k=Math.min(1,1600/Math.max(bmp.width,bmp.height));
  const c=h("canvas");c.width=Math.round(bmp.width*k);c.height=Math.round(bmp.height*k);
  c.getContext("2d").drawImage(bmp,0,0,c.width,c.height);
  const blob=await new Promise(r=>c.toBlob(r,"image/webp",.85));
  return blob||new Promise(r=>c.toBlob(r,"image/jpeg",.88))}

function imagen(obj,key,nota){
  const box=h("div",{class:"img-box"});
  const pintar=()=>box.replaceChildren(obj[key]?h("img",{src:obj[key],alt:""}):"Sin imagen");
  pintar();
  const file=h("input",{type:"file",accept:"image/*",hidden:true});
  const subir=h("button",{class:"btn btn-sec btn-sm",type:"button"},obj[key]?"Cambiar imagen":"Subir imagen");
  const quitar=h("button",{class:"btn btn-del btn-sm",type:"button"},"Quitar");
  quitar.hidden=!obj[key];
  subir.onclick=()=>file.click();
  quitar.onclick=()=>{obj[key]="";pintar();quitar.hidden=true;subir.textContent="Subir imagen";sucio()};
  file.onchange=async()=>{
    const f=file.files[0];if(!f)return;
    subir.disabled=true;subir.textContent="Subiendo…";
    try{
      const blob=await preparar(f);
      const r=await api("/api/imagen",{method:"POST",body:blob,tipo:blob.type});
      obj[key]=r.url;pintar();quitar.hidden=false;subir.textContent="Cambiar imagen";sucio();
    }catch(e){subir.textContent=obj[key]?"Cambiar imagen":"Subir imagen";aviso(e.message||"No se pudo subir la imagen.")}
    subir.disabled=false;file.value=""};
  return h("div",{class:"img full"},box,h("div",{},h("div",{class:"img-btns"},subir,quitar,file),h("small",{},nota||"JPG, PNG o WebP. Se ajusta el tamaño solo.")))}

/* ---------- vistas ---------- */
let tab="textos";
const vista=$("#vista");
function render(){
  const y=window.scrollY;
  document.querySelectorAll("#tabs button").forEach(b=>b.classList.toggle("on",b.dataset.t===tab));
  vista.replaceChildren(...({textos,torneos,tienda,galeria}[tab])());
  window.scrollTo(0,y)}
const reorden=(arr,i,d)=>{const j=i+d;if(j<0||j>=arr.length)return;[arr[i],arr[j]]=[arr[j],arr[i]];sucio();render()};
const quitarDe=(arr,i,msg)=>{if(confirm(msg)){arr.splice(i,1);sucio();render()}};

function textos(){return[
  h("h2",{},"Textos de la página"),h("p",{class:"sub"},"Lo que escribas aquí se cambia en toda la página."),
  h("div",{class:"card"},h("div",{class:"card-head"},h("b",{},"La academia")),
    h("div",{class:"grid2"},
      campo("Nombre",st.club,"nombre",{max:60}),campo("Ciudad",st.club,"ciudad",{max:80}),
      campo("Frase de portada",st.club,"lema",{max:120,full:true}))),
  h("div",{class:"card"},h("div",{class:"card-head"},h("b",{},"Clases y mensualidad")),
    h("div",{class:"grid2"},
      campo("Mensualidad (S/)",st.clases,"precio",{tipo:"number"}),
      campo("Nota debajo del plan",st.clases,"nota",{max:300}),
      lineas("Qué incluye la mensualidad",st.clases,"incluye",{hint:"Una línea por cada punto."})))]}

function torneos(){
  const hoy=new Date().toISOString().slice(0,10);
  return[
  h("h2",{},"Torneos"),
  h("p",{class:"sub"},"Los torneos cuya fecha ya pasó se mueven solos a “Resultados recientes” en la página."),
  ...(st.torneos.length?[]:[h("div",{class:"empty"},"No hay torneos próximos. Agrega el primero.")]),
  ...st.torneos.map((t,i)=>h("div",{class:"card"},
    h("div",{class:"card-head"},h("b",{},t.nombre||"Torneo nuevo"),
      h("div",{},h("button",{class:"btn btn-del btn-sm",type:"button",onclick:()=>quitarDe(st.torneos,i,"¿Eliminar este torneo?")},"Eliminar"))),
    h("div",{class:"grid2"},
      campo("Nombre del torneo *",t,"nombre",{max:100}),campo("Fecha *",t,"fecha",{tipo:"date"}),
      campo("Lugar",t,"lugar",{max:120}),campo("Categorías",t,"categoria",{max:100,ph:"Infantil, juvenil y adulto"}),
      campo("Detalles",t,"detalle",{max:300,area:true,rows:2,full:true}),
      imagen(t,"img","Afiche o foto del torneo (opcional)")))),
  h("button",{class:"btn add",type:"button",onclick:()=>{st.torneos.push({fecha:hoy,nombre:"",lugar:"",categoria:"",detalle:"",img:""});sucio();render()}},"+ Agregar torneo"),
  h("h2",{style:"margin-top:2.2rem"},"Resultados recientes"),
  h("p",{class:"sub"},"Torneos pasados con sus medallas."),
  ...st.resultados.map((r,i)=>h("div",{class:"card"},
    h("div",{class:"card-head"},h("b",{},r.nombre||"Resultado nuevo"),
      h("div",{},h("button",{class:"btn btn-del btn-sm",type:"button",onclick:()=>quitarDe(st.resultados,i,"¿Eliminar este resultado?")},"Eliminar"))),
    h("div",{class:"grid2"},
      campo("Torneo *",r,"nombre",{max:100}),campo("Fecha *",r,"fecha",{tipo:"date"}),
      campo("Resultado",r,"resultado",{max:120,full:true,ph:"3 oros · 5 platas · 4 bronces"})))),
  h("button",{class:"btn btn-sec add",type:"button",onclick:()=>{st.resultados.push({fecha:hoy,nombre:"",resultado:""});sucio();render()}},"+ Agregar resultado")]}

const ICONOS=[["gi","Karategi"],["belt","Cinturón"],["glove","Guantín"],["shin","Espinillera"],["chest","Peto"],["mouth","Protector bucal"]];
function tienda(){return[
  h("h2",{},"Tienda"),h("p",{class:"sub"},"Productos, fotos y precios. Si un producto tiene varias tallas, agrega una fila por talla con su precio."),
  h("div",{class:"card"},campo("Aviso al pie de la tienda",st.tienda,"nota",{max:300,area:true,rows:2,full:true})),
  ...(st.tienda.productos.length?[]:[h("div",{class:"empty"},"No hay productos. Agrega el primero.")]),
  ...st.tienda.productos.map((p,i,arr)=>{
    const colores={v:(p.colores||[]).join(", ")};
    const cols=campo("Colores (opcional, separados por coma)",colores,"v",{max:120,ph:"Rojo, Azul"});
    cols.querySelector("input").addEventListener("input",()=>{p.colores=colores.v.split(",").map(x=>x.trim()).filter(Boolean)});
    p.variantes=p.variantes||[["Único",0]];
    return h("div",{class:"card"},
    h("div",{class:"card-head"},h("b",{},p.nombre||"Producto nuevo"),
      h("div",{},
        h("button",{class:"btn btn-sec btn-sm",type:"button",title:"Subir",onclick:()=>reorden(arr,i,-1)},"↑"),
        h("button",{class:"btn btn-sec btn-sm",type:"button",title:"Bajar",onclick:()=>reorden(arr,i,1)},"↓"),
        h("button",{class:"btn btn-del btn-sm",type:"button",onclick:()=>quitarDe(arr,i,"¿Eliminar este producto?")},"Eliminar"))),
    h("div",{class:"grid2"},
      campo("Nombre *",p,"nombre",{max:80}),campo("Etiqueta (opcional)",p,"badge",{max:24,ph:"Más vendido"}),
      campo("Descripción",p,"desc",{max:240,area:true,rows:2,full:true}),
      lista("Se elige por",p,"opcion",[["Talla","Talla"],["Color","Color"],["Modelo","Modelo"],["Tamaño","Tamaño"]]),
      lista("Dibujo si no hay foto",p,"icono",ICONOS),
      cols,
      imagen(p,"img","Foto del producto (si no subes, se muestra un dibujo)"),
      h("div",{class:"full"},
        h("div",{class:"var-h"},h("span",{},p.opcion==="Color"?"Color":"Talla / opción"),h("span",{},"Precio (S/)"),h("span")),
        h("div",{class:"vars"},...p.variantes.map((v,j)=>{
          const a=h("input",{maxlength:20,"aria-label":"Talla u opción"});a.value=v[0];a.oninput=()=>{v[0]=a.value;sucio()};
          const b=h("input",{type:"number",min:0,step:"any","aria-label":"Precio"});b.value=v[1];b.oninput=()=>{v[1]=b.value;sucio()};
          return h("div",{class:"var"},a,b,h("button",{class:"x",type:"button",title:"Quitar",onclick:()=>{if(p.variantes.length>1){p.variantes.splice(j,1);sucio();render()}}},"×"))})),
        h("button",{class:"btn btn-sec btn-sm add",type:"button",onclick:()=>{p.variantes.push(["",0]);sucio();render()}},"+ Agregar talla u opción"))))}),
  h("button",{class:"btn add",type:"button",onclick:()=>{st.tienda.productos.push({id:"",nombre:"",desc:"",icono:"gi",opcion:"Talla",img:"",variantes:[["Único",0]]});sucio();render()}},"+ Agregar producto")]}

function galeria(){return[
  h("h2",{},"Galería"),h("p",{class:"sub"},"Fotos del dojo. Las que no tengan imagen se ven como un recuadro decorativo."),
  ...st.galeria.map((g,i,arr)=>h("div",{class:"card"},
    h("div",{class:"card-head"},h("b",{},g.titulo||"Foto "+(i+1)),
      h("div",{},
        h("button",{class:"btn btn-sec btn-sm",type:"button",onclick:()=>reorden(arr,i,-1)},"↑"),
        h("button",{class:"btn btn-sec btn-sm",type:"button",onclick:()=>reorden(arr,i,1)},"↓"),
        h("button",{class:"btn btn-del btn-sm",type:"button",onclick:()=>quitarDe(arr,i,"¿Eliminar esta foto?")},"Eliminar"))),
    h("div",{class:"grid2"},campo("Título",g,"titulo",{max:80}),imagen(g,"src")))),
  h("button",{class:"btn add",type:"button",onclick:()=>{st.galeria.push({src:"",titulo:""});sucio();render()}},"+ Agregar foto")]}

/* ---------- guardar y restaurar ---------- */
function revisar(){
  const falta=[];
  st.torneos.forEach((t,i)=>{if(!t.nombre?.trim()||!t.fecha)falta.push(`Torneo ${i+1}: falta el nombre o la fecha`)});
  st.resultados.forEach((r,i)=>{if(!r.nombre?.trim()||!r.fecha)falta.push(`Resultado ${i+1}: falta el torneo o la fecha`)});
  st.tienda.productos.forEach((p,i)=>{if(!p.nombre?.trim())falta.push(`Producto ${i+1}: falta el nombre`)});
  if(!(Number(st.clases.precio)>0))falta.push("La mensualidad debe ser mayor que 0");
  return falta}

$("#guardar").onclick=async()=>{
  const falta=revisar();
  if(falta.length){alert("Revisa esto antes de guardar:\n\n• "+falta.join("\n• "));return}
  const b=$("#guardar");b.disabled=true;estado("Guardando…");
  try{
    await api("/api/contenido",{method:"PUT",body:JSON.stringify(st)});
    sucioFlag=false;estado("Guardado ✓ Ya se ve en la página","ok");
  }catch(e){estado(e.message,"bad")}
  b.disabled=false};

async function restaurar(a,msg){
  if(!confirm(msg))return;
  try{await api("/api/restaurar",{method:"POST",body:JSON.stringify({a})});sucioFlag=false;location.reload()}
  catch(e){aviso(e.message)}}
$("#anterior").onclick=()=>restaurar("anterior","¿Volver a la versión que había antes de tu último guardado?");
$("#original").onclick=()=>restaurar("original","Se borrarán TODOS tus cambios y la página quedará como se entregó. Las imágenes subidas no se pierden, pero dejarán de usarse. ¿Seguro?");
$("#salir").onclick=async()=>{try{await fetch("/api/logout",{method:"POST",headers:{"X-Admin":"1"}})}catch(e){}sucioFlag=false;location.reload()};
$("#tabs").onclick=e=>{const b=e.target.closest("button");if(b){tab=b.dataset.t;render()}};

/* ---------- entrar ---------- */
function mostrarLogin(){$("#app").hidden=true;$("#login").hidden=false;$("#pw").focus()}
function mostrarApp(){$("#login").hidden=true;$("#app").hidden=false;render()}
$("#loginForm").onsubmit=async e=>{
  e.preventDefault();$("#loginErr").textContent="";
  try{await api("/api/login",{method:"POST",body:JSON.stringify({password:$("#pw").value})});$("#pw").value="";mostrarApp()}
  catch(err){$("#loginErr").textContent=err.message}};

(async()=>{
  try{const r=await fetch("/api/sesion",{credentials:"same-origin"});const j=await r.json();j.ok?mostrarApp():mostrarLogin()}
  catch(e){document.body.replaceChildren(h("p",{style:"padding:2rem"},"El panel solo funciona en la página publicada en Cloudflare."))}
})();
})();
