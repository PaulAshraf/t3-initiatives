#!/usr/bin/env node
/**
 * Applies the T3 Projects overlay onto an upstream pingdotgg/t3code checkout.
 * Usage: node scripts/apply.mjs <path-to-t3code-checkout>
 */
import { cp, readFile, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const scriptDir = dirname(fileURLToPath(import.meta.url));
const repoRoot = resolve(scriptDir, "..");
const overlayRoot = join(repoRoot, "overlay");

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
  await cp(overlayRoot, targetRoot, { recursive: true, force: true });

  // 1. Sidebar.tsx: render <ProjectsSidebarButton /> directly above <SidebarThreadHeader />.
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

  // 3. ChatView.tsx: honor one-shot auto-send when launched from ProjectWorkspacePage.
  await patchFile("apps/web/src/components/ChatView.tsx", "consumeProjectDraftAutoSend", (src) => {
    const importAnchor = 'import { ChatHeader } from "./chat/ChatHeader";';
    const sendAnchor = "const onComposerSendStable = useStableCallback(onSend);";
    if (!src.includes(importAnchor) || !src.includes(sendAnchor)) return src;
    return src
      .replace(
        importAnchor,
        `${importAnchor}\nimport { consumeProjectDraftAutoSend } from "./projects/projectKnowledgeStore";`,
      )
      .replace(
        sendAnchor,
        `${sendAnchor}\n  // Auto-send drafts launched by pressing Enter on the Project Workspace page.\n  useEffect(() => {\n    if (!draftId || !activeProject) return;\n    const key = \`\${activeProject.environmentId}:\${activeProject.id}\`;\n    if (consumeProjectDraftAutoSend(key)) {\n      void onComposerSendStable();\n    }\n  }, [draftId, activeProject, onComposerSendStable]);`,
      );
  });

  console.log("Overlay applied cleanly.");
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exit(1);
});
