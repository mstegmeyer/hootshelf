import type { Translation } from "../types.ts";

export default {
  title: "Usuarios",
  add: "Añadir usuario",
  addTitle: "Añadir un usuario",
  addSubmit: "Añadir usuario",
  emailTaken: "Ya existe un usuario con este correo.",
  roles: { admin: "Admin", member: "Miembro" },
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
  detailsCopy: "Copiar",
  detailsShare: "Compartir",
  detailsCopied: "Datos de acceso copiados",
  detailsCopyFailed:
    "No se pudieron copiar los datos de acceso. El texto está seleccionado para que lo copies tú.",
  detailsMessageLabel: "Texto para enviar",
  detailsMessage:
    "Tu cuenta de Hootshelf: {{address}} · {{email}} · contraseña {{password}}. Puedes cambiar la contraseña en Cuenta.",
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
  wishlistLinks: {
    title: "Enlaces a listas de deseos",
    label: "Permitir que las personas sin cuenta abran listas de deseos",
    hint: "El servidor debe ser accesible desde fuera de casa.",
    demo: "En la demo no se pueden cambiar los ajustes para compartir.",
    offTitle: "¿Desactivar los enlaces a listas de deseos?",
    offText:
      "Los enlaces ya enviados no funcionan hasta que lo actives de nuevo. Mientras tanto, “Compartir lista” ofrece la lista como texto.",
    offAction: "Desactivar",
  },
  defaultLanguage: {
    title: "Idioma de los usuarios nuevos",
    intro:
      "Las personas que añadas empiezan con este idioma y pueden cambiarlo en “Ajustes” > “Cuenta”. Los usuarios actuales conservan el suyo.",
    demo: "Esto no se puede cambiar en la demo.",
  },
  loadMore: "Cargar más",
  menu: "Opciones de {{name}}",
  done: "Listo",
} satisfies Translation<"users">;
