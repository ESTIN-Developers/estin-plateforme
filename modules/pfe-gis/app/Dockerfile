# 1. Build the React screens.
FROM node:24-alpine AS web
WORKDIR /web
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci
COPY frontend/ ./
RUN npm run build

# 2. Build the Go API as one static binary.
FROM golang:1.25-alpine AS api
WORKDIR /src
COPY backend/go.mod backend/go.sum ./
RUN go mod download
COPY backend/ ./
RUN CGO_ENABLED=0 go build -trimpath -ldflags="-s -w" -o /out/pfe . && mkdir /out/data

# 3. Run: only the binary and the built screens, as a non-root user.
FROM gcr.io/distroless/static-debian12:nonroot
COPY --from=api /out/pfe /app/pfe
COPY --from=web /web/dist /app/web
COPY --from=api --chown=nonroot:nonroot /out/data /data
ENV PORT=8080 STATIC_DIR=/app/web DB_PATH=/data/pfe.db GOOGLE_CONFIG=/data/google.json
# /data must be kept: attach a volume there.
EXPOSE 8080
ENTRYPOINT ["/app/pfe"]
