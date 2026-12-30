import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/shell";
import { useNavigate } from "@tanstack/react-router";
import {
  BellOffIcon,
  BellRingIcon,
  CheckIcon,
  ChevronDownIcon,
  ClockIcon,
  GitBranchIcon,
  PinIcon,
  RotateCcwIcon,
} from "lucide-react";
import { useState } from "react";

import { useThreadActions } from "~/hooks/useThreadActions";
import { cn } from "~/lib/utils";
import { buildThreadRouteParams } from "~/threadRoutes";
import { Badge } from "../ui/badge";
import { Button } from "../ui/button";
import { SharedTooltipTrigger } from "../ui/shared-tooltip";
import {
  describeThreadStatus,
  formatRelativeTime,
  type ProjectThreadBucket,
  type ProjectThreadBuckets,
} from "./projectStatus";

interface ProjectThreadListProps {
  readonly buckets: ProjectThreadBuckets;
}

const BUCKET_TONE_DOT: Record<"warning" | "error" | "info" | "success" | "muted", string> = {
  warning: "bg-warning",
  error: "bg-destructive",
  info: "bg-info",
  success: "bg-success",
  muted: "bg-muted-foreground/60",
};

const BUCKET_BADGE_VARIANT = {
  warning: "warning",
  error: "error",
  info: "info",
  success: "success",
  muted: "secondary",
} as const;

function nextMorningIso(): string {
  const target = new Date();
  target.setDate(target.getDate() + 1);
  target.setHours(9, 0, 0, 0);
  return target.toISOString();
}

function ThreadRow({
  thread,
  bucket,
  onOpen,
  onSettle,
  onUnsettle,
  onSnooze,
  onUnsnooze,
}: {
  readonly thread: EnvironmentThreadShell;
  readonly bucket: ProjectThreadBucket;
  readonly onOpen: (thread: EnvironmentThreadShell) => void;
  readonly onSettle: (thread: EnvironmentThreadShell) => void;
  readonly onUnsettle: (thread: EnvironmentThreadShell) => void;
  readonly onSnooze: (thread: EnvironmentThreadShell) => void;
  readonly onUnsnooze: (thread: EnvironmentThreadShell) => void;
}) {
  const status = describeThreadStatus(thread, bucket);
  const relativeTime = formatRelativeTime(
    thread.latestRun?.completedAt ??
      thread.latestUserMessageAt ??
      thread.updatedAt ??
      thread.createdAt,
  );
  const title = thread.title.trim() || "Untitled chat";

  return (
    <div
      className={cn(
        "group relative flex items-center gap-3 rounded-lg border border-transparent px-3 py-2.5 transition-colors hover:border-border/70 hover:bg-card/80",
        bucket === "needsYou" && "border-warning/25 bg-warning/[0.03] hover:border-warning/40",
      )}
    >
      <button
        type="button"
        onClick={() => onOpen(thread)}
        className="flex min-w-0 flex-1 cursor-pointer items-start gap-3 text-left outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-md"
      >
        <span className="mt-1.5 flex size-2.5 shrink-0 items-center justify-center">
          <span
            className={cn(
              "size-2 rounded-full",
              BUCKET_TONE_DOT[status.tone],
              status.pulse && "ring-2 ring-info/30",
            )}
          />
        </span>

        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <span
              className={cn(
                "truncate text-sm font-medium text-foreground",
                bucket === "settled" && "text-muted-foreground font-normal",
              )}
            >
              {title}
            </span>
            {thread.pinnedAt != null ? (
              <PinIcon className="size-3 shrink-0 text-muted-foreground/70" />
            ) : null}
          </div>

          <div className="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-muted-foreground">
            <Badge
              variant={BUCKET_BADGE_VARIANT[status.tone]}
              size="sm"
              className="font-medium"
            >
              {status.label}
            </Badge>
            {thread.branch ? (
              <span className="inline-flex min-w-0 max-w-44 items-center gap-1 truncate font-mono text-[11px] text-muted-foreground/80">
                <GitBranchIcon className="size-3 shrink-0" />
                <span className="truncate">{thread.branch}</span>
              </span>
            ) : null}
            {relativeTime ? (
              <span className="text-[11px] tabular-nums text-muted-foreground/75">
                {relativeTime}
              </span>
            ) : null}
          </div>
        </div>
      </button>

      <div className="flex shrink-0 items-center gap-1 opacity-0 transition-opacity group-hover:opacity-100 group-focus-within:opacity-100">
        {bucket === "snoozed" ? (
          <SharedTooltipTrigger
            label="Wake thread"
            render={
              <Button
                size="icon-xs"
                variant="ghost-muted"
                aria-label="Wake thread"
                onClick={(event) => {
                  event.stopPropagation();
                  onUnsnooze(thread);
                }}
              >
                <BellRingIcon />
              </Button>
            }
          />
        ) : bucket !== "settled" ? (
          <SharedTooltipTrigger
            label="Snooze until tomorrow 9am"
            render={
              <Button
                size="icon-xs"
                variant="ghost-muted"
                aria-label="Snooze until tomorrow 9am"
                onClick={(event) => {
                  event.stopPropagation();
                  onSnooze(thread);
                }}
              >
                <BellOffIcon />
              </Button>
            }
          />
        ) : null}

        {bucket === "settled" ? (
          <SharedTooltipTrigger
            label="Move back to active"
            render={
              <Button
                size="icon-xs"
                variant="ghost-muted"
                aria-label="Move back to active"
                onClick={(event) => {
                  event.stopPropagation();
                  onUnsettle(thread);
                }}
              >
                <RotateCcwIcon />
              </Button>
            }
          />
        ) : (
          <SharedTooltipTrigger
            label="Settle thread"
            render={
              <Button
                size="icon-xs"
                variant="ghost-muted"
                aria-label="Settle thread"
                onClick={(event) => {
                  event.stopPropagation();
                  onSettle(thread);
                }}
              >
                <CheckIcon />
              </Button>
            }
          />
        )}
      </div>
    </div>
  );
}

