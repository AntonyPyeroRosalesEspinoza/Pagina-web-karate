/* Datos iniciales de respaldo para la base de datos D1.
   Se usa como plantilla base si la tabla `contenido` aún está vacía
   y para completar campos nuevos de forma segura. */

export const DATOS_POR_DEFECTO = {
  club: {
    nombre: "Karate Dojo Tarma",
    lema: "Disciplina, respeto y espíritu de superación",
    ciudad: "Tarma, Junín – Perú",
    logoTexto: "空",
    logoImg: "",
    logoPublicId: "",
    piePagina: ""
  },

  tema: {
    colorFondo: "#09090a",
    colorSecundario: "#111113",
    colorAcento: "#d4af37",
    fondoGlobalImg: "",
    fondoGlobalPublicId: "",
    fondoOpacidad: 0.2,
    heroBgImg: "",
    heroBgPublicId: "",
    shopBgImg: "",
    shopBgPublicId: "",
    kanjiMatricula: "道場",
    kanjiMatriculaImg: "",
    kanjiMatriculaPublicId: "",
    kanjiTienda: "道具",
    kanjiTiendaImg: "",
    kanjiTiendaPublicId: ""
  },

  contacto: {
    eyebrow: "Hablemos",
    titulo: "Contacto",
    whatsapp: "51900000000",
    telefono: "+51 900 000 000",
    yape: "900 000 000",
    email: "contacto@karatetarma.pe",
    direccion: "Jr. Lima 123, Tarma (referencia del local)",
    lugarMapa: "Tarma, Junín",
    facebook: "https://facebook.com/",
    instagram: "https://instagram.com/",
    tiktok: "https://tiktok.com/",
    mapa: { lat: -11.4189, lon: -75.6903 }
  },

  clases: {
    portadaEtiqueta: "Matrícula",
    portadaTitulo: "Entrena con nosotros",
    portadaBoton: "Matricúlate",
    portadaImg: "",
    portadaPublicId: "",
    subtituloSeccion: "Matrícula",
    tituloSeccion: "Una mensualidad, todo incluido",
    etiquetaPlan: "Mensualidad",
    tituloHorarios: "Horarios por grupo",
    tituloPagos: "Formas de pago",
    pagoEfectivo: "Efectivo en el dojo",
    precio: 80,
    matricula: 0,
    dias: ["Lunes", "Miércoles", "Viernes"],
    horarios: [
      { grupo: "Niños", edad: "5 – 11 años", hora: "4:00 – 5:00 pm" },
      { grupo: "Jóvenes", edad: "12 – 17 años", hora: "5:00 – 6:00 pm" },
      { grupo: "Adultos", edad: "18+ años", hora: "6:00 – 7:30 pm" }
    ],
    incluye: [
      "12 clases al mes (3 por semana)",
      "Kata, kumite y defensa personal",
      "Exámenes de cinturón",
      "Preparación para torneos",
      "Grupo según edad y nivel"
    ],
    nota: "El pago es mensual y se renueva cada mes desde tu fecha de inscripción."
  },

  ficha: {
    titulo: "Ficha de matrícula",
    descripcion: "Completa los datos y envíalos por WhatsApp. Te confirmamos el grupo y la fecha de inicio.",
    experiencias: ["Nunca he practicado", "Ya practiqué antes", "Tengo cinturón de color"],
    comentarioPlaceholder: "Alergias, lesiones, consultas…",
    botonTexto: "Enviar ficha por WhatsApp"
  },

  tienda: {
    heroEyebrow: "Tienda oficial",
    portadaEtiqueta: "Tienda",
    portadaTitulo: "Equípate para ganar",
    portadaDesc: "Karateguis del 000 al 6 · guantines · cinturones · protectores",
    heroSubtitulo: "Karateguis del 000 al 6, guantines, cinturones de grado y protectores. Elige talla y color, arma tu pedido y envíalo por WhatsApp.",
    portadaBoton: "Ver productos",
    portadaImg: "",
    portadaPublicId: "",
    nota: "Precios referenciales. Confirma stock y talla por WhatsApp antes de pagar.",
    productos: [
      {
        id: "karategi",
        nombre: "Karategi de entrenamiento",
        icono: "gi",
        badge: "Más vendido",
        recomendado: true,
        desc: "Blanco, resistente y cómodo. Incluye cinturón blanco.",
        opcion: "Talla",
        variantes: [["000", 55], ["00", 60], ["0", 65], ["1", 70], ["2", 75], ["3", 80], ["4", 85], ["5", 90], ["6", 95]]
      },
      {
        id: "karategi-comp",
        nombre: "Karategi de competencia",
        icono: "gi",
        badge: "Kumite / Kata",
        recomendado: true,
        desc: "Tela más liviana, corte de competencia.",
        opcion: "Talla",
        variantes: [["1", 150], ["2", 160], ["3", 170], ["4", 180], ["5", 190], ["6", 200]]
      },
      {
        id: "guantines",
        nombre: "Guantines de karate",
        icono: "glove",
        recomendado: true,
        desc: "Tipo WKF, acolchados para kumite.",
        opcion: "Talla",
        colores: ["Rojo", "Azul"],
        variantes: [["XS", 65], ["S", 70], ["M", 75], ["L", 75], ["XL", 80]]
      },
      {
        id: "cinturon",
        nombre: "Cinturón de grado",
        icono: "belt",
        desc: "Para tu próximo examen. Todos los colores.",
        opcion: "Color",
        variantes: [["Blanco", 15], ["Amarillo", 15], ["Naranja", 15], ["Verde", 15], ["Azul", 15], ["Morado", 15], ["Marrón", 18], ["Negro", 35]]
      },
      {
        id: "espinilleras",
        nombre: "Espinilleras con empeine",
        icono: "shin",
        desc: "Protegen canilla y pie. Uso en torneos.",
        opcion: "Talla",
        colores: ["Rojo", "Azul"],
        variantes: [["XS", 80], ["S", 85], ["M", 90], ["L", 95], ["XL", 100]]
      },
      {
        id: "peto",
        nombre: "Protector de pecho (peto)",
        icono: "chest",
        desc: "Obligatorio en kumite infantil y juvenil.",
        opcion: "Talla",
        variantes: [["Niño", 110], ["Juvenil", 120], ["Adulto", 130]]
      },
      {
        id: "bucal",
        nombre: "Protector bucal",
        icono: "mouth",
        recomendado: true,
        desc: "Moldeable con agua caliente. Con estuche.",
        opcion: "Talla",
        variantes: [["Niño", 12], ["Adulto", 15]]
      }
    ],
    guiaTallas: [
      ["000", "90 – 100 cm", "2 – 3 años"],
      ["00", "100 – 110 cm", "3 – 4 años"],
      ["0", "110 – 130 cm", "5 – 7 años"],
      ["1", "130 – 140 cm", "8 – 9 años"],
      ["2", "140 – 150 cm", "10 – 11 años"],
      ["3", "150 – 160 cm", "12 – 13 años"],
      ["4", "160 – 170 cm", "Juvenil / adulto"],
      ["5", "170 – 180 cm", "Adulto"],
      ["6", "180 – 190 cm", "Adulto"]
    ],
    recomendaciones: {
      principiante: ["karategi", "bucal"],
      intermedio: ["karategi", "guantines", "cinturon", "bucal"],
      competencia: ["karategi-comp", "guantines", "espinilleras", "peto", "bucal"]
    }
  },

  torneos: [
    { fecha: "2026-12-14", nombre: "Copa Tarma de Karate", lugar: "Coliseo Municipal de Tarma", categoria: "Infantil, juvenil y adulto", detalle: "Inscripciones abiertas hasta una semana antes." },
    { fecha: "2027-02-20", nombre: "Torneo Regional Junín", lugar: "Huancayo", categoria: "Kata y kumite", detalle: "Salida en grupo desde Tarma." },
    { fecha: "2027-04-17", nombre: "Campeonato Nacional Escolar", lugar: "Lima", categoria: "Escolar", detalle: "Por confirmar." }
  ],

  resultados: [
    { fecha: "2026-09-13", nombre: "Open Valle del Mantaro", resultado: "3 oros · 5 platas · 4 bronces" }
  ],

  galeria: [
    { src: "", publicId: "", ico: "🥋", titulo: "Entrenamiento en el dojo" },
    { src: "", publicId: "", ico: "🥇", titulo: "Examen de cinturón" },
    { src: "", publicId: "", ico: "🏆", titulo: "Torneo – podio" },
    { src: "", publicId: "", ico: "🥊", titulo: "Clase de niños" },
    { src: "", publicId: "", ico: "🧘", titulo: "Kata en equipo" },
    { src: "", publicId: "", ico: "🎌", titulo: "Kumite" },
    { src: "", publicId: "", ico: "🔥", titulo: "Campamento" },
    { src: "", publicId: "", ico: "🥈", titulo: "Entrega de medallas" }
  ]
};

