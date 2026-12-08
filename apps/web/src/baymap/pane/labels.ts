// Two names the core and the pane share. They live here, not in ./Glance or ./Picked, so the core can read them without
// importing those parts: they ship with the Bay and Area modes (./part.ts), not in the Station page's first script.

/** The Bay pane's title, which the glance's button name starts with. */
export const BAY_TITLE = "Trains on the Bay now";

/** The picked card's name. It takes focus (tabIndex -1) when the put-away pane is opened at the train (BayMap.tsx). */
export const PICKED_LABEL = "The train you picked";
