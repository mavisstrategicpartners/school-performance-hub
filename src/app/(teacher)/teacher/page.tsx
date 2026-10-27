import { TodaysLessons } from "./today/todays-lessons";

export const metadata = { title: "Teacher · School Performance Hub" };

// A Teacher's home is today's lessons. HODs and the Principal reach it at /teacher/today.
export default function TeacherHomePage() {
  return <TodaysLessons allowed={["teacher"]} path="/teacher" />;
}
