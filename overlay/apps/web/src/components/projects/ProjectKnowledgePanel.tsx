import { scopeProjectRef, scopedProjectKey } from "@t3tools/client-runtime/environment";
import { thrownErrorMessage } from "@t3tools/client-runtime/errors";
import { squashAtomCommandFailure } from "@t3tools/client-runtime/state/runtime";
import type { EnvironmentProject } from "@t3tools/client-runtime/state/shell";
import { useMessages } from "gt-react";
import { AtSignIcon, FileTextIcon, PencilIcon, PlusIcon, XIcon } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";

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
import { ScrollArea } from "../ui/scroll-area";
import { SharedTooltipTrigger } from "../ui/shared-tooltip";
import { toastManager } from "../ui/toast";
import { Toggle, ToggleGroup } from "../ui/toggle-group";
import {
  isEditableFile,
  ProjectFileContent,
  ProjectFileEditor,
  useProjectFileEditor,
} from "./ProjectFileContent";
import {
  buildInitiativeAgentsTemplate,
  buildInitiativeMemoryTemplate,
  buildInitiativeStatusTemplate,
  CLAUDE_MD_BRIDGE_CONTENT,
  getPinnedKnowledgeFiles,
  pinKnowledgeFile,
  setInitiativeKey,
  STATUS_FILE_NAME,
  unpinKnowledgeFile,
} from "./projectKnowledgeStore";

interface ProjectKnowledgePanelProps {
  readonly project: EnvironmentProject;
  readonly isInitiative: boolean;
  readonly onMentionFile: (relativePath: string) => void;
}

const INSTRUCTION_FILES_CODE = ["CLAUDE.md", "AGENTS.md"];
const INSTRUCTION_FILES_INITIATIVE = ["AGENTS.md", "CLAUDE.md"];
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

/**
 * Reads the root folder itself. The whole-workspace index leaves out git-ignored files, so an
 * ignored AGENTS.md would look missing and could be overwritten.
 */
function useRootEntries(project: EnvironmentProject) {
  return useProjectEntriesQuery(project.environmentId, project.workspaceRoot, "");
}

function RailCard({
  title,
  detail,
  action,
  children,
}: {
  readonly title: string;
  readonly detail?: ReactNode;
  readonly action?: ReactNode;
  readonly children: ReactNode;
}) {
  return (
    <section className="overflow-hidden rounded-xl border border-border/70 bg-card">
      <header className="flex h-11 items-center gap-2 pr-2 pl-3.5">
        <h2 className="text-sm font-medium text-foreground">{title}</h2>
        {detail}
        <div className="ml-auto flex shrink-0 items-center">{action}</div>
      </header>
      {children}
    </section>
  );
}

function RailFileName({ children }: { readonly children: string }) {
  return <span className="truncate font-mono text-2xs text-muted-foreground">{children}</span>;
}

function RailNote({ children }: { readonly children: ReactNode }) {
  return <p className="px-3.5 pb-3.5 text-xs leading-relaxed text-muted-foreground">{children}</p>;
}

function EditButton({
  label,
  disabled,
  onClick,
}: {
  readonly label: string;
  readonly disabled?: boolean;
  readonly onClick: () => void;
}) {
  return (
    <Button
      size="xs"
      variant="ghost-muted"
      aria-label={label}
      disabled={disabled}
      onClick={onClick}
    >
      Edit
    </Button>
  );
}

