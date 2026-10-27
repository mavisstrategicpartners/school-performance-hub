import { TodaysLessons } from "./todays-lessons";

export const metadata = { title: "Today's lessons · School Performance Hub" };

// Everyone who teaches (teacher, HOD, principal) marks their own lessons here.
export default function TodaysLessonsPage() {
  return <TodaysLessons allowed={["teacher", "hod", "principal"]} path="/teacher/today" />;
}
