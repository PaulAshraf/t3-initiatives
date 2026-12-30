import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/shell";
import { useNavigate } from "@tanstack/react-router";
import {
  AlarmClockOffIcon,
  CircleCheckIcon,
  ClockIcon,
  CompassIcon,
  GitBranchIcon,
  PinIcon,
  Undo2Icon,
  type LucideIcon,
} from "lucide-react";
import { useState } from "react";

import { useThreadActions } from "~/hooks/useThreadActions";
import { cn } from "~/lib/utils";
import { textDirection } from "~/textDirection";
import { buildThreadRouteParams } from "~/threadRoutes";
import { Button } from "../ui/button";
import { CollapsibleSectionHeader } from "../ui/collapsible-section-header";
import { SharedTooltipTrigger } from "../ui/shared-tooltip";
import { STATUS_TEXT_CLASS, StatusDot } from "./projectPresentation";
import {
  describeThreadStatus,
  formatThreadActivity,
  type ProjectThreadBucket,
  type ProjectThreadBuckets,
} from "./projectStatus";

const SECTIONS: ReadonlyArray<{
  readonly bucket: ProjectThreadBucket;
  readonly title: string;
  /** Row statuses that would only repeat the section title. */
  readonly impliedStatus?: string;
}> = [
  { bucket: "needsYou", title: "Needs you" },
  { bucket: "inProgress", title: "In progress", impliedStatus: "In progress" },
  { bucket: "done", title: "Done (unsettled)", impliedStatus: "Done" },
  { bucket: "snoozed", title: "Snoozed", impliedStatus: "Snoozed" },
  { bucket: "settled", title: "Settled", impliedStatus: "Settled" },
];

function nextMorningIso(): string {
  const target = new Date();
  target.setDate(target.getDate() + 1);
  target.setHours(9, 0, 0, 0);
  return target.toISOString();
}

function RowAction({
  label,
  icon: Icon,
  onClick,
}: {
  readonly label: string;
  readonly icon: LucideIcon;
  readonly onClick: () => void;
}) {
  return (
    <SharedTooltipTrigger
      label={label}
      render={
        <Button size="icon-sm" variant="ghost-muted" aria-label={label} onClick={onClick}>
          <Icon />
        </Button>
      }
    />
  );
}

function ThreadRow({
  thread,
  bucket,
  impliedStatus,
  actions,
  onSetLead,
}: {
  readonly thread: EnvironmentThreadShell;
  readonly bucket: ProjectThreadBucket;
  readonly impliedStatus: string | undefined;
  readonly actions: ReturnType<typeof useThreadActions>;
  readonly onSetLead?: ((thread: EnvironmentThreadShell) => void) | undefined;
}) {
  const navigate = useNavigate();
  const threadRef = scopeThreadRef(thread.environmentId, thread.id);
  const status = describeThreadStatus(thread, bucket);
  // A snoozed row shows its wake time, and a second time beside it reads as a range.
  const activity = bucket === "snoozed" ? "" : formatThreadActivity(thread);
  const title = thread.title.trim() || "Untitled thread";

  return (
    <li className="group flex items-center gap-2 rounded-lg pr-2 hover:bg-accent has-[[data-thread-row]:focus-visible]:ring-2 has-[[data-thread-row]:focus-visible]:ring-inset has-[[data-thread-row]:focus-visible]:ring-ring">
      <button
        type="button"
        data-thread-row
        onClick={() =>
          void navigate({
            to: "/$environmentId/$threadId",
            params: buildThreadRouteParams(threadRef),
          })
        }
        className="flex min-w-0 flex-1 cursor-pointer gap-2.5 py-2 pl-2 text-left outline-none"
      >
        <span className="flex h-5 items-center">
          <StatusDot tone={status.tone} />
        </span>
        <span className="min-w-0 flex-1">
          <span className="flex h-5 items-center gap-1.5">
            <span
              dir={textDirection(title)}
              className={cn(
                "truncate text-sm",
                bucket === "settled" ? "text-muted-foreground" : "font-medium text-foreground",
              )}
            >
              {title}
            </span>
            {thread.pinnedAt != null ? (
              <PinIcon aria-label="Pinned" className="size-3 shrink-0 text-muted-foreground" />
            ) : null}
          </span>
          <span className="mt-0.5 flex min-w-0 items-center gap-2.5 text-xs text-muted-foreground">
            {status.label !== impliedStatus ? (
              <span className={cn("shrink-0", STATUS_TEXT_CLASS[status.tone])}>{status.label}</span>
            ) : null}
            {activity ? <span className="shrink-0 tabular-nums">{activity}</span> : null}
            {thread.branch ? (
              <span className="inline-flex min-w-0 items-center gap-1">
                <GitBranchIcon aria-hidden className="size-3 shrink-0" />
                <span className="truncate font-mono text-2xs">{thread.branch}</span>
              </span>
            ) : null}
          </span>
        </span>
      </button>

      <div className="flex shrink-0 items-center opacity-0 group-hover:opacity-100 group-has-[:focus-visible]:opacity-100 pointer-coarse:opacity-100">
        {onSetLead && bucket !== "settled" ? (
          <RowAction
            label="Make Lead Orchestrator"
            icon={CompassIcon}
            onClick={() => onSetLead(thread)}
          />
        ) : null}
        {bucket === "settled" ? (
          <RowAction
            label="Un-settle"
            icon={Undo2Icon}
            onClick={() => void actions.unsettleThread(threadRef)}
          />
        ) : (
          <>
            {bucket === "snoozed" ? (
              <RowAction
                label="Wake now"
                icon={AlarmClockOffIcon}
                onClick={() => void actions.unsnoozeThread(threadRef)}
              />
            ) : (
              <RowAction
                label="Snooze until tomorrow, 9 AM"
                icon={ClockIcon}
                onClick={() => void actions.snoozeThread(threadRef, nextMorningIso())}
              />
            )}
            <RowAction
              label="Settle"
              icon={CircleCheckIcon}
              onClick={() => void actions.settleThread(threadRef)}
            />
          </>
        )}
      </div>
    </li>
  );
}

