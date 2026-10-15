import { RoleHome } from "@/components/role-home";

export const metadata = { title: "Teacher · School Performance Hub" };

export default function TeacherHomePage() {
  return (
    <RoleHome
      role="teacher"
      comingNext="Today's lessons and pacing arrive in week 4. Your timetable is ready now."
    />
  );
}
