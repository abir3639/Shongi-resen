import crypto from "node:crypto";
import type { AuthProfile } from "@/lib/domain/types";
import { getLocalDateInTimezone, normalizeTimezone } from "@/lib/timezone";
import { AuthError, checkRateLimit } from "./auth";
import { dbExecute, dbQueryAll, dbQueryOne, dbTransaction } from "./db";
import { createAndDispatchNotification } from "./push";
import { publishRealtimeEvent } from "./realtime";

export type CelebrationKind =
  | "birthday"
  | "visit"
  | "eid"
  | "anniversary"
  | "scheduled_greeting"
  | "milestone";

export interface FamilyCelebrationRecord {
  id: string;
  poolId: string;
  guardianId: string;
  createdBy: string;
  createdByName: string;
  kind: CelebrationKind;
  title: string;
  localDate: string;
  timezone: string;
  messageText: string;
  audioDataUrl: string;
  status: "scheduled" | "sent" | "cancelled";
  sentAtUtc: string | null;
  cancelledAtUtc: string | null;
  createdAtUtc: string;
}

export type ExpenseCategory =
  | "medicine"
  | "appointments"
  | "diagnostics"
  | "hospital"
  | "groceries"
  | "care"
  | "travel"
  | "custom";

export interface ExpenseContributionRecord {
  id: string;
  expenseId: string;
  contributorId: string | null;
  contributorName: string;
  shareMinor: number;
  reimbursementStatus: "pending" | "reimbursed" | "waived";
  reimbursedAtUtc: string | null;
}

export interface FamilyExpenseRecord {
  id: string;
  poolId: string;
  guardianId: string;
  createdBy: string;
  title: string;
  category: ExpenseCategory;
  customCategory: string;
  expenseDate: string;
  currency: string;
  amountMinor: number;
  exchangeRateToBdt: number | null;
  exchangeRateDate: string | null;
  payerId: string | null;
  payerName: string;
  receiptDataUrl: string;
  linkedPurchaseRef: string | null;
  notes: string;
  contributions: ExpenseContributionRecord[];
  createdAtUtc: string;
}

export interface CurrencyTotalSummary {
  currency: string;
  totalMinor: number;
  expenseCount: number;
  pendingReimbursementsMinor: number;
  convertedBdtMinor: number | null; // ONLY non-null when every entry in this currency has explicit rate + date
}

export const THINKING_OF_YOU_REPLIES = [
  { key: "bhalo_achi", bn: "ভালো আছি", en: "I’m doing well" },
  { key: "kotha_bolte_chai", bn: "কথা বলতে চাই", en: "I’d love to talk" },
  { key: "doa_roilo", bn: "দোয়া রইলো", en: "Sending blessings" },
] as const;

// Phase 8: uploaded media must be a real data URL of an expected type (not
// arbitrary text/HTML/javascript: URLs rendered back into <img>/<audio>).
const AUDIO_DATA_URL_RE = /^data:audio\/(webm|ogg|mp4|mpeg|wav|x-wav|aac)(;codecs=[a-z0-9.]+)?;base64,/i;
const RECEIPT_DATA_URL_RE = /^data:(image\/(jpeg|jpg|png|webp)|application\/pdf);base64,/i;

function assertSafeDataUrl(
  value: string | undefined,
  pattern: RegExp,
  label: string
): string {
  const clean = (value ?? "").trim();
  if (!clean) return "";
  if (!pattern.test(clean)) {
    throw new AuthError(`${label} must be an audio/image file recorded or uploaded in Shongi.`, 400, "INVALID_MEDIA");
  }
  if (clean.length > 2_000_000) {
    throw new AuthError(`${label} is too large (max about 1.5 MB).`, 413, "MEDIA_TOO_LARGE");
  }
  return clean;
}

/**
 * Phase 8: scheduled greetings are delivered when their local date arrives in
 * the parent's timezone. Called by the scheduled job (/api/cron/check-overdue).
 * Only greetings whose creator still has an approved, active link are sent;
 * each row is claimed with a compare-and-set so it is delivered once.
 */
