import { scopeProjectRef, scopedProjectKey } from "@t3tools/client-runtime/environment";
import { thrownErrorMessage } from "@t3tools/client-runtime/errors";
import { squashAtomCommandFailure } from "@t3tools/client-runtime/state/runtime";
import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import { useNavigate } from "@tanstack/react-router";
import { useMessages } from "gt-react";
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
import { Select, SelectItem, SelectPopup, SelectTrigger, SelectValue } from "../ui/select";
import { Textarea } from "../ui/textarea";
import { toastManager } from "../ui/toast";
import {
  buildInitiativeAgentsTemplate,
  buildInitiativeMemoryTemplate,
  buildInitiativeStatusTemplate,
  CLAUDE_MD_BRIDGE_CONTENT,
  setInitiativeKey,
  STATUS_FILE_NAME,
} from "./projectKnowledgeStore";

interface NewInitiativeDialogProps {
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
}

export function NewInitiativeDialog({ open, onOpenChange }: NewInitiativeDialogProps) {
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
          title: "Could not create Initiative",
          description: thrownErrorMessage(err, m) ?? "Creation failed.",
        });
        return;
      }

      const { projectId, workspaceRoot } = created.value;
      const projectKey = scopedProjectKey(scopeProjectRef(targetEnvId, projectId));

      // Seed AGENTS.md (instructions + status/memory/orchestrator rules), CLAUDE.md bridge, MEMORY.md, and STATUS.md.
      const filesToSeed: ReadonlyArray<{ relativePath: string; contents: string }> = [
        {
          relativePath: "AGENTS.md",
          contents: buildInitiativeAgentsTemplate(trimmedName, instructions),
        },
        {
          relativePath: "CLAUDE.md",
          contents: CLAUDE_MD_BRIDGE_CONTENT,
        },
        {
          relativePath: "MEMORY.md",
          contents: buildInitiativeMemoryTemplate(trimmedName),
        },
        {
          relativePath: STATUS_FILE_NAME,
          contents: buildInitiativeStatusTemplate(),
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

      setInitiativeKey(projectKey, true);
      await waitForProject(scopeProjectRef(targetEnvId, projectId)).catch(() => null);

      toastManager.add({
        type: writeFailed ? "warning" : "success",
        title: `Created ${trimmedName}`,
        description: writeFailed
          ? "Created, but some starter files could not be written."
          : "AGENTS.md, MEMORY.md, and STATUS.md are ready.",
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
        {/* The popup lays out its header, panel, and footer as a flex column; a form box breaks it. */}
        <form className="contents" onSubmit={(event) => void handleSubmit(event)}>
          <DialogHeader>
            <DialogTitle>New Initiative</DialogTitle>
            <DialogDescription>
              A workspace where every thread shares the same instructions and memory.
            </DialogDescription>
          </DialogHeader>

          <DialogPanel>
            <div className="space-y-4">
              <div className="space-y-1.5">
                <Label htmlFor="initiative-name">Name</Label>
                <Input
                  id="initiative-name"
                  value={name}
                  onChange={(event) => setName(event.target.value)}
                  placeholder="e.g. Product Strategy, Writing, Tax 2026"
                  disabled={creating}
                  autoFocus
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="initiative-instructions">
                  Instructions <span className="font-normal text-muted-foreground">(optional)</span>
                </Label>
                <Textarea
                  id="initiative-instructions"
                  value={instructions}
                  onChange={(event) => setInstructions(event.target.value)}
                  rows={5}
                  disabled={creating}
                  placeholder="Goals, tone, constraints, or background every thread should know."
                />
              </div>

              {environments.length > 1 ? (
                <div className="space-y-1.5">
                  <Label htmlFor="initiative-env">Machine</Label>
                  <Select
                    value={targetEnvId}
                    disabled={creating}
                    onValueChange={(next) => setSelectedEnvId(next)}
                    items={environments.map((env) => ({
                      value: env.environmentId,
                      label: env.label ?? env.environmentId,
                    }))}
                  >
                    <SelectTrigger id="initiative-env">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectPopup>
                      {environments.map((env) => (
                        <SelectItem key={env.environmentId} value={env.environmentId}>
                          {env.label ?? env.environmentId}
                        </SelectItem>
                      ))}
                    </SelectPopup>
                  </Select>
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
              {creating ? "Creating…" : "Create Initiative"}
            </Button>
          </DialogFooter>
        </form>
      </DialogPopup>
    </Dialog>
  );
}
