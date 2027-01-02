import assert from "node:assert/strict";
import { test } from "node:test";
import { authorOf, cropTo, licenceOf, srcOf, yearOf } from "../credit.mjs";

const meta = (name, url) => ({ LicenseShortName: { value: name }, ...(url && { LicenseUrl: { value: url } }) });

test("takes public domain, CC0, CC BY and CC BY-SA, with the deed over https", () => {
  assert.deepEqual(licenceOf(meta("CC BY-SA 4.0", "https://creativecommons.org/licenses/by-sa/4.0")), { licence: "CC BY-SA 4.0", licenceUrl: "https://creativecommons.org/licenses/by-sa/4.0" });
  assert.deepEqual(licenceOf(meta("CC0", "http://creativecommons.org/publicdomain/zero/1.0/deed.en")), { licence: "CC0", licenceUrl: "https://creativecommons.org/publicdomain/zero/1.0/deed.en" });
  assert.deepEqual(licenceOf(meta("Public domain")), { licence: "Public domain", licenceUrl: "" });
});

test("refuses every other licence, and a CC one without its deed", () => {
  for (const name of ["CC BY-NC 2.0", "CC BY-ND 4.0", "GFDL", "CC BY-SA 3.0 us", "FAL", "Copyrighted free use", ""]) assert.throws(() => licenceOf(meta(name, "https://creativecommons.org/licenses/x")), /licence/i, name);
  assert.throws(() => licenceOf(meta("CC BY 4.0")), /licence/i);
  assert.throws(() => licenceOf(meta("CC BY 4.0", "https://creativecommons.org.example/by")), /licence/i);
  assert.throws(() => licenceOf({}), /licence/i);
});

test("the author is the words of Commons's markup, and never nobody", () => {
  assert.equal(authorOf('<a href="//commons.wikimedia.org/wiki/User:X" title="User:X">Tom &amp; Jo</a>\n'), "Tom & Jo");
  assert.equal(authorOf('<a rel="nofollow" href="https://www.flickr.com/people/1">Ron Reiring</a> from Inland Empire of Southern California, USA'), "Ron Reiring", "Commons adds where a Flickr author lives");
  assert.equal(authorOf("Views from Above"), "Views from Above");
  assert.throws(() => authorOf("<span></span>"), /author/i);
  assert.throws(() => authorOf(undefined), /author/i);
});

test("the year is the one the picture was taken in, when Commons says", () => {
  assert.equal(yearOf("Taken on 16&nbsp;August 2025"), 2025);
  assert.equal(yearOf("2023-05-12 15:00:07"), 2023);
  assert.equal(yearOf('5 November 2021 (according to <a href="x/2019">Exif</a> data)'), 2021);
  assert.equal(yearOf("Unknown date"), undefined);
  assert.equal(yearOf(undefined), undefined);
});

test("crops to 16:9 round the focus and stays inside the picture", () => {
  assert.deepEqual(cropTo(1600, 1200), { left: 0, top: 150, width: 1600, height: 900 });
  assert.deepEqual(cropTo(1600, 1200, [0.5, 0]), { left: 0, top: 0, width: 1600, height: 900 });
  assert.deepEqual(cropTo(1600, 1200, [0.5, 1]), { left: 0, top: 300, width: 1600, height: 900 });
  assert.deepEqual(cropTo(2000, 900, [0.9, 0.5]), { left: 400, top: 0, width: 1600, height: 900 });
});

test("a station's picture is named by its system and slug", () => {
  assert.equal(srcOf("millbrae"), "/stations/photos/caltrain-millbrae.webp");
  assert.equal(srcOf("bart:embarcadero-bart"), "/stations/photos/bart-embarcadero-bart.webp");
});
