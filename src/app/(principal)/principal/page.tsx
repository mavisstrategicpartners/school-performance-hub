import { RoleHome } from "@/components/role-home";

export const metadata = { title: "Principal · School Performance Hub" };

export default function PrincipalHomePage() {
  return (
    <RoleHome
      role="principal"
      comingNext="School pacing shows every department's red, amber and green classes. The full leadership dashboard arrives in week 10."
    />
  );
}
