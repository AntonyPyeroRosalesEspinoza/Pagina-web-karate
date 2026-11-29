/* Mezcla lo que el dueño editó en /admin (window.CONTENIDO, que llega desde
   /api/contenido.js) con los datos base de datos.js.
   Si no hay nada guardado o el Worker no responde, la página usa datos.js tal cual. */
(function(){
const C=window.CONTENIDO;
if(!C||typeof C!=="object")return;
const D=DATOS, txt=v=>typeof v==="string"&&v.trim()!=="";
const poner=(dest,orig,claves)=>{if(orig)claves.forEach(k=>{if(txt(orig[k]))dest[k]=orig[k]})};

poner(D.club,C.club,["nombre","lema","ciudad"]);
if(C.clases){
  poner(D.clases,C.clases,["nota"]);
  if(Number(C.clases.precio)>0)D.clases.precio=Number(C.clases.precio);
  if(Array.isArray(C.clases.incluye)&&C.clases.incluye.length)D.clases.incluye=C.clases.incluye;
}
if(C.tienda){
  poner(D.tienda,C.tienda,["nota"]);
  if(Array.isArray(C.tienda.productos))D.tienda.productos=C.tienda.productos;
}
if(C.contacto){
  poner(D.contacto,C.contacto,["whatsapp","telefono","yape","direccion"]);
  const m=C.contacto.mapa;
  if(m&&Number.isFinite(m.lat)&&Number.isFinite(m.lon))D.contacto.mapa={lat:m.lat,lon:m.lon};
}
if(C.mensajes){D.mensajes=D.mensajes||{};poner(D.mensajes,C.mensajes,["general","matricula","pedido","pedidoCierre"])}
["torneos","resultados","galeria"].forEach(k=>{if(Array.isArray(C[k]))D[k]=C[k]});
})();
