import { followUpDetailsSchema, followUpDetailsPatchSchema, validateFollowUpPurpose } from "./follow-up-details";
import { APPOINTMENT_TYPE_KEYS } from "./appointment-types";
import { MAX_SERVICE_TEXT } from "./service-catalog";
import { MAX_PROFILE_CONTACTS, profileContacts, profileContactKey, profileContactSchema } from "./profile-contact";
import { locationSchema } from "./location";
import { DEPARTMENTS, ORG_ROLES } from "./organization";
import { z } from "zod";
import { PERMISSION_KEYS } from "./rbac";
import { parseIstDateTime } from "./timezone";

const dateTimeSchema = z.string().refine(
  (value) => !Number.isNaN(parseIstDateTime(value).getTime()),
  "Enter a valid date and time"
).transform(value => parseIstDateTime(value).toISOString());
// Date-only business fields keep their calendar date. Datetimes must be
// normalized before handlers call new Date(), regardless of the host timezone.
const optionalDateSchema = dateTimeSchema.or(z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(
  value => !Number.isNaN(parseIstDateTime(`${value}T00:00`).getTime()),
  "Enter a valid date"
)).or(z.literal(""));

export const loginSchema = z.object({
  email: z.string().trim().email("Enter a valid email address"),
  password: z.string().min(6, "Password must be at least 6 characters"),
});

const staffPermissionsSchema = z.array(z.enum(PERMISSION_KEYS))
  .max(PERMISSION_KEYS.length, "Choose permissions from the available list.")
  .transform(permissions => [...new Set(permissions)]);

export const createUserSchema = z.object({
  reportsToId: z.string().min(1).optional(),
  roleTitle: z.string().trim().min(1).max(100).optional(),
  departmentName: z.string().trim().max(100).optional(),
  manageTeam: z.boolean().optional(),
  permissions: staffPermissionsSchema.optional(),
  invite: z.boolean().optional(),
  name: z.string().trim().min(2, "Name is required"),
  email: z.string().trim().email("Valid email is required"),
  password: z.string().min(6, "Password must be at least 6 characters"),
  role: z.enum(["FOUNDER_ADMIN", "SALES_MANAGER", "SALES_STAFF", "DELIVERY_STAFF"]).optional(),
  orgRole: z.enum(ORG_ROLES).optional(),
  department: z.enum(DEPARTMENTS).optional(),
  division: z.string().min(1).max(40).optional(),
});

export const updateUserSchema = z.object({
  roleTitle: z.string().trim().min(1).max(100).optional(),
  departmentName: z.string().trim().max(100).optional(),
  manageTeam: z.boolean().optional(),
  permissions: staffPermissionsSchema.optional(),
  name: z.string().trim().min(2, "Name is required").optional(),
  email: z.string().trim().email("Valid email is required").optional(),
  role: z.enum(["FOUNDER_ADMIN", "SALES_MANAGER", "SALES_STAFF", "DELIVERY_STAFF"]).optional(),
  orgRole: z.enum(ORG_ROLES).optional(),
  department: z.enum(DEPARTMENTS).optional(),
  division: z.string().min(1).max(40).optional(),
  reportsToId: z.string().min(1).nullable().optional(),
  isActive: z.boolean().optional(),
  password: z.string().min(6, "Password must be at least 6 characters").optional(),
});

export const companySchema = z.object({
  name: z.string().trim().min(2, "Company name is required").max(160),
  industry: z.string().trim().max(100).optional().nullable(),
  city: z.string().trim().max(100).optional().nullable(),
  website: z
    .string()
    .trim()
    .max(255)
    .optional()
    .nullable()
    .refine(
      (val) => !val || /^https?:\/\/.+/i.test(val) || /^[a-z0-9.-]+\.[a-z]{2,}/i.test(val),
      "Enter a valid website URL"
    ),
  source: z.string().trim().max(100).optional().nullable(),
  assignedStaffId: z.string().trim().optional().nullable(),
  tags: z.array(z.string().trim().min(1).max(40)).max(20).optional().default([]),
});