function MemoryCard({
  project,
  missingOnDisk,
  onSaved,
}: {
  readonly project: EnvironmentProject;
  /** Known to be absent, as opposed to not read yet. Only then may the template replace it. */
  readonly missingOnDisk: boolean;
  readonly onSaved: () => void;
}) {
  const fileQuery = useProjectFileQuery(
    project.environmentId,
    project.workspaceRoot,
    MEMORY_FILE_NAME,
  );
  const editor = useProjectFileEditor(project, () => {
    fileQuery.refresh();
    onSaved();
  });
  const template = buildInitiativeMemoryTemplate(project.title);
  const contents = fileQuery.data?.contents ?? "";

  return (
    <RailCard
      title="Memory"
      detail={<RailFileName>{MEMORY_FILE_NAME}</RailFileName>}
      action={
        editor.path === null ? (
          <EditButton
            label={`Edit ${MEMORY_FILE_NAME}`}
            disabled={!isEditableFile(fileQuery.data) && !missingOnDisk}
            onClick={() => editor.start(MEMORY_FILE_NAME, contents || template)}
          />
        ) : null
      }
    >
      {editor.path !== null ? (
        <ProjectFileEditor editor={editor} placeholder={template} />
      ) : contents.trim() ? (
        <ProjectFileContent project={project} path={MEMORY_FILE_NAME} contents={contents} />
      ) : fileQuery.isPending ? (
        <RailNote>Loading…</RailNote>
      ) : fileQuery.error && !missingOnDisk ? (
        <RailNote>{fileQuery.error}</RailNote>
      ) : (
        <RailNote>Nothing here yet. Agents add decisions and context as you work.</RailNote>
      )}
    </RailCard>
  );
}

function InstructionsCard({
  project,
  isInitiative,
}: {
  readonly project: EnvironmentProject;
  readonly isInitiative: boolean;
}) {
  const rootEntries = useRootEntries(project);
  const [selectedFile, setSelectedFile] = useState<string | null>(null);

  const rootFiles = new Set(
    rootEntries.data?.entries.filter((entry) => entry.kind === "file").map((entry) => entry.path),
  );
  const files = (isInitiative ? INSTRUCTION_FILES_INITIATIVE : INSTRUCTION_FILES_CODE).filter(
    (name) => rootFiles.has(name),
  );
  const activeFile =
    selectedFile !== null && files.includes(selectedFile) ? selectedFile : (files[0] ?? null);

  const fileQuery = useProjectFileQuery(
    project.environmentId,
    project.workspaceRoot,
    activeFile,
    activeFile !== null,
  );
  const editor = useProjectFileEditor(project, (path) => {
    setSelectedFile(path);
    rootEntries.refresh();
    fileQuery.refresh();
  });
  const contents = fileQuery.data?.contents ?? "";

  return (
    <RailCard
      title="Instructions"
      detail={
        editor.path !== null ? (
          <RailFileName>{editor.path}</RailFileName>
        ) : activeFile !== null && files.length === 1 ? (
          <RailFileName>{activeFile}</RailFileName>
        ) : null
      }
      action={
        editor.path === null && activeFile !== null ? (
          <EditButton
            label={`Edit ${activeFile}`}
            disabled={!isEditableFile(fileQuery.data)}
            onClick={() => editor.start(activeFile, contents)}
          />
        ) : null
      }
    >
      {editor.path !== null ? (
        <ProjectFileEditor
          editor={editor}
          placeholder="Goals, conventions, and preferences every agent here should follow."
        />
      ) : activeFile !== null ? (
        <>
          {files.length > 1 ? (
            <div className="px-3.5 pb-3">
              <ToggleGroup
                aria-label="Instructions file"
                value={[activeFile]}
                onValueChange={(next) => {
                  const file = next[0];
                  if (typeof file === "string") setSelectedFile(file);
                }}
              >
                {files.map((file) => (
                  <Toggle key={file} value={file} className="sm:text-xs">
                    {file}
                  </Toggle>
                ))}
              </ToggleGroup>
            </div>
          ) : null}
          {contents.trim() ? (
            <ProjectFileContent
              key={activeFile}
              project={project}
              path={activeFile}
              contents={contents}
            />
          ) : (
            <RailNote>
              {fileQuery.isPending ? "Loading…" : (fileQuery.error ?? "This file is empty.")}
            </RailNote>
          )}
        </>
      ) : rootEntries.data === null ? (
        <RailNote>{rootEntries.error ?? "Loading…"}</RailNote>
      ) : (
        <>
          <RailNote>Give every agent in this project the same standing instructions.</RailNote>
          <div className="flex flex-wrap items-center gap-1.5 px-3.5 pb-3.5">
            <Button
              size="xs"
              variant="outline"
              onClick={() =>
                editor.start(
                  "CLAUDE.md",
                  `# ${project.title}\n\n## Project context\n\n## Conventions & preferences\n`,
                )
              }
            >
              Create CLAUDE.md
            </Button>
            <Button
              size="xs"
              variant="ghost-muted"
              onClick={() =>
                editor.start("AGENTS.md", `# ${project.title}\n\n## Agent instructions\n`)
              }
            >
              Create AGENTS.md
            </Button>
          </div>
        </>
      )}
    </RailCard>
  );
}

