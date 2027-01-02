import type { Translation } from "../types.ts";

export default {
  title: "Conéctate a tu biblioteca",
  intro: "Escribe la dirección del servidor donde está tu biblioteca.",
  address: "Dirección del servidor",
  addressPlaceholder: "books.example.net",
  connect: "Conectar",
  tryAgain: "Reintentar",
  found: "Servidor encontrado · versión {{version}}",
  setupInBrowser:
    "Este servidor todavía no tiene cuenta de administración. Créala en un navegador web y luego inicia sesión aquí.",
  openInBrowser: "Abrir en el navegador",
  checkAgain: "Comprobar de nuevo",
  scanQr: "Escanear código QR",
  scanQrPrompt:
    "Abre Hootshelf en un navegador web y apunta la cámara al código QR. Está en los ajustes, en “Dispositivos” o, en un servidor más antiguo, en “Apps y e-readers” o “Cuenta”.",
  scanQrCancel: "Cancelar",
  scanQrDenied:
    "No hay acceso a la cámara. Permítelo en los ajustes del sistema o escribe la dirección.",
  scanQrDeniedAndroid:
    "No hay acceso a la cámara. Permítelo o escribe la dirección.",
  scanQrAllow: "Permitir cámara",
  scanQrSettings: "Abrir ajustes",
  invalidLink:
    "Este no es un código de conexión de Hootshelf. Usa el código QR de los ajustes de la app web, en “Dispositivos” o, en un servidor más antiguo, en “Apps y e-readers” o “Cuenta”.",
  otherServer: {
    title: "¿Conectar con otro servidor?",
    text: "El enlace o el código lleva a {{server}} en lugar de a {{current}}. Continúa solo si lo esperabas.",
  },
  plainHttp:
    "Esta dirección no está cifrada (http://). Quien gestione o espíe una red wifi a la que se conecte tu teléfono puede entrar en tu cuenta. Una dirección con https:// lo impide.",
  problems: {
    invalidAddress:
      "Escribe la dirección de tu servidor, por ejemplo, books.example.net.",
    needsHTTPS:
      "Esta dirección está fuera de tu red doméstica, así que la conexión necesita HTTPS. Usa una dirección que empiece por https://.",
    unreachable:
      "No se puede conectar con el servidor. Comprueba la dirección y que el servidor esté funcionando.",
    noAnswer: "No hubo respuesta en {{seconds}} segundos.",
    notHootshelf: "El servidor de esta dirección no es de Hootshelf.",
    updateServer:
      "Esta app necesita un servidor más reciente. Actualiza Hootshelf en tu servidor e inténtalo de nuevo.",
    updateApp:
      "Este servidor necesita una versión más reciente de la app. Actualiza la app e inténtalo de nuevo.",
  },
} satisfies Translation<"connect">;
