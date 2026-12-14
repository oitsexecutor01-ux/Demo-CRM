import type { Prisma } from "@prisma/client";
import { z } from "zod";
import { primaryProfileContact, profileContacts } from "./profile-contact";
import { normalizePhone } from "./validators";

const contact = z.object({
  name: z.string().catch(""),
  phone: z.string().nullish().catch(null),
  whatsappNumber: z.string().nullish().catch(null),
});
const people = z.object({
  contact: contact.nullish().catch(null),
  contacts: z.array(contact).optional().catch(undefined),
  primaryContactIndex: z.number().int().nonnegative().optional().catch(undefined),
});

export const reminderDataSelect = {
  id: true,
  payload: true,
  company: { select: { name: true, city: true } },
  owner: { select: { name: true } },
} satisfies Prisma.DataRecordSelect;

export function reminderDataOption(record: Prisma.DataRecordGetPayload<{ select: typeof reminderDataSelect }>) {
  const profile = people.safeParse(record.payload).data ?? {};
  const primary = primaryProfileContact(profile);
  const dialableContacts = [primary, ...profileContacts(profile)].flatMap(person => {
    if (!person) return [];
    const phone = normalizePhone(person.phone || person.whatsappNumber);
    return /^[1-9]\d{6,14}$/.test(phone) ? [{ name: person.name, phone }] : [];
  });
  const matched = dialableContacts[0];
  return {
    id: record.id,
    name: record.company.name,
    city: record.company.city,
    owner: record.owner.name,
    contactName: matched?.name || primary?.name || null,
    callPhone: matched?.phone ?? null,
  };
}
