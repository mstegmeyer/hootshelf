import type { Translation } from "../types.ts";

export default {
  title: "Usuarios",
  add: "Añadir usuario",
  addTitle: "Añadir un usuario",
  addSubmit: "Añadir usuario",
  emailTaken: "Ya existe un usuario con este correo.",
  roles: {
    admin: "Admin",
    member: "Miembro",
  },
  added: "Desde el {{date}}",
  resetPassword: "Contraseña",
  resetTitle: "Contraseña nueva para {{name}}",
  resetDone: "Se cambió la contraseña de {{name}}.",
  newPassword: "Contraseña nueva",
  showPassword: "Mostrar contraseña",
  generate: "Generar",
  copyPassword: "Copiar contraseña",
  passwordCopied: "Contraseña copiada",
  passwordCopyFailed:
    "No se pudo copiar la contraseña. Está en el campo para que la copies tú.",
  detailsTitle: "Datos de acceso de {{name}}",
  detailsIntro:
    "Envíaselos. La contraseña solo se muestra ahora y no se guarda en ninguna parte.",
  detailsAddress: "Dirección",
  detailsEmail: "Correo",
  detailsPassword: "Contraseña",
  detailsCopied: "Datos de acceso copiados",
  detailsCopyFailed:
    "No se pudieron copiar los datos de acceso. El texto está seleccionado para que lo copies tú.",
  detailsMessageLabel: "Texto para enviar",
  detailsMessage:
    "Tu cuenta de Hootshelf: {{address}} · {{email}} · contraseña {{password}}. Puedes cambiar la contraseña en los ajustes.",
  revokeKeys:
    "Revocar también las contraseñas de aplicación y las claves de API",
  revokeKeysHint:
    "Si no, sus e-readers, scripts y asistentes conservan el acceso.",
  resetSignsOut: "Se cerrará la sesión de {{name}} en todos los dispositivos.",
  makeAdmin: "Dar el rol de admin",
  makeAdminTitle: "¿Dar a {{name}} el rol de admin?",
  makeAdminText:
    "{{name}} podrá gestionar a los usuarios: añadirlos, restablecer sus contraseñas, cambiar sus roles y quitarlos.",
  removeAdmin: "Quitar el rol de admin",
  removeAdminTitle: "¿Quitar a {{name}} el rol de admin?",
  removeAdminText:
    "{{name}} seguirá siendo miembro y ya no podrá gestionar a los usuarios.",
  lastAdmin: "Al menos una persona debe conservar el rol de admin.",
  remove: "Quitar",
  removeTitle: "¿Quitar a {{name}}?",
  removeText:
    "{{name}} ya no podrá iniciar sesión y se eliminará su historial de lectura. Los libros y ejemplares que añadió siguen en la biblioteca. Esto no se puede deshacer.",
  removeSubmit: "Quitar usuario",
  signIn: {
    title: "Quién puede iniciar sesión",
    intro:
      "Los amigos a los que solo prestas libros no necesitan cuenta. Están en “Personas”.",
  },
  addSomeone: "Añadir a alguien",
  everyone: "Para todos en casa",
  wishlistLinks: {
    title: "Enlaces a listas de deseos",
    hint: "Quien no tenga cuenta puede abrir una lista de deseos que le envíes, si el servidor es accesible desde fuera de casa. Los enlaces ya enviados solo funcionan mientras esté activado.",
    demo: "En la demo no se pueden cambiar los ajustes para compartir.",
  },
  defaultLanguage: {
    title: "Idioma de las personas nuevas",
    intro: "Pueden cambiarlo más tarde.",
    demo: "Esto no se puede cambiar en la demo.",
  },
  signsInNow: "{{name}} ya puede iniciar sesión. Envía esto a {{name}}:",
  shownOnce: "Solo se muestra una vez.",
  sent: "Ya lo he enviado",
  choosePassword: "Elegir la contraseña tú",
  addNamed: "Añadir a {{name}}",
  emailInUse: "Alguien ya tiene este correo.",
  removeAccount:
    "Se elimina la cuenta de {{name}}, con su historial de lectura, estrellas, notas, marcadores y lista de deseos.",
  removeStays:
    "Los libros de la biblioteca, los lugares y los préstamos se quedan.",
  removeKeep: "Conservar a {{name}}",
  copyAll: "Copiar todo",
  loadMore: "Cargar más",
  menu: "Opciones de {{name}}",
  done: "Listo",
} satisfies Translation<"users">;
