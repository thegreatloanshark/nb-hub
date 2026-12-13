import type { ReactNode } from "react";
import "./createve.css";
import { CreateveShell } from "@/components/createve/CreateveShell";

export default function CreateveLayout({ children }: { children: ReactNode }) {
  return <CreateveShell app="createve">{children}</CreateveShell>;
}
