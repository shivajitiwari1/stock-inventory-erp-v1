# Standalone OCR queue worker.
# It only polls the app's secure endpoint, so it needs no app dependencies.
# Build:  docker build -t medhavya-ocr-worker -f deploy/ocr-worker/Dockerfile .
# Run:    docker run --rm -e APP_URL=https://erp.example.com -e CRON_SECRET=... medhavya-ocr-worker
FROM node:22-alpine
WORKDIR /app
COPY scripts/ocr-worker.mjs scripts/ocr-worker.mjs
ENV APP_URL=http://127.0.0.1:3000
ENV OCR_WORKER_POLL_MS=5000
CMD ["node", "scripts/ocr-worker.mjs"]
