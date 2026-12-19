FROM node:22-alpine AS base
WORKDIR /app

COPY package.json ./
COPY packages/shared/package.json ./packages/shared/
COPY apps/worker/package.json ./apps/worker/
COPY prisma ./prisma/

RUN npm install --workspace=@peoplecore/shared --workspace=@peoplecore/worker
COPY packages/shared ./packages/shared
COPY apps/worker ./apps/worker

RUN npx prisma generate --schema=prisma/schema.prisma
RUN npm --workspace=@peoplecore/shared run build && npm --workspace=@peoplecore/worker run build

RUN addgroup -S appgroup && adduser -S appuser -G appgroup && chown -R appuser:appgroup /app
USER appuser

CMD ["node", "apps/worker/dist/index.js"]
