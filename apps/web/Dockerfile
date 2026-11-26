FROM node:24-bookworm-slim AS build
RUN npm install -g pnpm@12.16.1
ENV TURBO_TELEMETRY_DISABLED=1
WORKDIR /repo
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY apps/web/package.json apps/web/
COPY packages/contracts/package.json packages/contracts/
RUN pnpm install --frozen-lockfile --filter @lomi/web...
COPY tsconfig.base.json turbo.json eslint.config.mjs ./
COPY packages/contracts packages/contracts
COPY apps/web apps/web
RUN pnpm turbo run build --filter=@lomi/web

FROM nginx:1.27-alpine
ENV API_UPSTREAM=api:3000
ENV TRUSTED_PROXY_CIDR=127.0.0.1/32
COPY apps/web/nginx.conf.template /etc/nginx/templates/default.conf.template
COPY --from=build /repo/apps/web/dist /usr/share/nginx/html
