# ---------- Stage 1: dependencies ----------
FROM node:22-alpine AS deps
WORKDIR /app
# Install dependencies first so this layer is cached between code changes.
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY . .

# ---------- Stage 2 (optional): unit tests in headless Chromium ----------
# Run with: docker build --target test .
FROM deps AS test
RUN apk add --no-cache chromium
ENV CHROME_BIN=/usr/bin/chromium-browser
RUN npm run test:ci

# ---------- Stage 3: production build ----------
FROM deps AS build
RUN npx ng build --configuration production

# ---------- Stage 4: serve static files with nginx ----------
FROM nginx:1.27-alpine AS runtime

COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY nginx/security-headers.inc /etc/nginx/conf.d/security-headers.inc
COPY --from=build /app/dist/netops-command/browser /usr/share/nginx/html

EXPOSE 80
HEALTHCHECK --interval=30s --timeout=3s --retries=3 \
  CMD wget -qO- http://127.0.0.1/healthz || exit 1

CMD ["nginx", "-g", "daemon off;"]