export async function dispatchDueCelebrations(now = new Date()): Promise<{ sent: number }> {
  const rows = await dbQueryAll<{
    id: string;
    guardian_id: string;
    created_by: string;
    title: string;
    message_text: string;
    local_date: string;
    timezone: string;
  }>(
    "SELECT id, guardian_id, created_by, title, message_text, local_date, timezone FROM family_celebrations WHERE status = 'scheduled'"
  );
  let sent = 0;
  for (const row of rows) {
    const today = getLocalDateInTimezone(now, normalizeTimezone(row.timezone || "Asia/Dhaka"));
    if (row.local_date > today) continue;
    const grant = await dbQueryOne<{ parent_facing_nickname: string | null; display_name: string }>(
      `SELECT g.parent_facing_nickname, p.display_name
       FROM guardian_sharing_grants g
       JOIN profiles p ON p.id = g.caregiver_id
       JOIN pool_memberships gm ON gm.pool_id = g.pool_id AND gm.user_id = g.guardian_id AND gm.status = 'active'
       JOIN pool_memberships cm ON cm.pool_id = g.pool_id AND cm.user_id = g.caregiver_id AND cm.status = 'active'
       WHERE g.guardian_id = ? AND g.caregiver_id = ? AND g.status = 'approved'
       LIMIT 1`,
      [row.guardian_id, row.created_by]
    );
    if (!grant) continue;
    const nowIso = now.toISOString();
    const claimed = await dbExecute(
      "UPDATE family_celebrations SET status = 'sent', sent_at_utc = ?, updated_at_utc = ? WHERE id = ? AND status = 'scheduled'",
      [nowIso, nowIso, row.id]
    );
    if (claimed.rowCount === 0) continue;
    const from = (grant.parent_facing_nickname ?? "").trim() || grant.display_name;
    await createAndDispatchNotification({
      recipientId: row.guardian_id,
      guardianId: row.guardian_id,
      category: "moments",
      priority: "routine",
      titleEn: `${from}: ${row.title}`,
      titleBn: `${from}: ${row.title}`,
      bodyEn: row.message_text || "Warm wishes from your family.",
      bodyBn: row.message_text || "পরিবারের পক্ষ থেকে শুভেচ্ছা।",
      deepLink: "/parent",
      dedupeKey: `celebration:${row.id}`,
    });
    sent += 1;
  }
  return { sent };
}

async function requireApprovedPoolAccess(
  user: AuthProfile,
  guardianId: string,
  requireFinancial = false
): Promise<{
  poolId: string;
  guardianTimezone: string;
  parentFacingNickname: string;
}> {
  const gProfile = await dbQueryOne<{ id: string; timezone: string }>(
    "SELECT id, timezone FROM profiles WHERE id = ?",
    [guardianId]
  );
  if (!gProfile) throw new AuthError("Parent profile not found.", 404);

  if (user.id === guardianId && user.role === "guardian") {
    const pm = await dbQueryOne<{ pool_id: string }>(
      "SELECT pool_id FROM pool_memberships WHERE user_id = ? AND status = 'active' LIMIT 1",
      [user.id]
    );
    return {
      poolId: pm?.pool_id || "",
      guardianTimezone: normalizeTimezone(gProfile.timezone),
      parentFacingNickname: user.displayName,
    };
  }

  const row = await dbQueryOne<{
    pool_id: string;
    share_financial: number | boolean | null;
    parent_facing_nickname: string | null;
    role_template: string | null;
  }>(
    `SELECT g.pool_id, g.share_financial, g.parent_facing_nickname, g.role_template
     FROM guardian_sharing_grants g
     JOIN pool_memberships gm ON gm.pool_id = g.pool_id AND gm.user_id = g.guardian_id AND gm.status = 'active'
     JOIN pool_memberships cm ON cm.pool_id = g.pool_id AND cm.user_id = g.caregiver_id AND cm.status = 'active'
     WHERE g.guardian_id = ? AND g.caregiver_id = ? AND g.status = 'approved'
     LIMIT 1`,
    [guardianId, user.id]
  );

  if (!row) {
    throw new AuthError("Approved family connection required.", 403);
  }
  if (requireFinancial && !row.share_financial) {
    throw new AuthError(
      "Financial ledger access is independent of medical access and requires parent approval for Financial sharing.",
      403,
      "FINANCIAL_GRANT_REQUIRED"
    );
  }

  return {
    poolId: row.pool_id,
    guardianTimezone: normalizeTimezone(gProfile.timezone),
    parentFacingNickname:
      (row.parent_facing_nickname ?? "").trim() || user.displayName,
  };
}

