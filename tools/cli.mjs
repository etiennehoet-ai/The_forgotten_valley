/** Parses "--key value" options and the boolean "--help" / "--list" flags. */
export function parseArgs(argv) {
  const options = {};
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (!arg.startsWith('--')) throw new Error(`Unexpected argument: ${arg}`);
    const key = arg.slice(2);
    if (key === 'help' || key === 'list') {
      options[key] = true;
      continue;
    }
    const value = argv[++i];
    if (value === undefined) throw new Error(`Missing value for ${arg}`);
    options[key] = value;
  }
  return options;
}

/** Reads a whole-number option from 1 to max; throws a clear error when the value is invalid. */
export function intOption(options, key, fallback, max = Number.MAX_SAFE_INTEGER) {
  const raw = options[key];
  if (raw === undefined) return fallback;
  const value = Number(raw);
  if (!Number.isInteger(value) || value < 1 || value > max) {
    const rule = max === Number.MAX_SAFE_INTEGER ? 'a positive whole number' : `a whole number from 1 to ${max}`;
    throw new Error(`Invalid --${key} "${raw}". Use ${rule}.`);
  }
  return value;
}

/** Runs a tool entry point and prints a short error message instead of a stack trace. */
export function run(main) {
  main().catch((error) => {
    console.error(error.message ?? error);
    process.exit(1);
  });
}
