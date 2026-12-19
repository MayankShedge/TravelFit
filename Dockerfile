FROM node:24-bookworm-slim AS build
WORKDIR /app
COPY . .
RUN npm ci --include=dev --ignore-scripts --no-audit \
 && npm run build:preview \
 && npm ci --workspace @travelfit/api --omit=dev --ignore-scripts --no-audit

FROM node:24-bookworm-slim
WORKDIR /app
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/packages/contracts/package.json ./packages/contracts/
COPY --from=build /app/packages/contracts/dist ./packages/contracts/dist
COPY --from=build /app/apps/api/package.json ./apps/api/
COPY --from=build /app/apps/api/dist/preview ./apps/api/dist/preview
COPY --from=build /app/apps/web/dist ./apps/web/dist
USER node
CMD ["node","--env-file=/etc/secrets/travelfit.env","apps/api/dist/preview/apps/api/src/production-main.js"]
