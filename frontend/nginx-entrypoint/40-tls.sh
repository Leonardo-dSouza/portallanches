#!/bin/sh
# Liga o servidor HTTPS (/etc/nginx/tls-server.conf) só quando o certificado está no volume /etc/nginx/tls
# (deploy/tls-install.sh). Sem ele, fica só o HTTP: subir sem certificado derrubaria o caixa inteiro.
# A imagem oficial do nginx roda os /docker-entrypoint.d/*.sh antes de subir.
set -eu

if [ -s /etc/nginx/tls/fullchain.pem ] && [ -s /etc/nginx/tls/privkey.pem ]; then
  cp /etc/nginx/tls-server.conf /etc/nginx/conf.d/tls.conf
  echo "40-tls.sh: certificado encontrado, HTTPS na porta 443"
else
  rm -f /etc/nginx/conf.d/tls.conf
  echo "40-tls.sh: sem certificado em /etc/nginx/tls, só HTTP"
fi
