// The command line of gtfs.mjs and system.mjs.

/** The value after `--<name>`. */
export function arg(name) {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 ? process.argv[i + 1] : undefined;
}

export function fail(message) {
  console.error(message);
  process.exit(1);
}

/** The path after `--zip`, or undefined without the flag. A forgotten path, or one given with "=", must not turn into a download. */
export function zipArg() {
  if (process.argv.some((a) => a.startsWith("--zip="))) fail("--zip takes a space, not =: --zip <path>.");
  const path = arg("zip");
  if (!path && process.argv.includes("--zip")) fail("--zip needs a path.");
  return path;
}
