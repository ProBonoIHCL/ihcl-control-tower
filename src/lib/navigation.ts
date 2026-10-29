import {
  House,
  ListTodo,
  FolderKanban,
  Users,
  ChartNoAxesCombined,
  Settings2,
} from "lucide-react";

export const sections = [
  {
    href: "/",
    title: "Home",
    icon: House,
    description: "Your starting point for a clearer working day.",
  },
  {
    href: "/my-work",
    title: "My Work",
    icon: ListTodo,
    description: "A focused place for your responsibilities and next actions.",
    empty: "Your work, in one place",
    detail:
      "Assigned tasks, acknowledgements and daily priorities will appear here once task management is available.",
  },
  {
    href: "/projects",
    title: "Projects",
    icon: FolderKanban,
    description: "Bring work, milestones and delivery into focus.",
    empty: "A clear view of every project",
    detail: "Projects will appear here once project management is available.",
  },
  {
    href: "/team",
    title: "Team",
    icon: Users,
    description: "Find your teams and the people you work with.",
    empty: "Better coordination starts here",
    detail:
      "People, teams and responsibilities will appear here once team management is available.",
  },
  {
    href: "/reports",
    title: "Reports",
    icon: ChartNoAxesCombined,
    description: "Understand delivery through real work and real records.",
    empty: "Clarity, backed by real data",
    detail:
      "Project progress, recorded time and work requiring attention will appear here when operational features are available.",
  },
  {
    href: "/settings",
    title: "Settings",
    icon: Settings2,
    description: "A simple home for application preferences.",
    empty: "The essentials, kept simple",
    detail:
      "Account and organization settings will become available in later milestones.",
  },
] as const;
