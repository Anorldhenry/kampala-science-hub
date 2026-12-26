import type {
  ClassLevel,
  HolidayPeriod,
  Subject,
  SubjectSlug,
} from "@/types/database";

export const A_LEVEL_CLASS_LEVELS: {
  value: ClassLevel;
  label: string;
  shortLabel: string;
}[] = [
  { value: "A-Level", label: "S.5 & S.6 (All A-Level)", shortLabel: "S.5 & S.6" },
  { value: "S.5", label: "Senior 5 (S.5)", shortLabel: "S.5" },
  { value: "S.6", label: "Senior 6 (S.6)", shortLabel: "S.6" },
];

export const UNIT_NAME_SUGGESTIONS: string[] = [
  "Pure Math: Calculus & Differential Equations",
  "Applied Math: Vectors & Mechanics",
  "Pure Math: Algebra, Trigonometry & Proofs",
  "Applied Math: Probability & Statistics",
  "Physical Chemistry: Energetics & Equilibria",
  "Organic Chemistry: Synthesis & Mechanisms",
  "Inorganic & Volumetric Analysis",
  "Cellular Physiology & Biochemistry",
  "Genetics, Inheritance & Evolution",
  "Ecology & Specimen Practicals",
  "Newtonian Mechanics & Circular Motion",
  "Current Electricity & Electromagnetism",
  "Waves, Optics & Modern Physics",
];

export interface SubjectSampleBlueprint {
  unitName: string;
  lessonTitle: string;
  classLevel: ClassLevel;
  summary: string;
  workedExampleTitle: string;
  workedSteps: string[];
  sampleMcq: {
    question: string;
    options: string[];
    correctIndex: number;
    explanation: string;
  };
}

export interface SubjectPresentation {
  slug: SubjectSlug;
  code: string;
  formula: string;
  levelFocus: string;
  topics: string[];
  sampleBlueprint: SubjectSampleBlueprint;
}

