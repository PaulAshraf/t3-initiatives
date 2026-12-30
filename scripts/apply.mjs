#!/usr/bin/env node
/**
 * Applies the T3 Projects overlay onto an upstream pingdotgg/t3code checkout.
 * Usage: node scripts/apply.mjs <path-to-t3code-checkout>
 */
import { cp, readFile, rm, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const scriptDir = dirname(fileURLToPath(import.meta.url));
const repoRoot = resolve(scriptDir, "..");
const overlayRoot = join(repoRoot, "overlay");

// Exists only in the overlay, never upstream.
const OVERLAY_ONLY_DIR = "apps/web/src/components/projects";

const targetArg = process.argv[2];
if (!targetArg) {
  console.error("Usage: node scripts/apply.mjs <path-to-t3code-checkout>");
  process.exit(1);
}
const targetRoot = resolve(targetArg);

async function patchFile(relPath, marker, transform) {
  const fullPath = join(targetRoot, relPath);
  const before = await readFile(fullPath, "utf8");
  if (before.includes(marker)) {
    console.log(`  [skip] ${relPath} (already patched)`);
    return;
  }
  const after = transform(before);
  if (after === before) {
    throw new Error(`Anchor not found while patching ${relPath}. Upstream layout may have changed.`);
  }
  await writeFile(fullPath, after, "utf8");
  console.log(`  [patch] ${relPath}`);
}

async function main() {
  console.log(`Copying overlay into ${targetRoot}...`);
  // Copying alone would leave behind files the overlay has since renamed or deleted.
  await rm(join(targetRoot, OVERLAY_ONLY_DIR), { recursive: true, force: true });
  await cp(overlayRoot, targetRoot, { recursive: true, force: true });

  // 1a. Sidebar.tsx: render <ProjectsSidebarButton /> directly above <SidebarThreadHeader />.
  await patchFile("apps/web/src/components/Sidebar.tsx", "ProjectsSidebarButton", (src) => {
    const importAnchor = 'import { SidebarThreadHeader } from "./sidebar/SidebarThreadHeader";';
    const jsxAnchor = "<SidebarThreadHeader";
    if (!src.includes(importAnchor) || !src.includes(jsxAnchor)) return src;
    return src
      .replace(
        importAnchor,
        `${importAnchor}\nimport { ProjectsSidebarButton } from "./projects/ProjectsSidebarButton";`,
      )
      .replace(jsxAnchor, `<ProjectsSidebarButton />\n            ${jsxAnchor}`);
  });

  // 1b. Sidebar.tsx: for Initiatives, show only the Lead Orchestrator (titled as the Initiative)
  //     and hide side threads / threads born out of an Initiative.
  await patchFile(
    "apps/web/src/components/Sidebar.tsx",
    "useInitiativeFilteredSidebarThreads",
    (src) => {
      const importAnchor = 'import { ProjectsSidebarButton } from "./projects/ProjectsSidebarButton";';
      const listedAnchor = `  const listedThreads =
    promotingDraftThreadKeys.length === 0
      ? threads
      : threads.map((thread) =>
          promotingDraftThreadKeys.includes(threadShellKey(thread))
            ? asLaunchingThread(thread)
            : thread,
        );`;
      if (!src.includes(importAnchor) || !src.includes(listedAnchor)) return src;
      return src
        .replace(
          importAnchor,
          `${importAnchor}\nimport { useInitiativeFilteredSidebarThreads } from "./projects/initiativeSidebarFilter";`,
        )
        .replace(
          listedAnchor,
          `  const rawListedThreads =
    promotingDraftThreadKeys.length === 0
      ? threads
      : threads.map((thread) =>
          promotingDraftThreadKeys.includes(threadShellKey(thread))
            ? asLaunchingThread(thread)
            : thread,
        );
  const listedThreads = useInitiativeFilteredSidebarThreads(
    rawListedThreads,
    projects,
    projectGroupingSettings,
  );`,
        );
    },
  );

  // 2. ChatHeader.tsx: clicking the project breadcrumb opens the Project Workspace.
  await patchFile("apps/web/src/components/chat/ChatHeader.tsx", "t3projects:open-project", (src) => {
    const routerImportAnchor = 'import { flushSync } from "react-dom";';
    const hookAnchor = "const gt = useGT();";
    const buttonAnchor = "onClick={onNewThreadInProject}";
    if (
      !src.includes(routerImportAnchor) ||
      !src.includes(hookAnchor) ||
      !src.includes(buttonAnchor)
    ) {
      return src;
    }
    return src
      .replace(
        routerImportAnchor,
        `${routerImportAnchor}\nimport { useNavigate } from "@tanstack/react-router";`,
      )
      .replace(
        hookAnchor,
        `${hookAnchor}\n  // t3projects:open-project\n  const navigateToProject = useNavigate();`,
      )
      .replace(
        buttonAnchor,
        `onClick={() => {\n                        if (activeProject) {\n                          void navigateToProject({\n                            to: "/project/$environmentId/$projectId",\n                            params: {\n                              environmentId: activeProject.environmentId,\n                              projectId: activeProject.id,\n                            },\n                          });\n                        } else {\n                          onNewThreadInProject();\n                        }\n                      }}`,
      )
      .replace(
        "New thread in <Var>{activeProjectName}</Var>",
        "Open <Var>{activeProjectName}</Var> project",
      )
      .replace(
        "aria-label={gt`New thread in ${{ project: activeProjectName }}`}",
        "aria-label={gt`Open ${{ project: activeProjectName }} project`}",
      );
  });

  // 3. ChatView.tsx: honor one-shot auto-send when launched from ProjectWorkspacePage
  //    (both new drafts and follow-up messages to an Initiative's Lead Orchestrator thread).
  await patchFile("apps/web/src/components/ChatView.tsx", "consumeThreadAutoSend", (src) => {
    const importAnchor = 'import { ChatHeader } from "./chat/ChatHeader";';
    const sendAnchor = "const onComposerSendStable = useStableCallback(onSend);";
    if (!src.includes(importAnchor) || !src.includes(sendAnchor)) return src;
    return src
      .replace(
        importAnchor,
        `${importAnchor}\nimport { consumeProjectDraftAutoSend, consumeThreadAutoSend } from "./projects/projectKnowledgeStore";`,
      )
      .replace(
        sendAnchor,
        `${sendAnchor}\n  // Auto-send drafts or Lead Orchestrator follow-ups launched by pressing Enter on the Project/Initiative page.\n  useEffect(() => {\n    if (draftId && activeProject) {\n      const key = \`\${activeProject.environmentId}:\${activeProject.id}\`;\n      if (consumeProjectDraftAutoSend(key)) {\n        void onComposerSendStable();\n      }\n      return;\n    }\n    if (routeKind === "server" && consumeThreadAutoSend(routeThreadKey)) {\n      void onComposerSendStable();\n    }\n  }, [draftId, activeProject, routeKind, routeThreadKey, onComposerSendStable]);`,
      );
  });

  // 4. useComposerSend.ts: lock an Initiative's Lead Orchestrator thread title to the
  //    Initiative's name and omit `titleSeed` so T3's server skips auto title generation.
  await patchFile(
    "apps/web/src/components/chat/useComposerSend.ts",
    "resolveInitiativeLeadTitleForNewThread",
    (src) => {
      const importAnchor = 'import { recordPromptSent } from "../GitHubStarPrompt";';
      const bootstrapAnchor = `      const sendGroup = draftSendGroup(draftThread?.group, environmentId);
      const bootstrap =
        isLocalDraftThread || prepareWorktree
          ? {
              ...(isLocalDraftThread
                ? {
                    createThread: {
                      projectId: activeProject.id,
                      title,`;
      const titleSeedAnchor = `          modelSelection: ctxSelectedModelSelection,
          titleSeed: title,`;
      if (
        !src.includes(importAnchor) ||
        !src.includes(bootstrapAnchor) ||
        !src.includes(titleSeedAnchor)
      ) {
        return src;
      }
      return src
        .replace(
          importAnchor,
          `${importAnchor}\nimport { resolveInitiativeLeadTitleForNewThread } from "../projects/initiativeSidebarFilter";`,
        )
        .replace(
          bootstrapAnchor,
          `      const initiativeLeadTitle = isLocalDraftThread
        ? resolveInitiativeLeadTitleForNewThread(activeProject, threadIdForSend)
        : null;
      const sendGroup = draftSendGroup(draftThread?.group, environmentId);
      const bootstrap =
        isLocalDraftThread || prepareWorktree
          ? {
              ...(isLocalDraftThread
                ? {
                    createThread: {
                      projectId: activeProject.id,
                      title: initiativeLeadTitle ?? title,`,
        )
        .replace(
          titleSeedAnchor,
          `          modelSelection: ctxSelectedModelSelection,
          ...(initiativeLeadTitle !== null ? {} : { titleSeed: title }),`,
        );
    },
  );

  console.log("Overlay applied cleanly.");
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exit(1);
});