export const contactSchema = z.object({
  branchName: z.string().trim().max(160).optional().nullable(),
  branchCity: z.string().trim().max(120).optional().nullable(),
  branchAddress: z.string().trim().max(1000).optional().nullable(),
  companyId: z.string().trim().min(1, "Company is required"),
  name: z.string().trim().min(2, "Contact name is required").max(120),
  jobTitle: z.string().trim().max(120).optional().nullable(),
  phone: z.string().trim().max(40).optional().nullable(),
  whatsappNumber: z.string().trim().max(40).optional().nullable(),
  email: z
    .string()
    .trim()
    .email("Enter a valid email")
    .optional()
    .nullable()
    .or(z.literal("")),
  preferredChannel: z.enum(["PHONE", "WHATSAPP", "EMAIL", "MEETING"]).default("PHONE"),
  consentStatus: z.enum(["OPTED_IN", "PENDING", "OPTED_OUT", "UNKNOWN"]).default("PENDING"),
  isPrimary: z.boolean().optional().default(false),
});

export const leadSchema = z.object({
  service: z.string().trim().max(MAX_SERVICE_TEXT).optional(),
  companyName: z.string().trim().min(2, "Company name is required").max(160),
  contactName: z.string().trim().min(2, "Contact name is required").max(120),
  jobTitle: z.string().trim().max(120).optional().nullable(),
  email: z
    .string()
    .trim()
    .email("Enter a valid email")
    .optional()
    .nullable()
    .or(z.literal("")),
  phone: z.string().trim().max(40).optional().nullable(),
  whatsappNumber: z.string().trim().max(40).optional().nullable(),
  city: z.string().trim().max(100).optional().nullable(),
  industry: z.string().trim().max(100).optional().nullable(),
  source: z.string().trim().min(1, "Lead source is required").max(100),
  status: z.enum(["NEW", "PROPOSAL_SENT", "QUALIFIED", "QUOTATION", "CONTACTED", "UNQUALIFIED", "CONVERTED"]).optional(),
  notes: z.string().trim().max(4000).optional().nullable(),
  assignedStaffId: z.string().trim().optional().nullable(),
});

export const convertLeadSchema = z.object({
  contactId: z.string().trim().optional().nullable(),
  title: z.string().trim().min(2, "Enquiry title is required").max(180),
  service: z.string().trim().min(2, "Service is required").max(MAX_SERVICE_TEXT),
  requirement: z.string().trim().min(2, "Requirement is required").max(4000),
  quotedAmount: z.coerce.number().min(0).optional().nullable(),
  currency: z.string().trim().min(3).max(5).default("INR"),
  expectedDecisionDate: optionalDateSchema.optional().nullable(),
  ownerId: z.string().trim().optional().nullable(),
  existingCompanyId: z.string().trim().optional().nullable(),
});

export const enquirySchema = z.object({
  title: z.string().trim().min(2, "Title is required").max(180),
  service: z.string().trim().min(2, "Service is required").max(MAX_SERVICE_TEXT),
  requirement: z.string().trim().min(2, "Requirement is required").max(4000),
  quotedAmount: z.coerce.number().min(0).optional().nullable(),
  currency: z.string().trim().min(3).max(5).default("INR"),
  stage: z
    .enum(["NEW", "PROPOSAL_SENT", "QUALIFIED", "QUOTATION", "NEGOTIATION", "WON", "REPEAT", "LOST"])
    .default("NEW"),
  expectedDecisionDate: optionalDateSchema.optional().nullable(),
  notes: z.string().trim().max(4000).optional().nullable(),
  lostReason: z.string().trim().max(500).optional().nullable(),
  companyId: z.string().trim().min(1, "Company is required"),
  contactId: z.string().trim().optional().nullable(),
  ownerId: z.string().trim().optional().nullable(),
});

export const activitySchema = z.object({
  type: z.enum(["CALL", "WHATSAPP", "EMAIL", "MEETING", "NOTE", "STAGE_CHANGE"]),
  summary: z.string().trim().min(2, "Summary is required").max(2000),
  outcome: z.string().trim().max(500).optional().nullable(),
  occurredAt: optionalDateSchema.optional().nullable(),
  companyId: z.string().trim().optional().nullable(),
  contactId: z.string().trim().optional().nullable(),
  leadId: z.string().trim().optional().nullable(),
  enquiryId: z.string().trim().optional().nullable(),
  clientId: z.string().trim().optional().nullable(),
});

