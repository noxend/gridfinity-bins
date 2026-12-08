# The page built once, then the server runs its TypeScript directly on Node 24.
FROM node:24-bookworm-slim
WORKDIR /app
COPY package.json package-lock.json tsconfig.base.json ./
COPY packages/model/package.json packages/model/
COPY apps/server/package.json apps/server/
COPY apps/web/package.json apps/web/
RUN npm ci
COPY packages packages
COPY apps apps
RUN npm run build
ENV HOST=0.0.0.0 PORT=8765 DATA=/data
EXPOSE 8765
RUN mkdir /data && chown node:node /data
USER node
CMD ["node", "apps/server/src/main.ts"]
