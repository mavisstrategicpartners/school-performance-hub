// The fictional seed school, as plain data. Pure and deterministic (no database, no randomness),
// so it can be unit-tested and every run plans exactly the same records.
// FICTIONAL ONLY: invented names, reserved test domains (.test, .internal).
// The one exception to "every run plans the same": learner early-warning data is dated relative to
// the day the seed runs (buildEarlyWarningPlan takes `now`).

import { addDays, localDate } from "../src/lib/dates";
import { RISK_WINDOW_DAYS } from "../src/server/services/risk";

export const SEED_SCHOOL = {
  name: "Umthombo High School",
  slug: "umthombo-high",
  type: "PUBLIC" as const,
};
export const SEED_MARKER = JSON.stringify({ seededBy: "prisma/seed.mts", fictional: true });
const STAFF_DOMAIN = "umthombo-high.test";
const LEARNER_DOMAIN = `learners.${SEED_SCHOOL.slug}.internal`; // G-09: never delivered

export const WEEKDAYS = ["MONDAY", "TUESDAY", "WEDNESDAY", "THURSDAY", "FRIDAY"] as const;
export type SeedRole = "principal" | "admin" | "hod" | "teacher" | "parent" | "learner";

// Invented people with ordinary South African names (isiZulu, isiXhosa, Sesotho, Setswana,
// Afrikaans, English, Indian South African). Any match with a real person is coincidental.
const FIRST = [
  "Ayanda",
  "Bongani",
  "Lerato",
  "Thabo",
  "Zanele",
  "Pieter",
  "Anika",
  "Sipho",
  "Nomvula",
  "Kagiso",
  "Refilwe",
  "Mpho",
  "Lindiwe",
  "Ruan",
  "Chantelle",
  "Tshepo",
  "Naledi",
  "Sibusiso",
  "Thandeka",
  "Lwazi",
  "Busisiwe",
  "Neo",
  "Keabetswe",
  "Siyabonga",
  "Andile",
  "Nokuthula",
  "Priya",
  "Elmarie",
  "Kayla",
  "Ethan",
  "Aphiwe",
  "Unathi",
  "Lutho",
  "Onalenna",
  "Tumelo",
  "Palesa",
  "Vusi",
  "Hendrik",
  "Megan",
  "Kamogelo",
];
const LAST = [
  "Mokoena",
  "Dlamini",
  "Nkosi",
  "Khumalo",
  "Ndlovu",
  "van Wyk",
  "Botha",
  "Naidoo",
  "Mahlangu",
  "Zungu",
  "Mthembu",
  "Sithole",
  "Molefe",
  "Mabaso",
  "Pillay",
  "Nel",
  "du Plessis",
  "Mbatha",
  "Ngcobo",
  "Radebe",
  "Masilela",
  "Ntuli",
  "Petersen",
  "Jacobs",
  "Mokwena",
  "Tau",
  "Mosia",
  "Baloyi",
  "Shabalala",
  "Mqhayi",
];
// Indian South African families get first names to match their surname.
const INDIAN_SURNAMES = new Set(["Naidoo", "Pillay"]);
const INDIAN_FIRST = [
  "Kavish",
  "Riyaan",
  "Ananya",
  "Deshan",
  "Nikita",
  "Yashvir",
  "Shreya",
  "Keshia",
];
const firstFor = (i: number, last: string) =>
  INDIAN_SURNAMES.has(last) ? INDIAN_FIRST[i % INDIAN_FIRST.length] : FIRST[i % FIRST.length];
// Surnames step by 7 (coprime with 30) so neighbouring learners don't share one.
const name = (i: number) => {
  const last = LAST[(i * 7 + Math.floor(i / FIRST.length)) % LAST.length];
  return { first: firstFor(i, last), last };
};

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

// The demo term: running now (late Oct 2026), so "Today's lessons" and pacing have data in a
// demo. Dates approximate the 2026 public-school calendar. It reuses the 2027 classes and the
// same timetable as Term 1 2027.
export const DEMO_TERM = {
  academicYear: 2026,
  number: 4,
  name: "Term 4",
  startDate: "2026-10-13",
  endDate: "2026-12-09",
};
export const TERMS = [DEMO_TERM, TERM];