// =============================================================================
// 1. "Thinking of You" Intentional Warm Messages (Idempotent + Rate-Limited)
// =============================================================================

export async function sendThinkingOfYouMessage(
  caregiver: AuthProfile,
  input: {
    guardianId: string;
    noteEn?: string;
    noteBn?: string;
    idempotencyKey?: string;
  }
): Promise<{
  id: string;
  status: "sent" | "acknowledged";
  deduplicated: boolean;
  messageEn: string;
  messageBn: string;
  createdAtUtc: string;
}> {
  if (caregiver.role !== "caregiver") {
    throw new AuthError("Caregiver account required.", 403);
  }
  const access = await requireApprovedPoolAccess(caregiver, input.guardianId);
  const idempKey = input.idempotencyKey?.trim() || "";

  if (idempKey) {
    const existing = await dbQueryOne<{
      id: string;
      message_en: string;
      message_bn: string;
      response_key: string | null;
      created_at_utc: string;
    }>(
      "SELECT id, message_en, message_bn, response_key, created_at_utc FROM caregiver_nudges WHERE guardian_id = ? AND sender_id = ? AND preset_key = ? LIMIT 1",
      [input.guardianId, caregiver.id, `toy:${idempKey}`]
    );
    if (existing) {
      return {
        id: existing.id,
        status: existing.response_key ? "acknowledged" : "sent",
        deduplicated: true,
        messageEn: existing.message_en,
        messageBn: existing.message_bn,
        createdAtUtc: existing.created_at_utc,
      };
    }
  }

  const rl = await checkRateLimit(
    `toy:${caregiver.id}:${input.guardianId}`,
    4,
    3600
  );
  if (!rl.allowed) {
    throw new AuthError(
      `You sent a few warm notes recently — try again in ${Math.ceil(rl.retryAfterSeconds / 60)} min so we keep notifications gentle.`,
      429,
      "THINKING_OF_YOU_RATE_LIMITED"
    );
  }

  const id = crypto.randomUUID();
  const nowIso = new Date().toISOString();
  const msgEn =
    input.noteEn?.trim() ||
    `${access.parentFacingNickname} is thinking of you today.`;
  const msgBn =
    input.noteBn?.trim() ||
    `${access.parentFacingNickname} আজ আপনার কথা মনে করছেন।`;

  await dbExecute(
    `INSERT INTO caregiver_nudges (
      id, pool_id, guardian_id, sender_id, preset_key, message_en, message_bn, created_at_utc
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      id,
      access.poolId,
      input.guardianId,
      caregiver.id,
      idempKey ? `toy:${idempKey}` : "thinking_of_you",
      msgEn.slice(0, 220),
      msgBn.slice(0, 220),
      nowIso,
    ]
  );

  await createAndDispatchNotification({
    recipientId: input.guardianId,
    guardianId: input.guardianId,
    category: "moments",
    priority: "routine",
    titleEn: `${access.parentFacingNickname} sent you a warm note`,
    titleBn: `${access.parentFacingNickname} আপনাকে একটি ভালোবাসার বার্তা পাঠিয়েছেন`,
    bodyEn: msgEn,
    bodyBn: msgBn,
    deepLink: "/parent",
    dedupeKey: idempKey ? `toy-notif:${idempKey}` : `toy-notif:${id}`,
  });

  await publishRealtimeEvent([input.guardianId, caregiver.id], "nudge_sent", {
    nudgeId: id,
    guardianId: input.guardianId,
  });

  return {
    id,
    status: "sent",
    deduplicated: false,
    messageEn: msgEn,
    messageBn: msgBn,
    createdAtUtc: nowIso,
  };
}

// =============================================================================
// 2. Family Celebrations & Scheduled Greetings (Editable Dates & Cancel Before Send)
// =============================================================================

export async function listFamilyCelebrations(
  user: AuthProfile,
  guardianId: string
): Promise<FamilyCelebrationRecord[]> {
  await requireApprovedPoolAccess(user, guardianId);
  const rows = await dbQueryAll<Record<string, unknown>>(
    `SELECT c.*, p.display_name AS created_by_name
     FROM family_celebrations c
     JOIN profiles p ON p.id = c.created_by
     WHERE c.guardian_id = ?
     ORDER BY c.local_date ASC`,
    [guardianId]
  );
  return rows.map((r) => ({
    id: String(r.id),
    poolId: String(r.pool_id),
    guardianId: String(r.guardian_id),
    createdBy: String(r.created_by),
    createdByName: String(r.created_by_name ?? "Family"),
    kind: String(r.kind) as CelebrationKind,
    title: String(r.title),
    localDate: String(r.local_date),
    timezone: normalizeTimezone(String(r.timezone ?? "Asia/Dhaka")),
    messageText: String(r.message_text ?? ""),
    audioDataUrl: String(r.audio_data_url ?? ""),
    status: String(r.status) as "scheduled" | "sent" | "cancelled",
    sentAtUtc: (r.sent_at_utc as string | null) ?? null,
    cancelledAtUtc: (r.cancelled_at_utc as string | null) ?? null,
    createdAtUtc: String(r.created_at_utc),
  }));
}

export async function createFamilyCelebration(
  user: AuthProfile,
  input: {
    guardianId: string;
    kind: CelebrationKind;
    title: string;
    localDate: string;
    timezone?: string;
    messageText?: string;
    audioDataUrl?: string;
  }
): Promise<FamilyCelebrationRecord> {
  const access = await requireApprovedPoolAccess(user, input.guardianId);
  const cleanTitle = input.title.trim();
  if (!cleanTitle) throw new AuthError("Celebration title is required.", 400);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.localDate)) {
    throw new AuthError("Celebration date must be YYYY-MM-DD.", 400);
  }
  const audio = assertSafeDataUrl(input.audioDataUrl, AUDIO_DATA_URL_RE, "Voice greeting");

  const id = crypto.randomUUID();
  const nowIso = new Date().toISOString();
  await dbExecute(
    `INSERT INTO family_celebrations (
      id, pool_id, guardian_id, created_by, kind, title, local_date, timezone,
      message_text, audio_data_url, status, created_at_utc, updated_at_utc
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'scheduled', ?, ?)`,
    [
      id,
      access.poolId,
      input.guardianId,
      user.id,
      input.kind,
      cleanTitle.slice(0, 120),
      input.localDate,
      normalizeTimezone(input.timezone || access.guardianTimezone),
      (input.messageText ?? "").trim().slice(0, 500),
      audio,
      nowIso,
      nowIso,
    ]
  );

  const list = await listFamilyCelebrations(user, input.guardianId);
  return list.find((c) => c.id === id)!;
}

export async function updateFamilyCelebration(
  user: AuthProfile,
  celebrationId: string,
  patch: {
    localDate?: string;
    title?: string;
    messageText?: string;
    action?: "cancel" | "dispatch_now";
  }
): Promise<FamilyCelebrationRecord> {
  const row = await dbQueryOne<{
    id: string;
    guardian_id: string;
    created_by: string;
    title: string;
    local_date: string;
    message_text: string;
    status: "scheduled" | "sent" | "cancelled";
  }>("SELECT * FROM family_celebrations WHERE id = ?", [celebrationId]);
  if (!row) throw new AuthError("Celebration not found.", 404);
  const access = await requireApprovedPoolAccess(user, row.guardian_id);

  const nowIso = new Date().toISOString();
  // Phase 8: only the person who scheduled a greeting can change, send or cancel it
  if (row.created_by !== user.id) {
    throw new AuthError("Only the family member who scheduled this greeting can change it.", 403);
  }
  if (patch.action === "cancel") {
    if (row.status === "sent") {
      throw new AuthError("This greeting was already delivered.", 409);
    }
    await dbExecute(
      "UPDATE family_celebrations SET status = 'cancelled', cancelled_at_utc = ?, updated_at_utc = ? WHERE id = ? AND status = 'scheduled'",
      [nowIso, nowIso, celebrationId]
    );
  } else if (patch.action === "dispatch_now") {
    // CRITICAL: A cancelled greeting MUST NEVER be sent!
    if (row.status === "cancelled") {
      throw new AuthError(
        "Cancelled greetings cannot be sent.",
        409,
        "GREETING_CANCELLED"
      );
    }
    if (row.status === "sent") {
      throw new AuthError("Greeting has already been sent.", 409);
    }
    // Atomic compare-and-set so a concurrent cancel can never race into 'sent'
    const upd = await dbExecute(
      "UPDATE family_celebrations SET status = 'sent', sent_at_utc = ?, updated_at_utc = ? WHERE id = ? AND status = 'scheduled'",
      [nowIso, nowIso, celebrationId]
    );
    if (upd.rowCount === 0) {
      throw new AuthError("This greeting was cancelled or already sent.", 409, "GREETING_CANCELLED");
    }
    await createAndDispatchNotification({
      recipientId: row.guardian_id,
      guardianId: row.guardian_id,
      category: "moments",
      priority: "routine",
      titleEn: `${access.parentFacingNickname}: ${row.title}`,
      titleBn: `${access.parentFacingNickname}: ${row.title}`,
      bodyEn: row.message_text || "Warm wishes from your family.",
      bodyBn: row.message_text || "পরিবারের পক্ষ থেকে শুভেচ্ছা।",
      deepLink: "/parent",
      dedupeKey: `celebration:${celebrationId}`,
    });
  } else {
    await dbExecute(
      `UPDATE family_celebrations
       SET local_date = ?, title = ?, message_text = ?, updated_at_utc = ?
       WHERE id = ? AND status = 'scheduled'`,
      [
        patch.localDate || row.local_date,
        patch.title?.trim() || row.title,
        patch.messageText !== undefined
          ? patch.messageText.trim()
          : row.message_text,
        nowIso,
        celebrationId,
      ]
    );
  }

  const list = await listFamilyCelebrations(user, row.guardian_id);
  return list.find((c) => c.id === celebrationId)!;
}

// =============================================================================
// 3. Private Family Expense Ledger (Exact Minor Units, Separate Currency Totals,
//    Independent Financial Permission, Reimbursements Never Double-Counted)
// =============================================================================

export function computeExpenseCurrencyTotals(
  expenses: FamilyExpenseRecord[]
): CurrencyTotalSummary[] {
  const byCurrency = new Map<string, FamilyExpenseRecord[]>();
  for (const exp of expenses) {
    const cur = exp.currency.toUpperCase();
    const list = byCurrency.get(cur) ?? [];
    list.push(exp);
    byCurrency.set(cur, list);
  }

  const results: CurrencyTotalSummary[] = [];
  for (const [currency, list] of byCurrency.entries()) {
    // Sum ONLY expense.amountMinor (NEVER add contributions or reimbursements as new expenses!)
    const totalMinor = list.reduce((acc, e) => acc + e.amountMinor, 0);
    const pendingReimbursementsMinor = list.reduce(
      (acc, e) =>
        acc +
        e.contributions
          .filter((c) => c.reimbursementStatus === "pending")
          .reduce((s, c) => s + c.shareMinor, 0),
      0
    );

    // Only compute BDT equivalent if currency === 'BDT' OR EVERY entry in this currency has explicit rate + date!
    let convertedBdtMinor: number | null = null;
    if (currency === "BDT") {
      convertedBdtMinor = totalMinor;
    } else if (
      list.every(
        (e) =>
          e.exchangeRateToBdt !== null &&
          e.exchangeRateToBdt > 0 &&
          Boolean(e.exchangeRateDate)
      )
    ) {
      convertedBdtMinor = list.reduce(
        (acc, e) => acc + Math.round(e.amountMinor * (e.exchangeRateToBdt ?? 0)),
        0
      );
    }

    results.push({
      currency,
      totalMinor,
      expenseCount: list.length,
      pendingReimbursementsMinor,
      convertedBdtMinor,
    });
  }

  return results.sort((a, b) =>
    a.currency === "BDT" ? -1 : b.currency === "BDT" ? 1 : a.currency.localeCompare(b.currency)
  );
}

export async function listFamilyExpenses(
  user: AuthProfile,
  guardianId: string,
  filter?: { month?: string; category?: string; currency?: string }
): Promise<{
  expenses: FamilyExpenseRecord[];
  currencyTotals: CurrencyTotalSummary[];
}> {
  await requireApprovedPoolAccess(user, guardianId, true);

  const rows = await dbQueryAll<Record<string, unknown>>(
    `SELECT * FROM family_expenses
     WHERE guardian_id = ?
     ORDER BY expense_date DESC, created_at_utc DESC`,
    [guardianId]
  );

  const filteredRows = rows.filter((r) => {
    if (filter?.month && !String(r.expense_date).startsWith(filter.month)) {
      return false;
    }
    if (
      filter?.category &&
      filter.category !== "all" &&
      String(r.category) !== filter.category
    ) {
      return false;
    }
    if (
      filter?.currency &&
      filter.currency !== "all" &&
      String(r.currency).toUpperCase() !== filter.currency.toUpperCase()
    ) {
      return false;
    }
    return true;
  });

  const expIds = filteredRows.map((r) => String(r.id));
  const contribByExp = new Map<string, ExpenseContributionRecord[]>();
  if (expIds.length > 0) {
    const ph = expIds.map(() => "?").join(",");
    const cRows = await dbQueryAll<Record<string, unknown>>(
      `SELECT * FROM family_expense_contributions WHERE expense_id IN (${ph}) ORDER BY created_at_utc ASC`,
      expIds
    );
    for (const c of cRows) {
      const eid = String(c.expense_id);
      const list = contribByExp.get(eid) ?? [];
      list.push({
        id: String(c.id),
        expenseId: eid,
        contributorId: (c.contributor_id as string | null) ?? null,
        contributorName: String(c.contributor_name),
        shareMinor: Number(c.share_minor),
        reimbursementStatus: String(
          c.reimbursement_status
        ) as ExpenseContributionRecord["reimbursementStatus"],
        reimbursedAtUtc: (c.reimbursed_at_utc as string | null) ?? null,
      });
      contribByExp.set(eid, list);
    }
  }

  const expenses: FamilyExpenseRecord[] = filteredRows.map((r) => ({
    id: String(r.id),
    poolId: String(r.pool_id),
    guardianId: String(r.guardian_id),
    createdBy: String(r.created_by),
    title: String(r.title),
    category: String(r.category) as ExpenseCategory,
    customCategory: String(r.custom_category ?? ""),
    expenseDate: String(r.expense_date),
    currency: String(r.currency ?? "BDT").toUpperCase(),
    amountMinor: Number(r.amount_minor),
    exchangeRateToBdt:
      r.exchange_rate_to_bdt === null || r.exchange_rate_to_bdt === undefined
        ? null
        : Number(r.exchange_rate_to_bdt),
    exchangeRateDate: (r.exchange_rate_date as string | null) ?? null,
    payerId: (r.payer_id as string | null) ?? null,
    payerName: String(r.payer_name ?? ""),
    receiptDataUrl: String(r.receipt_data_url ?? ""),
    linkedPurchaseRef: (r.linked_purchase_ref as string | null) ?? null,
    notes: String(r.notes ?? ""),
    contributions: contribByExp.get(String(r.id)) ?? [],
    createdAtUtc: String(r.created_at_utc),
  }));

  return {
    expenses,
    currencyTotals: computeExpenseCurrencyTotals(expenses),
  };
}

export async function createFamilyExpense(
  user: AuthProfile,
  input: {
    guardianId: string;
    title: string;
    category: ExpenseCategory;
    customCategory?: string;
    expenseDate: string;
    currency?: string;
    amountMinor: number;
    exchangeRateToBdt?: number | null;
    exchangeRateDate?: string | null;
    payerName?: string;
    receiptDataUrl?: string;
    linkedPurchaseRef?: string | null;
    notes?: string;
    contributions?: {
      contributorId?: string | null;
      contributorName: string;
      shareMinor: number;
      reimbursementStatus?: "pending" | "reimbursed" | "waived";
    }[];
  }
): Promise<FamilyExpenseRecord> {
  const access = await requireApprovedPoolAccess(user, input.guardianId, true);
  if (!Number.isInteger(input.amountMinor) || input.amountMinor < 0) {
    throw new AuthError(
      "Amount must be an exact non-negative integer in minor units (paisa/cents).",
      400
    );
  }
  const cleanTitle = input.title.trim();
  if (!cleanTitle) throw new AuthError("Expense title is required.", 400);
  const receipt = assertSafeDataUrl(input.receiptDataUrl, RECEIPT_DATA_URL_RE, "Receipt");

  const linkedRef = input.linkedPurchaseRef?.trim() || null;
  const currency = (input.currency || "BDT").trim().toUpperCase().slice(0, 6);
  const nowIso = new Date().toISOString();

  // Deduplicate linked purchases so one purchase NEVER enters totals twice!
  if (linkedRef) {
    const existing = await dbQueryOne<{ id: string }>(
      "SELECT id FROM family_expenses WHERE guardian_id = ? AND linked_purchase_ref = ?",
      [input.guardianId, linkedRef]
    );
    if (existing) {
      const { expenses } = await listFamilyExpenses(user, input.guardianId);
      return expenses.find((e) => e.id === existing.id)!;
    }
  }

  const expenseId = crypto.randomUUID();
  await dbTransaction(async (tx) => {
    await tx.execute(
      `INSERT INTO family_expenses (
        id, pool_id, guardian_id, created_by, title, category, custom_category,
        expense_date, currency, amount_minor, exchange_rate_to_bdt, exchange_rate_date,
        payer_id, payer_name, receipt_data_url, linked_purchase_ref, notes,
        created_at_utc, updated_at_utc
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        expenseId,
        access.poolId,
        input.guardianId,
        user.id,
        cleanTitle.slice(0, 140),
        input.category,
        (input.customCategory ?? "").trim().slice(0, 60),
        input.expenseDate,
        currency,
        input.amountMinor,
        input.exchangeRateToBdt ?? null,
        input.exchangeRateDate ?? null,
        user.id,
        (input.payerName ?? user.displayName).trim().slice(0, 80),
        receipt,
        linkedRef,
        (input.notes ?? "").trim().slice(0, 400),
        nowIso,
        nowIso,
      ]
    );

    for (const c of input.contributions ?? []) {
      const share = Math.max(0, Math.round(c.shareMinor));
      await tx.execute(
        `INSERT INTO family_expense_contributions (
          id, expense_id, contributor_id, contributor_name, share_minor,
          reimbursement_status, reimbursed_at_utc, created_at_utc
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          crypto.randomUUID(),
          expenseId,
          c.contributorId ?? null,
          c.contributorName.trim().slice(0, 80),
          share,
          c.reimbursementStatus ?? "pending",
          c.reimbursementStatus === "reimbursed" ? nowIso : null,
          nowIso,
        ]
      );
    }
  });

  const { expenses } = await listFamilyExpenses(user, input.guardianId);
  return expenses.find((e) => e.id === expenseId)!;
}

export async function updateContributionReimbursement(
  user: AuthProfile,
  contributionId: string,
  status: "pending" | "reimbursed" | "waived"
): Promise<void> {
  const row = await dbQueryOne<{ guardian_id: string }>(
    `SELECT e.guardian_id
     FROM family_expense_contributions c
     JOIN family_expenses e ON e.id = c.expense_id
     WHERE c.id = ?`,
    [contributionId]
  );
  if (!row) throw new AuthError("Contribution not found.", 404);
  await requireApprovedPoolAccess(user, row.guardian_id, true);

  const nowIso = new Date().toISOString();
  await dbExecute(
    "UPDATE family_expense_contributions SET reimbursement_status = ?, reimbursed_at_utc = ? WHERE id = ?",
    [status, status === "reimbursed" ? nowIso : null, contributionId]
  );
}

export function buildExpensesCsv(expenses: FamilyExpenseRecord[]): string {
  const escapeCsv = (val: string) => {
    // Phase 8: neutralize spreadsheet formula injection (=, +, -, @, tab, CR)
    const safe = /^[=+\-@\t\r]/.test(val) ? `'${val}` : val;
    const clean = safe.replace(/"/g, '""');
    return /[",\n]/.test(clean) ? `"${clean}"` : clean;
  };
  const header = [
    "Date",
    "Title",
    "Category",
    "Currency",
    "Amount",
    "Payer",
    "Contributors",
    "Reimbursement Status",
    "Notes",
  ].join(",");

  const rows = expenses.map((e) => {
    const amountDecimal = (e.amountMinor / 100).toFixed(2);
    const cat =
      e.category === "custom" && e.customCategory
        ? e.customCategory
        : e.category;
    const contribs = e.contributions
      .map((c) => `${c.contributorName}: ${(c.shareMinor / 100).toFixed(2)}`)
      .join("; ");
    const reimb = e.contributions
      .map((c) => `${c.contributorName}=${c.reimbursementStatus}`)
      .join("; ");
    return [
      escapeCsv(e.expenseDate),
      escapeCsv(e.title),
      escapeCsv(cat),
      escapeCsv(e.currency),
      amountDecimal,
      escapeCsv(e.payerName),
      escapeCsv(contribs),
      escapeCsv(reimb),
      escapeCsv(e.notes),
    ].join(",");
  });

  return [header, ...rows].join("\n");
}
