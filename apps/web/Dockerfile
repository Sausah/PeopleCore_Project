FROM node:22-alpine AS base
WORKDIR /app

COPY package.json ./
COPY packages/shared/package.json ./packages/shared/
COPY apps/web/package.json ./apps/web/

RUN npm install --workspace=@peoplecore/shared --workspace=@peoplecore/web
COPY packages/shared ./packages/shared
COPY apps/web ./apps/web

RUN npm --workspace=@peoplecore/shared run build && npm --workspace=@peoplecore/web run build

RUN addgroup -S appgroup && adduser -S appuser -G appgroup && chown -R appuser:appgroup /app
USER appuser

EXPOSE 3000
CMD ["npm", "--workspace=@peoplecore/web", "run", "start"]
