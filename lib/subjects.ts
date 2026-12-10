import type { HolidayPeriod, Subject, SubjectSlug } from "@/types/database";

export interface SubjectPresentation {
  slug: SubjectSlug;
  code: string;
  formula: string;
  levelFocus: string;
  topics: string[];
}

export const SUBJECT_PRESENTATION: Record<SubjectSlug, SubjectPresentation> = {
  mathematics: {
    slug: "mathematics",
    code: "MTC-456",
    formula: "∫₀^π sin(x) dx = 2",
    levelFocus: "O & A-Level (S.1–S.6)",
    topics: [
      "Calculus & Differentiation",
      "Vectors & Mechanics",
      "Probability & Matrices",
    ],
  },
  biology: {
    slug: "biology",
    code: "BIO-530",
    formula: "6CO₂ + 6H₂O → C₆H₁₂O₆ + 6O₂",
    levelFocus: "O & A-Level (S.1–S.6)",
    topics: [
      "Cellular Respiration",
      "Genetics & Inheritance",
      "Ecology & Practicals",
    ],
  },
  chemistry: {
    slug: "chemistry",
    code: "CHE-525",
    formula: "PV = nRT  |  ΔH = ΣHₚ - ΣHᵣ",
    levelFocus: "O & A-Level (S.1–S.6)",
    topics: [
      "Mole Concept & Titration",
      "Organic Synthesis",
      "Thermochemistry",
    ],
  },
  physics: {
    slug: "physics",
    code: "PHY-510",
    formula: "F = ma  |  E = hf = mc²",
    levelFocus: "O & A-Level (S.1–S.6)",
    topics: [
      "Newtonian Mechanics",
      "Current Electricity",
      "Waves & Modern Physics",
    ],
  },
};

export const DEFAULT_HOLIDAY_PERIOD: HolidayPeriod = {
  id: "default-holiday-period",
  name: "End-of-Year Long Holiday (2026)",
  start_date: "2026-12-01",
  end_date: "2027-01-25",
  base_price_ugx: 35000,
  is_active: true,
};

export const DEFAULT_SUBJECTS: Subject[] = [
  {
    id: "default-mathematics",
    name: "Mathematics",
    slug: "mathematics",
    description:
      "Pure & Applied Mathematics aligned with UNEB O-Level and A-Level syllabi: calculus, vectors, probability, and algebraic proofs.",
  },
  {
    id: "default-biology",
    name: "Biology",
    slug: "biology",
    description:
      "Cellular physiology, genetics, ecology, and practical specimen analysis tailored for Ugandan UNEB holiday revision.",
  },
  {
    id: "default-chemistry",
    name: "Chemistry",
    slug: "chemistry",
    description:
      "Stoichiometry, organic synthesis, thermochemistry, and volumetric titration mastery with worked UNEB past paper drills.",
  },
  {
    id: "default-physics",
    name: "Physics",
    slug: "physics",
    description:
      "Mechanics, electricity, waves, optics, and modern physics taught through structured derivations and lab simulations.",
  },
];
