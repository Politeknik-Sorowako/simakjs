# Build stage
FROM oven/bun:1-alpine AS builder
WORKDIR /app
COPY package.json bun.lock ./
COPY apps/frontend/package.json ./apps/frontend/
RUN bun install --filter frontend
COPY apps/frontend ./apps/frontend
COPY scripts ./scripts
ARG VITE_API_URL=/api
ENV VITE_API_URL=$VITE_API_URL
ARG VITE_APP_MODE=production
ENV VITE_APP_MODE=$VITE_APP_MODE
# Label environment untuk version.json (About page & gating UI dev).
# Diisi compose: production untuk prod, staging untuk staging.
ARG VITE_APP_ENV=production
ENV VITE_APP_ENV=$VITE_APP_ENV
ARG VITE_TURNSTILE_SITE_KEY=
ENV VITE_TURNSTILE_SITE_KEY=$VITE_TURNSTILE_SITE_KEY
ENV NODE_OPTIONS="--max-old-space-size=1024"
RUN bun run --cwd apps/frontend build



# Production stage
FROM nginx:alpine
COPY apps/frontend/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=builder /app/apps/frontend/dist /usr/share/nginx/html
EXPOSE 80
CMD ["nginx", "-g", "daemon off;"]
