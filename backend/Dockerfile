FROM node:20-bookworm-slim

WORKDIR /app

RUN apt-get update \
  && apt-get install -y --no-install-recommends ca-certificates ffmpeg \
  && rm -rf /var/lib/apt/lists/*

# Video uploads are transcoded to 720p MP4 with the system ffmpeg.
ENV FFMPEG_PATH=/usr/bin/ffmpeg

COPY package.json package-lock.json* ./
RUN npm ci

COPY . .
RUN npm run build

ENV NODE_ENV=production
ENV PORT=5000
EXPOSE 5000

# Migrate then serve (idempotent migrations)
CMD ["sh", "-c", "npm run migrate && node dist/server.js"]