function FileViewer({
  project,
  path,
  onClose,
  onMention,
}: {
  readonly project: EnvironmentProject;
  readonly path: string;
  readonly onClose: () => void;
  readonly onMention: (relativePath: string) => void;
}) {
  const fileQuery = useProjectFileQuery(project.environmentId, project.workspaceRoot, path);
  const editor = useProjectFileEditor(project, () => fileQuery.refresh());
  const file = fileQuery.data;

  return (
    <div className="border-t border-border/60">
      <div className="flex h-10 items-center gap-2 pr-2 pl-3.5">
        <span className="min-w-0 flex-1 truncate font-mono text-2xs text-muted-foreground">
          {path}
        </span>
        <div className="flex shrink-0 items-center">
          <SharedTooltipTrigger
            label="Mention in a new thread"
            render={
              <Button
                size="icon-xs"
                variant="ghost-muted"
                aria-label={`Mention ${path}`}
                onClick={() => onMention(path)}
              >
                <AtSignIcon />
              </Button>
            }
          />
          {editor.path === null && isEditableFile(file) ? (
            <SharedTooltipTrigger
              label="Edit"
              render={
                <Button
                  size="icon-xs"
                  variant="ghost-muted"
                  aria-label={`Edit ${path}`}
                  onClick={() => editor.start(path, file.contents)}
                >
                  <PencilIcon />
                </Button>
              }
            />
          ) : null}
          <SharedTooltipTrigger
            label="Close"
            render={
              <Button
                size="icon-xs"
                variant="ghost-muted"
                aria-label="Close preview"
                onClick={onClose}
              >
                <XIcon />
              </Button>
            }
          />
        </div>
      </div>

      {editor.path !== null ? (
        <ProjectFileEditor editor={editor} />
      ) : file?.contents.trim() ? (
        <ProjectFileContent project={project} path={path} contents={file.contents} />
      ) : (
        <RailNote>
          {fileQuery.isPending ? "Loading…" : (fileQuery.error ?? "This file is empty.")}
        </RailNote>
      )}
    </div>
  );
}

function FilePicker({
  project,
  pinnedFiles,
  onPin,
}: {
  readonly project: EnvironmentProject;
  readonly pinnedFiles: readonly string[];
  readonly onPin: (path: string) => void;
}) {
  const [query, setQuery] = useState("");
  const picker = useProjectFilePickerQuery(project.environmentId, project.workspaceRoot, query, 12);

  return (
    <div className="pb-2">
      <div className="px-3.5 pb-1.5">
        <Input
          size="compact"
          type="search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Search files to pin…"
          aria-label="Search files to pin"
          autoFocus
        />
      </div>
      {picker.entries.length === 0 ? (
        <p className="px-3.5 py-1.5 text-xs text-muted-foreground">
          {picker.isPending ? "Searching…" : "No matching files."}
        </p>
      ) : (
        <ScrollArea scrollFade observeContent className="h-auto max-h-44">
          <div className="px-1.5">
            {picker.entries.map((entry) => {
              const alreadyPinned = pinnedFiles.includes(entry.path);
              return (
                <button
                  key={entry.path}
                  type="button"
                  disabled={alreadyPinned}
                  onClick={() => onPin(entry.path)}
                  className="flex h-7 w-full cursor-pointer items-center gap-2 rounded-md px-2 text-left outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring disabled:cursor-default disabled:opacity-64"
                >
                  <span className="min-w-0 flex-1 truncate font-mono text-2xs text-foreground/85">
                    {entry.path}
                  </span>
                  {alreadyPinned ? (
                    <span className="shrink-0 text-2xs text-muted-foreground">Pinned</span>
                  ) : (
                    <PlusIcon aria-hidden className="size-3 shrink-0 text-muted-foreground" />
                  )}
                </button>
              );
            })}
          </div>
        </ScrollArea>
      )}
    </div>
  );
}