function ThreadBucketSection({
  title,
  count,
  threads,
  bucket,
  defaultExpanded = true,
  accentClassName,
  onOpen,
  onSettle,
  onUnsettle,
  onSnooze,
  onUnsnooze,
}: {
  readonly title: string;
  readonly count: number;
  readonly threads: readonly EnvironmentThreadShell[];
  readonly bucket: ProjectThreadBucket;
  readonly defaultExpanded?: boolean;
  readonly accentClassName?: string;
  readonly onOpen: (thread: EnvironmentThreadShell) => void;
  readonly onSettle: (thread: EnvironmentThreadShell) => void;
  readonly onUnsettle: (thread: EnvironmentThreadShell) => void;
  readonly onSnooze: (thread: EnvironmentThreadShell) => void;
  readonly onUnsnooze: (thread: EnvironmentThreadShell) => void;
}) {
  const [expanded, setExpanded] = useState(defaultExpanded);

  if (count === 0) return null;

  return (
    <section className="space-y-1.5">
      <button
        type="button"
        onClick={() => setExpanded((prev) => !prev)}
        className="flex w-full cursor-pointer items-center gap-2 rounded-md px-1 py-1 text-left text-xs font-medium text-muted-foreground transition-colors hover:text-foreground"
        aria-expanded={expanded}
      >
        <ChevronDownIcon
          className={cn("size-3.5 shrink-0 transition-transform", !expanded && "-rotate-90")}
        />
        <span className={cn("tracking-tight", accentClassName)}>{title}</span>
        <span className="rounded-full bg-secondary px-1.5 py-0.5 text-[11px] leading-none tabular-nums text-muted-foreground">
          {count}
        </span>
        <span className="h-px flex-1 bg-border/60" />
      </button>

      {expanded ? (
        <div className="space-y-0.5">
          {threads.map((thread) => (
            <ThreadRow
              key={`${thread.environmentId}:${thread.id}`}
              thread={thread}
              bucket={bucket}
              onOpen={onOpen}
              onSettle={onSettle}
              onUnsettle={onUnsettle}
              onSnooze={onSnooze}
              onUnsnooze={onUnsnooze}
            />
          ))}
        </div>
      ) : null}
    </section>
  );
}

