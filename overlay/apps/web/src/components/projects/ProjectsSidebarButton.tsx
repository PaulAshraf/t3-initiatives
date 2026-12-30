import { memo, useSyncExternalStore } from "react";
import { useLocation, useNavigate } from "@tanstack/react-router";

import { useProjects, useVisibleThreadShells } from "~/state/entities";
import { SidebarMenuButton, useSidebarMobile } from "../ui/sidebar";
import { getInitiativeKeys, subscribeInitiatives } from "./projectKnowledgeStore";
import { InitiativeIcon } from "./projectPresentation";
import { buildProjectSummaries } from "./projectStatus";

function getInitiativeKeysSnapshot(): string {
  return [...getInitiativeKeys()].sort().join("\n");
}

export const ProjectsSidebarButton = memo(function ProjectsSidebarButton() {
  const navigate = useNavigate();
  const { isMobile, setOpenMobile } = useSidebarMobile();
  const projects = useProjects();
  const threads = useVisibleThreadShells();

  const isActive = useLocation({
    select: (location) => location.pathname === "/" || location.pathname.startsWith("/project/"),
  });

  const initiativeKeysSerialized = useSyncExternalStore(
    subscribeInitiatives,
    getInitiativeKeysSnapshot,
    () => "",
  );
  const initiativeKeys = new Set(
    initiativeKeysSerialized ? initiativeKeysSerialized.split("\n") : [],
  );

  const activeInitiativeCount = buildProjectSummaries(
    projects,
    threads,
    new Date().toISOString(),
  ).filter((item) => initiativeKeys.has(item.projectKey) && item.buckets.unsettledCount > 0).length;

  return (
    // The enclosing SidebarGroup already supplies the horizontal inset. px-2 and rounded-md match
    // the Search row in SidebarThreadHeader, which sits 2px left of a default menu button.
    <SidebarMenuButton
      type="button"
      isActive={isActive}
      className="mb-1 rounded-md px-2 text-sidebar-muted-foreground"
      onClick={() => {
        if (isMobile) setOpenMobile(false);
        void navigate({ to: "/" });
      }}
    >
      <InitiativeIcon />
      <span className="min-w-0 flex-1 truncate">Initiatives</span>
      {activeInitiativeCount > 0 ? (
        <span
          className="text-xs font-normal tabular-nums text-sidebar-muted-foreground"
          title={`${activeInitiativeCount} with unsettled threads`}
        >
          {activeInitiativeCount}
        </span>
      ) : null}
    </SidebarMenuButton>
  );
});
