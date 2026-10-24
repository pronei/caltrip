# live (reserved)

The Go service from the architecture board: polls 511 GTFS-Realtime every 15 s, validates each feed against the schedule, keeps only the diffs, and serves one resumable SSE stream per station or trip with stale data labelled. Not started yet; the web app runs on fixtures until it exists.
