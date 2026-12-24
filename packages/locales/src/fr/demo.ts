import type { Translation } from "../types.ts";

export default {
  title: "Essayer la démo",
  intro:
    "Connectez-vous avec l’un de ces comptes. Le mot de passe est le même pour tous : {{password}}.",
  reset:
    "Cette démo est réinitialisée toutes les 4 heures ; vos modifications ne sont pas conservées.",
  hosting: {
    note: "Hootshelf vous plaît, mais vous ne voulez pas gérer de serveur ? Une version hébergée verra peut-être le jour.",
    link: "Rejoindre la liste d’attente",
    url: "https://hootshelf.com/#waitlist",
  },
  signInAs: "Compte de {{name}}",
  roles: { admin: "Admin", member: "Membre" },
  locked:
    "Les comptes de démo ne peuvent pas être modifiés. Ajoutez votre propre compte pour essayer.",
  full: "La démo n’a plus de place pour d’autres fichiers en ce moment. Elle est réinitialisée toutes les 4 heures.",
} satisfies Translation<"demo">;
