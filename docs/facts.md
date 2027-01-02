# Facts beyond the timetable

Every claim the app makes that isn't from the GTFS schedule or 511's real-time feed. A claim with no source stays out of the app or is labelled illustrative. Checked 2026-11-15 against feed 20260922 unless a row says otherwise.

## Rules

- A number in copy is computed from the feed, or it isn't in copy.
- A claim about Caltrain the agency is attributed ("Caltrain describes…") unless an independent source carries it.
- Fixture values keep `provenance: "illustrative"` even when the fact is real: their dates and wording belong to the scenario.
- When a claim changes, update its row and the copy in the same PR.

## In the app

| claim | where | source |
| --- | --- | --- |
| **The heritage line:** "Caltrain describes its line as the oldest continually operating rail system west of the Mississippi, serving the region since 1863." | the full footer on Now (`SiteFooter.astro`, kit HeritageLine) | Caltrain, ["Caltrain Celebrates 160 Years of Rail Service"](https://www.caltrain.com/news/caltrain-celebrates-160-years-rail-service-san-francisco-san-jose), 2024-01-16. Caltrain's own claim: always attributed, and "rail system", not "railroad" |
| **Tap on before you board, tap off when you arrive** (Clipper) | Plan's fare line, Ride's tap-off notice | Caltrain, [Fares](https://www.caltrain.com/fares). From "January 1" (no year given) monthly pass holders must also tap for every ride |
| **6 fare zones**, fares | zone chips, Plan | the feed |
| **On time: less than six minutes late at the last stop** | the map's train cards, `/history/trains` | Caltrain, *Executive Director's Monthly Report*, March 2026 ([media/36863](https://www.caltrain.com/media/36863/download?inline=)), p. 8 and 9, and May 2026 ([media/37156](https://www.caltrain.com/media/37156)); checked 2026-12-08. Ours differs and says so: measured at each train's own last stop, from 511's last prediction rather than Caltrain's arrival records. A train cut short counts as cancelled, as Caltrain counts it |
| **Which roads are slow, and how much** | the map's traffic layer | TomTom Traffic API flow tiles, credited "© TomTom". Its terms: [`live-service.md`](live-service.md) › Traffic |

## Station photos

The picture at the top of a station's pane. All come from Wikimedia Commons; the list and the tool that fetches them are in [`tools/photos`](../tools/photos/README.md).

- **The rule:** the lead picture of the station's Wikipedia article if it shows the station; otherwise the newest sharp picture in its Commons category. A person looks at each one and writes its alt text. Nothing is chosen by a script.
- **Which stations:** all 31 of Caltrain's and BART's Embarcadero (chosen 2027-01-02). For Mountain View, Santa Clara and Tamien the article's lead didn't serve (a ramp, riders close to the camera, VTA's platform), so each has one from its category.
- **Licences taken:** public domain, CC0, CC BY and CC BY-SA. The tool refuses any other.
- **The credit:** "Photo: *author* · *licence, year* · Wikimedia Commons · cropped". The author links to the picture's page on Commons, the licence to its deed. The year is when it was taken, as Commons gives it.
- **A train in its operator's colours may be in the picture.** The rule against logos is about what Caltrip draws; a photograph shows the place as it is.
- **No picture whose subject is a person who can be recognised.** Riders in the distance or from behind may be in it.
- **Old pictures:** some are from before electric service (College Park, Capitol, Morgan Hill and San Martin from 2012, California Avenue from 2007). The credit's year says so.
- **To take one down** when its author or anyone in it asks: delete its entry and run the tool, as its README says. Nothing else depends on it.

## In the fixture only (illustrative)

| claim | status |
| --- | --- |
| Fares change on January 1, 2027 | Sourced: Caltrain, [Fares](https://www.caltrain.com/fares), the Zone Upgrade Fare rises $0.25; San Francisco to Palo Alto goes from $8.50 to $9.00. A real alert must come from 511 |
| Holiday Train on Saturday, December 5, 2026 | **Unsourced date** ([FAQs](https://www.caltrain.com/caltrain-holiday-train-faqs)). Never outside the scenario |
| Electric service since September 21, 2024 | Sourced ([trains.com](https://www.trains.com/trn/news-reviews/news-wire/caltrain-sets-sept-21-date-to-launch-electrified-service)), not shown. If shown: "fully electrified service between San Francisco and San Jose since September 21, 2024" (Gilroy trains stay diesel) |
| Elevators and bike racks at a station | No production source. Live elevator status comes only from 511's accessibility alerts |

## Kept out

| claim | why |
| --- | --- |
| Express San Francisco to San Jose in 59 min | Wrong: the feed's fastest is 60 min |
| Kerouac, Third and Townsend | Unsourced. If used, cite edition and page, and say the depot isn't today's 4th and King |
| Parking, "Pay with ParkMobile" | Unsourced. To bring it back, cite each station's own parking page, with a date, and show it only there |
