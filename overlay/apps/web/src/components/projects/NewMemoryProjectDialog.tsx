import { scopeProjectRef, scopedProjectKey } from "@t3tools/client-runtime/environment";
import { thrownErrorMessage } from "@t3tools/client-runtime/errors";
import { squashAtomCommandFailure } from "@t3tools/client-runtime/state/runtime";
import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import { useNavigate } from "@tanstack/react-router";
import { useMessages } from "gt-react";
import { BrainIcon, SparklesIcon } from "lucide-react";
import { useState, type FormEvent } from "react";

import { waitForProject } from "~/state/entities";
import { useEnvironments, usePrimaryEnvironment } from "~/state/environments";
import { projectEnvironment } from "~/state/projects";
import { useAtomCommand } from "~/state/use-atom-command";
import { Button } from "../ui/button";
import {
  Dialog,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogPanel,
  DialogPopup,
  DialogTitle,
} from "../ui/dialog";
import { Input } from "../ui/input";
import { Label } from "../ui/label";
import { Textarea } from "../ui/textarea";
import { toastManager } from "../ui/toast";
import {
  buildMemoryProjectAgentsTemplate,
  buildMemoryProjectMemoryTemplate,
  CLAUDE_MD_BRIDGE_CONTENT,
  setMemoryProjectKey,
} from "./projectKnowledgeStore";

interface NewMemoryProjectDialogProps {
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
}

export function NewMemoryProjectDialog({ open, onOpenChange }: NewMemoryProjectDialogProps) {
  const m = useMessages();
  const navigate = useNavigate();
  const { environments } = useEnvironments();
  const primary = usePrimaryEnvironment();
  const createNew = useAtomCommand(projectEnvironment.createNew, { reportFailure: false });
  const writeFile = useAtomCommand(projectEnvironment.writeFile, { reportFailure: false });

  const [name, setName] = useState("");
  const [instructions, setInstructions] = useState("");
  const [selectedEnvId, setSelectedEnvId] = useState<EnvironmentId | null>(null);
  const [creating, setCreating] = useState(false);

  const targetEnvId =
    selectedEnvId ?? primary?.environmentId ?? environments[0]?.environmentId ?? null;

  const resetForm = () => {
    setName("");
    setInstructions("");
  };

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    const trimmedName = name.trim();
    if (!trimmedName || !targetEnvId || creating) return;

    setCreating(true);
    try {
      const created = await createNew({
        environmentId: targetEnvId,
        input: { name: trimmedName },
      });
      if (created._tag === "Failure") {
        const err = squashAtomCommandFailure(created);
        toastManager.add({
          type: "error",
          title: "Could not create Memory Project",
          description: thrownErrorMessage(err, m) ?? "Project creation failed.",
        });
        return;
      }

      const { projectId, workspaceRoot } = created.value;
      const projectKey = scopedProjectKey(scopeProjectRef(targetEnvId, projectId));

      // Seed AGENTS.md (instructions + memory/thread rules), CLAUDE.md bridge, and MEMORY.md.
      const filesToSeed: ReadonlyArray<{ relativePath: string; contents: string }> = [
        {
          relativePath: "AGENTS.md",
          contents: buildMemoryProjectAgentsTemplate(trimmedName, instructions),
        },
        {
          relativePath: "CLAUDE.md",
          contents: CLAUDE_MD_BRIDGE_CONTENT,
        },
        {
          relativePath: "MEMORY.md",
          contents: buildMemoryProjectMemoryTemplate(trimmedName),
        },
      ];

      let writeFailed = false;
      for (const file of filesToSeed) {
        const res = await writeFile({
          environmentId: targetEnvId,
          input: {
            cwd: workspaceRoot,
            relativePath: file.relativePath,
            contents: file.contents,
          },
        });
        if (res._tag === "Failure") {
          writeFailed = true;
        }
      }

      setMemoryProjectKey(projectKey, true);
      await waitForProject(scopeProjectRef(targetEnvId, projectId)).catch(() => null);

      toastManager.add({
        type: writeFailed ? "warning" : "success",
        title: `Created ${trimmedName}`,
        description: writeFailed
          ? "Project created, but some starter memory files could not be written."
          : "Pre-wired with AGENTS.md, CLAUDE.md, and MEMORY.md.",
      });

      resetForm();
      onOpenChange(false);
      void navigate({
        to: "/project/$environmentId/$projectId",
        params: { environmentId: targetEnvId, projectId },
      });
    } finally {
      setCreating(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogPopup className="max-w-lg">
        <form onSubmit={(event) => void handleSubmit(event)}>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <BrainIcon className="size-4 text-primary" />
              New Memory Project
            </DialogTitle>
            <DialogDescription>
              Creates a dedicated workspace pre-wired with{" "}
              <span className="font-mono text-foreground/80">AGENTS.md</span>,{" "}
              <span className="font-mono text-foreground/80">CLAUDE.md</span>, and{" "}
              <span className="font-mono text-foreground/80">MEMORY.md</span> so every thread shares
              instructions and curates persistent cross-thread memory.
            </DialogDescription>
          </DialogHeader>

          <DialogPanel>
            <div className="space-y-4">
              <div className="space-y-1.5">
                <Label htmlFor="memory-project-name">Project name</Label>
                <Input
                  id="memory-project-name"
                  value={name}
                  onChange={(event) => setName(event.target.value)}
                  placeholder="e.g. Product Strategy, Writing, Tax 2026"
                  disabled={creating}
                  autoFocus
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="memory-project-instructions">
                  Custom instructions{" "}
                  <span className="font-normal text-muted-foreground">(optional)</span>
                </Label>
                <Textarea
                  id="memory-project-instructions"
                  value={instructions}
                  onChange={(event) => setInstructions(event.target.value)}
                  rows={5}
                  disabled={creating}
                  placeholder="What is this project about? Add goals, tone, constraints, or background context. Memory and thread-hygiene rules are added automatically."
                />
              </div>

              {environments.length > 1 ? (
                <div className="space-y-1.5">
                  <Label htmlFor="memory-project-env">Machine</Label>
                  <select
                    id="memory-project-env"
                    value={targetEnvId ?? ""}
                    disabled={creating}
                    onChange={(event) => setSelectedEnvId(event.target.value as EnvironmentId)}
                    className="h-8 w-full rounded-lg border border-input bg-background px-2.5 text-sm text-foreground outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/25"
                  >
                    {environments.map((env) => (
                      <option key={env.environmentId} value={env.environmentId}>
                        {env.label ?? env.environmentId}
                      </option>
                    ))}
                  </select>
                </div>
              ) : null}
            </div>
          </DialogPanel>

          <DialogFooter>
            <Button
              type="button"
              size="sm"
              variant="ghost-muted"
              disabled={creating}
              onClick={() => onOpenChange(false)}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              size="sm"
              variant="default"
              disabled={creating || !name.trim() || !targetEnvId}
            >
              <SparklesIcon className="size-3.5" />
              {creating ? "Creating…" : "Create Memory Project"}
            </Button>
          </DialogFooter>
        </form>
      </DialogPopup>
    </Dialog>
  );
}
