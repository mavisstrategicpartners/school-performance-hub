import { RoleHome } from "@/components/role-home";

export const metadata = { title: "Parent · School Performance Hub" };

export default function ParentHomePage() {
  return (
    <RoleHome
      role="parent"
      comingNext="Your children, notices and appointments arrive in week 9."
    />
  );
}