export function ProjectThreadList({
  buckets,
  excludeThreadId,
  hasLeadThread = false,
  onSetLead,
}: {
  readonly buckets: ProjectThreadBuckets;
  readonly excludeThreadId?: string | null | undefined;
  readonly hasLeadThread?: boolean | undefined;
  readonly onSetLead?: ((thread: EnvironmentThreadShell) => void) | undefined;
}) {
  const actions = useThreadActions();
  const [collapsed, setCollapsed] = useState<ReadonlySet<ProjectThreadBucket>>(
    () => new Set(["settled"]),
  );

  const filterOutLead = (list: readonly EnvironmentThreadShell[]) =>
    excludeThreadId ? list.filter((t) => t.id !== excludeThreadId) : list;

  const visibleByBucket: Record<ProjectThreadBucket, readonly EnvironmentThreadShell[]> = {
    needsYou: filterOutLead(buckets.needsYou),
    inProgress: filterOutLead(buckets.inProgress),
    done: filterOutLead(buckets.done),
    snoozed: filterOutLead(buckets.snoozed),
    settled: filterOutLead(buckets.settled),
  };

  const visibleUnsettledCount =
    visibleByBucket.needsYou.length +
    visibleByBucket.inProgress.length +
    visibleByBucket.done.length +
    visibleByBucket.snoozed.length;
  const visibleTotalCount = visibleUnsettledCount + visibleByBucket.settled.length;

  if (visibleTotalCount === 0) {
    return (
      <div className="px-6 py-10 text-center">
        <p className="text-sm font-medium text-foreground">
          {hasLeadThread ? "No side threads yet" : "No threads yet"}
        </p>
        <p className="mt-1 text-xs text-muted-foreground">
          {hasLeadThread
            ? "Delegated workstreams and side chats you start will show up here."
            : "Send a message above to start the first one."}
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {visibleUnsettledCount === 0 ? (
        <p className="px-2 text-xs text-muted-foreground">
          All caught up. Every {hasLeadThread ? "side " : ""}thread here is settled.
        </p>
      ) : null}

      {SECTIONS.map(({ bucket, title, impliedStatus }) => {
        const threads = visibleByBucket[bucket];
        if (threads.length === 0) return null;
        const expanded = !collapsed.has(bucket);
        return (
          <section key={bucket}>
            <CollapsibleSectionHeader
              expanded={expanded}
              accessory={<span className="shrink-0 tabular-nums">{threads.length}</span>}
              onClick={() => {
                const next = new Set(collapsed);
                if (expanded) next.add(bucket);
                else next.delete(bucket);
                setCollapsed(next);
              }}
            >
              {title}
            </CollapsibleSectionHeader>
            {expanded ? (
              <ul className="space-y-px">
                {threads.map((thread) => (
                  <ThreadRow
                    key={`${thread.environmentId}:${thread.id}`}
                    thread={thread}
                    bucket={bucket}
                    impliedStatus={impliedStatus}
                    actions={actions}
                    onSetLead={onSetLead}
                  />
                ))}
              </ul>
            ) : null}
          </section>
        );
      })}
    </div>
  );
}
