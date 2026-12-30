import { scopeProjectRef, scopedProjectKey } from "@t3tools/client-runtime/environment";
import { thrownErrorMessage } from "@t3tools/client-runtime/errors";
import { squashAtomCommandFailure } from "@t3tools/client-runtime/state/runtime";
import type { EnvironmentProject } from "@t3tools/client-runtime/state/shell";
import { useMessages } from "gt-react";
import {
  AtSignIcon,
  BookOpenIcon,
  BrainIcon,
  CheckIcon,
  FileCode2Icon,
  FileTextIcon,
  PencilIcon,
  PlusIcon,
  SaveIcon,
  SearchIcon,
  SparklesIcon,
  TerminalIcon,
  XIcon,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";

import {
  useProjectEntriesQuery,
  useProjectFilePickerQuery,
  useProjectFileQuery,
} from "~/components/files/projectFilesQueryState";
import { cn } from "~/lib/utils";
import { projectEnvironment } from "~/state/projects";
import { useAtomCommand } from "~/state/use-atom-command";
import { Badge } from "../ui/badge";
import { Button } from "../ui/button";
import { Input } from "../ui/input";
import { SharedTooltipTrigger } from "../ui/shared-tooltip";
import { Textarea } from "../ui/textarea";
import { toastManager } from "../ui/toast";
import {
  buildMemoryProjectAgentsTemplate,
  buildMemoryProjectMemoryTemplate,
  CLAUDE_MD_BRIDGE_CONTENT,
  getPinnedKnowledgeFiles,
  pinKnowledgeFile,
  setMemoryProjectKey,
  unpinKnowledgeFile,
} from "./projectKnowledgeStore";

interface ProjectKnowledgePanelProps {
  readonly project: EnvironmentProject;
  readonly isMemoryProject: boolean;
  readonly onMentionFile: (relativePath: string) => void;
}

const INSTRUCTION_CANDIDATES_CODE = ["CLAUDE.md", "AGENTS.md"] as const;
const INSTRUCTION_CANDIDATES_MEMORY = ["AGENTS.md", "CLAUDE.md"] as const;
const MEMORY_FILE_NAME = "MEMORY.md";
const AUTO_DOC_NAMES = new Set([
  "README.md",
  "readme.md",
  "ARCHITECTURE.md",
  "CONTRIBUTING.md",
  "DESIGN.md",
  "SPEC.md",
  "PRD.md",
]);

function MemoryCard({
  project,
  onSaved,
}: {
  readonly project: EnvironmentProject;
  readonly onSaved: () => void;
}) {
  const m = useMessages();
  const fileQuery = useProjectFileQuery(
    project.environmentId,
    project.workspaceRoot,
    MEMORY_FILE_NAME,
    true,
  );
  const writeFile = useAtomCommand(projectEnvironment.writeFile);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState("");
  const [saving, setSaving] = useState(false);

  const handleSave = async () => {
    setSaving(true);
    try {
      const result = await writeFile({
        environmentId: project.environmentId,
        input: {
          cwd: project.workspaceRoot,
          relativePath: MEMORY_FILE_NAME,
          contents: draft,
        },
      });
      if (result._tag === "Failure") {
        const err = squashAtomCommandFailure(result);
        toastManager.add({
          type: "error",
          title: `Could not save ${MEMORY_FILE_NAME}`,
          description: thrownErrorMessage(err, m) ?? "Write failed.",
        });
        return;
      }
      setEditing(false);
      fileQuery.refresh();
      onSaved();
      toastManager.add({ type: "success", title: `Saved ${MEMORY_FILE_NAME}` });
    } finally {
      setSaving(false);
    }
  };

  const previewLines = useMemo(() => {
    const content = fileQuery.data?.contents?.trim();
    if (!content) return null;
    const lines = content.split("\n");
    const clipped = lines.slice(0, 14).join("\n");
    return lines.length > 14 ? `${clipped}\n…` : clipped;
  }, [fileQuery.data?.contents]);

  return (
    <div className="rounded-xl border border-primary/25 bg-card p-4">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <BrainIcon className="size-4 text-primary" />
          <h2 className="text-sm font-semibold text-foreground">Memory</h2>
        </div>

        {!editing ? (
          <Button
            size="xs"
            variant="ghost-muted"
            onClick={() => {
              setDraft(
                fileQuery.data?.contents ?? buildMemoryProjectMemoryTemplate(project.title),
              );
              setEditing(true);
            }}
          >
            <PencilIcon className="size-3" />
            Edit
          </Button>
        ) : null}
      </div>

      {!editing ? (
        <p className="mt-1 font-mono text-[11px] text-muted-foreground">{MEMORY_FILE_NAME}</p>
      ) : null}

      {editing ? (
        <div className="mt-3 space-y-2.5">
          <Textarea
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            rows={12}
            className="font-mono text-xs"
            placeholder={buildMemoryProjectMemoryTemplate(project.title)}
          />
          <div className="flex items-center justify-end gap-1.5">
            <Button
              size="xs"
              variant="ghost-muted"
              disabled={saving}
              onClick={() => setEditing(false)}
            >
              Cancel
            </Button>
            <Button size="xs" variant="default" disabled={saving} onClick={() => void handleSave()}>
              <SaveIcon className="size-3" />
              {saving ? "Saving…" : "Save"}
            </Button>
          </div>
        </div>
      ) : fileQuery.isPending && !previewLines ? (
        <p className="mt-2.5 text-xs text-muted-foreground">Loading {MEMORY_FILE_NAME}…</p>
      ) : previewLines ? (
        <pre className="mt-2.5 max-h-56 overflow-y-auto rounded-lg border border-border/50 bg-background/60 p-2.5 font-mono text-[11px] leading-relaxed whitespace-pre-wrap text-foreground/85">
          {previewLines}
        </pre>
      ) : (
        <p className="mt-2.5 text-xs text-muted-foreground">
          No memories recorded yet. Agents update <span className="font-mono">MEMORY.md</span> as
          you work, or click Edit to add notes directly.
        </p>
      )}
    </div>
  );
}

function InstructionsCard({
  project,
  isMemoryProject,
}: {
  readonly project: EnvironmentProject;
  readonly isMemoryProject: boolean;
}) {
  const m = useMessages();
  const rootEntries = useProjectEntriesQuery(project.environmentId, project.workspaceRoot);
  const writeFile = useAtomCommand(projectEnvironment.writeFile);
  const candidates = isMemoryProject ? INSTRUCTION_CANDIDATES_MEMORY : INSTRUCTION_CANDIDATES_CODE;

  const existingInstructionFiles = useMemo(() => {
    const entries = rootEntries.data?.entries ?? [];
    const entryPaths = new Set(entries.filter((e) => e.kind === "file").map((e) => e.path));
    return candidates.filter((name) => entryPaths.has(name));
  }, [rootEntries.data, candidates]);

  const [selectedFile, setSelectedFile] = useState<string | null>(null);
  const activeFile =
    selectedFile && existingInstructionFiles.includes(selectedFile as "CLAUDE.md" | "AGENTS.md")
      ? selectedFile
      : (existingInstructionFiles[0] ?? null);

  const fileQuery = useProjectFileQuery(
    project.environmentId,
    project.workspaceRoot,
    activeFile,
    activeFile !== null,
  );

  const [editingFile, setEditingFile] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const [saving, setSaving] = useState(false);

  const isEditing = editingFile !== null;

  const startEditing = (path: string, initialContent: string) => {
    setEditingFile(path);
    setDraft(initialContent);
  };

  const handleSave = async () => {
    if (!editingFile) return;
    setSaving(true);
    try {
      const result = await writeFile({
        environmentId: project.environmentId,
        input: {
          cwd: project.workspaceRoot,
          relativePath: editingFile,
          contents: draft,
        },
      });
      if (result._tag === "Failure") {
        const err = squashAtomCommandFailure(result);
        toastManager.add({
          type: "error",
          title: `Could not save ${editingFile}`,
          description: thrownErrorMessage(err, m) ?? "Write failed.",
        });
        return;
      }
      setSelectedFile(editingFile);
      setEditingFile(null);
      rootEntries.refresh();
      fileQuery.refresh();
      toastManager.add({
        type: "success",
        title: `Saved ${editingFile}`,
      });
    } finally {
      setSaving(false);
    }
  };

  const previewLines = useMemo(() => {
    const content = fileQuery.data?.contents?.trim();
    if (!content) return null;
    const lines = content.split("\n");
    const clipped = lines.slice(0, 12).join("\n");
    return lines.length > 12 ? `${clipped}\n…` : clipped;
  }, [fileQuery.data?.contents]);

  return (
    <div className="rounded-xl border border-border/75 bg-card p-4">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <BookOpenIcon className="size-4 text-muted-foreground" />
          <h2 className="text-sm font-semibold text-foreground">Instructions</h2>
        </div>

        {!isEditing && activeFile ? (
          <Button
            size="xs"
            variant="ghost-muted"
            onClick={() => startEditing(activeFile, fileQuery.data?.contents ?? "")}
          >
            <PencilIcon className="size-3" />
            Edit
          </Button>
        ) : null}
      </div>

      {existingInstructionFiles.length > 1 && !isEditing ? (
        <div className="mt-2.5 flex items-center gap-1">
          {existingInstructionFiles.map((fileName) => (
            <button
              key={fileName}
              type="button"
              onClick={() => setSelectedFile(fileName)}
              className={cn(
                "cursor-pointer rounded-md px-2 py-0.5 font-mono text-[11px] transition-colors",
                activeFile === fileName
                  ? "bg-secondary font-medium text-foreground"
                  : "text-muted-foreground hover:bg-secondary/50 hover:text-foreground",
              )}
            >
              {fileName}
            </button>
          ))}
        </div>
      ) : activeFile && !isEditing ? (
        <p className="mt-1 font-mono text-[11px] text-muted-foreground">{activeFile}</p>
      ) : null}

      {isEditing ? (
        <div className="mt-3 space-y-2.5">
          <div className="flex items-center justify-between text-xs text-muted-foreground">
            <span className="font-mono">{editingFile}</span>
          </div>
          <Textarea
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            rows={10}
            className="font-mono text-xs"
            placeholder="# Project instructions&#10;&#10;Add architecture notes, conventions, and preferences for agents working in this project."
          />
          <div className="flex items-center justify-end gap-1.5">
            <Button
              size="xs"
              variant="ghost-muted"
              disabled={saving}
              onClick={() => setEditingFile(null)}
            >
              Cancel
            </Button>
            <Button size="xs" variant="default" disabled={saving} onClick={() => void handleSave()}>
              <SaveIcon className="size-3" />
              {saving ? "Saving…" : "Save"}
            </Button>
          </div>
        </div>
      ) : activeFile ? (
        <div className="mt-2.5">
          {fileQuery.isPending && !previewLines ? (
            <p className="text-xs text-muted-foreground">Loading {activeFile}…</p>
          ) : previewLines ? (
            <pre className="max-h-48 overflow-y-auto rounded-lg border border-border/50 bg-background/60 p-2.5 font-mono text-[11px] leading-relaxed whitespace-pre-wrap text-foreground/85">
              {previewLines}
            </pre>
          ) : (
            <p className="text-xs text-muted-foreground">
              {activeFile} is empty. Click Edit to add project instructions.
            </p>
          )}
        </div>
      ) : (
        <div className="mt-3 space-y-2.5">
          <p className="text-xs leading-relaxed text-muted-foreground">
            Add a <span className="font-mono text-foreground/80">CLAUDE.md</span> or{" "}
            <span className="font-mono text-foreground/80">AGENTS.md</span> file to give every agent
            in this project persistent instructions.
          </p>
          <div className="flex flex-wrap items-center gap-1.5">
            <Button
              size="xs"
              variant="outline"
              onClick={() =>
                startEditing(
                  "CLAUDE.md",
                  `# ${project.title}\n\n## Project context\n\n## Conventions & preferences\n`,
                )
              }
            >
              <PlusIcon className="size-3" />
              Create CLAUDE.md
            </Button>
            <Button
              size="xs"
              variant="ghost-muted"
              onClick={() =>
                startEditing("AGENTS.md", `# ${project.title}\n\n## Agent instructions\n`)
              }
            >
              <PlusIcon className="size-3" />
              AGENTS.md
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}

function KnowledgeFileViewer({
  project,
  relativePath,
  onClose,
  onMention,
}: {
  readonly project: EnvironmentProject;
  readonly relativePath: string;
  readonly onClose: () => void;
  readonly onMention: (relativePath: string) => void;
}) {
  const m = useMessages();
  const fileQuery = useProjectFileQuery(project.environmentId, project.workspaceRoot, relativePath);
  const writeFile = useAtomCommand(projectEnvironment.writeFile);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState("");
  const [saving, setSaving] = useState(false);

  const handleSave = async () => {
    setSaving(true);
    try {
      const result = await writeFile({
        environmentId: project.environmentId,
        input: {
          cwd: project.workspaceRoot,
          relativePath,
          contents: draft,
        },
      });
      if (result._tag === "Failure") {
        const err = squashAtomCommandFailure(result);
        toastManager.add({
          type: "error",
          title: `Could not save ${relativePath}`,
          description: thrownErrorMessage(err, m) ?? "Write failed.",
        });
        return;
      }
      setEditing(false);
      fileQuery.refresh();
      toastManager.add({ type: "success", title: `Saved ${relativePath}` });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="mt-3 rounded-lg border border-border/75 bg-background/80 p-3">
      <div className="flex items-center justify-between gap-2 pb-2 border-b border-border/50">
        <span className="min-w-0 truncate font-mono text-xs font-medium text-foreground">
          {relativePath}
        </span>
        <div className="flex shrink-0 items-center gap-1">
          <SharedTooltipTrigger
            label="Mention in new chat"
            render={
              <Button
                size="icon-xs"
                variant="ghost-muted"
                aria-label="Mention in new chat"
                onClick={() => onMention(relativePath)}
              >
                <AtSignIcon />
              </Button>
            }
          />
          {!editing && fileQuery.data && !fileQuery.data.readOnly ? (
            <Button
              size="icon-xs"
              variant="ghost-muted"
              aria-label="Edit file"
              onClick={() => {
                setDraft(fileQuery.data?.contents ?? "");
                setEditing(true);
              }}
            >
              <PencilIcon />
            </Button>
          ) : null}
          <Button size="icon-xs" variant="ghost-muted" aria-label="Close preview" onClick={onClose}>
            <XIcon />
          </Button>
        </div>
      </div>

      {editing ? (
        <div className="mt-2.5 space-y-2">
          <Textarea
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            rows={12}
            className="font-mono text-xs"
          />
          <div className="flex items-center justify-end gap-1.5">
            <Button
              size="xs"
              variant="ghost-muted"
              disabled={saving}
              onClick={() => setEditing(false)}
            >
              Cancel
            </Button>
            <Button size="xs" variant="default" disabled={saving} onClick={() => void handleSave()}>
              <CheckIcon className="size-3" />
              {saving ? "Saving…" : "Save"}
            </Button>
          </div>
        </div>
      ) : fileQuery.isPending ? (
        <p className="mt-2.5 text-xs text-muted-foreground">Reading file…</p>
      ) : fileQuery.error ? (
        <p className="mt-2.5 text-xs text-destructive-foreground">{fileQuery.error}</p>
      ) : (
        <pre className="mt-2.5 max-h-64 overflow-auto font-mono text-[11px] leading-relaxed whitespace-pre-wrap text-foreground/85">
          {fileQuery.data?.contents || "(Empty file)"}
        </pre>
      )}
    </div>
  );
}

export function ProjectKnowledgePanel({
  project,
  isMemoryProject,
  onMentionFile,
}: ProjectKnowledgePanelProps) {
  const m = useMessages();
  const projectKey = scopedProjectKey(scopeProjectRef(project.environmentId, project.id));
  const rootEntries = useProjectEntriesQuery(project.environmentId, project.workspaceRoot);
  const writeFile = useAtomCommand(projectEnvironment.writeFile);

  const [pinnedFiles, setPinnedFiles] = useState<string[]>(() =>
    getPinnedKnowledgeFiles(projectKey),
  );
  const [addingFile, setAddingFile] = useState(false);
  const [pickerQuery, setPickerQuery] = useState("");
  const [viewingFile, setViewingFile] = useState<string | null>(null);
  const [enablingMemory, setEnablingMemory] = useState(false);

  const hasMemoryFileOnDisk = useMemo(() => {
    const entries = rootEntries.data?.entries ?? [];
    return entries.some((entry) => entry.kind === "file" && entry.path === MEMORY_FILE_NAME);
  }, [rootEntries.data]);

  const hasAgentsOnDisk = useMemo(() => {
    const entries = rootEntries.data?.entries ?? [];
    return entries.some((entry) => entry.kind === "file" && entry.path === "AGENTS.md");
  }, [rootEntries.data]);

  const hasClaudeOnDisk = useMemo(() => {
    const entries = rootEntries.data?.entries ?? [];
    return entries.some((entry) => entry.kind === "file" && entry.path === "CLAUDE.md");
  }, [rootEntries.data]);

  // Sync MEMORY.md detection into the Memory Projects registry so Projects Home stays accurate.
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- mirrors on-disk MEMORY.md presence into localStorage registry for Projects Home
  useEffect(() => {
    if (!rootEntries.data) return;
    if (hasMemoryFileOnDisk) {
      setMemoryProjectKey(projectKey, true);
    }
  }, [rootEntries.data, hasMemoryFileOnDisk, projectKey]);

  const effectiveIsMemory = isMemoryProject || hasMemoryFileOnDisk;

  const picker = useProjectFilePickerQuery(
    project.environmentId,
    project.workspaceRoot,
    pickerQuery,
    12,
  );

  const discoveredDocs = useMemo(() => {
    const entries = rootEntries.data?.entries ?? [];
    return entries
      .filter((entry) => entry.kind === "file" && AUTO_DOC_NAMES.has(entry.path))
      .map((entry) => entry.path);
  }, [rootEntries.data]);

  const knowledgeFiles = useMemo(() => {
    const seen = new Set<string>([MEMORY_FILE_NAME]);
    const list: Array<{ path: string; pinned: boolean }> = [];
    for (const path of pinnedFiles) {
      if (seen.has(path)) continue;
      seen.add(path);
      list.push({ path, pinned: true });
    }
    for (const path of discoveredDocs) {
      if (seen.has(path)) continue;
      seen.add(path);
      list.push({ path, pinned: false });
    }
    return list;
  }, [pinnedFiles, discoveredDocs]);

  const handlePin = (path: string) => {
    setPinnedFiles(pinKnowledgeFile(projectKey, path));
    setPickerQuery("");
    setAddingFile(false);
  };

  const handleUnpin = (path: string) => {
    setPinnedFiles(unpinKnowledgeFile(projectKey, path));
    if (viewingFile === path) setViewingFile(null);
  };

  const handleEnableMemoryProject = async () => {
    if (enablingMemory) return;
    setEnablingMemory(true);
    try {
      const memResult = await writeFile({
        environmentId: project.environmentId,
        input: {
          cwd: project.workspaceRoot,
          relativePath: MEMORY_FILE_NAME,
          contents: buildMemoryProjectMemoryTemplate(project.title),
        },
      });
      if (memResult._tag === "Failure") {
        const err = squashAtomCommandFailure(memResult);
        toastManager.add({
          type: "error",
          title: "Could not enable Project Memory",
          description: thrownErrorMessage(err, m) ?? "Write failed.",
        });
        return;
      }

      if (!hasAgentsOnDisk) {
        await writeFile({
          environmentId: project.environmentId,
          input: {
            cwd: project.workspaceRoot,
            relativePath: "AGENTS.md",
            contents: buildMemoryProjectAgentsTemplate(project.title),
          },
        });
      }
      if (!hasClaudeOnDisk) {
        await writeFile({
          environmentId: project.environmentId,
          input: {
            cwd: project.workspaceRoot,
            relativePath: "CLAUDE.md",
            contents: CLAUDE_MD_BRIDGE_CONTENT,
          },
        });
      }

      setMemoryProjectKey(projectKey, true);
      rootEntries.refresh();
      toastManager.add({
        type: "success",
        title: "Project Memory enabled",
        description: "Created MEMORY.md (and starter AGENTS.md if absent).",
      });
    } finally {
      setEnablingMemory(false);
    }
  };

  return (
    <aside className="space-y-4">
      {effectiveIsMemory ? (
        <MemoryCard project={project} onSaved={() => rootEntries.refresh()} />
      ) : null}

      <InstructionsCard project={project} isMemoryProject={effectiveIsMemory} />

      <div className="rounded-xl border border-border/75 bg-card p-4">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <FileTextIcon className="size-4 text-muted-foreground" />
            <h2 className="text-sm font-semibold text-foreground">Files</h2>
            {knowledgeFiles.length > 0 ? (
              <span className="text-xs tabular-nums text-muted-foreground">
                {knowledgeFiles.length}
              </span>
            ) : null}
          </div>

          <Button
            size="xs"
            variant="ghost-muted"
            onClick={() => setAddingFile((prev) => !prev)}
          >
            {addingFile ? <XIcon className="size-3" /> : <PlusIcon className="size-3" />}
            {addingFile ? "Close" : "Pin file"}
          </Button>
        </div>

        {addingFile ? (
          <div className="mt-3 space-y-2">
            <div className="relative">
              <Input
                size="compact"
                value={pickerQuery}
                onChange={(event) => setPickerQuery(event.target.value)}
                placeholder="Search project files to pin…"
                autoFocus
              />
            </div>
            <div className="max-h-44 space-y-0.5 overflow-y-auto rounded-lg border border-border/60 bg-background/60 p-1">
              {picker.isPending && picker.entries.length === 0 ? (
                <div className="flex items-center gap-2 px-2 py-2 text-xs text-muted-foreground">
                  <SearchIcon className="size-3" />
                  <span>Searching files…</span>
                </div>
              ) : picker.entries.length === 0 ? (
                <p className="px-2 py-2 text-xs text-muted-foreground">No matching files.</p>
              ) : (
                picker.entries.map((entry) => {
                  const alreadyPinned = pinnedFiles.includes(entry.path);
                  return (
                    <button
                      key={entry.path}
                      type="button"
                      disabled={alreadyPinned}
                      onClick={() => handlePin(entry.path)}
                      className="flex w-full cursor-pointer items-center justify-between gap-2 rounded-md px-2 py-1.5 text-left font-mono text-[11px] text-foreground transition-colors hover:bg-accent disabled:cursor-default disabled:opacity-50"
                    >
                      <span className="truncate">{entry.path}</span>
                      {alreadyPinned ? (
                        <span className="shrink-0 font-sans text-[10px] text-muted-foreground">
                          Pinned
                        </span>
                      ) : (
                        <PlusIcon className="size-3 shrink-0 text-muted-foreground" />
                      )}
                    </button>
                  );
                })
              )}
            </div>
          </div>
        ) : null}

        {knowledgeFiles.length > 0 ? (
          <div className="mt-2.5 space-y-1">
            {knowledgeFiles.map(({ path, pinned }) => {
              const isSelected = viewingFile === path;
              return (
                <div
                  key={path}
                  className={cn(
                    "group flex items-center gap-1.5 rounded-lg px-2 py-1.5 transition-colors",
                    isSelected ? "bg-accent/70" : "hover:bg-accent/40",
                  )}
                >
                  <button
                    type="button"
                    onClick={() => setViewingFile(isSelected ? null : path)}
                    className="flex min-w-0 flex-1 cursor-pointer items-center gap-2 text-left"
                  >
                    <FileCode2Icon className="size-3.5 shrink-0 text-muted-foreground" />
                    <span className="truncate font-mono text-xs text-foreground">{path}</span>
                  </button>

                  <div className="flex shrink-0 items-center gap-0.5 opacity-0 transition-opacity group-hover:opacity-100 group-focus-within:opacity-100">
                    <SharedTooltipTrigger
                      label={`Mention @${path}`}
                      render={
                        <Button
                          size="icon-micro"
                          variant="ghost-muted"
                          aria-label={`Mention ${path}`}
                          onClick={() => onMentionFile(path)}
                        >
                          <AtSignIcon />
                        </Button>
                      }
                    />
                    {pinned ? (
                      <SharedTooltipTrigger
                        label="Unpin file"
                        render={
                          <Button
                            size="icon-micro"
                            variant="ghost-muted"
                            aria-label={`Unpin ${path}`}
                            onClick={() => handleUnpin(path)}
                          >
                            <XIcon />
                          </Button>
                        }
                      />
                    ) : null}
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <p className="mt-2.5 text-xs leading-relaxed text-muted-foreground">
            Pin key docs, specs, or notes here for quick reading and{" "}
            <span className="font-mono">@file</span> mentions when starting new chats.
          </p>
        )}

        {viewingFile ? (
          <KnowledgeFileViewer
            project={project}
            relativePath={viewingFile}
            onClose={() => setViewingFile(null)}
            onMention={onMentionFile}
          />
        ) : null}
      </div>

      {project.scripts.length > 0 ? (
        <div className="rounded-xl border border-border/75 bg-card p-4">
          <div className="flex items-center gap-2">
            <TerminalIcon className="size-4 text-muted-foreground" />
            <h2 className="text-sm font-semibold text-foreground">Project scripts</h2>
          </div>
          <div className="mt-2.5 flex flex-wrap gap-1.5">
            {project.scripts.map((script) => (
              <Badge
                key={script.id}
                variant="outline"
                size="default"
                className="font-mono text-[11px]"
              >
                {script.name}
              </Badge>
            ))}
          </div>
        </div>
      ) : null}

      {!effectiveIsMemory ? (
        <div className="rounded-xl border border-dashed border-border/70 bg-card/40 p-4">
          <div className="flex items-center gap-2">
            <BrainIcon className="size-3.5 text-muted-foreground" />
            <span className="text-xs font-medium text-foreground">
              Want cross-thread memory here?
            </span>
          </div>
          <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
            Adds <span className="font-mono">MEMORY.md</span> and marks this as a Memory Project
            (opt-in; never touches your repo unasked).
          </p>
          <Button
            size="xs"
            variant="outline"
            className="mt-2.5"
            disabled={enablingMemory}
            onClick={() => void handleEnableMemoryProject()}
          >
            <SparklesIcon className="size-3" />
            {enablingMemory ? "Enabling…" : "Enable Project Memory"}
          </Button>
        </div>
      ) : null}
    </aside>
  );
}
