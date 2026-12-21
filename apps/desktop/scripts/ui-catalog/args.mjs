export function parseArgs(argv, defaultOut) {
  let out = defaultOut;
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--out") {
      const value = argv[i + 1];
      if (!value || value.startsWith("--")) throw new Error("--out 需要一个路径");
      out = value;
      i += 1;
    } else {
      throw new Error(`未知参数：${arg}`);
    }
  }
  return { out };
}
