// The live client as islands load it: a lazy chunk with only `subscribe`. Importing @caltrip/data/live/browser
// dynamically would keep every export, the fixture scenario's fallback among them; through this static re-export the
// bundler drops what isn't used, so no fixture text ships to production.
export { subscribe } from "@caltrip/data/live/browser";
