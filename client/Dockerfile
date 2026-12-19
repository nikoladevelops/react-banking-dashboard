# ---- build: static assets ---------------------------------------------------
FROM node:24-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
# Same origin by default: nginx below proxies /api to the API container.
ARG VITE_API_BASE_URL=/api
ARG VITE_DEMO_USERNAME
ARG VITE_DEMO_PASSWORD
ENV VITE_API_BASE_URL=$VITE_API_BASE_URL \
    VITE_DEMO_USERNAME=$VITE_DEMO_USERNAME \
    VITE_DEMO_PASSWORD=$VITE_DEMO_PASSWORD
RUN npm run build

# ---- runtime: nginx serves the SPA and proxies the API ----------------------
FROM nginx:1.29-alpine
COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY security-headers.conf /etc/nginx/security-headers.conf
COPY --from=build /app/dist /usr/share/nginx/html
EXPOSE 80