export function ProjectThreadList({ buckets }: ProjectThreadListProps) {
  const navigate = useNavigate();
  const { settleThread, unsettleThread, snoozeThread, unsnoozeThread } = useThreadActions();

  const handleOpen = (thread: EnvironmentThreadShell) => {
    void navigate({
      to: "/$environmentId/$threadId",
      params: buildThreadRouteParams(scopeThreadRef(thread.environmentId, thread.id)),
    });
  };

  const handleSettle = (thread: EnvironmentThreadShell) => {
    void settleThread(scopeThreadRef(thread.environmentId, thread.id));
  };

  const handleUnsettle = (thread: EnvironmentThreadShell) => {
    void unsettleThread(scopeThreadRef(thread.environmentId, thread.id));
  };

  const handleSnooze = (thread: EnvironmentThreadShell) => {
    void snoozeThread(scopeThreadRef(thread.environmentId, thread.id), nextMorningIso());
  };

  const handleUnsnooze = (thread: EnvironmentThreadShell) => {
    void unsnoozeThread(scopeThreadRef(thread.environmentId, thread.id));
  };

  if (buckets.totalCount === 0) {
    return (
      <div className="rounded-xl border border-dashed border-border/70 px-6 py-10 text-center">
        <p className="text-sm font-medium text-foreground">No chats in this project yet</p>
        <p className="mt-1 text-xs text-muted-foreground">
          Start a conversation above to create your first thread in this project.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {buckets.unsettledCount === 0 ? (
        <div className="flex items-center gap-2.5 rounded-lg border border-border/60 bg-card/40 px-3.5 py-2.5 text-xs text-muted-foreground">
          <ClockIcon className="size-3.5 shrink-0 text-muted-foreground/80" />
          <span>All threads in this project are settled. Start a new chat above or expand settled history below.</span>
        </div>
      ) : null}

      <ThreadBucketSection
        title="Needs you"
        count={buckets.needsYou.length}
        threads={buckets.needsYou}
        bucket="needsYou"
        accentClassName="text-warning-foreground"
        onOpen={handleOpen}
        onSettle={handleSettle}
        onUnsettle={handleUnsettle}
        onSnooze={handleSnooze}
        onUnsnooze={handleUnsnooze}
      />

      <ThreadBucketSection
        title="In progress"
        count={buckets.inProgress.length}
        threads={buckets.inProgress}
        bucket="inProgress"
        accentClassName="text-info-foreground"
        onOpen={handleOpen}
        onSettle={handleSettle}
        onUnsettle={handleUnsettle}
        onSnooze={handleSnooze}
        onUnsnooze={handleUnsnooze}
      />

      <ThreadBucketSection
        title="Done (unsettled)"
        count={buckets.done.length}
        threads={buckets.done}
        bucket="done"
        onOpen={handleOpen}
        onSettle={handleSettle}
        onUnsettle={handleUnsettle}
        onSnooze={handleSnooze}
        onUnsnooze={handleUnsnooze}
      />

      <ThreadBucketSection
        title="Snoozed"
        count={buckets.snoozed.length}
        threads={buckets.snoozed}
        bucket="snoozed"
        onOpen={handleOpen}
        onSettle={handleSettle}
        onUnsettle={handleUnsettle}
        onSnooze={handleSnooze}
        onUnsnooze={handleUnsnooze}
      />

      <ThreadBucketSection
        title="Settled"
        count={buckets.settled.length}
        threads={buckets.settled}
        bucket="settled"
        defaultExpanded={false}
        onOpen={handleOpen}
        onSettle={handleSettle}
        onUnsettle={handleUnsettle}
        onSnooze={handleSnooze}
        onUnsnooze={handleUnsnooze}
      />
    </div>
  );
}
