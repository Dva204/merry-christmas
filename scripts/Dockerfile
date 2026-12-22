FROM node:22-bookworm-slim
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --ignore-scripts --no-audit --no-fund
COPY server ./server
COPY dist ./dist
COPY src/memories ./src/memories
ENV NODE_ENV=production HOST=0.0.0.0
USER node
CMD ["node", "server/start.js"]
