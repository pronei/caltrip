# ADR 0001 — Where `services/live` runs

- **Status:** accepted, 2026-11-11: **Fly.io**, one Machine in `sjc` (owner decision, roadmap D1). Built in WP4 (#70): `services/live/fly.toml`, deployed by `.github/workflows/deploy-live.yml`. The comparison below is kept as it was written.
- **Date:** 2026-10-29 (task 3.3, #43)
- **Facts checked:** against each provider's docs on 2026-10-29. Prices change, so re-check the linked pages before deciding.

## Context

`services/live` (docs/live-service.md, services/live/README.md) is one Go binary built from `services/live/Dockerfile`:

- **One poller.** It polls 511 GTFS-Realtime for three feeds, one request each. 511 allows 60 requests per key per hour, so with the default quota `cmd/live` stretches the interval to 180 s (`quotaSafe`, `QUOTA_PER_HOUR`). A second running copy would double the requests and break the quota. The host must therefore run **exactly one instance**, and that instance needs CPU **outside requests**.
- **SSE fan-out.** It serves `GET /sse/station/{id}` and `/sse/trip/{train}` as long-lived `text/event-stream` responses, resuming with `Last-Event-ID` from an **in-memory** ring buffer. A reconnect that lands on another instance loses resume, which is one more reason for a single instance. Streams need heartbeats to survive proxy idle timeouts.
- **Riders** are on the Caltrain corridor (San Francisco–Gilroy), so a host near the Bay Area keeps first paint (`/now/station/{id}`) fast.
- **Secret:** `TRANSIT_511_API_KEY`.
- **Load is tiny:** about 30 stations, a few hundred concurrent riders at most, and kilobyte payloads.

## Options

| | **Fly.io** (one Machine) | **Google Cloud Run** (service, min = max = 1) | **Cloudflare Containers** (Worker → Durable Object → container) |
| --- | --- | --- | --- |
| Nearest region | **sjc (San Jose)**, pinned with `primary_region` | us-west1 (Oregon, Tier 1) or us-west2 (Los Angeles, Tier 2), pinned per service | Placed at the nearest location with capacity. Constraint `WNAM` (Western North America) only under the `default` scheduling policy; Durable Object (DO) location hints are best-effort |
| Exactly one poller | **Yes**: one Machine, `auto_stop_machines = "off"`, restart `always`. Deploy without HA (the first deploy otherwise makes two Machines). A host failure means downtime until it restarts | **Not guaranteed**: max instances "can be exceeded for a brief period", and instances get replaced (SIGTERM, about 10 s grace). Expect short overlaps with two pollers | One DO per name (`getByName("poller")`) owns one container. Kept awake by `renewActivityTimeout()` from a scheduled handler (`sleepAfter` defaults to 10 min). Not documented whether open streams keep it awake |
| CPU outside requests | Yes (an ordinary VM) | Only with instance-based billing, which needs **≥ 1 vCPU and ≥ 512 MiB** | Yes while the container is awake |
| SSE | Works. The proxy closes connections idle for **60 s** (Fly staff on the forum; `idle_timeout` is configurable). Some users report HTTP/2 batching through the proxy, so test it | Works up to the **60 min** request timeout (default 5 min; set it), then a 504. EventSource reconnects, possibly to a replaced instance | Workers and DOs have no wall-clock limit while the client is connected. Not documented that `containerFetch` streams rather than buffers, so test it |
| Smallest always-on cost | **≈ $2.60/mo** (shared-cpu-1x, 256 MB, sjc) to **≈ $4.40** (512 MB). No free tier, no platform fee; egress $0.02/GB in North America | **≈ $45/mo** (1 vCPU, 512 MiB, instance billing, us-west1, after the free tier). Tier 2 regions cost more | **≈ $7/mo**: Workers Paid $5 plus a `lite` container (1/16 vCPU, 256 MiB) always on. DO duration charges come on top while streams are open |
| Deploy | `fly deploy` from the Dockerfile | Image to Artifact Registry, then `gcloud run deploy` | `wrangler deploy` builds the image; needs a small Worker and a DO class in the repo |
| Secret | `fly secrets set` | Secret Manager, mounted as an env var | Worker secret passed to the container's `envVars` |
| Maturity | GA | GA | Containers GA since 2026-04-13; the `durable_object` scheduling policy is public beta (2026-09-30) |
| Same vendor as the web | No (Pages is on Cloudflare) | No | Yes: one account and one token family; could later share a domain and route `/sse/*` |

## Trade-offs in short

- **Fly.io** matches the shape best: a single VM in San Jose, the cheapest option, and the Dockerfile deploys as-is. Costs: a second vendor, single-Machine downtime on host failure, and SSE heartbeats every 15–30 s (needed anyway).
- **Cloud Run** has the most mature operations (logs, Secret Manager, OpenTelemetry export to Cloud Trace). It is about 10× the cost, because instance billing needs a whole vCPU. It can briefly run two pollers, and the nearest region is Oregon or Los Angeles. It's a fit if the owner already uses GCP.
- **Cloudflare Containers** keeps everything on one vendor next to Pages. It needs the most new code (a Worker and a DO wrapper), and both the keep-alive behaviour and streaming through `containerFetch` must be tested before relying on them. The location is the least controllable.

## What happens after the decision

A follow-up task (lane C owns `services/live/**`, lane D the deploy workflow) adds the provider's config file, a `deploy-live` job gated on that provider's secrets the same way `deploy.yml` is, a heartbeat if `internal/sse` lacks one, and a `PUBLIC_LIVE_URL` for the web build. Whatever the choice, keep `QUOTA_PER_HOUR` at 60 until 511 raises the key's quota.

## Sources

- Fly.io: [pricing](https://docs.fly.io/about/pricing) · [regions](https://docs.fly.io/reference/regions) · [fly.toml reference](https://docs.fly.io/reference/configuration/) · [proxy idle timeout (forum)](https://community.fly.io/t/does-the-tls-handler-close-idle-tcp-connections-after-60s/2373)
- Cloud Run: [request timeout](https://docs.cloud.google.com/run/docs/configuring/request-timeout) · [max instances](https://docs.cloud.google.com/run/docs/configuring/max-instances) · [billing settings](https://docs.cloud.google.com/run/docs/configuring/billing-settings) · [CPU limits](https://docs.cloud.google.com/run/docs/configuring/services/cpu) · [locations](https://docs.cloud.google.com/run/docs/locations) · [pricing](https://cloud.google.com/run/pricing)
- Cloudflare: [Containers pricing](https://developers.cloudflare.com/containers/pricing/) · [Container class](https://developers.cloudflare.com/containers/container-package/) · [scheduling policy](https://developers.cloudflare.com/containers/configuration/scheduling-policy/) · [placement](https://developers.cloudflare.com/containers/platform-details/placement/) · [Workers limits](https://developers.cloudflare.com/workers/platform/limits/) · [GA changelog](https://developers.cloudflare.com/changelog/2026-04-13-containers-sandbox-ga)
