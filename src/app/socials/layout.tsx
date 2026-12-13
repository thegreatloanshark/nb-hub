import type { ReactNode } from "react";
import "../createve/createve.css";
import { CreateveShell } from "@/components/createve/CreateveShell";

export default function SocialsLayout({ children }: { children: ReactNode }) {
  return <CreateveShell app="socials">{children}</CreateveShell>;
}
