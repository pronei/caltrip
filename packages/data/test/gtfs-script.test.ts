/** The `gtfs` command's arguments. Run as `helpers/run-script.ts` describes, it can neither download nor write a schedule. */
import { expect, it } from "vitest";
import { runScript } from "./helpers/run-script.ts";

it.each([
  ["--zip=<path>", ["--zip=feed.zip"], "--zip takes a space, not =: --zip <path>."],
  ["--zip with no path", ["--zip"], "--zip needs a path."],
])("refuses %s before looking for the key, rather than download", (_, args, message) => {
  const { status, stdout, stderr } = runScript("gtfs.mjs", ...args);
  expect(stderr.trim()).toBe(message);
  expect(stdout).toBe("");
  expect(status).toBe(1);
});
