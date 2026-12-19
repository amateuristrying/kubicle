#!/bin/sh
set -eu
umask 077
case "${1:-}" in staging|production) ;; *) echo "Choose staging or production" >&2; exit 1;; esac
file=".env.$1"
set -C
{
 while IFS= read -r line; do
   case "$line" in
    *_PASSWORD=|BETTER_AUTH_SECRET=|GMAIL_TOKEN_KEY=) printf '%s%s\n' "$line" "$(openssl rand -hex 32)" ;;
    *) printf '%s\n' "$line" ;;
   esac
 done < "config/$1.env.example"
} > "$file"
echo "Private settings created at $file"
