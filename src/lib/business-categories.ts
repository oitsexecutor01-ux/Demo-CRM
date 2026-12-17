import { z } from "zod";
import type { ServiceCategory } from "./service-catalog";

export const BUSINESS_CATEGORY_IDS = [
  "MARKETING",
  "EDUCATION",
  "ACCOUNTS",
  "SPORTS",
  "REAL_ESTATE",
  "IT_SAAS",
  "HEALTHCARE",
  "OTHER",
] as const;

export type BusinessCategoryId = (typeof BUSINESS_CATEGORY_IDS)[number];

export const ADDITIONAL_FEATURE_IDS = [
  "FINANCE",
  "CAMPAIGNS",
  "WHATSAPP",
  "TEAM_CHAT",
  "ATTENDANCE",
  "HANDOFFS",
  "PRODUCTION",
  "CLIENT_MAP",
  "OCULIX",
  "INTEGRATIONS",
] as const;

export type AdditionalFeatureId = (typeof ADDITIONAL_FEATURE_IDS)[number];

export interface AdditionalFeatureMeta {
  id: AdditionalFeatureId;
  label: string;
  description: string;
  routes: readonly string[];
}

export const BASIC_FEATURE_LABELS = [
  "Dashboard",
  "Data & Companies",
  "Contacts & Leads",
  "Enquiry Pipeline & Clients",
  "Follow-ups & Reminders",
  "Today Calendar",
  "Staff Tasks & Notes",
  "Categories & Services",
  "Team, Reports & Settings",
] as const;

export const ADDITIONAL_FEATURES: readonly AdditionalFeatureMeta[] = [
  {
    id: "FINANCE",
    label: "Finance Suite",
    description: "Income, expenses, categories, goals, subscriptions & analytics",
    routes: ["/finance", "/finance/transactions", "/finance/categories", "/finance/goals", "/finance/subscriptions", "/finance/analytics"],
  },
  {
    id: "CAMPAIGNS",
    label: "Campaigns & Bulk Import",
    description: "Outreach campaigns, bulk data import & Excel import",
    routes: ["/campaigns", "/bulk-import", "/import"],
  },
  {
    id: "WHATSAPP",
    label: "WhatsApp Inbox",
    description: "Send & manage customer conversations via WhatsApp",
    routes: ["/whatsapp"],
  },
  {
    id: "TEAM_CHAT",
    label: "OITS Team Chat",
    description: "Internal team channels and direct messaging",
    routes: ["/group-chat"],
  },
  {
    id: "ATTENDANCE",
    label: "Attendance & Daily Logs",
    description: "Staff check-in attendance and daily work logs",
    routes: ["/attendance", "/daily-logs"],
  },
  {
    id: "HANDOFFS",
    label: "Delivery Handoffs",
    description: "Hand over closed deals smoothly to delivery teams",
    routes: ["/handoffs"],
  },
  {
    id: "PRODUCTION",
    label: "Production",
    description: "Track production batches, operations & delivery stages",
    routes: ["/production"],
  },
  {
    id: "CLIENT_MAP",
    label: "Client Map",
    description: "Visualize client & site locations on an interactive map",
    routes: ["/client-map"],
  },
  {
    id: "OCULIX",
    label: "Oculix AI",
    description: "AI assistant for CRM insights and quick drafting",
    routes: ["/oculix"],
  },
  {
    id: "INTEGRATIONS",
    label: "Integrations",
    description: "Connect external tools, webhooks & third-party apps",
    routes: ["/integrations"],
  },
];

const ROUTE_TO_FEATURE = new Map<string, AdditionalFeatureId>(
  ADDITIONAL_FEATURES.flatMap((feature) => feature.routes.map((route) => [route, feature.id] as const)),
);

export interface BusinessCategoryPreset {
  id: BusinessCategoryId;
  label: string;
  shortLabel: string;
  tagline: string;
  description: string;
  workspaceTitle: string;
  pipelineFocus: string;
  workflowSteps: [string, string, string, string];
  starterTips: [string, string, string];
  recommendedFeatures: readonly AdditionalFeatureId[];
  serviceGroups: Array<{ name: string; services: string[] }>;
}

