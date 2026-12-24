# Keep the Node version in sync with devEngines.runtime in package.json.
ARG NODE_VERSION=26.15.0

# glibc for the build: pnpm downloads the pinned Node runtime, which has no
# official musl build. The build runs on the builder's own platform, so an ARM
# image needs no emulated build; deploy installs the native modules for the
# image's platform (Alpine, musl). better-sqlite3 ships prebuilt binaries for
# all of them and picks the right one when it loads.
FROM --platform=$BUILDPLATFORM node:${NODE_VERSION}-trixie-slim AS build
ARG TARGETARCH
RUN npm install --global pnpm@12.18.0
WORKDIR /app
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY patches/ patches/
COPY apps/server/package.json apps/server/
COPY apps/web/package.json apps/web/
COPY packages/core/package.json packages/core/
COPY packages/locales/package.json packages/locales/
COPY packages/queries/package.json packages/queries/
RUN pnpm install --frozen-lockfile
COPY . .
# Docker calls x64 amd64.
RUN pnpm build \
  && pnpm --filter @hootshelf/server deploy --prod --os=linux --libc=musl \
    --cpu="$(echo "$TARGETARCH" | sed s/amd64/x64/)" /out/server

FROM node:${NODE_VERSION}-alpine
ENV NODE_ENV=production \
    DATA_DIR=/data \
    EBOOK_DIR=/ebook \
    AUDIOBOOK_DIR=/audiobook \
    PORT=3000
WORKDIR /app
COPY --from=build /out/server/node_modules apps/server/node_modules
COPY --from=build /app/apps/server/dist apps/server/dist
COPY --from=build /app/apps/server/drizzle apps/server/drizzle
COPY --from=build /app/apps/server/demo apps/server/demo
COPY --from=build /app/apps/web/dist apps/web/dist
RUN apk upgrade --no-cache \
  && apk add --no-cache su-exec \
  && rm -rf /usr/local/lib/node_modules/npm /usr/local/bin/npm /usr/local/bin/npx \
  && mkdir /data /ebook /audiobook && chown node:node /data /ebook /audiobook
COPY --chmod=755 docker-entrypoint.sh /usr/local/bin/hootshelf-entrypoint
COPY --chmod=755 docker-reset-password.sh /usr/local/bin/reset-password
VOLUME /data /ebook /audiobook
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --start-interval=2s \
  CMD wget -qO- "http://127.0.0.1:${PORT:-3000}/api/v1/health" >/dev/null || exit 1
# The release's version, from its tag; an image built from the source says
# "dev". Last, so that a new version reuses every layer above.
ARG HOOTSHELF_VERSION=dev
RUN echo "$HOOTSHELF_VERSION" > apps/server/version
ENTRYPOINT ["hootshelf-entrypoint"]
CMD ["node", "apps/server/dist/main.js"]
