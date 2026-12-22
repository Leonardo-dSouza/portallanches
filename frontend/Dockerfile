# Front: compila com Vite e serve estático pelo nginx, que também repassa /api ao backend.
FROM node:24-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npm run build

# Fixada por digest: a tag pode mudar de conteúdo; atualizar versão e digest juntos (S-13, 2026-11-15).
FROM nginx:1.30.6-alpine@sha256:901e593c95dc85f5a729f5765516321366ef4ac401821431d408897e95287d0a
COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY nginx-snippets/ /etc/nginx/snippets/
# HTTPS só com certificado no volume (nginx-entrypoint/40-tls.sh liga o tls-server.conf; 2026-12-14).
COPY nginx-tls.conf /etc/nginx/tls-server.conf
COPY --chmod=755 nginx-entrypoint/40-tls.sh /docker-entrypoint.d/40-tls.sh
# Porta pública do bot do WhatsApp: fora do conf.d e da raiz do app, só o contêiner bot-web usa (2026-12-22).
COPY nginx-bot.conf /etc/nginx/bot-nginx.conf
COPY bot/ /usr/share/nginx/bot/
COPY --from=build /app/dist /usr/share/nginx/html
EXPOSE 80 443