export const BUSINESS_CATEGORY_PRESETS: readonly BusinessCategoryPreset[] = [
  {
    id: "MARKETING",
    label: "Marketing & Agency",
    shortLabel: "Marketing",
    tagline: "Campaigns, ads, SEO & client retainers",
    description: "Built for digital marketing agencies, creative studios, and brand consultants.",
    workspaceTitle: "Marketing Agency Workspace",
    pipelineFocus: "Track campaign inquiries, ad proposals, and monthly retainers in one place.",
    workflowSteps: ["Campaign Leads", "Pitch & Quotation", "Retainer Clients", "Monthly Reviews"],
    starterTips: [
      "Pre-loaded services like SEO, Paid Ads, and Social Media are ready in Categories & Services.",
      "Use Campaigns to track outreach sources before converting prospects into Leads.",
      "Schedule recurring client review reminders in Follow-ups.",
    ],
    recommendedFeatures: ["CAMPAIGNS", "WHATSAPP", "HANDOFFS", "FINANCE", "OCULIX"],
    serviceGroups: [
      {
        name: "Performance & Digital Marketing",
        services: ["Google Ads", "Meta & Instagram Ads", "SEO & Content Marketing", "Email & WhatsApp Campaigns"],
      },
      {
        name: "Branding & Creative",
        services: ["Brand Identity & Logo", "Social Media Management", "Video & Reel Production", "Website & Landing Pages"],
      },
    ],
  },
  {
    id: "EDUCATION",
    label: "Education & Training",
    shortLabel: "Education",
    tagline: "Admissions, courses, coaching & counseling",
    description: "Tailored for schools, colleges, coaching centers, and ed-tech academies.",
    workspaceTitle: "Education & Admissions Hub",
    pipelineFocus: "Manage student inquiries, demo sessions, counseling, and course enrollments.",
    workflowSteps: ["Student Inquiries", "Demo & Counseling", "Enrolled Students", "Fee Follow-ups"],
    starterTips: [
      "Course Enrollment, Demo Classes, and Counseling services are pre-configured for your team.",
      "Log parent or student calls in Leads and move interested prospects to Enquiries.",
      "Track batch start dates and fee reminders using Follow-ups.",
    ],
    recommendedFeatures: ["CAMPAIGNS", "WHATSAPP", "ATTENDANCE", "FINANCE"],
    serviceGroups: [
      {
        name: "Admissions & Programs",
        services: ["Course Enrollment", "Degree & Diploma Admissions", "Demo Class & Counseling", "Scholarship Enquiry"],
      },
      {
        name: "Training & Workshops",
        services: ["Exam & Test Prep Batch", "Corporate Training", "Online Certification", "Summer Bootcamp"],
      },
    ],
  },
  {
    id: "ACCOUNTS",
    label: "Accounts & Finance",
    shortLabel: "Accounts",
    tagline: "GST, tax filing, audit & bookkeeping",
    description: "Designed for CA firms, tax consultants, accounting practices, and financial advisors.",
    workspaceTitle: "Accounts & Compliance Practice",
    pipelineFocus: "Organize tax inquiries, compliance proposals, and recurring client filings.",
    workflowSteps: ["Client Inquiries", "Scope & Quotation", "Active Clients", "Filing Follow-ups"],
    starterTips: [
      "GST Filing, Bookkeeping, Audit, and Incorporation services are pre-loaded in Categories & Services.",
      "Send structured fee proposals directly from Leads using Quotations.",
      "Never miss monthly GST or quarterly TDS deadlines with Follow-ups.",
    ],
    recommendedFeatures: ["FINANCE", "HANDOFFS", "OCULIX", "INTEGRATIONS"],
    serviceGroups: [
      {
        name: "Tax & Compliance",
        services: ["GST Registration & Filing", "Income Tax Return (ITR)", "TDS & ROC Compliance", "Statutory Audit"],
      },
      {
        name: "Accounting & Advisory",
        services: ["Monthly Bookkeeping", "Payroll Management", "Company Incorporation", "Virtual CFO Advisory"],
      },
    ],
  },
  {
    id: "SPORTS",
    label: "Sports & Fitness",
    shortLabel: "Sports",
    tagline: "Academies, coaching, memberships & events",
    description: "Made for sports academies, fitness clubs, gyms, turf venues, and tournament organizers.",
    workspaceTitle: "Sports & Academy Hub",
    pipelineFocus: "Convert trial sessions into coaching batches, memberships, and tournament entries.",
    workflowSteps: ["Trial Inquiries", "Batch & Slot Quote", "Active Members", "Renewal Follow-ups"],
    starterTips: [
      "Coaching Batches, Trial Sessions, Memberships, and Tournaments are ready in Categories & Services.",
      "Track walk-in trials and parent inquiries in Leads before assigning batches.",
      "Use Follow-ups to manage membership renewals and tournament registrations.",
    ],
    recommendedFeatures: ["ATTENDANCE", "WHATSAPP", "CAMPAIGNS", "FINANCE"],
    serviceGroups: [
      {
        name: "Academy & Coaching",
        services: ["Regular Coaching Batch", "1-on-1 Personal Training", "Trial Session", "Summer Holiday Camp"],
      },
      {
        name: "Memberships & Events",
        services: ["Club & Gym Membership", "Tournament Registration", "Ground & Turf Booking", "Sports Kit Package"],
      },
    ],
  },
  {
    id: "REAL_ESTATE",
    label: "Real Estate",
    shortLabel: "Real Estate",
    tagline: "Property sales, site visits & leasing",
    description: "Built for builders, property consultants, brokers, and real estate agencies.",
    workspaceTitle: "Real Estate Sales Workspace",
    pipelineFocus: "Track buyer inquiries, site visits, property shortlists, and closing deals.",
    workflowSteps: ["Buyer Leads", "Site Visit & Quote", "Closed Deals", "Handover Follow-ups"],
    starterTips: [
      "Residential Buying, Commercial Leasing, and Site Visit services are pre-configured.",
      "Schedule property visits and track client locations using Appointments and Client Map.",
      "Use Enquiries to monitor negotiation stages and deal values.",
    ],
    recommendedFeatures: ["CLIENT_MAP", "WHATSAPP", "CAMPAIGNS", "FINANCE", "OCULIX"],
    serviceGroups: [
      {
        name: "Property Sales & Leasing",
        services: ["Residential Buying", "Commercial Leasing", "Site Visit Scheduling", "Plot & Villa Enquiry"],
      },
      {
        name: "Advisory & Support",
        services: ["Property Management", "Home Loan Assistance", "Legal & Documentation"],
      },
    ],
  },
  {
    id: "IT_SAAS",
    label: "IT & Software",
    shortLabel: "IT & Software",
    tagline: "App development, SaaS & tech retainers",
    description: "Tailored for software agencies, SaaS teams, and IT service providers.",
    workspaceTitle: "IT & Software Delivery Hub",
    pipelineFocus: "Manage project scoping, technical proposals, and annual maintenance retainers.",
    workflowSteps: ["Project Leads", "Scoping & Proposal", "Active Accounts", "AMC Renewals"],
    starterTips: [
      "Web & Mobile Development, Cloud, UI/UX, and AMC services are ready in Categories & Services.",
      "Break down project estimates cleanly with Quotations inside Leads.",
      "Track sprint check-ins and contract renewals in Follow-ups.",
    ],
    recommendedFeatures: ["HANDOFFS", "PRODUCTION", "TEAM_CHAT", "FINANCE", "INTEGRATIONS"],
    serviceGroups: [
      {
        name: "Development & Cloud",
        services: ["Web & Mobile App Dev", "SaaS Implementation", "Cloud & DevOps", "UI/UX Design"],
      },
      {
        name: "Support & Retainers",
        services: ["Annual Maintenance (AMC)", "Dedicated Engineering Team", "QA & Security Audit"],
      },
    ],
  },
  {
    id: "HEALTHCARE",
    label: "Healthcare & Clinics",
    shortLabel: "Healthcare",
    tagline: "Consultations, checkups & wellness plans",
    description: "Designed for clinics, dental practices, diagnostics, and wellness centers.",
    workspaceTitle: "Healthcare & Patient Care Hub",
    pipelineFocus: "Organize patient inquiries, appointment bookings, and follow-up care plans.",
    workflowSteps: ["Patient Inquiries", "Appointment Slot", "Active Patients", "Care Follow-ups"],
    starterTips: [
      "Consultations, Health Checkup Packages, and Wellness Plans are pre-loaded in Categories & Services.",
      "Coordinate doctor schedules and patient visits in Appointments.",
      "Set post-visit checkup reminders in Follow-ups.",
    ],
    recommendedFeatures: ["WHATSAPP", "ATTENDANCE", "FINANCE"],
    serviceGroups: [
      {
        name: "Consultations & Care",
        services: ["Doctor Consultation", "Health Checkup Package", "Dental & Skin Care", "Physiotherapy"],
      },
      {
        name: "Diagnostics & Wellness",
        services: ["Lab Tests & Scans", "Nutrition & Wellness Plan", "Follow-up Care"],
      },
    ],
  },
  {
    id: "OTHER",
    label: "Other Business",
    shortLabel: "Other",
    tagline: "Custom business workflow & services",
    description: "Flexible CRM setup tailored to your own industry and service offerings.",
    workspaceTitle: "Custom Business Workspace",
    pipelineFocus: "Capture inquiries, send quotations, and manage client relationships your way.",
    workflowSteps: ["New Leads", "Proposals & Quotes", "Active Clients", "Follow-ups"],
    starterTips: [
      "Customize your own service categories anytime in Categories & Services.",
      "Import existing contacts via Data or Bulk Import to get started quickly.",
      "Invite your team in Team & Roles and assign follow-ups.",
    ],
    recommendedFeatures: [],
    serviceGroups: [
      {
        name: "Core Services",
        services: ["Standard Consultation", "Custom Service Package", "Annual Retainer", "Project Delivery"],
      },
    ],
  },
];

