export interface QuizAnswerKeyItem {
  id: string;
  correct_option_index: number;
  explanation: string;
}

export interface GradedQuizQuestionResult {
  questionId: string;
  selectedIndex: number | null;
  correctIndex: number;
  isCorrect: boolean;
  explanation: string;
}

export interface GradedQuizResult {
  score: number;
  totalQuestions: number;
  percentage: number;
  results: GradedQuizQuestionResult[];
}

/**
 * Pure server-side MCQ grader: compares a student's submitted option map
 * (`{ [questionId]: optionIndex }`) against authoritative DB answer keys.
 */
export function gradeLessonQuiz(
  questions: readonly QuizAnswerKeyItem[],
  submittedAnswers: Record<string, unknown>
): GradedQuizResult {
  if (questions.length === 0) {
    throw new Error("Quiz has no questions to grade.");
  }

  let score = 0;
  const results: GradedQuizQuestionResult[] = questions.map((q) => {
    const rawSelection = submittedAnswers[q.id];
    const selectedIndex =
      typeof rawSelection === "number" &&
      Number.isInteger(rawSelection) &&
      rawSelection >= 0 &&
      rawSelection <= 3
        ? rawSelection
        : null;

    const isCorrect =
      selectedIndex !== null && selectedIndex === q.correct_option_index;
    if (isCorrect) {
      score += 1;
    }

    return {
      questionId: q.id,
      selectedIndex,
      correctIndex: q.correct_option_index,
      isCorrect,
      explanation: q.explanation,
    };
  });

  const percentage = Math.round((score / questions.length) * 100);

  return {
    score,
    totalQuestions: questions.length,
    percentage,
    results,
  };
}
