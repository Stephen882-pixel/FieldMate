// Replaces ALL data with the demo agent: npm run db:seed
import { PRODUCTS } from '@fieldmate/shared';
import bcrypt from 'bcryptjs';
import {
  Agent,
  Commission,
  KycRecord,
  Lead,
  Payment,
  sequelize,
  Ticket,
  Upload,
} from './models.ts';

if (process.env.NODE_ENV === 'production') throw new Error('Refusing to seed in production');

const DAY = 24 * 60 * 60 * 1000;
const daysAgo = (days: number) => new Date(Date.now() - days * DAY);

// 9 customers, then 24 leads: 3 waiting for KYC, 6 with KYC done, 15 new.
const PEOPLE: [name: string, ward: string, county: string][] = [
  ['Grace Akinyi', 'Ahero', 'Kisumu'],
  ['Peter Njoroge', 'Ol Kalou', 'Nyandarua'],
  ['Mary Chebet', 'Kapsoya', 'Uasin Gishu'],
  ['Joseph Kiprono', 'Litein', 'Kericho'],
  ['Esther Muthoni', 'Kerugoya', 'Kirinyaga'],
  ['Daniel Wafula', 'Kimilili', 'Bungoma'],
  ['Faith Mwende', 'Wote', 'Makueni'],
  ['Samuel Kariuki', 'Naromoru', 'Nyeri'],
  ['Halima Abdi', 'Garissa Township', 'Garissa'],
  ['Wanjiku Kamau', 'Githunguri', 'Kiambu'],
  ['John Barasa', 'Butula', 'Busia'],
  ['Lucy Nyambura', 'Molo', 'Nakuru'],
  ['Grace Achieng', 'Kombewa', 'Kisumu'],
  ['David Mutiso', 'Kitui Central', 'Kitui'],
  ['Agnes Jepkosgei', 'Kabarnet', 'Baringo'],
  ['Michael Ouma', 'Ugunja', 'Siaya'],
  ['Catherine Wairimu', 'Karatina', 'Nyeri'],
  ['Hassan Juma', 'Msambweni', 'Kwale'],
  ['Brian Mutua', 'Kathiani', 'Machakos'],
  ['Janet Moraa', 'Keroka', 'Nyamira'],
  ['Kevin Omondi', 'Homa Bay Central', 'Homa Bay'],
  ['Rose Naliaka', 'Webuye', 'Bungoma'],
  ['Stephen Rotich', 'Bomet Central', 'Bomet'],
  ['Alice Kanini', 'Mwala', 'Machakos'],
  ['Patrick Gitau', 'Gatundu', 'Kiambu'],
  ['Zainab Omar', 'Malindi', 'Kilifi'],
  ['George Simiyu', 'Kitale', 'Trans Nzoia'],
  ['Beatrice Kemunto', 'Ogembo', 'Kisii'],
  ['Paul Lokaale', 'Lodwar', 'Turkana'],
  ['Irene Gakii', 'Nkubu', 'Meru'],
  ['Dennis Kipkemboi', 'Iten', 'Elgeyo Marakwet'],
  ['Mercy Wangari', 'Njoro', 'Nakuru'],
  ['Francis Murithi', 'Chuka', 'Tharaka Nithi'],
];

// [customer index, days ago, amount in KES]: deposits and instalments over four months.
const PAYMENTS: [customer: number, daysAgo: number, amount: number][] = [
  [0, 118, 45000],
  [1, 110, 62000],
  [2, 101, 38000],
  [0, 92, 25000],
  [3, 85, 71000],
  [1, 77, 30000],
  [4, 69, 54000],
  [2, 62, 22000],
  [5, 55, 48000],
  [3, 48, 35000],
  [6, 41, 66000],
  [4, 34, 27000],
  [5, 27, 40000],
  [7, 20, 58000],
  [6, 14, 31000],
  [7, 9, 24000],
  [8, 5, 52000],
  [0, 3, 18000],
  [8, 1, 29000],
];
const COMMISSION_RATE = 0.05;

function leadStatus(index: number) {
  if (index < 9) return 'customer';
  if (index < 12) return 'kyc_pending';
  if (index < 18) return 'kyc_done';
  return 'new';
}

await sequelize.transaction(async (transaction) => {
  await sequelize.query(
    'TRUNCATE agents, leads, uploads, kyc_records, payments, commissions, tickets, conversations, chat_events RESTART IDENTITY',
    { transaction },
  );

  const agent = await Agent.create(
    {
      name: 'Amina Otieno',
      phone: '+254712000111',
      email: 'amina@fieldmate.test',
      passwordHash: await bcrypt.hash('fieldmate', 10),
      region: 'Western Kenya',
    },
    { transaction },
  );

  const leads = await Lead.bulkCreate(
    PEOPLE.map(([fullName, ward, county], i) => ({
      agentId: agent.id,
      fullName,
      phone: `+2547${String(20314507 + i * 1234567).slice(0, 8)}`,
      ward,
      county,
      productInterest: PRODUCTS[i % PRODUCTS.length]!,
      status: leadStatus(i),
      // Customers registered before their first payment, the rest over the last month.
      createdAt: daysAgo(i < 9 ? 125 - i : 34 - i),
    })),
    { transaction },
  );

  // There is no real photo behind this row. It only satisfies the KYC foreign keys.
  const photo = await Upload.create(
    { agentId: agent.id, path: 'seed-placeholder.jpg', mimeType: 'image/jpeg', size: 0 },
    { transaction },
  );
  await KycRecord.bulkCreate(
    leads
      .filter((lead) => lead.status === 'customer' || lead.status === 'kyc_done')
      .map((lead, i) => ({
        leadId: lead.id,
        idType: 'national_id' as const,
        idNumber: String(23456781 + i * 1357),
        dateOfBirth: `19${70 + i}-0${(i % 9) + 1}-15`,
        idFrontFileId: photo.id,
        idBackFileId: photo.id,
        consent: true,
        status: lead.status === 'customer' ? ('verified' as const) : ('submitted' as const),
        verifiedAt: lead.status === 'customer' ? lead.createdAt : null,
      })),
    { transaction },
  );

  const payments = await Payment.bulkCreate(
    PAYMENTS.map(([customer, days, amount]) => ({
      leadId: leads[customer]!.id,
      amount,
      method: 'M-Pesa',
      paidAt: daysAgo(days),
    })),
    { transaction },
  );
  await Commission.bulkCreate(
    payments.map((payment, i) => {
      const age = PAYMENTS[i]![1];
      return {
        agentId: agent.id,
        paymentId: payment.id,
        amount: payment.amount * COMMISSION_RATE,
        status:
          age > 30 ? ('paid' as const) : age > 10 ? ('approved' as const) : ('pending' as const),
        earnedAt: payment.paidAt,
      };
    }),
    { transaction },
  );

  await Ticket.bulkCreate(
    [
      {
        agentId: agent.id,
        type: 'ticket',
        category: 'app',
        subject: 'App is slow to load leads',
        description: 'The leads page takes a long time to open when I am on 3G.',
        status: 'resolved',
        createdAt: daysAgo(6),
      },
      {
        agentId: agent.id,
        type: 'dispute',
        category: 'sale',
        subject: 'Sale: Samuel Kariuki',
        relatedType: 'sale',
        relatedId: payments[13]!.id,
        description: 'The commission on this sale looks lower than expected.',
        createdAt: daysAgo(4),
      },
    ],
    { transaction },
  );
});

console.log('Seeded. Log in as amina@fieldmate.test with password "fieldmate".');
await sequelize.close();
