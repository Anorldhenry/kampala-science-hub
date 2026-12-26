export type UserRole = "student" | "teacher" | "admin";

export type SubjectSlug = "mathematics" | "biology" | "chemistry" | "physics";

export type SubscriptionStatus = "active" | "expired";

export type TransactionStatus = "pending" | "successful" | "failed";

export type MobileNetwork = "MTN" | "AIRTEL";

export interface Profile {
  id: string;
  email?: string;
  username?: string | null;
  full_name: string;
  role: UserRole;
  phone_number: string | null;
  created_at: string;
  updated_at: string;
}

export interface HolidayPeriod {
  id: string;
  name: string;
  start_date: string;
  end_date: string;
  base_price_ugx: number;
  discount_2_percent: number;
  discount_3_percent: number;
  discount_4_percent: number;
  is_active: boolean;
  created_at?: string;
  updated_at?: string;
}

export interface Subject {
  id: string;
  name: string;
  slug: SubjectSlug;
  description: string;
  created_at?: string;
}

export interface Subscription {
  id: string;
  student_id: string;
  subject_id: string;
  holiday_period_id: string;
  transaction_id: string | null;
  status: SubscriptionStatus;
  created_at: string;
  updated_at: string;
}

export interface Transaction {
  id: string;
  student_id: string;
  holiday_period_id: string;
  tx_ref: string;
  flw_tx_id: string | null;
  amount_ugx: number;
  network: MobileNetwork;
  phone_number: string;
  subject_ids: string[];
  status: TransactionStatus;
  created_at: string;
  updated_at: string;
}

export type ClassLevel = "A-Level" | "S.5" | "S.6";

export interface Lesson {
  id: string;
  subject_id: string;
  teacher_id: string;
  title: string;
  description: string;
  class_level: ClassLevel;
  unit_name: string;
  is_free_preview: boolean;
  video_url: string | null;
  video_size_bytes?: number | null;
  pdf_url: string | null;
  pdf_size_bytes?: number | null;
  topic_order: number;
  is_published: boolean;
  created_at: string;
  updated_at: string;
}

export interface LiveSession {
  id: string;
  subject_id: string;
  teacher_id: string;
  holiday_period_id: string | null;
  title: string;
  class_level: ClassLevel;
  meeting_url: string;
  scheduled_at: string;
  duration_minutes: number;
  created_at: string;
  updated_at: string;
}

export interface LessonQuestion {
  id: string;
  lesson_id: string;
  student_id: string;
  student_name: string;
  question_text: string;
  answer_text: string | null;
  answered_by_name: string | null;
  answered_at: string | null;
  created_at: string;
}

export interface StudentQuizQuestion {
  id: string;
  lesson_id: string;
  question: string;
  options: string[];
  question_order: number;
}

export interface TeacherQuizQuestion extends StudentQuizQuestion {
  correct_option_index: number;
  explanation: string;
}

export interface QuizAttemptSummary {
  lesson_id: string;
  score: number;
  total_questions: number;
  created_at: string;
}

export interface PublicFreePreview {
  id: string;
  subject_id: string;
  subject_slug: SubjectSlug;
  subject_name: string;
  title: string;
  description: string;
  class_level: ClassLevel;
  unit_name: string;
  has_video: boolean;
  video_size_bytes?: number | null;
  has_pdf: boolean;
  pdf_size_bytes?: number | null;
  teacher_name: string;
}

export interface AdminAuditLog {
  id: string;
  actor_id: string | null;
  actor_name: string;
  action: string;
  target_type: string;
  target_id: string | null;
  summary: string;
  metadata: Record<string, unknown>;
  created_at: string;
}
