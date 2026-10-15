import { RoleHome } from "@/components/role-home";

export const metadata = { title: "Learner · School Performance Hub" };

export default function LearnerHomePage() {
  return (
    <RoleHome
      role="learner"
      comingNext="Your timetable and missed-lesson reports arrive in weeks 4 and 7."
    />
  );
}