export const convertToClientSchema = z.object({
  mode: z.enum(["NEW_OR_PROMOTE", "EXISTING_CLIENT"]).default("NEW_OR_PROMOTE"),
  existingClientId: z.string().trim().optional().nullable(),
  additionalNotes: z.string().trim().max(2000).optional().nullable(),
  // Step 4 Handoff fields
  agreedScope: z.string().trim().max(4000).optional().nullable(),
  acceptedQuoteRef: z.string().trim().max(120).optional().nullable(),
  primaryContactId: z.string().trim().optional().nullable(),
  deliveryOwnerId: z.string().trim().optional().nullable(),
  kickoffDate: optionalDateSchema.optional().nullable(),
  targetDeliveryDate: optionalDateSchema.optional().nullable(),
  handoffNotes: z.string().trim().max(2000).optional().nullable(),
});

export const createClientSchema = z.object({
  contacts: z.array(profileContactSchema).max(MAX_PROFILE_CONTACTS, `Add up to ${MAX_PROFILE_CONTACTS} contacts per entry`).optional(),
  primaryContactIndex: z.number().int().min(0).optional(),
  contact: profileContactSchema.optional().nullable(),
  website: companySchema.shape.website,
  location: locationSchema.optional(),
  mode: z.enum(["EXISTING_COMPANY", "NEW_COMPANY"]).default("EXISTING_COMPANY"),
  companyId: z.string().trim().optional().nullable(),
  companyName: z.string().trim().max(160).optional().nullable(),
  industry: z.string().trim().max(100).optional().nullable(),
  city: z.string().trim().max(100).optional().nullable(),
  service: z.string().trim().min(2, "Service is required").max(MAX_SERVICE_TEXT),
  agreedScope: z.string().trim().max(4000).optional().nullable(),
  acceptedQuoteRef: z.string().trim().max(120).optional().nullable(),
  quotedAmount: z.coerce.number().min(0).optional().nullable(),
  kickoffDate: optionalDateSchema.optional().nullable(),
  targetDeliveryDate: optionalDateSchema.optional().nullable(),
  preservedNotes: z.string().trim().max(2000).optional().nullable(),
}).superRefine((profile, ctx) => {
  const contacts = profileContacts(profile);
  if (profile.primaryContactIndex !== undefined && profile.primaryContactIndex >= contacts.length) {
    ctx.addIssue({ code: "custom", path: ["primaryContactIndex"], message: "Choose a primary contact from the contacts in this form" });
  }
  const keys = new Set<string>();
  contacts.forEach((contact, index) => {
    const key = profileContactKey(contact);
    if (keys.has(key)) ctx.addIssue({ code: "custom", path: ["contacts", index], message: `Contact ${index + 1} repeats another contact. Remove the duplicate block.` });
    keys.add(key);
  });
});

export const updateClientSchema = z.object({
  location: locationSchema.optional(),
  status: z.string().trim().max(40).optional(),
  service: z.string().trim().min(2).max(MAX_SERVICE_TEXT).optional(),
  agreedScope: z.string().trim().max(4000).optional().nullable(),
  acceptedQuoteRef: z.string().trim().max(120).optional().nullable(),
  kickoffDate: optionalDateSchema.optional().nullable(),
  targetDeliveryDate: optionalDateSchema.optional().nullable(),
  preservedNotes: z.string().trim().max(4000).optional().nullable(),
});

export const handoffCreateSchema = z.object({
  clientId: z.string().trim().min(1, "Client is required"),
  enquiryId: z.string().trim().optional().nullable(),
  primaryContactId: z.string().trim().optional().nullable(),
  deliveryOwnerId: z.string().trim().optional().nullable(),
  agreedScope: z.string().trim().min(2, "Agreed scope is required").max(4000),
  acceptedQuoteRef: z.string().trim().max(120).optional().nullable(),
  kickoffDate: optionalDateSchema.optional().nullable(),
  targetDeliveryDate: optionalDateSchema.optional().nullable(),
  handoffNotes: z.string().trim().max(2000).optional().nullable(),
});

