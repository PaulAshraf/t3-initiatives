import { FolderKanbanIcon } from "lucide-react";
import { memo, useMemo } from "react";
import { useLocation, useNavigate } from "@tanstack/react-router";

import { useProjects, useVisibleThreadShells } from "~/state/entities";
import { cn } from "~/lib/utils";
import { useSidebarMobile } from "../ui/sidebar";
import { buildProjectSummaries } from "./projectStatus";

export const ProjectsSidebarButton = memo(function ProjectsSidebarButton() {
  const navigate = useNavigate();
  const { isMobile, setOpenMobile } = useSidebarMobile();
  const projects = useProjects();
  const threads = useVisibleThreadShells();

  const isActive = useLocation({
    select: (location) =>
      location.pathname === "/" || location.pathname.startsWith("/project/"),
  });

  const activeProjectCount = useMemo(() => {
    const summaries = buildProjectSummaries(projects, threads, new Date().toISOString());
    return summaries.filter((item) => item.buckets.unsettledCount > 0).length;
  }, [projects, threads]);

  return (
    <div className="px-2 pb-1.5">
      <button
        type="button"
        onClick={() => {
          if (isMobile) setOpenMobile(false);
          void navigate({ to: "/" });
        }}
        className={cn(
          "flex h-8 w-full cursor-pointer items-center gap-2 rounded-md px-2 text-left text-sm font-medium transition-colors outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
          isActive
            ? "bg-sidebar-accent text-sidebar-accent-foreground"
            : "text-sidebar-foreground/85 hover:bg-sidebar-accent/60 hover:text-sidebar-accent-foreground",
        )}
      >
        <FolderKanbanIcon className="size-4 shrink-0 text-muted-foreground" />
        <span className="min-w-0 flex-1 truncate">Projects</span>
        {activeProjectCount > 0 ? (
          <span className="rounded-full bg-sidebar-border/60 px-1.5 py-0.5 text-[11px] leading-none font-medium tabular-nums text-muted-foreground">
            {activeProjectCount}
          </span>
        ) : null}
      </button>
    </div>
  );
});