function FilesCard({
  project,
  projectKey,
  rootDocs,
  onMentionFile,
}: {
  readonly project: EnvironmentProject;
  readonly projectKey: string;
  readonly rootDocs: readonly string[];
  readonly onMentionFile: (relativePath: string) => void;
}) {
  const [pinnedFiles, setPinnedFiles] = useState(() => getPinnedKnowledgeFiles(projectKey));
  const [pickerOpen, setPickerOpen] = useState(false);
  const [viewingFile, setViewingFile] = useState<string | null>(null);

  // MEMORY.md and STATUS.md have their own dedicated cards.
  const files = [...new Set([...pinnedFiles, ...rootDocs])].filter(
    (path) => path !== MEMORY_FILE_NAME && path !== STATUS_FILE_NAME,
  );

  return (
    <RailCard
      title="Files"
      action={
        <Button size="xs" variant="ghost-muted" onClick={() => setPickerOpen((open) => !open)}>
          {pickerOpen ? "Done" : "Pin file"}
        </Button>
      }
    >
      {pickerOpen ? (
        <FilePicker
          project={project}
          pinnedFiles={pinnedFiles}
          onPin={(path) => {
            setPinnedFiles(pinKnowledgeFile(projectKey, path));
            setPickerOpen(false);
          }}
        />
      ) : null}

      {files.length > 0 ? (
        <ul className={cn("px-1.5 pb-1.5", pickerOpen && "border-t border-border/60 pt-1.5")}>
          {files.map((path) => {
            const isViewing = viewingFile === path;
            return (
              <li
                key={path}
                className={cn(
                  "group flex h-8 items-center gap-1 rounded-md pr-1.5 hover:bg-accent has-[[data-file-row]:focus-visible]:ring-2 has-[[data-file-row]:focus-visible]:ring-inset has-[[data-file-row]:focus-visible]:ring-ring",
                  isViewing && "bg-accent",
                )}
              >
                <button
                  type="button"
                  data-file-row
                  aria-expanded={isViewing}
                  onClick={() => setViewingFile(isViewing ? null : path)}
                  className="flex h-full min-w-0 flex-1 cursor-pointer items-center gap-2 pl-2 text-left outline-none"
                >
                  <FileTextIcon aria-hidden className="size-3.5 shrink-0 text-muted-foreground" />
                  <span className="truncate font-mono text-xs text-foreground/85">{path}</span>
                </button>
                <div className="flex shrink-0 items-center gap-0.5 opacity-0 group-hover:opacity-100 group-has-[:focus-visible]:opacity-100 pointer-coarse:opacity-100">
                  <SharedTooltipTrigger
                    label="Mention in a new thread"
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
                  {pinnedFiles.includes(path) ? (
                    <SharedTooltipTrigger
                      label="Unpin"
                      render={
                        <Button
                          size="icon-micro"
                          variant="ghost-muted"
                          aria-label={`Unpin ${path}`}
                          onClick={() => {
                            setPinnedFiles(unpinKnowledgeFile(projectKey, path));
                            if (isViewing) setViewingFile(null);
                          }}
                        >
                          <XIcon />
                        </Button>
                      }
                    />
                  ) : null}
                </div>
              </li>
            );
          })}
        </ul>
      ) : pickerOpen ? null : (
        <RailNote>Pin docs or notes to read them here and @mention them in new threads.</RailNote>
      )}

      {viewingFile !== null ? (
        <FileViewer
          key={viewingFile}
          project={project}
          path={viewingFile}
          onClose={() => setViewingFile(null)}
          onMention={onMentionFile}
        />
      ) : null}
    </RailCard>
  );
}

