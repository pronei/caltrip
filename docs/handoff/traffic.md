# Handoff — `traffic` thread (WP20, Map M6, #179)

## The two confirmations (Task 1)

Read on 2026-11-26 from the TomTom Portal Terms & Conditions (<https://docs.tomtom.com/legal/terms-and-conditions>; the old `developer.tomtom.com/legal/terms-and-conditions` redirects there) and the Third Party Product Terms they link (2026.09, <https://www.tomtom.com/en_gb/thirdpartyproductterms/>). The full reading, with every clause quoted, is on #179 (comments 7201894303 and 7202025688). This is a plain reading, not legal advice.

### 1. Allowance and key: not yet confirmed by the owner

- TomTom's public pages give both 50,000 tile requests a day and 2,500 a month. Over the limit, requests get 429 (platform FAQ).
- The cap is the plan's start value, **13,000 tiles a day** (`TRAFFIC_TILES_PER_DAY`): 25 tiles every 3 minutes is 12,000. If the account allows less, lower `TRAFFIC_TILES_PER_DAY` and lengthen `TRAFFIC_EVERY` so a day fits inside 90% of the allowance. If that makes the interval longer than 15 minutes, don't switch it on.
- The code calls the Traffic API's flow tiles (`/traffic/map/4/tile/flow/relative/…`), not Orbis. An Orbis-only key would get 403. The service treats that as a refusal, backs off and says so in `/healthz`.

### 2a. Traffic over a map that isn't TomTom's: allowed

No clause requires a TomTom basemap. These clauses keep TomTom's data apart from OpenStreetMap's:

> **3.1.5.** shall not combine: (i) non-ODbL data in Orbis Map Data with ODbL Data or other data or software in a manner that would subject such non-ODbL data to the ODbL or any other Copyleft License; …

> **20.2.3.** THAT YOU WILL NOT COMBINE THE LICENSED PRODUCTS AND ANY CONTENT DELIVERED BY THE LICENSED PRODUCTS WITH ANY OPEN SOURCE SOFTWARE OR OTHER DATA IN ANY MANNER WHICH MAY RESULT IN THE LICENSED PRODUCTS AND CONTENT DELIVERED BY THE MAPS APIS BECOMING SUBJECT TO THE TERMS OF AN OPEN SOURCE LICENSE AND/OR A COPYLEFT LICENSE.

The traffic file is its own layer and is never written into the OSM tiles or snapped to OSM roads. The committed illustrative sample is traced from OSM by hand and holds no TomTom data.

Attribution:

> **17.3.** … For all other Maps API services, you agree to implement to the TomTom Copyright API in order to generate the applicable copyright and logo attribution.

The file carries `"attribution":"© TomTom"`, shown beside OpenStreetMap's. Fetching the caption from the Copyright API is noted under deferred below.

### 2b. A server holding a reduced copy: the terms say no; the owner decided to build anyway

> **11.4.** The caching or storing of any Results shall be prohibited except that you may cache Results delivered by the Licensed Products provided that: … **Nothing under Clause 11.4 entitles any form of caching for the purpose of scaling results to serve multiple clients or users.**

Clauses 11.6.1 (no derived database) and 11.6.7 (no copying, modifying or sublicensing) point the same way. The owner ruled on #179: build it. Nothing in production uses TomTom yet, and the key is used for internal evaluation (clause 2.2). Without `TOMTOM_API_KEY` the service never calls TomTom.

**Before setting the secret on the public `caltrip-live`, the owner settles 11.4.** Either TomTom gives written permission (a separate written agreement takes precedence over these terms), or the key goes only on a private instance. Clause 12 (riders accept an end-user licence) and the 2.1/2.2 wording (Permitted Solution, Evaluation Use) also go into that question.
