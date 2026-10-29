import { RoleHome } from "@/components/role-home";

export const metadata = { title: "HOD · School Performance Hub" };

export default function HODHomePage() {
  return (
    <RoleHome
      role="hod"
      comingNext="Department pacing shows which classes are red, amber or green this week. Open a class to comment or acknowledge."
    />
  );
}
