FROM node:22-alpine AS base
WORKDIR /app

COPY package.json ./
COPY packages/shared/package.json ./packages/shared/
COPY apps/api/package.json ./apps/api/
COPY prisma ./prisma/

RUN npm install --workspace=@peoplecore/shared --workspace=@peoplecore/api
COPY packages/shared ./packages/shared
COPY apps/api ./apps/api

RUN npx prisma generate --schema=prisma/schema.prisma
RUN npm --workspace=@peoplecore/shared run build && npm --workspace=@peoplecore/api run build

RUN addgroup -S appgroup && adduser -S appuser -G appgroup && chown -R appuser:appgroup /app
USER appuser

EXPOSE 4000
CMD ["node", "apps/api/dist/server.js"]
