import type { Translation } from "../types.ts";

export default {
  title: "Catálogos de libros",
  subtitle:
    "Qué catálogos de libros se consultan, en qué orden y si se puede acceder a ellos",
  demoNotice: "En la demo no se pueden cambiar los ajustes de los catálogos.",
  test: "Probar catálogos",
  testing: "Probando…",
  testedIsbn:
    "Probados con el ISBN {{isbn}}; la BnF y la BNE, con uno francés y uno español",
  orderTitle: "Orden",
  orderIntro:
    "Arrastra para cambiar el orden. Las búsquedas consultan los catálogos activos en este orden y completan los datos que faltan con los siguientes.",
  moveUp: "Mover {{name}} hacia arriba",
  moveDown: "Mover {{name}} hacia abajo",
  toggleCatalogue: "Usar {{name}}",
  names: {
    openlibrary: "Open Library",
    googlebooks: "Google Books",
    dnb: "Deutsche Nationalbibliothek (DNB)",
    bnf: "Bibliothèque nationale de France (BnF)",
    bne: "Biblioteca Nacional de España (BNE)",
    dnb_covers: "Portadas de la DNB",
  },
  descriptions: {
    openlibrary: "Catálogo internacional de libros y portadas",
    googlebooks: "Amplia cobertura de libros en inglés e internacionales",
    dnb: "Catálogo de la Biblioteca Nacional de Alemania",
    bnf: "Catálogo de la Biblioteca Nacional de Francia; solo se consulta para ISBN franceses",
    bne: "Catálogo de la Biblioteca Nacional de España; solo se consulta para ISBN españoles",
  },
  status: {
    on: "Activo",
    off: "Inactivo",
    needs_key: "Requiere clave",
  },
  googleNeedsKeyNote:
    "Google Books se omite mientras no haya una clave de API.",
  googleKeyLink: "Cómo obtener una clave de API de Google Books",
  nationalFirstLabel: "Primero el catálogo nacional",
  nationalFirstHint:
    "Consulta primero la DNB para los ISBN alemanes (978-3), la BnF para los franceses (978-2, 979-10) y la BNE para los españoles (978-84, 979-13).",
  keyTitle: "Clave de API de Google Books",
  keyIntro:
    "Google exige una clave de API en cada consulta. Una vez guardada, la clave no vuelve a enviarse a ningún navegador.",
  keyFromEnv:
    "Definida en el entorno (GOOGLE_BOOKS_API_KEY, termina en …{{lastFour}}).",
  keyFromEnvShort: "Definida en el entorno (GOOGLE_BOOKS_API_KEY).",
  keyFromDb: "Guardada en la base de datos (termina en …{{lastFour}}).",
  keyFromDbShort: "Guardada en la base de datos.",
  keyNone: "No hay ninguna clave de API.",
  keyLabel: "Clave de API",
  keyPlaceholder: "AIza…",
  keySave: "Guardar clave",
  keyReplace: "Reemplazar clave",
  keyRemove: "Quitar clave",
  keySaved: "Se guardó la clave de API de Google Books.",
  keyRemoved: "Se quitó la clave de API de Google Books.",
  keyBackupNote:
    "Una clave guardada aquí queda en library.db y se incluye en las copias de seguridad de la base de datos.",
  dnbCoversTitle: "Portadas de la DNB",
  dnbCoversToggle: "Usar las portadas de la DNB",
  dnbCoversFromEnv: "Definidas en el entorno (DNB_COVERS_URL).",
  dnbCoversLicence:
    "La DNB muestra estas portadas a través del servicio de portadas del VLB, en virtud de un acuerdo para bibliotecas, y remite al VLB a quien quiera reutilizarlas. Te corresponde a ti decidir si tu uso está cubierto.",
  dnbCoversLicenceLink: "Aviso de la DNB sobre las imágenes del catálogo",
  testResult: {
    ok: "OK · {{ms}} ms",
    disabled: "Inactivo",
    no_key: "Sin clave de API",
    rate_limited: "Cuota agotada (HTTP 429)",
    timeout: "Tiempo agotado",
    errorHttp: "Error (HTTP {{status}})",
    error: "No se pudo acceder",
  },
} satisfies Translation<"catalogues">;
