// Potongan SELECT yang dipakai berulang (kolom minimum saja).
export const REQ_SELECT =
  'id, title, work_type, status, date_start, date_end, capacity, land_m2, location, requester_id, created_at, requester:profiles!requests_requester_id_fkey(full_name), rt:rt_units(name:label), sawah:farm_fields!requests_field_id_fkey(area_m2)';

export const OB_SELECT =
  'id, status, work_summary, scheduled_at, obligor_id, recipient_id, proposed_by, created_at, fulfilled_at, closed_via, obligor:profiles!obligations_obligor_id_fkey(full_name), recipient:profiles!obligations_recipient_id_fkey(full_name), activity:activities(id, request:requests(title, work_type, rt_id))';

export const REPORT_SELECT =
  'id, category, status, description, created_at, escalated_at, closed_at, reporter:profiles!reports_reporter_id_fkey(full_name), rt:rt_units(name:label)';

export const ACT_SELECT =
  'id, status, scheduled_at, requester_done_at, rt_done_at, request:requests!inner(id, title, work_type, land_area, land_unit, rt_id, requester_id, requester:profiles!requests_requester_id_fkey(full_name))';

export const AUDIT_SELECT = 'id, action, note, created_at, actor:profiles!audit_events_actor_id_fkey(full_name)';

export const OPEN_OB_STATUSES = [
  'recorded', 'awaiting_schedule', 'scheduled', 'in_progress', 'awaiting_confirmation', 'awaiting_payment',
  'compensation_proposed', 'awaiting_party_consent', 'awaiting_recipient_confirmation',
];
