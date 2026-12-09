# Backend image: the Express API (also used by the one-time "ingest" job in docker-compose.yml).
# Build context: ./backend   (docker compose does this for you)
#
# SECURITY: no secret is copied into or built into this image.
#   - .env files are excluded by .dockerignore
#   - API keys are given to the container when it STARTS (docker-compose.yml "environment")
#   - the app runs as the unprivileged "node" user
#
# Why Debian ("bookworm-slim") and not Alpine: the ChromaDB client ships its native add-on only for
# glibc Linux (chromadb-js-bindings-linux-*-gnu), and Alpine uses musl.

# ---- Stage 1: production dependencies only ----
FROM node:20-bookworm-slim AS prod-deps
WORKDIR /app
COPY package.json package-lock.json ./
# --ignore-scripts: none of the production dependencies needs an install script
RUN npm ci --omit=dev --ignore-scripts

# ---- Stage 2: compile TypeScript (needs the dev dependencies) ----
FROM node:20-bookworm-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --ignore-scripts
COPY tsconfig.json tsconfig.build.json ./
COPY src ./src
RUN npm run build

# ---- Stage 3: small runtime image ----
FROM node:20-bookworm-slim AS runtime
ENV NODE_ENV=production
WORKDIR /app
COPY package.json ./
COPY --from=prod-deps /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
# Demo documents for the one-time "ingest" job (docker compose: service "ingest"). Not secret.
COPY sample-documents ./sample-documents

USER node
EXPOSE 4000
# The container health check is defined in docker-compose.yml (the base image has no curl or wget).
CMD ["node", "dist/server.js"]