export const SUBJECT_PRESENTATION: Record<SubjectSlug, SubjectPresentation> = {
  mathematics: {
    slug: "mathematics",
    code: "MTC-425",
    formula: "∫₀^π sin(x) dx = 2",
    levelFocus: "A-Level (S.5–S.6)",
    topics: [
      "Calculus & Differential Equations",
      "Vectors & Mechanics",
      "Probability & Complex Numbers",
    ],
    sampleBlueprint: {
      unitName: "Pure Math: Calculus & Differential Equations",
      lessonTitle: "Integration by Parts & UNEB Paper 1 Applications",
      classLevel: "S.6",
      summary:
        "Master choosing u and dv using the ILATE priority rule, reducing definite integrals cleanly, and avoiding sign errors under UNEB marking schemes.",
      workedExampleTitle: "Worked UNEB P425/1 Example: Evaluate ∫ x·e^(2x) dx",
      workedSteps: [
        "1. Let u = x (so du/dx = 1) and dv/dx = e^(2x) (so v = ½ e^(2x)).",
        "2. Apply ∫ u dv = u·v − ∫ v du = ½ x·e^(2x) − ∫ ½ e^(2x) dx.",
        "3. Integrate the remaining term: = ½ x·e^(2x) − ¼ e^(2x) + C = ¼ e^(2x)(2x − 1) + C.",
      ],
      sampleMcq: {
        question: "What is the derivative of y = ln(3x² + 1) with respect to x?",
        options: [
          "6x / (3x² + 1)",
          "1 / (3x² + 1)",
          "3x / (3x² + 1)",
          "6x · ln(3x² + 1)",
        ],
        correctIndex: 0,
        explanation:
          "Using the chain rule d/dx[ln(f(x))] = f'(x)/f(x), where f(x) = 3x² + 1 and f'(x) = 6x.",
      },
    },
  },
  biology: {
    slug: "biology",
    code: "BIO-530",
    formula: "6CO₂ + 6H₂O → C₆H₁₂O₆ + 6O₂",
    levelFocus: "A-Level (S.5–S.6)",
    topics: [
      "Cellular Respiration & Enzymes",
      "Genetics & Inheritance",
      "Ecology & Practicals",
    ],
    sampleBlueprint: {
      unitName: "Cellular Physiology & Biochemistry",
      lessonTitle: "Oxidative Phosphorylation & ATP Yield Breakdown",
      classLevel: "S.5",
      summary:
        "Trace NADH and FADH₂ through the inner mitochondrial cristae, understand chemiosmosis across the proton gradient, and score full marks on UNEB Paper 2 essays.",
      workedExampleTitle: "Key Exam Checkpoint: Role of Oxygen in Aerobic Respiration",
      workedSteps: [
        "1. Electrons pass down carriers (flavoproteins → ubiquinone → cytochromes) in the cristae.",
        "2. Energy released pumps H⁺ ions into the intermembrane space, driving ATP synthase.",
        "3. Oxygen acts as the terminal electron and proton acceptor, forming metabolic water (½O₂ + 2H⁺ + 2e⁻ → H₂O).",
      ],
      sampleMcq: {
        question:
          "During aerobic respiration in a eukaryotic cell, where does the Krebs (citric acid) cycle occur?",
        options: [
          "Mitochondrial matrix",
          "Cytoplasm (cytosol)",
          "Inner mitochondrial cristae",
          "Chloroplast stroma",
        ],
        correctIndex: 0,
        explanation:
          "Glycolysis occurs in the cytoplasm, the Krebs cycle in the mitochondrial matrix, and oxidative phosphorylation on the cristae.",
      },
    },
  },
  chemistry: {
    slug: "chemistry",
    code: "CHE-525",
    formula: "PV = nRT  |  ΔH = ΣHₚ - ΣHᵣ",
    levelFocus: "A-Level (S.5–S.6)",
    topics: [
      "Physical Equilibria & Kinetics",
      "Organic Synthesis & Mechanisms",
      "Volumetric Titration (P3)",
    ],
    sampleBlueprint: {
      unitName: "Physical Chemistry: Energetics & Equilibria",
      lessonTitle: "Born-Haber Cycles & Buffer pH Calculations",
      classLevel: "S.6",
      summary:
        "Construct step-by-step enthalpy cycles for ionic lattices and solve Henderson–Hasselbalch buffer problems accurately for UNEB Paper 1 and Paper 2.",
      workedExampleTitle: "Worked UNEB P525/2 Step: Acidic Buffer pH",
      workedSteps: [
        "1. For ethanoic acid (pKₐ = 4.76) mixed with sodium ethanoate: pH = pKₐ + log₁₀([Salt]/[Acid]).",
        "2. If [CH₃COO⁻] = 0.20 M and [CH₃COOH] = 0.10 M, ratio = 2.0.",
        "3. pH = 4.76 + log₁₀(2.0) = 4.76 + 0.30 = 5.06.",
      ],
      sampleMcq: {
        question:
          "Which reagent distinguishes ethanal (acetaldehyde) from propanone by forming a brick-red precipitate on warming?",
        options: [
          "Fehling's solution",
          "2,4-Dinitrophenylhydrazine (Brady's reagent)",
          "Iodine in aqueous NaOH",
          "Acidified potassium dichromate(VI)",
        ],
        correctIndex: 0,
        explanation:
          "Fehling's solution oxidizes aliphatic aldehydes (ethanal) to give brick-red Cu₂O, whereas ketones (propanone) do not react.",
      },
    },
  },
  physics: {
    slug: "physics",
    code: "PHY-510",
    formula: "F = ma  |  E = hf = mc²",
    levelFocus: "A-Level (S.5–S.6)",
    topics: [
      "Newtonian Mechanics & Circular Motion",
      "Current Electricity & Fields",
      "Waves & Modern Physics",
    ],
    sampleBlueprint: {
      unitName: "Newtonian Mechanics & Circular Motion",
      lessonTitle: "Conical Pendulum, Banked Tracks & Gravitation",
      classLevel: "S.5",
      summary:
        "Resolve horizontal centripetal components cleanly, derive Kepler's Third Law from Newton's Law of Gravitation, and plot Paper 3 practical error bars.",
      workedExampleTitle: "Worked UNEB P510/1 Derivation: Ideal Banking Angle θ",
      workedSteps: [
        "1. Resolve normal reaction N: vertical N cosθ = mg; horizontal N sinθ = mv² / r.",
        "2. Divide horizontal by vertical: tanθ = v² / (r·g).",
        "3. Notice maximum safe frictionless speed v = √(r·g·tanθ) is independent of vehicle mass.",
      ],
      sampleMcq: {
        question:
          "A satellite orbits Earth in a circular path of radius r. If the orbital radius doubles to 2r, its orbital speed v changes by a factor of:",
        options: ["1 / √2", "1 / 2", "√2", "2"],
        correctIndex: 0,
        explanation:
          "Orbital speed v = √(GM / r), so v is proportional to 1 / √r. Doubling r multiplies v by 1 / √2.",
      },
    },
  },
};

export const DEFAULT_HOLIDAY_PERIOD: HolidayPeriod = {
  id: "default-holiday-period",
  name: "End-of-Year Long Holiday (2026)",
  start_date: "2026-12-01",
  end_date: "2027-01-25",
  base_price_ugx: 35000,
  discount_2_percent: 10,
  discount_3_percent: 15,
  discount_4_percent: 25,
  is_active: true,
};

export const DEFAULT_SUBJECTS: Subject[] = [
  {
    id: "default-mathematics",
    name: "Mathematics",
    slug: "mathematics",
    description:
      "Principal Pure & Applied Mathematics aligned with the UNEB A-Level (S.5–S.6) syllabus: calculus, vectors, mechanics, probability, and algebraic proofs.",
  },
  {
    id: "default-biology",
    name: "Biology",
    slug: "biology",
    description:
      "A-Level cellular physiology, genetics, ecology, and practical specimen analysis tailored for Ugandan UNEB S.5–S.6 holiday revision.",
  },
  {
    id: "default-chemistry",
    name: "Chemistry",
    slug: "chemistry",
    description:
      "A-Level stoichiometry, organic synthesis, physical equilibria, and volumetric titration mastery with worked UNEB S.5–S.6 past paper drills.",
  },
  {
    id: "default-physics",
    name: "Physics",
    slug: "physics",
    description:
      "A-Level mechanics, current electricity, waves, optics, and modern physics taught through structured UNEB derivations and lab simulations.",
  },
];
