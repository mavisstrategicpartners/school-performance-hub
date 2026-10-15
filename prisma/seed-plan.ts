// The fictional seed school, as plain data. Pure and deterministic (no database, no randomness),
// so it can be unit-tested and every run plans exactly the same records.
// FICTIONAL ONLY: invented names, reserved test domains (.test, .internal).

export const SEED_SCHOOL = {
  name: "Fictional Seed High School",
  slug: "fictional-seed-high",
  type: "PUBLIC" as const,
};
export const SEED_MARKER = JSON.stringify({ seededBy: "prisma/seed.mts", fictional: true });
const STAFF_DOMAIN = "fictional-seed.test";
const LEARNER_DOMAIN = `learners.${SEED_SCHOOL.slug}.internal`; // G-09: never delivered

export const WEEKDAYS = ["MONDAY", "TUESDAY", "WEDNESDAY", "THURSDAY", "FRIDAY"] as const;
export type SeedRole = "principal" | "admin" | "hod" | "teacher" | "parent" | "learner";

const FIRST = [
  "Ayanda",
  "Bongani",
  "Chantal",
  "Dineo",
  "Elias",
  "Fezile",
  "Gugu",
  "Hlengiwe",
  "Imran",
  "Jabu",
  "Kagiso",
  "Lerato",
  "Mpho",
  "Naledi",
  "Olwethu",
  "Palesa",
  "Quinton",
  "Refilwe",
  "Sizwe",
  "Tumelo",
  "Unathi",
  "Vuyo",
  "Wandile",
  "Xolani",
  "Yolanda",
  "Zanele",
];
const LAST = [
  "Fictionalo",
  "Testwana",
  "Sampleni",
  "Mockela",
  "Demoyi",
  "Placeholda",
  "Inventa",
  "Makebeli",
  "Imagino",
  "Storyela",
  "Notreal",
  "Pretendi",
  "Fabrica",
  "Dummela",
  "Exampla",
];
const name = (i: number) => ({
  first: FIRST[i % FIRST.length],
  last: LAST[Math.floor(i / FIRST.length) % LAST.length],
});

export const GRADES = [7, 8, 9, 10, 11, 12].map((g) => ({ name: `Grade ${g}`, sortOrder: g }));
export const CLASSES = GRADES.map((g) => ({
  name: `${g.sortOrder}A`,
  grade: g.name,
  academicYear: 2027,
}));

export const DEPARTMENTS = [
  { name: "Mathematics & Sciences", hodKey: "hod-1" },
  { name: "Languages & Humanities", hodKey: "hod-2" },
];

// Seven subjects for seven teaching periods a day.
export const SUBJECTS = [
  { name: "English Home Language", code: "ENG", department: "Languages & Humanities" },
  { name: "isiZulu First Additional Language", code: "ZUL", department: "Languages & Humanities" },
  { name: "Mathematics", code: "MAT", department: "Mathematics & Sciences" },
  { name: "Life Orientation", code: "LO", department: "Languages & Humanities" },
  { name: "Physical Sciences", code: "PHS", department: "Mathematics & Sciences" },
  { name: "Life Sciences", code: "LFS", department: "Mathematics & Sciences" },
  { name: "Geography", code: "GEO", department: "Languages & Humanities" },
];

export const TERM = {
  academicYear: 2027,
  number: 1,
  name: "Term 1",
  startDate: "2027-01-14",
  endDate: "2027-03-27",
};

export const PERIODS = [
  { name: "Period 1", sortOrder: 1, startTime: "07:45", endTime: "08:40", isTeaching: true },
  { name: "Period 2", sortOrder: 2, startTime: "08:40", endTime: "09:35", isTeaching: true },
  { name: "Period 3", sortOrder: 3, startTime: "09:35", endTime: "10:30", isTeaching: true },
  { name: "Break", sortOrder: 4, startTime: "10:30", endTime: "11:00", isTeaching: false },
  { name: "Period 4", sortOrder: 5, startTime: "11:00", endTime: "11:55", isTeaching: true },
  { name: "Period 5", sortOrder: 6, startTime: "11:55", endTime: "12:50", isTeaching: true },
  { name: "Period 6", sortOrder: 7, startTime: "12:50", endTime: "13:45", isTeaching: true },
  { name: "Period 7", sortOrder: 8, startTime: "13:45", endTime: "14:40", isTeaching: true },
];

export type Person = {
  key: string;
  name: string;
  email: string;
  role: SeedRole;
  username?: string;
};