// Lessons before this date (the Friday of week 2) are already marked in the demo history.
export const DEMO_HISTORY_THROUGH = "2026-10-23";

// CAPS-style Term 4 work schedule, one topic per week for weeks 1–6 (exams follow). Senior Phase
// (Grades 7–9) and FET (Grades 10–12) differ; grades in a phase share titles. Invented summaries
// in the CAPS shape, not the official ATP.
export const CURRICULUM: Record<string, { senior: string[]; fet: string[] }> = {
  "English Home Language": {
    senior: [
      "Novel study: plot and character",
      "Poetry: figurative language",
      "Transactional writing: formal letter",
      "Language: active and passive voice",
      "Short stories: theme and setting",
      "Revision: comprehension and summary",
    ],
    fet: [
      "Novel: themes and contextual questions",
      "Poetry: unseen poem analysis",
      "Transactional writing: formal letter and CV",
      "Critical language awareness",
      "Argumentative essay",
      "Exam revision: Paper 1",
    ],
  },
  "isiZulu First Additional Language": {
    senior: [
      "Short stories: reading and comprehension",
      "Poetry: imagery and sound devices",
      "Writing: friendly letter",
      "Language: noun classes and concords",
      "Oral: prepared speech",
      "Revision: comprehension and summary",
    ],
    fet: [
      "Novel: character and conflict",
      "Poetry: themes and tone",
      "Writing: formal letter",
      "Language: tenses and moods",
      "Oral: unprepared speech",
      "Exam revision: Paper 1",
    ],
  },
  Mathematics: {
    senior: [
      "Transformation geometry",
      "Geometry of 3D objects",
      "Data handling: collecting and organising data",
      "Data handling: representing and interpreting data",
      "Probability",
      "Revision: algebraic expressions and equations",
    ],
    fet: [
      "Statistics: measures of central tendency",
      "Statistics: measures of dispersion",
      "Probability: Venn diagrams",
      "Probability: tree diagrams and contingency tables",
      "Finance: growth and decay",
      "Exam revision: Papers 1 and 2",
    ],
  },
  "Life Orientation": {
    senior: [
      "Study skills and exam preparation",
      "Goal setting and self-concept",
      "Community service project",
      "Physical education: recreational activities",
      "Health: substance abuse",
      "Constitutional rights and responsibilities",
    ],
    fet: [
      "Study skills and exam preparation",
      "Careers: subject choices and study funding",
      "Social and environmental responsibility",
      "Physical education: fitness programme",
      "Health: lifestyle diseases",
      "Democracy and human rights",
    ],
  },
  "Physical Sciences": {
    senior: [
      "The solar system",
      "Earth's position and the seasons",
      "The Moon and tides",
      "Space exploration",
      "Revision: electric circuits",
      "Revision: matter and materials",
    ],
    fet: [
      "Chemical change: reaction rates",
      "Chemical equilibrium",
      "Acids and bases",
      "Redox reactions",
      "Electrochemical cells",
      "Exam revision: Paper 2 (chemistry)",
    ],
  },
  "Life Sciences": {
    senior: [
      "Ecosystems and food webs",
      "Biodiversity and classification",
      "Photosynthesis and respiration",
      "Human impact on the environment",
      "Variation and natural selection",
      "Revision: cells and systems",
    ],
    fet: [
      "Human impact: water and food security",
      "Biodiversity loss and conservation",
      "Population ecology",
      "Evolution by natural selection",
      "Human evolution",
      "Exam revision: Paper 1",
    ],
  },
  Geography: {
    senior: [
      "Map skills: scale and direction",
      "Climate regions of South Africa",
      "Population growth and movement",
      "Settlement: rural and urban",
      "Natural resources and conservation",
      "Revision: map work",
    ],
    fet: [
      "Mapwork: topographic map interpretation",
      "Geographical information systems (GIS)",
      "Settlement: urban structure",
      "Economic geography of South Africa",
      "Development geography",
      "Exam revision: climate and geomorphology",
    ],
  },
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
      name: "Thabo Mokoena",
      email: `principal@${STAFF_DOMAIN}`,
      role: "principal",
    },
    { key: "admin", name: "Zanele Mahlangu", email: `admin@${STAFF_DOMAIN}`, role: "admin" },
    {
      key: "hod-1",
      name: "Precious Dlamini",
      email: `hod.sciences@${STAFF_DOMAIN}`,
      role: "hod",
    },
    {
      key: "hod-2",
      name: "Johan van Wyk",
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
      const admissionNumber = `UMH-${String(i + 1).padStart(4, "0")}`;
      const username = `umh${String(i + 1).padStart(4, "0")}`;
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
    const lastName = learners[i].lastName;
    return {
      key: `parent-${i + 1}`,
      name: `${firstFor(i + 7, lastName)} ${lastName}`,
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

// ── Curriculum (demo term) ──

const DAY_MS = 86_400_000;
const utc = (iso: string) => new Date(`${iso}T00:00:00.000Z`);
const iso = (d: Date) => d.toISOString().slice(0, 10);

// How many topics each class-subject has covered by the end of week 2. Cycles so every teacher
// with three classes shows a mix of Behind (0, 1), On pace (2, 3) and Ahead (4).
const COVERED = [2, 3, 1, 4, 2, 0];
const MISSED_REASONS = ["load_shedding", "school_event", "absent"] as const;

// School days of the demo term up to the end of the history, with their timetable weekday.
function historyDays() {
  const days: { date: string; day: (typeof WEEKDAYS)[number] }[] = [];
  for (
    let d = utc(DEMO_TERM.startDate);
    d <= utc(DEMO_HISTORY_THROUGH);
    d = new Date(d.getTime() + DAY_MS)
  ) {
    const wd = d.getUTCDay();
    if (wd >= 1 && wd <= 5) days.push({ date: iso(d), day: WEEKDAYS[wd - 1] });
  }
  return days;
}

export function buildCurriculumPlan(plan: SeedPlan) {
  const topics = GRADES.flatMap((g) =>
    SUBJECTS.flatMap((s) =>
      CURRICULUM[s.name][g.sortOrder <= 9 ? "senior" : "fet"].map((title, w) => ({
        grade: g.name,
        subject: s.name,
        week: w + 1,
        title,
      })),
    ),
  );

  const days = historyDays();

  // For each class-subject, its lessons in date order. Topics are marked done on every second
  // lesson; classes that are behind also have one lesson marked not done, recovered later.
  const records = CLASSES.flatMap((c, ci) =>
    SUBJECTS.flatMap((s, si) => {
      const lessons = days.flatMap(({ date, day }) =>
        plan.slots
          .filter((sl) => sl.class === c.name && sl.subject === s.name && sl.day === day)
          .map((sl) => ({ date, day, periodSort: sl.periodSort, teacherKey: sl.teacherKey })),
      );
      const covered = COVERED[(ci + si) % COVERED.length];
      const done = Array.from({ length: covered }, (_, i) => ({
        ...lessons[i * 2],
        class: c.name,
        subject: s.name,
        grade: c.grade,
        status: "done" as const,
        topicWeek: i + 1,
      }));
      const missed =
        covered < 2
          ? [
              {
                ...lessons[1],
                class: c.name,
                subject: s.name,
                grade: c.grade,
                status: "not_done" as const,
                reason: MISSED_REASONS[(ci + si) % MISSED_REASONS.length],
                recoveryDate: lessons[3].date,
              },
            ]
          : [];
      return [...done, ...missed];
    }),
  );

  return { topics, records };
}

// One demo thread on a red class (Mathematics 10A has nothing done by week 3), so the HOD and the
// teacher see a conversation on first sign-in. The seed writes it only into a school with no
// pacing notes yet. Times are fixed so the thread keeps its order.
export const DEMO_PACING_NOTES = [
  {
    class: "10A",
    subject: "Mathematics",
    week: 3,
    kind: "comment",
    authorKey: "hod-1",
    body: "10A hasn't started the term's topics yet. What happened, and what support do you need to catch up?",
    createdAt: "2026-10-26T11:00:00.000Z",
  },
  {
    class: "10A",
    subject: "Mathematics",
    week: 3,
    kind: "response",
    authorKey: "teacher-4",
    body: "Load shedding took two lessons in week 1. I'm running an extra lesson on Thursday afternoon to catch up.",
    createdAt: "2026-10-26T13:30:00.000Z",
  },
] as const;

// ── Learner early warning: relative to the day the seed runs ──
// The register for every weekday in the EARLY_WARNING_DAYS calendar days up to yesterday (school
// time), and some missed work, so each class shows red, amber and green learners
// (src/server/services/risk.ts) whenever the seed last ran. Unlike the lesson records
// (DEMO_HISTORY_THROUGH, fixed so pacing stays on term weeks 1–2), this moves with the clock:
// re-run `pnpm db:seed` before a demo to bring it up to date.
//
// Patterns depend on a learner's place in their class (0–24) and on the date itself (a weekday
// count from a fixed Monday), never on the run, so a later run adds new days with the same rates
// and never changes or contradicts the days already written.
export const EARLY_WARNING_DAYS = 14; // always 10 weekdays
const SEED_TIMEZONE = "Africa/Johannesburg"; // School.timezone default
const WEEKDAY_EPOCH = "2026-01-05"; // a Monday
const ABSENT_EVERY: Record<number, number> = { 0: 3, 1: 5 }; // ~33% absent (red), 20% (amber)
const LATE_EVERY: Record<number, number> = { 5: 4 };
// Missed work is a count over the risk window, so it is planned across the part of the window
// before today (27 days, 19–20 weekdays): one piece due every 4 weekdays always gives 4–5 (red),
// every 8 gives 2–3 (amber), every 20 at most 1.
const MISSED_WORK_EVERY: Record<number, number> = { 0: 20, 2: 8, 3: 4 };

// Weekdays since WEEKDAY_EPOCH: the same number for a date on every run.
export function weekdayNumber(date: string) {
  const days = (utc(date).getTime() - utc(WEEKDAY_EPOCH).getTime()) / DAY_MS;
  return Math.floor(days / 7) * 5 + (days % 7);
}

/** Weekdays in the `length` calendar days ending yesterday, in the school's timezone. */
export function earlyWarningDays(now = new Date(), length = EARLY_WARNING_DAYS) {
  const yesterday = addDays(localDate(SEED_TIMEZONE, now), -1);
  return Array.from({ length }, (_, i) => addDays(yesterday, i - length + 1)).filter((d) => {
    const wd = utc(d).getUTCDay();
    return wd >= 1 && wd <= 5;
  });
}

export function buildEarlyWarningPlan(plan: SeedPlan, now = new Date()) {
  const days = earlyWarningDays(now);
  const workDays = earlyWarningDays(now, RISK_WINDOW_DAYS - 1);
  // The register is taken by the class's English teacher; missed work by its Mathematics teacher.
  const teacherOf = (cls: string, subject: string) =>
    plan.classSubjects.find((cs) => cs.class === cls && cs.subject === subject)!.teacherKey;
  const every = (rule: Record<number, number>, place: number, date: string) =>
    !!rule[place] && weekdayNumber(date) % rule[place] === 0;

  const attendance = plan.learners.flatMap((l, i) =>
    days.map((date) => ({
      admissionNumber: l.admissionNumber,
      date,
      status: every(ABSENT_EVERY, i % 25, date)
        ? ("absent" as const)
        : every(LATE_EVERY, i % 25, date)
          ? ("late" as const)
          : ("present" as const),
      teacherKey: teacherOf(l.class, "English Home Language"),
    })),
  );
  const missedWork = plan.learners.flatMap((l, i) =>
    workDays
      .filter((date) => every(MISSED_WORK_EVERY, i % 25, date))
      .map((date) => ({
        admissionNumber: l.admissionNumber,
        class: l.class,
        subject: "Mathematics",
        title: "Maths homework",
        dueDate: date,
        teacherKey: teacherOf(l.class, "Mathematics"),
      })),
  );
  return { days, attendance, missedWork, referral: demoReferral(days) };
}

// One referral on a red learner in 10A, opened at the start of the window and due three weekdays
// before its end, so it is already overdue and the Principal sees an escalation. Written only into
// a school with no referrals yet.
function demoReferral(days: string[]) {
  const at = (date: string, time: string) => `${date}T${time}:00.000Z`;
  return {
    class: "10A",
    placeInClass: 0,
    ownerKey: "teacher-1",
    reason: "Absent several days in the last two weeks, and maths homework outstanding.",
    dueDate: days[days.length - 3],
    createdAt: at(days[0], "10:00"),
    entries: [
      {
        kind: "parent_contact" as const,
        body: "Phoned the learner's mother. She says transport has been unreliable.",
        createdAt: at(days[0], "11:00"),
      },
      {
        kind: "action" as const,
        body: "Asked the class teacher to check in each morning this week.",
        createdAt: at(days[2], "06:00"),
      },
    ],
  };
}

// ── Parent portal (week 9) ──
// Demo notices and one consent form, published by the Principal. Written only into a school with
// none of each (they have no natural key); published at the time the seed runs.
export const DEMO_NOTICES = [
  {
    title: "Sports day on Friday",
    body: "Sports day is this Friday from 08:00. Learners wear their house colours and bring water and a hat. School ends at 13:00.",
    audience: "school",
    grade: null,
    requiresAck: true,
  },
  {
    title: "Grade 10 subject choices",
    body: "Grade 10 parents: the subject-choice evening is next Wednesday at 18:00 in the hall. Please bring your child's latest report.",
    audience: "parents",
    grade: "Grade 10",
    requiresAck: false,
  },
  {
    title: "Staff briefing moved",
    body: "Monday's staff briefing moves to 07:15 in the staffroom.",
    audience: "staff",
    grade: null,
    requiresAck: false,
  },
] as const;

// Meeting times on the next two weekdays after the seed runs (school time), for teacher-1 (English,
// Grades 10–12) and hod-1 (Mathematics, Grades 7–9), so parents in both phases can book in a demo.
// Written only when the school has no upcoming slots.
export const DEMO_SLOT_STAFF = ["teacher-1", "hod-1"] as const;
export const DEMO_SLOT_TIMES = [
  ["14:00", "14:15"],
  ["14:15", "14:30"],
  ["14:30", "14:45"],
] as const;

export function demoSlotDates(now = new Date()) {
  const dates: string[] = [];
  let d = localDate(SEED_TIMEZONE, now);
  while (dates.length < 2) {
    d = addDays(d, 1);
    const wd = utc(d).getUTCDay();
    if (wd >= 1 && wd <= 5) dates.push(d);
  }
  return dates;
}

export const DEMO_CONSENT_REQUEST = {
  title: "Grade 10 museum excursion",
  body: "Grade 10 will visit the Origins Centre next month. The bus leaves at 08:00 and returns by 14:00. There is no cost. Please say whether your child may attend.",
  grade: "Grade 10",
};

// ── Platform (dev only) ──
// The dev seed's system administrator (G-23): created directly by the seed, never through
// `pnpm system:add-admin` (that script is the only route on a real database).
export const PLATFORM_ADMIN = {
  name: "Naledi Khumalo",
  email: "platform@umthombo-high.test",
};

// Example integrations register rows (G-25). Informational only: no connector exists for any.
export const INTEGRATION_REGISTER = [
  { name: "SA-SAMS", category: "Learner records", status: "pending" },
  { name: "d6 Connect", category: "Communication", status: "proposed" },
  { name: "Snapplify", category: "LTSM", status: "proposed" },
] as const;
