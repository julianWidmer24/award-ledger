// Row shapes as returned by Supabase (see supabase/schema.sql).
import type { AreaKey, GoalArea, LevelId, ResourceCategory, ShareKey } from './data';

export interface Profile {
  id: string;
  display_name: string;
  school: string | null;
  avatar_url: string | null;
  friend_code: string;
  birthday: string | null;      // YYYY-MM-DD
  registered_on: string | null; // YYYY-MM-DD
  target_level: LevelId;
  advisor_name: string | null;
  advisor_email: string | null;
  sharing: Partial<Record<ShareKey, boolean>>;
  onboarded_at: string | null;
  created_at: string;
}

export interface Activity {
  id: string;
  user_id: string;
  area: AreaKey;
  name: string;
  validator_name: string | null;
  validator_title: string | null;
  validator_contact: string | null;
  validator_email: string | null;
  archived: boolean;
  created_at: string;
}

export type EntryStatus = 'logged' | 'sent' | 'validated' | 'returned';

export interface Entry {
  id: string;
  user_id: string;
  activity_id: string;
  date: string;
  hours: number;
  description: string | null;
  status: EntryStatus;
  /** The approval decision behind this status; null on a validated entry means self-reported. */
  approval_item_id: string | null;
  created_at: string;
}

export type GoalStatus = 'draft' | 'awaiting' | 'signed' | 'returned';

export interface GoalRevision { v: number; note: string; date: string; text: string }

export interface Goal {
  id: string;
  user_id: string;
  area: GoalArea;
  title: string;
  text: string;
  version: number;
  status: GoalStatus;
  dated: string;
  history: GoalRevision[];
  /** The advisor's decision behind this status; null on a signed goal means self-reported. */
  approval_item_id: string | null;
  updated_at: string;
}

/** An approval request as returned by my_approvals() (see the approvals migration). */
export interface ApprovalItem {
  id: string;
  entry_id: string | null;
  goal_id: string | null;
  snapshot: { activity_id?: string; date?: string; hours?: number; activity?: string; area?: string; description?: string | null; title?: string; text?: string; version?: number };
  decision: 'approved' | 'returned' | null;
  note: string | null;
  decided_at: string | null;
}

export interface ApprovalRequest {
  id: string;
  kind: 'entries' | 'goal';
  approver_role: 'validator' | 'advisor';
  approver_email: string;
  approver_name: string | null;
  status: 'sending' | 'sent' | 'completed' | 'cancelled';
  created_at: string;
  sent_at: string | null;
  responded_at: string | null;
  responder_name: string | null;
  expires_at: string | null;
  items: ApprovalItem[];
}

/** What the Edge Function reports after sending. */
export interface SendResult { sent: { approver_email: string; items: number }[]; failed: { approver_email: string; error: string }[] }

export interface ItineraryDay { day: string; route: string; miles: string; camp: string }

export interface Expedition {
  id: string;
  user_id: string;
  name: string;
  location: string | null;
  start_date: string;
  end_date: string;
  status: 'planned' | 'completed';
  purpose: string | null;
  itinerary: ItineraryDay[];
  validator_name: string | null;
  validator_title: string | null;
  validator_contact: string | null;
  reflection: string | null;
  created_at: string;
}

export interface FriendSummary {
  friendship_id: string;
  id: string;
  display_name: string;
  school: string | null;
  avatar_url: string | null;
  target_level: LevelId | null;   // null when the friend hides it
  registered_on: string | null;
  hours_vps: number | null;       // null when the friend hides hours
  hours_pd: number | null;
  hours_pf: number | null;
  week_hours: number | null;
  last_logged: string | null;
  activity_names: string[] | null;
}

export interface FriendRequest {
  id: string;
  requester_id: string;
  display_name: string;
  school: string | null;
  avatar_url: string | null;
  created_at: string;
}

export interface Checkin {
  id: string;
  from_user: string;
  to_user: string;
  from_name: string;
  to_name: string;
  message: string;
  created_at: string;
}

export interface Resource {
  id: string;
  user_id: string;
  kind: 'file' | 'link';
  title: string;
  url: string | null;
  storage_path: string | null;
  mime_type: string | null;
  size_bytes: number | null;
  category: ResourceCategory;
  notes: string | null;
  created_at: string;
}

export interface ExpeditionMember {
  user_id: string;
  display_name: string;
  avatar_url: string | null;
  role: 'owner' | 'member';
  status: 'invited' | 'accepted';
  invited_by_name: string | null;
}

/** My own membership row (reflection is personal, one per member). */
export interface MyMembership {
  expedition_id: string;
  role: 'owner' | 'member';
  status: 'invited' | 'accepted';
  reflection: string | null;
  invited_by: string | null;
}

export interface ExpeditionInvite { expedition: Expedition; invitedByName: string | null }

export interface FriendProfile {
  id: string;
  display_name: string;
  school: string | null;
  avatar_url: string | null;
  registered_on: string | null;
  target_level: LevelId | null;
  shares: { goals: boolean; logs: boolean; hours: boolean; target: boolean; activities?: boolean };
  hours: Partial<Record<AreaKey, number>> | null;
  goals: { area: GoalArea; title: string; text: string; status: GoalStatus; version: number; dated: string }[] | null;
  /** activity is null when the friend keeps activity names private. */
  entries: { id: string; date: string; hours: number; status: EntryStatus; activity: string | null; area: AreaKey }[] | null;
}

export interface PostMedia { id: string; path: string; kind: 'image' | 'video'; mime: string | null }
export interface PostComment { id: string; user_id: string; name: string; avatar_url: string | null; body: string; created_at: string }

export interface Post {
  id: string;
  user_id: string;
  caption: string;
  created_at: string;
  author: { id: string; display_name: string; avatar_url: string | null };
  entry: { id: string; date: string; hours: number; activity: string; area: AreaKey } | null;
  expedition: { id: string; name: string; location: string | null; start_date: string; end_date: string; status: 'planned' | 'completed' } | null;
  media: PostMedia[];
  kudos: number;
  kudos_by_me: boolean;
  kudos_names: string[];
  comments: PostComment[];
}
