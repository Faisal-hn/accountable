/** API types. Field names stay snake_case to match the JSON API. */

export type OrganizationListItem = {
  id: number;
  name: string;
  website: string | null;
  industry: string | null;
  notes: string | null;
  created_at: string;
  updated_at: string;
  contact_count: number;
  open_deal_count: number;
  open_value: number;
};

export type ContactSummary = {
  id: number;
  name: string;
  email: string | null;
  phone: string | null;
  job_title: string | null;
  organization_id: number | null;
  status: string;
  created_at: string;
  updated_at: string;
};

export type DealSummary = {
  id: number;
  name: string;
  organization_id: number | null;
  main_contact_id: number | null;
  stage: string;
  value: number;
  probability: number;
  close_date: string | null;
  position: number;
  created_at: string;
  updated_at: string;
};

export type OrganizationDetail = {
  id: number;
  name: string;
  website: string | null;
  industry: string | null;
  notes: string | null;
  created_at: string;
  updated_at: string;
  contacts: ContactSummary[];
  deals: DealSummary[];
  open_pipeline_value: number;
  value_won: number;
};

export type OrganizationInput = {
  name: string;
  website?: string | null;
  industry?: string | null;
  notes?: string | null;
};

export type DeletePreview = {
  contact_count: number;
  deal_count: number;
};

export type ContactStatus = "Lead" | "Qualified" | "Customer";

export type ContactListItem = {
  id: number;
  name: string;
  email: string | null;
  phone: string | null;
  job_title: string | null;
  organization_id: number | null;
  organization_name: string | null;
  status: ContactStatus;
  created_at: string;
  updated_at: string;
};

export type ContactDetail = {
  id: number;
  name: string;
  email: string | null;
  phone: string | null;
  job_title: string | null;
  organization_id: number | null;
  organization_name: string | null;
  status: ContactStatus;
  created_at: string;
  updated_at: string;
  deals: DealSummary[];
};

export type ContactInput = {
  name: string;
  email?: string | null;
  phone?: string | null;
  job_title?: string | null;
  organization_id?: number | null;
  status: ContactStatus;
};

export type ContactDeletePreview = {
  deal_count: number;
  activity_count: number;
};

export type DealStage =
  | "New"
  | "Qualified"
  | "Proposal"
  | "Negotiation"
  | "Won"
  | "Lost";

export type DealListItem = {
  id: number;
  name: string;
  organization_id: number | null;
  organization_name: string | null;
  main_contact_id: number | null;
  main_contact_name: string | null;
  stage: DealStage;
  value: number;
  probability: number;
  expected_revenue: number;
  close_date: string | null;
  position: number;
  days_late: number | null;
  probability_set_by_hand: boolean;
  created_at: string;
  updated_at: string;
};

export type DealDetail = DealListItem;

export type DealInput = {
  name: string;
  organization_id: number | null;
  main_contact_id?: number | null;
  stage: DealStage;
  value: number;
  probability: number;
  close_date?: string | null;
};

export type DealDeletePreview = {
  activity_count: number;
  stage_change_count: number;
};

export type DealMoveResponse = {
  deal: DealDetail;
  open_pipeline_value: number;
  open_pipeline_expected: number;
  open_count: number;
  late_count: number;
  columns: Record<string, { value: number; expected_revenue: number }>;
  marked: "won" | "lost" | null;
  close_date: string | null;
  contact_became_customer: boolean;
  contact_name: string | null;
};

export type ActivityType = "Note" | "Call" | "Email";

export type Activity = {
  id: number;
  type: ActivityType;
  description: string;
  occurred_at: string;
  follow_up_date: string | null;
  follow_up_done: boolean;
  contact_id: number | null;
  deal_id: number | null;
  created_at: string;
  updated_at: string;
};

export type ActivityInput = {
  type?: ActivityType;
  description: string;
  occurred_at: string;
  follow_up_date?: string | null;
  follow_up_done?: boolean;
  contact_id?: number | null;
  deal_id?: number | null;
};

export type TimelineEntry = {
  kind: "activity" | "stage_change";
  id: number;
  type: ActivityType | "StageChange";
  description: string;
  at: string;
  follow_up_date: string | null;
  follow_up_done: boolean;
  contact_id: number | null;
  deal_id: number | null;
  deal_name: string | null;
  from_stage?: string;
  to_stage?: string;
  contact_name?: string | null;
  created_at?: string;
  updated_at?: string;
};

export type FollowUpItem = {
  id: number;
  description: string;
  follow_up_date: string;
  follow_up_done: boolean;
  contact_id: number | null;
  deal_id: number | null;
  contact_name: string | null;
  deal_name: string | null;
  overdue: boolean;
  due_today: boolean;
};

export type MonthRevenueBucket = {
  month: string;
  label: string;
  value: number;
};

export type MonthDealsBucket = {
  month: string;
  label: string;
  count: number;
};

export type FunnelStage = {
  stage: string;
  value: number;
  count: number;
  expected_revenue: number;
};

export type DashboardPayload = {
  revenue_won: number;
  deals_won: number;
  open_pipeline_value: number;
  open_count: number;
  expected_revenue: number;
  revenue_by_month: MonthRevenueBucket[];
  deals_by_month: MonthDealsBucket[];
  funnel: FunnelStage[];
  follow_ups: FollowUpItem[];
  recent_activity: TimelineEntry[];
};

export type MetaPayload = {
  today: string;
  stages: { name: string; probability: number }[];
};
