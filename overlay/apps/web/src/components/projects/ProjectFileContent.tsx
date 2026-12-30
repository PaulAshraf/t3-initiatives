import { thrownErrorMessage } from "@t3tools/client-runtime/errors";
import { squashAtomCommandFailure } from "@t3tools/client-runtime/state/runtime";
import type { EnvironmentProject } from "@t3tools/client-runtime/state/shell";
import type { ProjectReadFileResult } from "@t3tools/contracts/project";
import { useMessages } from "gt-react";
import { useState } from "react";

import { projectEnvironment } from "~/state/projects";
import { useAtomCommand } from "~/state/use-atom-command";
import ChatMarkdown from "../ChatMarkdown";
import { Button } from "../ui/button";
import { ScrollArea } from "../ui/scroll-area";
import { Textarea } from "../ui/textarea";
import { toastManager } from "../ui/toast";

// Markdown parses in one pass on the main thread, so very long files show as plain text.
const MARKDOWN_MAX_CHARS = 60_000;

/** A partial or read-only file must not be edited: saving would drop the part that was not read. */
export function isEditableFile(file: ProjectReadFileResult | null): file is ProjectReadFileResult {
  return file !== null && !file.truncated && file.readOnly !== true;
}

export interface ProjectFileEditorState {
  /** The file being edited, or null while reading. */
  readonly path: string | null;
  readonly draft: string;
  readonly saving: boolean;
  readonly start: (path: string, contents: string) => void;
  readonly setDraft: (draft: string) => void;
  readonly cancel: () => void;
  readonly save: () => Promise<void>;
}

export function useProjectFileEditor(
  project: EnvironmentProject,
  onSaved: (path: string) => void,
): ProjectFileEditorState {
  const m = useMessages();
  const writeFile = useAtomCommand(projectEnvironment.writeFile, { reportFailure: false });
  const [path, setPath] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const [saving, setSaving] = useState(false);

  return {
    path,
    draft,
    saving,
    setDraft,
    start: (nextPath, contents) => {
      setPath(nextPath);
      setDraft(contents);
    },
    cancel: () => setPath(null),
    save: async () => {
      if (path === null || saving) return;
      setSaving(true);
      const result = await writeFile({
        environmentId: project.environmentId,
        input: { cwd: project.workspaceRoot, relativePath: path, contents: draft },
      });
      setSaving(false);
      if (result._tag === "Failure") {
        toastManager.add({
          type: "error",
          title: `Could not save ${path}`,
          description: thrownErrorMessage(squashAtomCommandFailure(result), m) ?? "Write failed.",
        });
        return;
      }
      setPath(null);
      onSaved(path);
      toastManager.add({ type: "success", title: `Saved ${path}` });
    },
  };
}

export function ProjectFileEditor({
  editor,
  placeholder,
}: {
  readonly editor: ProjectFileEditorState;
  readonly placeholder?: string;
}) {
  return (
    <div className="space-y-2.5 px-3.5 pb-3.5">
      <Textarea
        aria-label={`Edit ${editor.path}`}
        value={editor.draft}
        onChange={(event) => editor.setDraft(event.target.value)}
        rows={12}
        autoFocus
        disabled={editor.saving}
        placeholder={placeholder}
        className="font-mono text-xs leading-relaxed sm:text-xs"
      />
      <div className="flex items-center justify-end gap-1.5">
        <Button size="xs" variant="ghost-muted" disabled={editor.saving} onClick={editor.cancel}>
          Cancel
        </Button>
        <Button size="xs" disabled={editor.saving} onClick={() => void editor.save()}>
          {editor.saving ? "Saving…" : "Save"}
        </Button>
      </div>
    </div>
  );
}

/** A workspace file, read in the knowledge rail: rendered Markdown, or monospace for the rest. */
export function ProjectFileContent({
  project,
  path,
  contents,
}: {
  readonly project: EnvironmentProject;
  readonly path: string;
  readonly contents: string;
}) {
  const asMarkdown = /\.(md|mdx|markdown)$/i.test(path) && contents.length <= MARKDOWN_MAX_CHARS;

  return (
    <ScrollArea scrollFade chainVerticalScroll observeContent className="h-auto max-h-72">
      <div className="px-3.5 pb-3.5">
        {asMarkdown ? (
          <ChatMarkdown
            text={contents}
            cwd={project.workspaceRoot}
            environmentId={project.environmentId}
            projectId={project.id}
            // Chat headings are sized for the thread column; the rail needs a flatter scale.
            className="text-xs text-foreground/85 [&_:is(h1,h2,h3,h4,h5,h6)]:mb-1! [&_:is(h2,h3,h4,h5,h6)]:text-xs! [&_:is(h2,h3,h4,h5,h6):not(:first-child)]:mt-3.5! [&_h1]:text-sm! [&_:is(p,ul,ol):not(:first-child)]:mt-1.5! [&_:is(p,ul,ol):not(:last-child)]:mb-1.5!"
          />
        ) : (
          <pre className="font-mono text-2xs leading-relaxed whitespace-pre-wrap wrap-anywhere text-foreground/85">
            {contents}
          </pre>
        )}
      </div>
    </ScrollArea>
  );
}