export const handoffUpdateSchema = z.object({
  status: z.enum(["PENDING_HANDOFF", "IN_PROGRESS", "ON_HOLD", "COMPLETED"]).optional(),
  deliveryOwnerId: z.string().trim().optional().nullable(),
  agreedScope: z.string().trim().max(4000).optional(),
  acceptedQuoteRef: z.string().trim().max(120).optional().nullable(),
  kickoffDate: optionalDateSchema.optional().nullable(),
  targetDeliveryDate: optionalDateSchema.optional().nullable(),
  handoffNotes: z.string().trim().max(2000).optional().nullable(),
  historyNote: z.string().trim().min(2, "Progress note is required").max(1000),
});

export function normalizeCompanyName(name: string): string {
  const normalized = name
    .normalize("NFKC")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, " ");
  // Preserve Tamil letters and combining marks; stripping them gives unrelated
  // companies the same (sometimes empty) unique database key.
  return normalized.replace(/[^\p{L}\p{M}\p{N} ]/gu, "").trim() || normalized;
}

export const followUpSchema = z.object({
  ...followUpDetailsSchema.shape,
  title: z.string().trim().min(2, "Title is required").max(180),
  notes: z.string().trim().max(2000).optional().nullable(),
  dueAt: dateTimeSchema,
  reminderMinutesBefore: z.coerce.number().int().min(0).max(10080).default(5),
  companyId: z.string().trim().min(1, "Company is required"),
  enquiryId: z.string().trim().optional().nullable(),
  assignedToId: z.string().trim().optional().nullable(),
}).superRefine(validateFollowUpPurpose);

export const followUpActionSchema = z.object({
  ...followUpDetailsPatchSchema.shape,
  title: z.string().trim().min(2).max(180).optional(),
  notes: z.string().trim().max(2000).nullable().optional(),
  action: z.enum(["COMPLETE", "SNOOZE", "RESCHEDULE", "EDIT", "CANCEL"]),
  assignedToId: z.string().trim().min(1).optional(),
  version: z.string().datetime().optional(),
  snoozeMinutes: z.coerce.number().int().min(5).max(10080).optional(),
  newDueAt: optionalDateSchema.optional().nullable(),
  reminderMinutesBefore: z.coerce.number().int().min(0).max(10080).optional(),
  outcomeNote: z.string().trim().max(1000).optional().nullable(),
});

export const appointmentSchema = z.object({
  title: z.string().trim().min(2, "Title is required").max(180),
  type: z.enum(APPOINTMENT_TYPE_KEYS).default("MEETING"),
  description: z.string().trim().max(2000).optional().nullable(),
  location: z.string().trim().max(300).optional().nullable(),
  startsAt: dateTimeSchema,
  endsAt: dateTimeSchema,
  timezone: z.string().trim().default("Asia/Kolkata"),
  contactTimezone: z.string().trim().optional().nullable(),
  reminderMinutesBefore: z.coerce.number().int().min(0).max(10080).default(5),
  companyId: z.string().trim().min(1, "Company is required"),
  enquiryId: z.string().trim().optional().nullable(),
  contactId: z.string().trim().optional().nullable(),
  assignedStaffId: z.string().trim().optional().nullable(),
});

export const appointmentPatchSchema = appointmentSchema.partial().extend({
  status: z.enum(["SCHEDULED", "COMPLETED", "CANCELLED", "NO_SHOW"]).optional(),
});

export const reminderSchema = z.object({
  title: z.string().trim().min(2, "Title is required").max(180),
  message: z.string().trim().max(1000).optional().nullable(),
  remindAt: dateTimeSchema,
  dataRecordId: z.string().trim().min(1).max(100).optional(),
  minutesBefore: z.coerce.number().int().min(0).max(10080).default(5),
});

export const reminderActionSchema = z.object({
  action: z.enum(["COMPLETE", "SNOOZE", "RESCHEDULE"]),
  snoozeMinutes: z.coerce.number().int().min(1).max(10080).optional(),
  newRemindAt: optionalDateSchema.optional().nullable(),
});

export function normalizePhone(phone: string | null | undefined): string {
  if (!phone) return "";
  let digits = phone.replace(/\D/g, "");
  const international = phone.trim().startsWith("+") || digits.startsWith("00");
  if (digits.startsWith("00")) digits = digits.slice(2);
  // Indian STD landlines and mobiles may include a domestic trunk prefix.
  // 0422-4355666, 4224355666 and +91 4224355666 share one identity.
  if (!international && /^0\d{10}$/.test(digits)) digits = digits.slice(1);
  // This CRM defaults local ten-digit numbers to India; keep explicit country codes.
  return !international && digits.length === 10 ? `91${digits}` : digits;
}

