import { createRouter } from "../api/router.ts";
import { booksRoutes } from "./books/routes.ts";
import { cataloguesRoutes } from "./catalogues/routes.ts";
import { contactsRoutes } from "./contacts/routes.ts";
import { exportRoutes } from "./export/routes.ts";
import { filePatternsRoutes } from "./file-patterns/routes.ts";
import { filesRoutes } from "./files/routes.ts";
import { genresRoutes } from "./genres/routes.ts";
import { importsRoutes } from "./imports/routes.ts";
import { loansRoutes } from "./loans/routes.ts";
import { locationsRoutes } from "./locations/routes.ts";
import { bookMarksRoutes, marksRoutes } from "./marks/routes.ts";
import { metadataRoutes } from "./metadata/routes.ts";
import { playerSettingsRoutes } from "./player-settings/routes.ts";
import { readingRoutes } from "./reading/routes.ts";
import { seriesRoutes } from "./series/routes.ts";
import { accountRoutes, sessionRoutes } from "./session/routes.ts";
import { statisticsRoutes } from "./statistics/routes.ts";
import { syncRoutes } from "./sync/routes.ts";
import {
  transcriptSearchRoutes,
  transcriptsRoutes,
} from "./transcripts/routes.ts";
import { uploadsRoutes } from "./uploads/routes.ts";
import { usersRoutes } from "./users/routes.ts";
import { wishlistRoutes } from "./wishlist/routes.ts";

// Every feature that needs a signed-in user is mounted here, under /api/v1.
export const features = createRouter()
  .route("/session", sessionRoutes)
  .route("/account", accountRoutes)
  .route("/account/player-settings", playerSettingsRoutes)
  .route("/users", usersRoutes)
  .route("/locations", locationsRoutes)
  .route("/genres", genresRoutes)
  .route("/series", seriesRoutes)
  .route("/books", booksRoutes)
  .route("/books", bookMarksRoutes)
  .route("/marks", marksRoutes)
  .route("/uploads", uploadsRoutes)
  .route("/files", filesRoutes)
  .route("/files", transcriptsRoutes)
  .route("/transcripts", transcriptSearchRoutes)
  .route("/file-patterns", filePatternsRoutes)
  .route("/metadata", metadataRoutes)
  .route("/catalogues", cataloguesRoutes)
  .route("/contacts", contactsRoutes)
  .route("/loans", loansRoutes)
  .route("/reading", readingRoutes)
  .route("/reading", wishlistRoutes)
  .route("/imports", importsRoutes)
  .route("/statistics", statisticsRoutes)
  .route("/export", exportRoutes)
  .route("/sync", syncRoutes);
