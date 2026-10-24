# syntax=docker/dockerfile:1
# Build from the repo root so the schedule from packages/data is in context:
#   docker build -f services/live/Dockerfile -t caltrip-live .
#
# SCHEDULE is the compact schedule baked into the image. It defaults to the
# stand-in generated into testdata until packages/data/generated/caltrain.json
# lands; then build with --build-arg SCHEDULE=packages/data/generated/caltrain.json
# (and make that the default).
ARG SCHEDULE=services/live/testdata/schedule/caltrain.json

FROM golang:1.25 AS build
WORKDIR /src
COPY services/live/go.mod services/live/go.sum ./
RUN --mount=type=cache,target=/go/pkg/mod go mod download
COPY services/live/ ./
RUN --mount=type=cache,target=/go/pkg/mod --mount=type=cache,target=/root/.cache/go-build \
    CGO_ENABLED=0 go build -trimpath -buildvcs=false -ldflags="-s -w" -o /out/live ./cmd/live

FROM gcr.io/distroless/static-debian12:nonroot
ARG SCHEDULE
COPY --from=build /out/live /live
COPY ${SCHEDULE} /data/caltrain.json
# Recorded feeds: without TRANSIT_511_API_KEY the container replays these.
COPY services/live/testdata/recorded /data/recorded
ENV SCHEDULE_PATH=/data/caltrain.json \
    REPLAY_DIR=/data/recorded \
    LIVE_ADDR=:8080 \
    LOG_FORMAT=json
EXPOSE 8080
USER nonroot:nonroot
ENTRYPOINT ["/live"]