export const importRowSchema = z.object({
  rowNumber: z.number().int().positive(),
  companyName: z.string().trim().max(160),
  contactName: z.string().trim().max(120).optional().default(""),
  phone: z.string().trim().max(40).optional().default(""),
  email: z.string().trim().max(160).optional().default(""),
  city: z.string().trim().max(100).optional().default(""),
  industry: z.string().trim().max(100).optional().default(""),
  source: z.string().trim().max(100).optional().default("Excel Import"),
  consentStatus: z.enum(["OPTED_IN", "PENDING", "OPTED_OUT", "UNKNOWN"]).optional(),
  notes: z.string().trim().max(2000).optional().default(""),
  action: z.enum(["ADD", "UPDATE", "SKIP", "REJECT"]).optional(),
  matchedCompanyId: z.string().optional().nullable(),
  matchedContactId: z.string().optional().nullable(),
});

export const importCommitSchema = z.object({
  fileName: z.string().trim().min(1),
  rows: z.array(importRowSchema).min(1).max(2000),
});

export const assignmentSchema = z.object({
  targetType: z.enum(["LEAD", "ENQUIRY"]),
  targetId: z.string().trim().min(1),
  assignedToId: z.string().trim().min(1, "Staff member is required"),
  note: z.string().trim().max(500).optional().nullable(),
});

export const quotationSchema = z.object({
  quoteRef: z.string().trim().max(60).optional(),
  amount: z.coerce.number().min(0, "Amount must be 0 or more"),
  currency: z.string().trim().min(3).max(5).default("INR"),
  status: z.enum(["DRAFT", "SENT", "ACCEPTED", "REJECTED", "EXPIRED"]).default("DRAFT"),
  sentDate: optionalDateSchema.optional().nullable(),
  notes: z.string().trim().max(2000).optional().nullable(),
  companyId: z.string().trim().min(1, "Company is required"),
  enquiryId: z.string().trim().min(1, "Enquiry is required"),
});

export const quotationPatchSchema = quotationSchema.partial();

export const receiptSchema = z.object({
  receiptNumber: z.string().trim().max(60).optional(),
  amount: z.coerce.number().positive("Receipt amount must be positive"),
  currency: z.string().trim().min(3).max(5).default("INR"),
  paymentMode: z.string().trim().min(2, "Payment mode is required").max(60),
  referenceNo: z.string().trim().max(120).optional().nullable(),
  receivedAt: optionalDateSchema.optional().nullable(),
  notes: z.string().trim().max(1000).optional().nullable(),
  companyId: z.string().trim().min(1, "Company is required"),
  enquiryId: z.string().trim().optional().nullable(),
  quotationId: z.string().trim().optional().nullable(),
});

export const sendWhatsAppSchema = z.object({
  toPhone: z.string().trim().min(6, "Phone / WhatsApp number is required").max(40),
  templateName: z.string().trim().max(120).optional().nullable(),
  body: z.string().trim().min(1, "Message content is required").max(2000),
  companyId: z.string().trim().optional().nullable(),
  contactId: z.string().trim().optional().nullable(),
  enquiryId: z.string().trim().optional().nullable(),
});

export const triggerAiCallSchema = z.object({
  phone: z.string().trim().min(6, "Phone number is required").max(40),
  objective: z.string().trim().min(2, "Call objective is required").max(500),
  companyId: z.string().trim().optional().nullable(),
  contactId: z.string().trim().optional().nullable(),
  enquiryId: z.string().trim().optional().nullable(),
});

export const oculixReviewSchema = z.object({
  action: z.enum(["REJECT", "ENTER_TO_CRM"]),
  destination: z.enum(["LEAD", "ENQUIRY", "CLIENT"]).optional(),
  matchedCompanyId: z.string().trim().optional().nullable(),
  matchedContactId: z.string().trim().optional().nullable(),
  companyName: z.string().trim().max(160).optional().nullable(),
  contactName: z.string().trim().max(120).optional().nullable(),
  service: z.string().trim().max(MAX_SERVICE_TEXT).optional().nullable(),
  requirement: z.string().trim().max(2000).optional().nullable(),
  confirmed: z.boolean().optional(),
});
