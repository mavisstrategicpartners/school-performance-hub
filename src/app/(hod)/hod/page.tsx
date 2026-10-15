import { RoleHome } from "@/components/role-home";

export const metadata = { title: "HOD · School Performance Hub" };

export default function HODHomePage() {
  return (
    <RoleHome
      role="hod"
      comingNext="The department pacing dashboard arrives in week 5. Your timetable is ready now."
    />
  );
}
