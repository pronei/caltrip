// What a picture's credit needs, read from Commons's `extmetadata`, and how the picture is cropped and named.

const TAKEN = /^(Public domain|CC0|CC BY(-SA)? [234]\.[05])$/;
const DEED = "https://creativecommons.org/";

/** The licence and its deed. Throws for one Caltrip doesn't take, so nothing is written for it. */
export function licenceOf(meta) {
  const licence = meta.LicenseShortName?.value ?? "", licenceUrl = (meta.LicenseUrl?.value ?? "").replace(/^http:/, "https:");
  if (!TAKEN.test(licence)) throw new Error(`its licence is "${licence}", which isn't one we take`);
  if (licence === "Public domain") return { licence, licenceUrl: licenceUrl.startsWith(DEED) ? licenceUrl : "" };
  if (!licenceUrl.startsWith(DEED)) throw new Error(`its licence, ${licence}, has no deed to link`);
  return { licence, licenceUrl };
}

const ENTITY = { amp: "&", lt: "<", gt: ">", quot: '"', "#39": "'", "#039": "'", nbsp: " " };
const words = (html) => (html ?? "").replace(/<[^>]*>/g, "").replace(/&(#?\w+);/g, (all, name) => ENTITY[name] ?? all).replace(/\s+/g, " ").trim();

/** The author's name. A picture that came from Flickr has "from <where they live>" after the link to them, which a credit doesn't need. */
export function authorOf(html) {
  const by = words(html?.match(/^\s*(<a\b[^>]*>.*?<\/a>) from /s)?.[1] ?? html);
  if (!by) throw new Error("it names no author");
  return by;
}

/** From "Taken on 16 August 2025" or "2023-05-12 15:00:07"; undefined when Commons gives no year. */
export function yearOf(html) {
  const year = words(html).match(/\b(19|20)\d\d\b/)?.[0];
  return year ? +year : undefined;
}

/** The largest 16:9 piece of a picture, its middle as near the focus (0 to 1, across and down) as the edges allow. */
export function cropTo(w, h, [x, y] = [0.5, 0.5]) {
  const width = Math.min(w, Math.round((h * 16) / 9)), height = Math.min(h, Math.round((w * 9) / 16));
  const inside = (at, size, whole) => Math.round(Math.min(Math.max(at * whole - size / 2, 0), whole - size));
  return { left: inside(x, width, w), top: inside(y, height, h), width, height };
}

/** The same system and slug as the station's file (stations/paneUrl.ts); a Caltrain station's id has no system. */
export const srcOf = (id) => `/stations/photos/${id.includes(":") ? id.replace(":", "-") : `caltrain-${id}`}.webp`;
