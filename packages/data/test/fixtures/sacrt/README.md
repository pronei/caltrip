# A cut of SacRT's GTFS, feed `January_2027`

`january-2027-cut.zip` is real data, for tests only. It was cut on 2027-01-02 from <https://apps.sacrt.com/gtfs/srtd/google_transit.zip> (SHA-256 `cb68b4300107d861ae814edd3dc07edb412fa1fd79447c83943c013960ea4991`). Every line in it is a line of that feed, copied as the feed writes it, in the feed's order. Nothing in it is made up or corrected.

| file | what was kept |
| --- | --- |
| `agency.txt`, `calendar.txt`, `calendar_dates.txt`, `feed_info.txt` | whole |
| `routes.txt` | light rail, `507` and `533`, and one bus route, `001`, so a test can show that buses aren't read |
| `trips.txt` | every trip of the two light-rail routes, and the bus route's first three |
| `stop_times.txt`, `stops.txt`, `shapes.txt` | the rows those trips use |

The feed's `Earth.kml` and `patterns.txt` were left out; no reader uses them.

The data is Sacramento Regional Transit's, used under the terms on its data portal, which the owner accepted on 2027-01-02 (`docs/roadmap.md` › Decisions in force).