/** Combina los datos guardados en BD con los valores base para no perder campos nuevos. */
export function fusionarConDefecto(guardado) {
  const base = structuredClone(DATOS_POR_DEFECTO);
  if (!guardado || typeof guardado !== "object") return base;

  return {
    club: { ...base.club, ...(guardado.club || {}) },
    tema: { ...base.tema, ...(guardado.tema || {}) },
    contacto: {
      ...base.contacto,
      ...(guardado.contacto || {}),
      mapa: { ...base.contacto.mapa, ...((guardado.contacto && guardado.contacto.mapa) || {}) }
    },
    clases: {
      ...base.clases,
      ...(guardado.clases || {}),
      dias: Array.isArray(guardado.clases?.dias) ? guardado.clases.dias : base.clases.dias,
      horarios: Array.isArray(guardado.clases?.horarios) ? guardado.clases.horarios : base.clases.horarios,
      incluye: Array.isArray(guardado.clases?.incluye) ? guardado.clases.incluye : base.clases.incluye
    },
    ficha: {
      ...base.ficha,
      ...(guardado.ficha || {}),
      experiencias: Array.isArray(guardado.ficha?.experiencias) ? guardado.ficha.experiencias : base.ficha.experiencias
    },
    tienda: {
      ...base.tienda,
      ...(guardado.tienda || {}),
      productos: Array.isArray(guardado.tienda?.productos) ? guardado.tienda.productos : base.tienda.productos,
      guiaTallas: Array.isArray(guardado.tienda?.guiaTallas) ? guardado.tienda.guiaTallas : base.tienda.guiaTallas,
      recomendaciones: {
        ...base.tienda.recomendaciones,
        ...((guardado.tienda && guardado.tienda.recomendaciones) || {})
      }
    },
    torneos: Array.isArray(guardado.torneos) ? guardado.torneos : base.torneos,
    resultados: Array.isArray(guardado.resultados) ? guardado.resultados : base.resultados,
    galeria: Array.isArray(guardado.galeria) ? guardado.galeria : base.galeria
  };
}
