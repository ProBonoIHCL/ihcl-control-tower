import {
  Bell,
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
    description: "Your day at a glance.",
  },
  {
    href: "/my-work",
    title: "My Work",
    icon: ListTodo,
    description: "Your tasks, deadlines and plan.",
  },
  {
    href: "/projects",
    title: "Projects",
    icon: FolderKanban,
    description: "Projects, milestones and tasks.",
  },
  {
    href: "/team",
    title: "Team",
    icon: Users,
    description: "Your teams and their members.",
  },
  {
    href: "/reports",
    title: "Reports",
    icon: ChartNoAxesCombined,
    description: "Project delivery and team workload.",
  },
  {
    href: "/notifications",
    title: "Notifications",
    icon: Bell,
    description: "Updates that need your attention.",
  },
  {
    href: "/settings",
    title: "Settings",
    icon: Settings2,
    description: "Your account and administration.",
  },
] as const;
