// Curated reading plans — static definitions shared by web and future mobile apps.
// Each plan defines a sequence of daily reading ranges by verse_key or juz.

export type PlanSegment =
    | { kind: "juz"; juz: number; label: string }
    | { kind: "surah"; surah: number; label: string }
    | { kind: "range"; from: string; to: string; label: string }; // "2:255" .. "2:257"

export interface ReadingPlan {
    id: string;
    name: string;
    duration_days: number;
    blurb: string;
    emoji: string;
    days: PlanSegment[];
}

// Helper: build a 30-day "1 Juz per day" plan
const thirtyJuzPlan: ReadingPlan = {
    id: "30-day-juz",
    name: "Complete Quran in 30 days",
    duration_days: 30,
    blurb: "One Juz per day — the classic monthly completion, often paired with Ramadan.",
    emoji: "🌙",
    days: Array.from({ length: 30 }, (_, i) => ({
        kind: "juz" as const,
        juz: i + 1,
        label: `Juz ${i + 1}`,
    })),
};

// "1 Juz per week" — 30-week plan for steady-paced readers
const thirtyWeekJuzPlan: ReadingPlan = {
    id: "30-week-juz",
    name: "One Juz per week",
    // 30 readings (one per week) spread over 210 days; progress counts readings, not days.
    duration_days: 210, // 30 weeks × 7 days
    blurb: "Steady, sustainable: one Juz per week, 30 weekly readings across seven months.",
    emoji: "📅",
    days: Array.from({ length: 30 }, (_, i) => ({
        kind: "juz" as const,
        juz: i + 1,
        label: `Week ${i + 1}: Juz ${i + 1}`,
    })),
};

// "Surah-a-day": the last 60 surahs, Ar-Rahman (55) to An-Nas (114), which span Juz 27 to 30.
// The id and day count stay the same so saved progress still lines up.
const shortSurahsPlan: ReadingPlan = {
    id: "short-surahs-60",
    name: "60 short Surahs (Ar-Rahman to An-Nas)",
    duration_days: 60,
    blurb: "One surah a day from Ar-Rahman to An-Nas, the last 60 surahs (Juz 27 to 30). Good for families with children.",
    emoji: "✨",
    days: Array.from({ length: 60 }, (_, i) => {
        // Starts from Surah 55 (Ar-Rahman) through 114
        const surah = 55 + i;
        return { kind: "surah" as const, surah, label: `Surah ${surah}` };
    }),
};

// Ramadan — 30 days × 1 Juz (same as 30-day, but framed for Ramadan)
const ramadanPlan: ReadingPlan = {
    id: "ramadan",
    name: "Ramadan: 1 Juz per day",
    duration_days: 30,
    blurb: "Complete the Quran over the blessed month, one Juz each day.",
    emoji: "🌙",
    days: Array.from({ length: 30 }, (_, i) => ({
        kind: "juz" as const,
        juz: i + 1,
        label: `Night ${i + 1}: Juz ${i + 1}`,
    })),
};

const yasinWeekPlan: ReadingPlan = {
    id: "yasin-week",
    name: "Surah Ya-Sin week",
    duration_days: 7,
    blurb: "A calm seven-day path through Surah Ya-Sin with smaller sections for reflection.",
    emoji: "🌿",
    days: [
        { kind: "range", from: "36:1", to: "36:12", label: "Day 1: The wise Quran" },
        { kind: "range", from: "36:13", to: "36:29", label: "Day 2: The people of the town" },
        { kind: "range", from: "36:30", to: "36:40", label: "Day 3: Signs in creation" },
        { kind: "range", from: "36:41", to: "36:50", label: "Day 4: Ships, mercy, and warnings" },
        { kind: "range", from: "36:51", to: "36:60", label: "Day 5: Resurrection and accountability" },
        { kind: "range", from: "36:61", to: "36:70", label: "Day 6: Worship the straight path" },
        { kind: "range", from: "36:71", to: "36:83", label: "Day 7: Dominion belongs to Allah" },
    ],
};

