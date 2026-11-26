# syntax=docker/dockerfile:1
# Build from the repo root so the schedule from packages/data is in context:
#   docker build -f services/live/Dockerfile -t caltrip-live .
#
# SCHEDULE is the compact schedule baked into the image: the one packages/data
# generates from the published GTFS, so the service and the web app agree.
ARG SCHEDULE=packages/data/generated/caltrain.json
# The network the map draws (every system's lines and stations) and the ferry and regional-rail timetables, from
# 511's regional GTFS: the service places other systems' trains on these lines.
ARG NETWORK=packages/data/generated/network.json
ARG TIMETABLES=packages/data/generated/network-timetables.json

FROM golang:1.25 AS build
WORKDIR /src
COPY services/live/go.mod services/live/go.sum ./
RUN --mount=type=cache,target=/go/pkg/mod go mod download
COPY services/live/ ./
RUN --mount=type=cache,target=/go/pkg/mod --mount=type=cache,target=/root/.cache/go-build \
    CGO_ENABLED=0 go build -trimpath -buildvcs=false -ldflags="-s -w" -o /out/live ./cmd/live

FROM gcr.io/distroless/static-debian12:nonroot
ARG SCHEDULE
ARG NETWORK
ARG TIMETABLES
COPY --from=build /out/live /live
COPY ${SCHEDULE} /data/caltrain.json
COPY ${NETWORK} /data/network.json
COPY ${TIMETABLES} /data/network-timetables.json
# Recorded feeds: without TRANSIT_511_API_KEY the container replays these (every feed, every system drawn).
COPY services/live/testdata/bay /data/recorded
# Without TOMTOM_API_KEY a replay serves this hand-drawn traffic sample, labelled illustrative (no TomTom data).
COPY services/live/testdata/traffic/illustrative.json /data/traffic-illustrative.json
ENV SCHEDULE_PATH=/data/caltrain.json \
    NETWORK_PATH=/data/network.json \
    TIMETABLES_PATH=/data/network-timetables.json \
    REPLAY_DIR=/data/recorded \
    TRAFFIC_SAMPLE=/data/traffic-illustrative.json \
    LIVE_ADDR=:8080 \
    LOG_FORMAT=json
EXPOSE 8080
USER nonroot:nonroot
ENTRYPOINT ["/live"]
