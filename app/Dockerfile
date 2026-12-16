# ---- Node.js application image ----
FROM node:26-alpine

ENV NODE_ENV=production
WORKDIR /app

# 1. Copy only the dependency files first, so this layer is cached
#    and "npm ci" re-runs only when package-lock.json changes.
COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force

# 2. Copy the source code (changes often, so it comes last).
COPY --chown=node:node . .

# 3. Run as the non-root user "node" (built into the official image).
USER node

EXPOSE 3000
CMD ["node", "server.js"]
