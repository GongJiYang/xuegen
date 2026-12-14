/**
 * Smoke test: build the Xuegen session and assert its configuration, without
 * sending any model request.
 *
 * Run with `npm run smoke`. Exits non-zero on the first failed assertion.
 */

import { createXuegenSession, listAvailableModels, readInstructions, skillsDir } from "./session.js";
import { roleSkillFilter } from "./role-skills.js";
import { readDisabledSkills } from "./skill-paths.js";

function assert(condition: boolean, message: string): void {
  if (condition) {
    console.log(`  ok   ${message}`);
  } else {
    console.error(`  FAIL ${message}`);
    process.exitCode = 1;
  }
}

async function main(): Promise<void> {
  const { session, cwd, home, role, modelFallbackMessage } = await createXuegenSession({
    continueRecent: true,
  });

  try {
    console.log("Xuegen desktop smoke test");
    console.log(`  cwd:  ${cwd}`);
    console.log(`  home: ${home}`);

    const disabled = new Set(readDisabledSkills(home));
    const skillNames = session.resourceLoader
      .getSkills()
      .skills.map((skill) => skill.name)
      .sort();
    // Disabled skills are not loaded at all now (issue 160), so a real home
    // with desktop.json toggles must not assert them. A restored session also
    // loads only its role's skills (`roleSkillFilter` in session.ts), so the
    // expectations follow the same filter.
    const keep = roleSkillFilter(role);
    const candidates = ["article", "calendar", "course", "course-board", "teach", "wiki-save"];
    const expected = candidates.filter((name) => !disabled.has(name) && keep(name));
    const skippedByRole = candidates.filter((name) => !disabled.has(name) && !keep(name));
    console.log(`  skills (${skillsDir}): ${skillNames.join(", ")}`);
    console.log(`  role: ${role.kind}`);
    if (skippedByRole.length > 0) console.log(`  skipped by role: ${skippedByRole.join(", ")}`);
    if (disabled.size > 0) console.log(`  disabled (skipped): ${[...disabled].join(", ")}`);
    for (const name of expected) {
      assert(skillNames.includes(name), `skill loaded: ${name}`);
    }

    // The desktop session must match the CLI, which loads only `builtin:mcp`
    // and `builtin:tool-search`: codemode must not be present.
    const extensionPaths = session.resourceLoader.getExtensions().extensions.map((entry) => entry.path);
    console.log(`  extensions: ${extensionPaths.join(", ") || "(none)"}`);
    assert(
      !extensionPaths.some((path) => path.toLowerCase().includes("codemode")),
      "no codemode extension loaded",
    );

    const firstLine = readInstructions(home).split("\n")[0] ?? "";
    assert(
      session.systemPrompt.includes(firstLine),
      `system prompt contains instructions.md first line: ${firstLine}`,
    );

    const { models } = await listAvailableModels(session);
    console.log(`  available models: ${models.length}`);
    if (models.length > 0) {
      console.log(`    ${models.map((model) => `${model.provider}/${model.id}`).join(", ")}`);
    } else {
      console.log("    (none: no configured credentials; run `xuegen` and /login)");
    }

    if (modelFallbackMessage) console.log(`  note: ${modelFallbackMessage}`);

    if (process.exitCode !== 1) console.log("smoke: PASS");
  } finally {
    session.dispose();
  }
}

main().catch((error: unknown) => {
  console.error("smoke: unexpected error", error);
  process.exitCode = 1;
});
