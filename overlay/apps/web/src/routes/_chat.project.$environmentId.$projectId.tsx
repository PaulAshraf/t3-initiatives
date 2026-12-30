import type { EnvironmentId, ProjectId } from "@t3tools/contracts/baseSchemas";
import { createFileRoute } from "@tanstack/react-router";

import { ProjectWorkspacePage } from "../components/projects/ProjectWorkspacePage";

function ProjectWorkspaceRoute() {
  const { environmentId, projectId } = Route.useParams();
  return (
    <ProjectWorkspacePage
      environmentId={environmentId as EnvironmentId}
      projectId={projectId as ProjectId}
    />
  );
}

export const Route = createFileRoute("/_chat/project/$environmentId/$projectId")({
  component: ProjectWorkspaceRoute,
});
