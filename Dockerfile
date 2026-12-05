# QaidaQashan: one image with the API, the built frontend and the published panoramas.
# Build:  docker compose build      Run: docker compose up -d      See DEPLOY.md.

FROM node:24-slim AS frontend
WORKDIR /app/frontend
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci
# Optional public map and Telegram settings come from frontend/.env.local, if it exists.
COPY frontend/ ./
RUN npm run build

FROM python:3.13-slim
ENV PYTHONUTF8=1 \
    PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    DATABASE_PATH=/data/game.sqlite3 \
    FORWARDED_ALLOW_IPS=127.0.0.1
WORKDIR /app
COPY backend/requirements.txt backend/requirements.txt
RUN pip install --no-cache-dir -r backend/requirements.txt
COPY backend/ backend/
# The catalog checks each event's scene brief in assets/prompts before it is playable (catalog.complete).
# They are small text files. The original PNGs in assets/source are not needed to play.
COPY assets/prompts/ assets/prompts/
COPY assets/web/ assets/web/
COPY --from=frontend /app/frontend/dist frontend/dist
RUN useradd --system --uid 10001 --home-dir /app qaida \
    && mkdir -p /data && chown qaida /data
USER qaida
VOLUME /data
EXPOSE 8000
HEALTHCHECK --interval=30s --timeout=5s --start-period=60s \
    CMD python -c "import urllib.request; urllib.request.urlopen('http://127.0.0.1:8000/api/info', timeout=4)"
# --proxy-headers takes the visitor's address and scheme from the reverse proxy,
# trusted only from FORWARDED_ALLOW_IPS. Rate limits and HSTS depend on it.
CMD ["sh", "-c", "exec uvicorn backend.main:app --host 0.0.0.0 --port 8000 --proxy-headers --forwarded-allow-ips \"$FORWARDED_ALLOW_IPS\""]
