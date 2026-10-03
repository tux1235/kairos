# The web target on Railway (#468, ADR-021): the static export of apps/mobile, served by
# scripts/serve-web.mjs, which also answers every availability link's path with the link page.
# Built from the repository root: docker build -f apps/mobile/Dockerfile .
# Its ignore file is Dockerfile.dockerignore beside it, since the root one leaves out apps/.

FROM node:22-slim AS build
WORKDIR /repo
RUN npm install -g pnpm@10.15.0

COPY pnpm-lock.yaml pnpm-workspace.yaml package.json tsconfig.base.json ./
COPY packages/contracts packages/contracts
COPY packages/core packages/core
COPY packages/ui packages/ui
COPY apps/mobile apps/mobile

# Metro inlines EXPO_PUBLIC_* into the bundle at export time, so they are build arguments: Railway
# hands a service's variables to a Dockerfile build as the ARGs it declares. Only the API's
# address is needed by a link page; the rest are for the signed-in app at the same origin.
ARG EXPO_PUBLIC_API_URL
ARG EXPO_PUBLIC_SUPABASE_URL
ARG EXPO_PUBLIC_SUPABASE_ANON_KEY
ARG EXPO_PUBLIC_POWERSYNC_URL

RUN pnpm install --frozen-lockfile --filter @kairos/mobile... \
 && pnpm --filter "@kairos/mobile^..." build \
 && pnpm --filter @kairos/mobile build:web

FROM node:22-slim
WORKDIR /web
COPY --from=build /repo/apps/mobile/dist dist
COPY apps/mobile/scripts/serve-web.mjs serve-web.mjs
ENV NODE_ENV=production
# Railway sets PORT; the server listens on 0.0.0.0.
CMD ["node", "serve-web.mjs", "dist"]
