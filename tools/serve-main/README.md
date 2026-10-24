# serve-main

Keeps `pnpm dev` running on a devbox and follows `origin/main`: within a minute of a PR merging, it fast-forwards the checkout, runs `pnpm install --frozen-lockfile` if dependency files changed, and restarts the dev server.

```bash
setsid nohup tools/serve-main/serve-main.sh >/dev/null 2>&1 &   # start, detached
tail -f ~/.cache/caltrip/serve-main.log                          # watch
kill "$(cat ~/.cache/caltrip/serve-main.pid)"                    # stop (also stops the dev server)
```

- The checkout must be on `main` with no uncommitted changes to tracked files. Otherwise the script keeps serving what's there and logs why it didn't pull. Do task work on other devboxes, not this one.
- `SERVE_MAIN_INTERVAL` sets the poll interval in seconds (default 60). Only one copy runs at a time.
- It restarts the dev server if the server exits. It doesn't survive a machine restart; start it again afterwards.
- Astro 7 backgrounds `astro dev` when it detects a coding agent, so the script passes `--ignore-lock` to keep the server in the foreground. `astro dev stop` and `status` don't see this server.
- To reach the server from outside, share port 4321 from the box's Ports menu or with `dvb-onbox ports share --port 4321`. `apps/web/astro.config.mjs` allows `.onboxes.dev` hosts. The link stays the same across restarts. Anyone with it can open the app, and it's unavailable while the devbox sleeps.
