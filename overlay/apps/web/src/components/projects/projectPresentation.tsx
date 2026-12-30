import { CompassIcon } from "lucide-react";
import type { ComponentProps } from "react";

import { cn } from "~/lib/utils";
import { ProjectFavicon } from "../ProjectFavicon";
import type { ProjectStatusTone } from "./projectStatus";

/** The one glyph that stands for an Initiative. */
export const InitiativeIcon = CompassIcon;

/** Initiatives share one glyph; code projects keep their own favicon or monogram. */
export function ProjectGlyph({
  isInitiative,
  className,
  ...favicon
}: ComponentProps<typeof ProjectFavicon> & { readonly isInitiative: boolean }) {
  return isInitiative ? (
    <InitiativeIcon aria-hidden className={cn("shrink-0 text-muted-foreground", className)} />
  ) : (
    <ProjectFavicon {...favicon} className={cn("shrink-0", className)} />
  );
}

const DOT_CLASS: Record<ProjectStatusTone, string> = {
  warning: "bg-warning",
  error: "bg-destructive",
  info: "bg-info",
  success: "bg-success",
  muted: "bg-muted-foreground/50",
};

export function StatusDot({ tone }: { readonly tone: ProjectStatusTone }) {
  return <span aria-hidden className={cn("size-1.5 shrink-0 rounded-full", DOT_CLASS[tone])} />;
}

/** Only a thread that needs someone gets colored text; the dot carries the other states. */
export const STATUS_TEXT_CLASS: Record<ProjectStatusTone, string> = {
  warning: "text-warning-foreground",
  error: "text-destructive-foreground",
  info: "text-muted-foreground",
  success: "text-muted-foreground",
  muted: "text-muted-foreground",
};
