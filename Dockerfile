# Stage 1: build the pages
FROM docker.io/library/node:22-trixie-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY . .
RUN npm run build

# mysqldump for the daily backups, in the same version as the database
FROM docker.io/library/mysql:8.4 AS mysql

# Stage 2: only what is needed to run
FROM docker.io/library/node:22-trixie-slim
WORKDIR /app
RUN apt-get update && apt-get install -y --no-install-recommends libssl3t64 && rm -rf /var/lib/apt/lists/*
COPY --from=mysql /usr/bin/mysqldump /usr/local/bin/mysqldump
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --no-audit --no-fund && npm cache clean --force
COPY --from=build /app/dist ./dist
COPY server ./server
COPY worker ./worker
COPY shared ./shared
COPY scripts ./scripts
COPY LICENSE tsconfig.json tsconfig.base.json ./
# All settings come from environment variables; the empty .env keeps npm run from complaining that it is missing
RUN touch .env && mkdir -p /data /backups && chown node:node /data /backups
ENV NODE_ENV=production HOST=0.0.0.0 PORT=3108 DATA_DIR=/data
USER node
EXPOSE 3108
VOLUME ["/data", "/backups"]
HEALTHCHECK --interval=30s --timeout=5s --start-period=60s CMD ["node", "-e", "fetch('http://127.0.0.1:'+process.env.PORT+'/api/site').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"]
CMD ["node", "--import", "tsx", "server/main.ts"]
