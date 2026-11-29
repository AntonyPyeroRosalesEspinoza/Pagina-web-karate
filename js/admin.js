/* Panel /admin: formularios para textos, torneos, tienda y galería.
   Parte de lo que se ve hoy en la página (datos.js + lo ya editado) y guarda en /api/contenido. */
(function(){
const $=s=>document.querySelector(s);
const D=DATOS;

/* ---------- estado editable (copia de lo que muestra la página) ---------- */
const st=structuredClone({
  club:{nombre:D.club.nombre,lema:D.club.lema,ciudad:D.club.ciudad},
  clases:{precio:D.clases.precio,nota:D.clases.nota,incluye:D.clases.incluye},
  contacto:{whatsapp:D.contacto.whatsapp,telefono:D.contacto.telefono,yape:D.contacto.yape,direccion:D.contacto.direccion,mapa:D.contacto.mapa},
  mensajes:Object.assign({general:"",matricula:"",pedido:"",pedidoCierre:""},D.mensajes),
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

const SIN_SESION=["login","recuperar","restablecer"];
async function api(ruta,{method="GET",body,tipo="application/json"}={}){
  const r=await fetch("/api/admin/"+ruta,{method,headers:{"X-Admin":"1","Content-Type":tipo},body,credentials:"same-origin"});
  let j={};try{j=await r.json()}catch(e){}
  if(r.status===401&&!SIN_SESION.includes(ruta)){sucioFlag=false;pantalla("entrar");throw new Error(j.error||"Tu sesión terminó. Entra otra vez.")}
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
      const r=await api("imagen",{method:"POST",body:blob,tipo:blob.type});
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
  vista.replaceChildren(...({textos,contacto,torneos,tienda,galeria,seguridad}[tab])());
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

/* ---------- WhatsApp y ubicación ---------- */
const numeroWa=v=>{let w=String(v||"").replace(/\D/g,"");if(/^9\d{8}$/.test(w))w="51"+w;return /^\d{8,15}$/.test(w)?w:""};
function coordsDe(txt){
  txt=String(txt||"");
  const pats=[/@(-?\d+\.\d+),\s*(-?\d+\.\d+)/,/!3d(-?\d+\.\d+)!4d(-?\d+\.\d+)/,
    /[?&](?:q|query|ll|center|destination)=(-?\d+\.\d+)(?:,|%2C)\s*(-?\d+\.\d+)/,/^\s*(-?\d{1,2}\.\d+)\s*,\s*(-?\d{1,3}\.\d+)\s*$/];
  for(const p of pats){const m=txt.match(p);if(m){const lat=+m[1],lon=+m[2];if(Math.abs(lat)<=90&&Math.abs(lon)<=180)return{lat,lon}}}
  return null}

function contacto(){
  const c=st.contacto;
  // WhatsApp: se escribe el celular de 9 dígitos; el 51 se agrega solo
  const waObj={v:String(c.whatsapp||"").replace(/^51(?=9\d{8}$)/,"")};
  const waCampo=campo("Número de WhatsApp *",waObj,"v",{max:20,ph:"987 654 321"});
  const probar=h("a",{class:"btn btn-sec btn-sm",target:"_blank",rel:"noopener"},"Probar en WhatsApp ↗");
  const waInfo=h("p",{class:"hint"});
  const actWa=()=>{const n=numeroWa(waObj.v);c.whatsapp=n||waObj.v;probar.hidden=!n;
    if(n)probar.href=`https://wa.me/${n}?text=${encodeURIComponent("Prueba desde el panel de mi página")}`;
    waInfo.textContent=n?`Los clientes escribirán a: +${n}`:"Escribe los 9 dígitos del celular.";waInfo.className="hint"+(n?"":" warn")};
  waCampo.querySelector("input").addEventListener("input",actWa);actWa();

  const mapaObj={v:c.mapa?`${c.mapa.lat}, ${c.mapa.lon}`:""};
  const mapaCampo=campo("Ubicación del local en el mapa",mapaObj,"v",{max:800,ph:"-11.4189, -75.6903"});
  const verMapa=h("a",{class:"btn btn-sec btn-sm",target:"_blank",rel:"noopener"},"Ver en el mapa ↗");
  const mapaInfo=h("p",{class:"hint"});
  const actMapa=()=>{const k=coordsDe(mapaObj.v);if(k)c.mapa=k;verMapa.hidden=!k;
    if(k)verMapa.href=`https://www.openstreetmap.org/?mlat=${k.lat}&mlon=${k.lon}#map=18/${k.lat}/${k.lon}`;
    const vacio=!mapaObj.v.trim();
    mapaInfo.textContent=k?"Ubicación reconocida ✓":vacio?"":"No reconozco esa ubicación. Pega los números como se explica abajo.";
    mapaInfo.className="hint"+(k||vacio?"":" warn")};
  mapaCampo.querySelector("input").addEventListener("input",actMapa);actMapa();

  return[
  h("h2",{},"WhatsApp y ubicación"),h("p",{class:"sub"},"Si cambias de número o de local, actualízalo aquí y toda la página se corrige sola."),
  h("div",{class:"card"},h("div",{class:"card-head"},h("b",{},"Números")),
    h("div",{class:"grid2"},
      h("div",{},waCampo,waInfo,probar),
      campo("Teléfono para llamadas",c,"telefono",{max:30,ph:"+51 987 654 321"}),
      campo("Número de Yape / Plin",c,"yape",{max:30,ph:"987 654 321"}))),
  h("div",{class:"card"},h("div",{class:"card-head"},h("b",{},"Local")),
    h("div",{class:"grid2"},
      campo("Dirección",c,"direccion",{max:160,full:true,ph:"Jr. Lima 123, Tarma (frente a…)"}),
      h("div",{class:"full"},mapaCampo,mapaInfo,verMapa,
        h("p",{class:"hint"},"Cómo obtenerla: abre Google Maps en tu PC, haz clic derecho sobre tu local y haz clic en los números que aparecen arriba del menú (se copian solos). Luego pégalos aquí.")))),
  h("div",{class:"card"},h("div",{class:"card-head"},h("b",{},"Mensajes que llegan por WhatsApp")),
    h("p",{class:"sub"},"Es el texto que aparece escrito cuando un cliente toca un botón de WhatsApp. Donde pongas {club} se escribe el nombre de la academia."),
    h("div",{class:"grid2"},
      campo("Botón verde de WhatsApp",st.mensajes,"general",{max:300,area:true,rows:2,full:true}),
      campo("Inicio de la ficha de matrícula",st.mensajes,"matricula",{max:200,full:true}),
      campo("Inicio de un pedido de la tienda",st.mensajes,"pedido",{max:200}),
      campo("Final de un pedido de la tienda",st.mensajes,"pedidoCierre",{max:200})))]}

/* ---------- Seguridad ---------- */
function seguridad(){
  const yo={actual:"",nueva:"",nueva2:""};
  const cambiar=h("button",{class:"btn",type:"button"},"Cambiar contraseña");
  cambiar.onclick=async()=>{
    if(yo.nueva.length<10)return aviso("La nueva contraseña debe tener al menos 10 caracteres.");
    if(yo.nueva!==yo.nueva2)return aviso("Las dos contraseñas nuevas no coinciden.");
    cambiar.disabled=true;
    try{await api("clave",{method:"POST",body:JSON.stringify({actual:yo.actual,nueva:yo.nueva})});aviso("Contraseña cambiada ✓");render()}
    catch(e){aviso(e.message)}
    cambiar.disabled=false};

  const registro=h("div",{},h("p",{class:"sub"},"Cargando…"));
  api("actividad").then(r=>registro.replaceChildren(r.registro.length?
    h("table",{class:"log"},h("tbody",{},...r.registro.slice(0,40).map(x=>h("tr",{class:/incorrecta/.test(x.accion)?"mal":""},
      h("td",{},new Date(x.t).toLocaleString("es-PE",{dateStyle:"short",timeStyle:"short"})),h("td",{},x.quien),h("td",{},x.accion),h("td",{class:"mut"},x.desde||""))))):
    h("p",{class:"sub"},"Sin actividad todavía."))).catch(e=>registro.replaceChildren(e.message));

  const bloques=[
  h("h2",{},"Seguridad"),
  h("p",{class:"sub"},`Entraste como ${SES.nombre} (${SES.email}). Solo dos personas pueden entrar a este panel: el dueño y el diseñador.`),
  h("div",{class:"card"},h("div",{class:"card-head"},h("b",{},"Cambiar mi contraseña")),
    h("div",{class:"grid2"},
      campo("Contraseña actual",yo,"actual",{tipo:"password"}),h("span"),
      campo("Nueva contraseña (mínimo 10 caracteres)",yo,"nueva",{tipo:"password"}),
      campo("Repite la nueva contraseña",yo,"nueva2",{tipo:"password"})),
    h("div",{class:"add"},cambiar),
    h("p",{class:"hint"},SES.correo?"Si olvidas tu contraseña, usa “¿Olvidaste tu contraseña?” al entrar y te llegará un enlace a tu correo.":
      "La recuperación por correo aún no está activada: si olvidas tu contraseña, pide ayuda al diseñador."))];

  if(SES.rol==="disenador"){
    const caja=h("div");
    const enlace=h("button",{class:"btn btn-sec",type:"button",disabled:!SES.correo||null},"Enviar enlace de recuperación al dueño");
    enlace.onclick=async()=>{try{await api("usuario",{method:"POST",body:JSON.stringify({accion:"enlace"})});aviso("Enlace enviado al correo del dueño ✓")}catch(e){aviso(e.message)}};
    const temporal=h("button",{class:"btn btn-sec",type:"button"},"Crear contraseña temporal para el dueño");
    temporal.onclick=async()=>{
      if(!confirm("La contraseña actual del dueño dejará de funcionar y se cerrarán sus sesiones. ¿Continuar?"))return;
      try{const r=await api("usuario",{method:"POST",body:JSON.stringify({accion:"temporal"})});
        caja.replaceChildren(h("div",{class:"clave"},h("span",{},"Contraseña temporal del dueño:"),h("code",{},r.clave),
          h("small",{},"Dísela por llamada o en persona (no por chat). Al entrar, el panel le pedirá crear la suya. No se volverá a mostrar.")))}
      catch(e){aviso(e.message)}};
    bloques.push(h("div",{class:"card"},h("div",{class:"card-head"},h("b",{},"Ayudar al dueño (solo diseñador)")),
      h("p",{class:"sub"},"Si el dueño olvidó su contraseña y no puede usar su correo."),
      h("div",{class:"img-btns"},enlace,temporal),caja));
  }
  bloques.push(h("div",{class:"card"},h("div",{class:"card-head"},h("b",{},"Actividad reciente")),
    h("p",{class:"sub"},"Quién entró y qué cambió. Si ves algo que no hiciste, cambia tu contraseña y avisa al diseñador."),registro));
  return bloques}

/* ---------- guardar y restaurar ---------- */
function revisar(){
  const falta=[];
  st.torneos.forEach((t,i)=>{if(!t.nombre?.trim()||!t.fecha)falta.push(`Torneo ${i+1}: falta el nombre o la fecha`)});
  st.resultados.forEach((r,i)=>{if(!r.nombre?.trim()||!r.fecha)falta.push(`Resultado ${i+1}: falta el torneo o la fecha`)});
  st.tienda.productos.forEach((p,i)=>{if(!p.nombre?.trim())falta.push(`Producto ${i+1}: falta el nombre`)});
  if(!(Number(st.clases.precio)>0))falta.push("La mensualidad debe ser mayor que 0");
  if(!numeroWa(st.contacto.whatsapp))falta.push("El número de WhatsApp no es válido (9 dígitos del celular)");
  return falta}

$("#guardar").onclick=async()=>{
  const falta=revisar();
  if(falta.length){alert("Revisa esto antes de guardar:\n\n• "+falta.join("\n• "));return}
  const b=$("#guardar");b.disabled=true;estado("Guardando…");
  try{
    await api("contenido",{method:"PUT",body:JSON.stringify(st)});
    sucioFlag=false;estado("Guardado ✓ Ya se ve en la página","ok");
  }catch(e){estado(e.message,"bad")}
  b.disabled=false};

async function restaurar(a,msg){
  if(!confirm(msg))return;
  try{await api("restaurar",{method:"POST",body:JSON.stringify({a})});sucioFlag=false;location.reload()}
  catch(e){aviso(e.message)}}
$("#anterior").onclick=()=>restaurar("anterior","¿Volver a la versión que había antes de tu último guardado?");
$("#original").onclick=()=>restaurar("original","Se borrarán TODOS tus cambios y la página quedará como se entregó. Las imágenes subidas no se pierden, pero dejarán de usarse. ¿Seguro?");
$("#salir").onclick=async()=>{try{await api("logout",{method:"POST"})}catch(e){}sucioFlag=false;location.reload()};
$("#tabs").onclick=e=>{const b=e.target.closest("button");if(b){tab=b.dataset.t;render()}};

/* ---------- acceso: entrar, recuperar, contraseña nueva ---------- */
let SES=null,modoNueva="",tokenRec="",ultimaClave="";
function pantalla(p,o={}){
  $("#app").hidden=true;$("#acceso").hidden=false;
  document.querySelectorAll("#acceso form").forEach(f=>{f.hidden=f.dataset.p!==p;const e=f.querySelector(".err");e.textContent="";e.classList.remove("ok")});
  if(p==="nueva"){
    modoNueva=o.modo;const temp=o.modo==="temporal",pedirActual=temp&&!ultimaClave;
    $("#lblActual").hidden=!pedirActual;$("#pwActual").required=pedirActual;
    $("#nuevaTit").textContent=temp?"Crea tu propia contraseña":"Crea una contraseña nueva";
    $("#nuevaTxt").textContent=temp?"Entraste con una contraseña temporal. Crea una que solo tú conozcas para continuar.":"Escribe tu nueva contraseña. Después entrarás con ella.";
  }
  if(o.msg){const e=document.querySelector(`#acceso form[data-p="${p}"] .err`);e.textContent=o.msg;e.classList.add("ok")}
  const i=document.querySelector(`#acceso form[data-p="${p}"] label:not([hidden]) input`);if(i)i.focus()}
const err=(form,m)=>{const e=$(form+" .err");e.classList.remove("ok");e.textContent=m};
document.querySelectorAll("[data-ir]").forEach(b=>b.onclick=()=>pantalla(b.dataset.ir));

$("#fEntrar").onsubmit=async e=>{
  e.preventDefault();const b=e.target.querySelector("button[type=submit]");b.disabled=true;
  try{const r=await api("login",{method:"POST",body:JSON.stringify({email:$("#email").value,password:$("#pw").value})});
    ultimaClave=$("#pw").value;$("#pw").value="";
    r.temporal?pantalla("nueva",{modo:"temporal"}):await iniciar()}
  catch(x){err("#fEntrar",x.message)}
  b.disabled=false};

$("#fOlvide").onsubmit=async e=>{
  e.preventDefault();const b=e.target.querySelector("button[type=submit]");b.disabled=true;
  try{const r=await api("recuperar",{method:"POST",body:JSON.stringify({email:$("#emailRec").value})});
    const el=$("#fOlvide .err");el.textContent=r.mensaje;el.classList.add("ok")}
  catch(x){err("#fOlvide",x.message)}
  b.disabled=false};

$("#fNueva").onsubmit=async e=>{
  e.preventDefault();
  const nueva=$("#pwNueva").value;
  if(nueva.length<10)return err("#fNueva","La contraseña debe tener al menos 10 caracteres.");
  if(nueva!==$("#pwNueva2").value)return err("#fNueva","Las dos contraseñas no coinciden.");
  const b=e.target.querySelector("button[type=submit]");b.disabled=true;
  try{
    if(modoNueva==="recuperar"){
      await api("restablecer",{method:"POST",body:JSON.stringify({token:tokenRec,nueva})});
      tokenRec="";history.replaceState(null,"",location.pathname);
      pantalla("entrar",{msg:"Contraseña cambiada ✓ Ya puedes entrar con la nueva."});
    }else{
      await api("clave",{method:"POST",body:JSON.stringify({actual:ultimaClave||$("#pwActual").value,nueva})});
      ultimaClave="";await iniciar();
    }
    $("#pwNueva").value=$("#pwNueva2").value=$("#pwActual").value="";
  }catch(x){err("#fNueva",x.message)}
  b.disabled=false};

async function iniciar(){
  const r=await api("sesion");
  if(!r.ok)return pantalla("entrar");
  if(r.temporal)return pantalla("nueva",{modo:"temporal"});
  SES=r;$("#quien").textContent=`${r.nombre} · ${r.email}`;
  $("#acceso").hidden=true;$("#app").hidden=false;render()}

function enlaceRecuperar(){
  const m=location.hash.match(/^#recuperar=([\w-]{20,})$/);
  if(!m)return false;
  tokenRec=m[1];history.replaceState(null,"",location.pathname);pantalla("nueva",{modo:"recuperar"});return true}
window.addEventListener("hashchange",enlaceRecuperar); // enlace pegado con el panel ya abierto
(async()=>{
  try{
    if(enlaceRecuperar())return;
    await iniciar();
  }catch(e){
    document.body.replaceChildren(h("p",{style:"padding:2rem"},e.message&&!/JSON|fetch/i.test(e.message)?e.message:"El panel solo funciona en la página publicada en Cloudflare."))}
})();
})();
