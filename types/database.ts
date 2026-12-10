export type UserRole = "student" | "teacher" | "admin";

export type SubjectSlug = "mathematics" | "biology" | "chemistry" | "physics";

export type SubscriptionStatus = "active" | "expired";

export type TransactionStatus = "pending" | "successful" | "failed";

export type MobileNetwork = "MTN" | "AIRTEL";

export interface Profile {
  id: string;
  email?: string;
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

export interface Lesson {
  id: string;
  subject_id: string;
  teacher_id: string;
  title: string;
  description: string;
  video_url: string | null;
  pdf_url: string | null;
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
  meeting_url: string;
  scheduled_at: string;
  duration_minutes: number;
  created_at: string;
  updated_at: string;
}
