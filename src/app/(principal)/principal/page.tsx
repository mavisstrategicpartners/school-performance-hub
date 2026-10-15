import { RoleHome } from "@/components/role-home";

export const metadata = { title: "Principal · School Performance Hub" };

export default function PrincipalHomePage() {
  return (
    <RoleHome
      role="principal"
      comingNext="The leadership dashboard arrives in week 10. Your timetable is ready now."
    />
  );
}
