# Frontend image: builds the React app and serves the static files with nginx.
# Build context: ./frontend   (docker compose does this for you)
#
# SECURITY: the browser downloads everything in these files, so NOTHING secret may be put here.
# Only the public API address is built in (VITE_API_BASE_URL). nginx runs as an unprivileged user.

# ---- Stage 1: build the static files ----
FROM node:20-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --ignore-scripts
COPY . .
# The API URL is baked into the JavaScript at build time (it is public, not a secret).
ARG VITE_API_BASE_URL=http://localhost:4000
ENV VITE_API_BASE_URL=$VITE_API_BASE_URL
RUN npm run build

# ---- Stage 2: serve the files with nginx (unprivileged image: listens on 8080, not 80) ----
FROM nginxinc/nginx-unprivileged:1.27-alpine
COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/dist /usr/share/nginx/html
EXPOSE 8080
# The container health check is defined in docker-compose.yml.