export const onboardingCategorySchema = z
  .object({
    category: z.enum(BUSINESS_CATEGORY_IDS),
    customCategory: z.string().trim().max(100).optional().default(""),
    enabledFeatures: z.array(z.enum(ADDITIONAL_FEATURE_IDS)).optional(),
    overwriteCatalog: z.boolean().optional().default(false),
  })
  .strict()
  .superRefine((data, ctx) => {
    if (data.category === "OTHER" && data.customCategory.trim().length < 2) {
      ctx.addIssue({
        code: "custom",
        path: ["customCategory"],
        message: "Please enter your business category (at least 2 characters).",
      });
    }
  });

export function isRouteEnabledForOrg(
  href: string,
  organization?: { featuresConfigured?: boolean; enabledFeatures?: readonly string[] } | null,
): boolean {
  if (!organization?.featuresConfigured) return true;
  const featureId = ROUTE_TO_FEATURE.get(href);
  if (!featureId) return true;
  return (organization.enabledFeatures ?? []).includes(featureId);
}

export function getBusinessCategoryPreset(category?: string | null): BusinessCategoryPreset | null {
  if (!category) return null;
  return BUSINESS_CATEGORY_PRESETS.find((item) => item.id === category) ?? null;
}

export function buildServiceCatalogForCategory(category: BusinessCategoryId): ServiceCategory[] {
  const preset = getBusinessCategoryPreset(category) ?? BUSINESS_CATEGORY_PRESETS[BUSINESS_CATEGORY_PRESETS.length - 1];
  return preset.serviceGroups.map((group, groupIndex) => ({
    id: `${category.toLowerCase()}-cat-${groupIndex + 1}`,
    name: group.name,
    active: true,
    services: group.services.map((serviceName, serviceIndex) => ({
      id: `${category.toLowerCase()}-svc-${groupIndex + 1}-${serviceIndex + 1}`,
      name: serviceName,
      active: true,
    })),
  }));
}

export function displayBusinessCategory(category?: string | null, customCategory?: string | null): string {
  if (!category) return "";
  if (category === "OTHER") {
    return customCategory?.trim() || "Other Business";
  }
  return getBusinessCategoryPreset(category)?.label ?? category;
}