export function buildSeedPlan() {
  // ── Staff: 1 principal, 1 admin, 2 HODs, 16 teachers = 20 ──
  const staff: Person[] = [
    {
      key: "principal",
      name: "Nomsa Fictionalo (Principal)",
      email: `principal@${STAFF_DOMAIN}`,
      role: "principal",
    },
    { key: "admin", name: "Office Admin Testwana", email: `admin@${STAFF_DOMAIN}`, role: "admin" },
    {
      key: "hod-1",
      name: "Thabo Sampleni (HOD)",
      email: `hod.sciences@${STAFF_DOMAIN}`,
      role: "hod",
    },
    {
      key: "hod-2",
      name: "Lindiwe Mockela (HOD)",
      email: `hod.languages@${STAFF_DOMAIN}`,
      role: "hod",
    },
  ];
  for (let i = 1; i <= 16; i++) {
    const n = name(i + 40);
    staff.push({
      key: `teacher-${i}`,
      name: `${n.first} ${n.last}`,
      email: `teacher${String(i).padStart(2, "0")}@${STAFF_DOMAIN}`,
      role: "teacher",
    });
  }

  // Each subject has two teachers: one for classes 1–3, one for classes 4–6. HODs teach the first
  // half of a subject in their own department. Teachers 13–16 have no timetable (relief pool).
  const subjectTeachers: [string, string][] = [
    ["hod-2", "teacher-1"], // English
    ["teacher-2", "teacher-3"], // isiZulu
    ["hod-1", "teacher-4"], // Mathematics
    ["teacher-5", "teacher-6"], // Life Orientation
    ["teacher-7", "teacher-8"], // Physical Sciences
    ["teacher-9", "teacher-10"], // Life Sciences
    ["teacher-11", "teacher-12"], // Geography
  ];
  const teacherFor = (classIndex: number, subjectIndex: number) =>
    subjectTeachers[subjectIndex][classIndex < 3 ? 0 : 1];

  const classSubjects = CLASSES.flatMap((c, ci) =>
    SUBJECTS.map((s, si) => ({ class: c.name, subject: s.name, teacherKey: teacherFor(ci, si) })),
  );

  // ── Timetable: Latin square. At (day d, period p) class c has subject (p + d + c) mod 7. For a
  // fixed (d, p) every class gets a different subject, and since each teacher teaches exactly one
  // subject, no teacher is ever in two places at once.
  const teaching = PERIODS.filter((p) => p.isTeaching);
  const slots = CLASSES.flatMap((c, ci) =>
    WEEKDAYS.flatMap((day, di) =>
      teaching.map((period, pi) => {
        const si = (pi + di + ci) % SUBJECTS.length;
        return {
          class: c.name,
          subject: SUBJECTS[si].name,
          teacherKey: teacherFor(ci, si),
          day,
          periodSort: period.sortOrder,
        };
      }),
    ),
  );

  // ── Learners: 25 per class = 150, username sign-in with internal-only email (G-03, G-09) ──
  const learners = CLASSES.flatMap((c, ci) =>
    Array.from({ length: 25 }, (_, k) => {
      const i = ci * 25 + k;
      const n = name(i);
      const admissionNumber = `FSH-${String(i + 1).padStart(4, "0")}`;
      const username = `fsh${String(i + 1).padStart(4, "0")}`;
      return {
        admissionNumber,
        firstName: n.first,
        lastName: n.last,
        class: c.name,
        username,
        email: `${username}@${LEARNER_DOMAIN}`,
      };
    }),
  );

  // ── Parents: 120. Parent i is linked to learner i; parents 1–30 also to a sibling (learner 121–150).
  const parents: Person[] = Array.from({ length: 120 }, (_, i) => {
    const n = name(i + 7);
    return {
      key: `parent-${i + 1}`,
      name: `${n.first} ${learners[i].lastName} (parent)`,
      email: `parent${String(i + 1).padStart(3, "0")}@${STAFF_DOMAIN}`,
      role: "parent",
    };
  });
  const relationships = ["Mother", "Father", "Guardian"];
  const guardianLinks = [
    ...parents.map((p, i) => ({
      parentEmail: p.email,
      admissionNumber: learners[i].admissionNumber,
      relationship: relationships[i % 3],
    })),
    ...parents.slice(0, 30).map((p, i) => ({
      parentEmail: p.email,
      admissionNumber: learners[120 + i].admissionNumber,
      relationship: relationships[i % 3],
    })),
  ];

  const learnerPeople: Person[] = learners.map((l) => ({
    key: l.username,
    name: `${l.firstName} ${l.lastName}`,
    email: l.email,
    role: "learner",
    username: l.username,
  }));

  return { staff, parents, learners, learnerPeople, guardianLinks, classSubjects, slots };
}

export type SeedPlan = ReturnType<typeof buildSeedPlan>;

// ── Platform (dev only) ──
// The dev seed's system administrator (G-23): created directly by the seed, never through
// `pnpm system:add-admin` (that script is the only route on a real database).
export const PLATFORM_ADMIN = {
  name: "Fictional Platform Admin",
  email: "platform@fictional.test",
};

// Example integrations register rows (G-25). Informational only: no connector exists for any.
export const INTEGRATION_REGISTER = [
  { name: "SA-SAMS", category: "Learner records", status: "pending" },
  { name: "d6 Connect", category: "Communication", status: "proposed" },
  { name: "Snapplify", category: "LTSM", status: "proposed" },
] as const;