/** Opt-in: a code project gets no files from us until its owner asks for them here. */
function ConvertToInitiative({
  project,
  projectKey,
  rootFiles,
  onConverted,
}: {
  readonly project: EnvironmentProject;
  readonly projectKey: string;
  readonly rootFiles: ReadonlySet<string>;
  readonly onConverted: () => void;
}) {
  const m = useMessages();
  const writeFile = useAtomCommand(projectEnvironment.writeFile, { reportFailure: false });
  const [converting, setConverting] = useState(false);

  const convert = async () => {
    if (converting) return;
    setConverting(true);
    const filesToSeed = [
      { relativePath: MEMORY_FILE_NAME, contents: buildInitiativeMemoryTemplate(project.title) },
      { relativePath: STATUS_FILE_NAME, contents: buildInitiativeStatusTemplate() },
      { relativePath: "AGENTS.md", contents: buildInitiativeAgentsTemplate(project.title) },
      { relativePath: "CLAUDE.md", contents: CLAUDE_MD_BRIDGE_CONTENT },
    ].filter((file) => !rootFiles.has(file.relativePath));

    for (const file of filesToSeed) {
      const result = await writeFile({
        environmentId: project.environmentId,
        input: { cwd: project.workspaceRoot, ...file },
      });
      if (result._tag === "Failure") {
        setConverting(false);
        // Files written before this one are on disk, so the listing has to show them.
        onConverted();
        toastManager.add({
          type: "error",
          title: `Could not create ${file.relativePath}`,
          description: thrownErrorMessage(squashAtomCommandFailure(result), m) ?? "Write failed.",
        });
        return;
      }
    }

    setConverting(false);
    setInitiativeKey(projectKey, true);
    onConverted();
    toastManager.add({
      type: "success",
      title: `${project.title} is now an Initiative`,
      description: `Created ${filesToSeed.map((file) => file.relativePath).join(", ")}.`,
    });
  };

  return (
    <div className="px-3.5 pt-1">
      <p className="text-xs leading-relaxed text-muted-foreground">
        Make this an Initiative to share memory across threads. Adds{" "}
        <span className="font-mono text-2xs">MEMORY.md</span>, plus{" "}
        <span className="font-mono text-2xs">AGENTS.md</span> and{" "}
        <span className="font-mono text-2xs">CLAUDE.md</span> if they’re missing.
      </p>
      <Button
        size="xs"
        variant="outline"
        className="mt-2.5"
        disabled={converting}
        onClick={() => void convert()}
      >
        {converting ? "Converting…" : "Convert to Initiative"}
      </Button>
    </div>
  );
}

export function ProjectKnowledgePanel({
  project,
  isInitiative,
  onMentionFile,
}: ProjectKnowledgePanelProps) {
  const projectKey = scopedProjectKey(scopeProjectRef(project.environmentId, project.id));
  const rootEntries = useRootEntries(project);
  const listing = rootEntries.data;
  const rootFiles = new Set(
    listing?.entries.filter((entry) => entry.kind === "file").map((entry) => entry.path),
  );
  // A truncated listing proves a file exists, never that it is missing.
  const listingIsComplete = listing !== null && !listing.truncated;
  const hasMemoryFile = rootFiles.has(MEMORY_FILE_NAME);

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- mirrors MEMORY.md on disk into the localStorage registry that Projects Home reads
  useEffect(() => {
    if (hasMemoryFile) setInitiativeKey(projectKey, true);
  }, [hasMemoryFile, projectKey]);

  const showAsInitiative = isInitiative || hasMemoryFile;

  return (
    <aside aria-label="Project knowledge" className="space-y-3">
      {showAsInitiative ? (
        <MemoryCard
          project={project}
          missingOnDisk={listingIsComplete && !hasMemoryFile}
          onSaved={rootEntries.refresh}
        />
      ) : null}

      <InstructionsCard project={project} isInitiative={showAsInitiative} />

      <FilesCard
        project={project}
        projectKey={projectKey}
        rootDocs={[...rootFiles].filter((path) => AUTO_DOC_NAMES.has(path))}
        onMentionFile={onMentionFile}
      />

      {project.scripts.length > 0 ? (
        <RailCard title="Scripts">
          <div className="flex flex-wrap gap-1.5 px-3.5 pb-3.5">
            {project.scripts.map((script) => (
              <Badge key={script.id} variant="secondary">
                {script.name}
              </Badge>
            ))}
          </div>
        </RailCard>
      ) : null}

      {!showAsInitiative && listingIsComplete ? (
        <ConvertToInitiative
          project={project}
          projectKey={projectKey}
          rootFiles={rootFiles}
          onConverted={rootEntries.refresh}
        />
      ) : null}
    </aside>
  );
}
