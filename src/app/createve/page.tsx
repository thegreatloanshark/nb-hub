import { redirect } from "next/navigation";

// Requesters raise and follow requests in NB 360; CreateVE's own pages are for the Brand team.
export default function CreateveHome() {
  redirect("/createve/board");
}
