import type { Translation } from "../types.ts";

export default {
  title: "Cuenta",
  nameTitle: "Nombre",
  nameSaved: "Se cambió tu nombre.",
  languageTitle: "Idioma",
  languageIntro:
    "Se aplica en todos los navegadores en los que inicies sesión. La app del teléfono usa el idioma del teléfono.",
  languageDemo:
    "En la demo solo se aplica en este navegador, hasta que cierres sesión.",
  passwordTitle: "Contraseña",
  passwordIntro:
    "Al cambiar la contraseña, se cierra tu sesión en los demás dispositivos.",
  revokeKeys:
    "Revocar también las contraseñas de aplicación y las claves de API",
  revokeKeysHint:
    "Si no, tus e-readers, scripts y asistentes conservan el acceso.",
  currentPassword: "Contraseña actual",
  newPassword: "Contraseña nueva",
  wrongPassword: "La contraseña actual no es correcta.",
  passwordSaved: "Se cambió tu contraseña.",
  phoneTitle: "App para el teléfono",
  phoneIntro:
    "La app de Hootshelf para iPhone y Android escanea códigos de barras, abre e-books y reproduce audiolibros, también sin conexión.",
  phoneAddress: "Escribe esta dirección en la app:",
  phoneCopy: "Copiar",
  phoneCopied: "Dirección copiada",
  phoneCopyFailed:
    "No se pudo copiar la dirección. Está seleccionada para que la copies tú.",
  phoneLocalOnly:
    "Esta dirección solo funciona en este equipo. En el teléfono, usa la dirección con la que otros dispositivos acceden a este servidor, por ejemplo, http://192.168.1.20:3000.",
  phoneSignIn: "…e inicia sesión con {{email}} y tu contraseña.",
  phoneQr: "Código QR para conectar la app del teléfono",
  phoneQrHint:
    "O escanea este código en la pantalla de conexión de la app. Contiene la dirección y tu correo, pero no tu contraseña.",
  appStore: "App Store",
  playStore: "Google Play",
  readingImportTitle: "Importar historial de lectura",
  readingImportIntro:
    "Trae libros, fechas, valoraciones y notas de un archivo CSV exportado de Goodreads o StoryGraph. La importación solo añade entradas de lectura a tu cuenta.",
  readingImportAction: "Importar historial de lectura",
  opdsTitle: "E-readers",
  ereadersIntro:
    "En tu e-reader, usa una contraseña de aplicación, nunca la de tu cuenta.",
  ereadersHelp: "Ayuda",
  appPasswordsHeading: "Contraseñas de aplicación",
  opdsHeading: "Descargar libros (OPDS)",
  opdsAddress: "Dirección del catálogo OPDS",
  opdsCopied: "Dirección del catálogo copiada",
  syncHeading: "Sincronizar con KOReader",
  syncIntro: "Sigue donde lo dejaste, en KOReader y en Hootshelf.",
  addressLabel: "Dirección",
  syncAddress: "Dirección de sincronización para KOReader",
  syncAddressCopied: "Dirección de sincronización copiada",
  syncSetup: "Configurar KOReader",
  syncNeedsFirst: "Primero crea una contraseña de aplicación.",
  syncNeedsNew:
    "Primero crea una contraseña de aplicación nueva. Las anteriores no permiten sincronizar.",
  syncMenuEntry: "Sincronizar progreso de lec…",
  syncStep1:
    "Abre un libro descargado de Hootshelf y luego <b>Sincronizar progreso de lectura</b> en la pestaña de herramientas.",
  syncStep2:
    "<b>Servidor de sincronización personalizado</b>: escribe la dirección de sincronización.",
  syncStep3:
    "<b>Registrar / Iniciar sesión</b>: {{email}}, la contraseña de aplicación y después <b>Iniciar sesión</b>, no “Registrar”.",
  syncStep4:
    "Activa <b>Sincronización automática</b> y toca <b>Exportar la posición de lectura de este dispositivo</b>.",
  syncDone:
    "El libro aparece entonces en Lectura. Al abrir un libro queda como empezado y, al llegar a la última página, como terminado.",
  appPasswordName: "Nombre del dispositivo o la app",
  appPasswordPlaceholder: "p. ej., KOReader",
  appPasswordCreate: "Crear",
  appPasswordCreatedTitle: "Nueva contraseña de aplicación",
  appPasswordShownOnce: "Solo se muestra una vez. Los espacios son opcionales.",
  appPasswordCopy: "Copiar contraseña",
  appPasswordCopied: "Contraseña de aplicación copiada",
  appPasswordCopyFailed:
    "No se pudo copiar la contraseña. Está seleccionada para que la copies tú.",
  appPasswordEmpty: "Todavía no hay contraseñas de aplicación.",
  appPasswordCreatedAt: "Creada el {{date}}",
  appPasswordLastUsed: "Último uso: {{date}}",
  appPasswordNeverUsed: "Sin usar",
  appPasswordDownloadOnly: "Solo para descargar, no sincroniza",
  appPasswordUnknownBook: "{{date}}: envió un libro desconocido",
  appPasswordRevoke: "Revocar",
  revokeTitle: "¿Revocar “{{name}}”?",
  revokeText: "Dejará de funcionar de inmediato.",
  appPasswordRevoked: "Contraseña de aplicación revocada",
  assistantsTitle: "Asistentes y scripts",
  assistantsIntro:
    "Deja que un asistente de IA o un script use tu biblioteca. Actúa en tu nombre.",
  apiKeysHeading: "Claves de API",
  apiKeyName: "Nombre",
  apiKeyPlaceholder: "p. ej., Claude",
  apiKeyAccess: "Acceso",
  apiKeyWrite: "Lectura y escritura",
  apiKeyRead: "Solo lectura",
  apiKeyCreatedTitle: "Nueva clave de API: {{name}}",
  apiKeyShownOnce: "Solo se muestra una vez.",
  apiKeyCopy: "Copiar clave",
  apiKeyCopied: "Clave de API copiada",
  apiKeyCopyFailed:
    "No se pudo copiar la clave. Está seleccionada para que la copies tú.",
  apiKeyEmpty: "Todavía no hay claves de API.",
  apiKeyRevoked: "Clave de API revocada",
  assistantsHelp: "Ayuda",
  connectHeading: "Conectar un asistente",
  mcpAddress: "Dirección MCP",
  mcpCopied: "Dirección MCP copiada",
  claudeCodeCommand: "Comando para Claude Code",
  claudeCodeCopied: "Comando copiado",
  claudeCodeCopyFailed:
    "No se pudo copiar el comando. Está seleccionado para que lo copies tú.",
  claudeCodeKey: "tu clave",
  mcpPublicHint:
    "Las apps de chat solo llegan a esta dirección si es pública y usa HTTPS.",
  mcpPrivacyHint: "Lo que lee un asistente llega a la empresa que lo gestiona.",
} satisfies Translation<"account">;
