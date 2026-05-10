export type DisplayState =
  | 'NEW'
  | 'PREPARED_UNPAID'
  | 'READY_TO_PRINT'
  | 'QUEUED'
  | 'PRINTING'
  | 'PRINTED'
  | 'FAILED';

export type Job = {
  id: number;
  original_filename: string;
  status: string;
  page_count?: number | null;
  price_cents?: number | null;
  price_rupees?: number | null;
  created_at: string;
  updated_at: string;
  options?: string | null;
  payment_status: 'NONE' | 'CREATED' | 'PAID' | 'FAILED' | 'REFUNDED' | 'REFUND_PENDING';
  printer_job_status?: string | null;
  display_state: DisplayState;
  printer_name?: string | null;
  printer_public_id?: string | null;
};

export type Printer = {
  id: number;
  printer_id: string;
  name: string;
  status: string;
  paper_capacity?: number | null;
  paper_used?: number | null;
  latitude?: number | null;
  longitude?: number | null;
  location_description?: string | null;
  is_favorite?: boolean;
};

export type PaymentOrder = {
  payment_id: number;
  job_id: number;
  printer_id: number;
  printer_public_id: string;
  amount: number;
  base_amount: number;
  platform_fee: number;
  currency: string;
  razorpay_order_id: string;
  razorpay_key_id: string;
};

export type MultiPaymentOrder = {
  payment_id: number;
  job_ids: number[];
  printer_id: number;
  printer_public_id: string;
  amount: number;
  base_amount: number;
  platform_fee: number;
  currency: string;
  razorpay_order_id: string;
  razorpay_key_id: string;
};

export type JobAnalyze = {
  filename: string;
  mime_type: string | null;
  page_count: number | null;
  price_rupees: number;
  options: string | null;
};

export type PaymentStatusResponse = {
  job_id: number;
  printer_id: number | null;
  payment_status: 'NONE' | 'CREATED' | 'PAID' | 'FAILED' | 'REFUNDED' | 'REFUND_PENDING';
  razorpay_order_id: string | null;
  razorpay_payment_id: string | null;
  printer_job_created: boolean;
  already_paid: boolean;
};

export type Invoice = {
  invoice_number: string;
  payment_id: number;
  job_id: number;
  user_id: number;
  printer_id: number | null;
  amount: number;
  currency: string;
  status: string;
  payment_method?: 'WALLET' | 'RAZORPAY' | string | null;
  created_at: string;
  updated_at: string;
  user_email: string;
  user_full_name: string | null;
  printer_name: string | null;
  printer_public_id: string | null;
  job_original_filename: string | null;
  job_page_count: number | null;
  job_options?: Record<string, any> | null;
};