const juzAmmaBeginnerPlan: ReadingPlan = {
    id: "juz-amma-beginner",
    name: "Juz Amma beginner plan",
    duration_days: 21,
    blurb: "Read the shortest surahs first, then move steadily through Juz Amma.",
    emoji: "🌱",
    days: [
        { kind: "surah", surah: 114, label: "An-Nas" },
        { kind: "surah", surah: 113, label: "Al-Falaq" },
        { kind: "surah", surah: 112, label: "Al-Ikhlas" },
        { kind: "surah", surah: 111, label: "Al-Masad" },
        { kind: "surah", surah: 110, label: "An-Nasr" },
        { kind: "surah", surah: 109, label: "Al-Kafirun" },
        { kind: "surah", surah: 108, label: "Al-Kawthar" },
        { kind: "surah", surah: 107, label: "Al-Ma'un" },
        { kind: "surah", surah: 106, label: "Quraysh" },
        { kind: "surah", surah: 105, label: "Al-Fil" },
        { kind: "range", from: "102:1", to: "104:9", label: "At-Takathur through Al-Humazah" },
        { kind: "range", from: "99:1", to: "101:11", label: "Az-Zalzalah through Al-Qari'ah" },
        { kind: "range", from: "96:1", to: "98:8", label: "Al-'Alaq through Al-Bayyinah" },
        { kind: "range", from: "93:1", to: "95:8", label: "Ad-Duha through At-Tin" },
        { kind: "range", from: "90:1", to: "92:21", label: "Al-Balad through Al-Layl" },
        { kind: "range", from: "87:1", to: "89:30", label: "Al-A'la through Al-Fajr" },
        { kind: "range", from: "84:1", to: "86:17", label: "Al-Inshiqaq through At-Tariq" },
        { kind: "range", from: "81:1", to: "83:36", label: "At-Takwir through Al-Mutaffifin" },
        { kind: "range", from: "78:1", to: "80:42", label: "An-Naba through Abasa" },
        { kind: "range", from: "78:1", to: "114:6", label: "Review Juz Amma" },
        { kind: "range", from: "112:1", to: "114:6", label: "Close with the protecting surahs" },
    ],
};

// Half-Quran in a week: Juz 1-15 (1:1 to 18:74, Madani mushaf pages 1-301) in 7 parts of 41-45 pages.
// Split points come from Quran.com page numbers, moved to a surah start where one was within two pages.
const sevenDayHalfPlan: ReadingPlan = {
    id: "7-day-half",
    name: "First half in 7 days",
    duration_days: 7,
    blurb: "For retreats or i'tikaf: Juz 1 to 15 (up to Al-Kahf 18:74) across 7 days, about 43 pages a day.",
    emoji: "🏔️",
    days: [
        { kind: "range", from: "1:1", to: "2:259", label: "Day 1: Al-Fatihah to Al-Baqarah 259" },
        { kind: "range", from: "2:260", to: "4:51", label: "Day 2: Al-Baqarah 260 to An-Nisa 51" },
        { kind: "range", from: "4:52", to: "5:120", label: "Day 3: An-Nisa 52 to the end of Al-Ma'idah" },
        { kind: "range", from: "6:1", to: "7:170", label: "Day 4: Al-An'am to Al-A'raf 170" },
        { kind: "range", from: "7:171", to: "10:61", label: "Day 5: Al-A'raf 171 to Yunus 61" },
        { kind: "range", from: "10:62", to: "14:24", label: "Day 6: Yunus 62 to Ibrahim 24" },
        { kind: "range", from: "14:25", to: "18:74", label: "Day 7: Ibrahim 25 to Al-Kahf 74 (end of Juz 15)" },
    ],
};

