# services/api for a container host (#318, SSD §6.2). Built from the repository root, since the
# API needs its workspace packages: docker build -f services/api/Dockerfile .
FROM node:22-slim
WORKDIR /repo
RUN npm install -g pnpm@10.15.0

COPY pnpm-lock.yaml pnpm-workspace.yaml package.json tsconfig.base.json ./
COPY packages/contracts packages/contracts
COPY packages/core packages/core
COPY packages/db packages/db
COPY services/integrations services/integrations
COPY services/api services/api

RUN pnpm install --frozen-lockfile --filter @kairos/api... \
 && pnpm --filter @kairos/api... build

ENV NODE_ENV=production
# The host routes to the container, so listen beyond loopback. The host sets PORT.
ENV HOST=0.0.0.0
WORKDIR /repo/services/api
CMD ["node", "dist/main.js"]
