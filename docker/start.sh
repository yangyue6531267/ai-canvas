#!/bin/sh
set -eu

mkdir -p /app/prisma /app/public/uploads

./node_modules/.bin/prisma db push --schema /app/prisma/schema.prisma --skip-generate

exec ./node_modules/.bin/next start --hostname 0.0.0.0 --port "${PORT:-17810}"