// Highlight verses — 30 days of "greatest ayahs"
const fortyGreatestPlan: ReadingPlan = {
    id: "40-greatest-ayahs",
    name: "40 Essential Verses",
    duration_days: 40,
    blurb: "Forty days, forty pivotal ayahs — each with a moment to pause and reflect.",
    emoji: "💎",
    days: [
        { kind: "range", from: "1:1", to: "1:7", label: "Al-Fatihah in full" },
        { kind: "range", from: "2:255", to: "2:255", label: "Ayat al-Kursi (2:255)" },
        { kind: "range", from: "2:286", to: "2:286", label: "Last ayah of Baqarah (2:286)" },
        { kind: "range", from: "3:8", to: "3:9", label: "Dua of the firm-footed (3:8-9)" },
        { kind: "range", from: "3:190", to: "3:195", label: "Signs for people of understanding (3:190-195)" },
        { kind: "range", from: "4:36", to: "4:36", label: "Rights of kin, neighbors, traveler (4:36)" },
        { kind: "range", from: "6:160", to: "6:160", label: "Multiplied rewards (6:160)" },
        { kind: "range", from: "7:23", to: "7:23", label: "Dua of Adam (7:23)" },
        { kind: "range", from: "7:143", to: "7:143", label: "Moses on Mount Sinai (7:143)" },
        { kind: "range", from: "9:40", to: "9:40", label: "Do not grieve, Allah is with us (9:40)" },
        { kind: "range", from: "11:114", to: "11:114", label: "Good erases bad (11:114)" },
        { kind: "range", from: "13:11", to: "13:11", label: "Allah does not change a people... (13:11)" },
        { kind: "range", from: "13:28", to: "13:28", label: "Hearts find rest in remembrance (13:28)" },
        { kind: "range", from: "14:7", to: "14:7", label: "If you are grateful, I will give you more (14:7)" },
        { kind: "range", from: "17:23", to: "17:24", label: "Treatment of parents (17:23-24)" },
        { kind: "range", from: "17:80", to: "17:80", label: "Dua for an honorable entry and exit (17:80)" },
        { kind: "range", from: "18:10", to: "18:10", label: "Dua of the youth of the Cave (18:10)" },
        { kind: "range", from: "18:46", to: "18:46", label: "Lasting good deeds (18:46)" },
        { kind: "range", from: "19:41", to: "19:50", label: "Story of Ibrahim and his father (19:41-50)" },
        { kind: "range", from: "20:25", to: "20:28", label: "Musa's dua for speech (20:25-28)" },
        { kind: "range", from: "20:114", to: "20:114", label: "Dua for increase in knowledge (20:114)" },
        { kind: "range", from: "21:87", to: "21:87", label: "Dua of Yunus (21:87)" },
        { kind: "range", from: "24:35", to: "24:35", label: "Ayat an-Nur (24:35)" },
        { kind: "range", from: "25:63", to: "25:77", label: "Qualities of servants of the Most Merciful (25:63-77)" },
        { kind: "range", from: "29:69", to: "29:69", label: "Those who strive are guided (29:69)" },
        { kind: "range", from: "31:12", to: "31:19", label: "Advice of Luqman (31:12-19)" },
        { kind: "range", from: "33:35", to: "33:35", label: "Ten qualities of believing men and women (33:35)" },
        { kind: "range", from: "33:70", to: "33:71", label: "Right speech and forgiveness (33:70-71)" },
        { kind: "range", from: "36:1", to: "36:12", label: "Beginning of Ya-Sin" },
        { kind: "range", from: "39:53", to: "39:53", label: "Never despair of Allah's mercy (39:53)" },
        { kind: "range", from: "41:30", to: "41:35", label: "Repel evil with what is better (41:30-35)" },
        { kind: "range", from: "49:12", to: "49:13", label: "Don't backbite (49:12-13)" },
        { kind: "range", from: "55:1", to: "55:13", label: "Opening of Ar-Rahman" },
        { kind: "range", from: "57:20", to: "57:20", label: "Life of this world (57:20)" },
        { kind: "range", from: "59:22", to: "59:24", label: "Closing names of Al-Hashr (59:22-24)" },
        { kind: "range", from: "64:11", to: "64:11", label: "No calamity except by Allah's leave (64:11)" },
        { kind: "range", from: "65:2", to: "65:3", label: "Provision from unexpected places (65:2-3)" },
        { kind: "range", from: "94:1", to: "94:8", label: "Surah Ash-Sharh in full" },
        { kind: "range", from: "112:1", to: "112:4", label: "Surah al-Ikhlas" },
        { kind: "range", from: "113:1", to: "114:6", label: "Al-Falaq and An-Nas (the Mu'awwidhatayn)" },
    ],
};

export const READING_PLANS: ReadingPlan[] = [
    thirtyJuzPlan,
    thirtyWeekJuzPlan,
    shortSurahsPlan,
    ramadanPlan,
    yasinWeekPlan,
    juzAmmaBeginnerPlan,
    sevenDayHalfPlan,
    fortyGreatestPlan,
];

export const getPlanById = (id: string): ReadingPlan | undefined =>
    READING_PLANS.find((p) => p.id === id);
