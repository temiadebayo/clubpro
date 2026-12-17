import {
  type DbClientHandle,
  applyMigrationsOnHandle,
  getDbHandle,
  withPlatformContext,
  withSystemContext,
  withTenantContext,
} from './index';
import {
  saasPlans,
  tenants,
  tenantConfigs,
  saasInvoices,
  users,
  membershipCategories,
  members,
  subscriptionPlans,
  memberSubscriptions,
  subscriptionEvents,
  payments,
  receipts,
  accessCredentials,
  accessEligibilityStates,
  accessOverrides,
  accessSyncEvents,
  productCategories,
  products,
  dockets,
  orders,
  docketLines,
  bills,
  outstandingBalances,
  notifications,
  auditLogs,
  type ModuleKey,
} from './schema';
import { hashPassword } from '@/lib/crypto';
import { buildDefaultTenantConfigs } from '@/modules/platform/service';

export async function seedDatabase(handleOverride?: DbClientHandle) {
  const handle = handleOverride ?? getDbHandle();
  await applyMigrationsOnHandle(handle);

  const existingPlans = await withPlatformContext(
    (tx) => tx.select().from(saasPlans),
    handle
  );
  if (existingPlans.length > 0) {
    return { alreadySeeded: true };
  }

  const defaultPassHash = hashPassword('ClubPro2026!');
  const now = new Date();
  const daysFromNow = (days: number) => new Date(now.getTime() + days * 86_400_000);
  const hoursFromNow = (hrs: number) => new Date(now.getTime() + hrs * 3_600_000);

  // 1. Seed SaaS Plans & Platform Operators + Tenants
  const setup = await withSystemContext(async (tx) => {
    const coreModules: ModuleKey[] = [
      'membership',
      'subscriptions',
      'payments',
      'member_portal',
      'notifications',
      'reporting',
    ];
    const proModules: ModuleKey[] = [...coreModules, 'hospitality'];
    const entModules: ModuleKey[] = [...proModules, 'access_control'];

    const [corePlan] = await tx
      .insert(saasPlans)
      .values({
        code: 'CORE',
        name: 'Core Club Suite',
        annualFeeMinor: 180_000_000, // ₦1,800,000
        currency: 'NGN',
        defaultModules: coreModules,
        maxMembers: 800,
        maxStaff: 20,
      })
      .returning();

    const [proPlan] = await tx
      .insert(saasPlans)
      .values({
        code: 'PROFESSIONAL',
        name: 'Professional Club & Hospitality',
        annualFeeMinor: 320_000_000, // ₦3,200,000
        currency: 'NGN',
        defaultModules: proModules,
        maxMembers: 2000,
        maxStaff: 60,
      })
      .returning();

    const [entPlan] = await tx
      .insert(saasPlans)
      .values({
        code: 'ENTERPRISE',
        name: 'Enterprise Operating Platform',
        annualFeeMinor: 500_000_000, // ₦5,000,000
        currency: 'NGN',
        defaultModules: entModules,
        maxMembers: 5000,
        maxStaff: 150,
      })
      .returning();

    // Platform operator users (joint Movo Labs + Afrizz International operations)
    const [opsAdmin] = await tx
      .insert(users)
      .values({
        scope: 'PLATFORM',
        tenantId: null,
        email: 'ops@clubpro.ng',
        fullName: 'Toluwanimi Adesanya (Platform Ops)',
        phone: '+2348000000001',
        passwordHash: defaultPassHash,
        role: 'PLATFORM_ADMIN',
      })
      .returning();

    await tx.insert(users).values([
      {
        scope: 'PLATFORM',
        tenantId: null,
        email: 'billing@clubpro.ng',
        fullName: 'Kemi Adebowale (Afrizz Commercial Billing)',
        phone: '+2348000000002',
        passwordHash: defaultPassHash,
        role: 'PLATFORM_BILLING',
      },
      {
        scope: 'PLATFORM',
        tenantId: null,
        email: 'support@clubpro.ng',
        fullName: 'Damilola Ojo (Movo Technical Support)',
        phone: '+2348000000003',
        passwordHash: defaultPassHash,
        role: 'PLATFORM_SUPPORT',
      },
    ]);

    // Tenant 1: Ikeja Golf Club (Proposed Pilot Tenant — all modules enabled)
    const [igc] = await tx
      .insert(tenants)
      .values({
        slug: 'ikeja-golf-club',
        shortCode: 'IGC',
        legalName: 'Ikeja Golf Club Limited',
        displayName: 'Ikeja Golf Club',
        lifecycleStatus: 'PILOT_TRIAL',
        saasPlanId: entPlan.id,
        enabledModules: entModules,
        maxMembers: 3000,
        maxStaff: 100,
        supportTier: 'PRIORITY',
        timezone: 'Africa/Lagos',
        currency: 'NGN',
        locale: 'en-NG',
        primaryContactName: 'Chief Olusegun Martins',
        primaryContactEmail: 'gm@ikejagolf.ng',
        primaryContactPhone: '+2348034001000',
        billingContactEmail: 'accounts@ikejagolf.ng',
        licenceStartAt: daysFromNow(-60),
        licenceEndAt: daysFromNow(305),
      })
      .returning();

    const igcConfig = buildDefaultTenantConfigs(
      'Ikeja Golf Club',
      'concierge@ikejagolf.ng',
      '+2348034001000'
    );
    igcConfig.branding.address = 'Works Road, GRA, Ikeja, Lagos';
    igcConfig.reminderPolicy.approved = true;
    igcConfig.reminderPolicy.approvedAt = daysFromNow(-45).toISOString();
    igcConfig.reminderPolicy.approvedBy = 'GM Pilot Discovery Sign-Off';
    igcConfig.gracePolicy.approved = true;
    igcConfig.gracePolicy.approvedAt = daysFromNow(-45).toISOString();
    igcConfig.gracePolicy.approvedBy = 'GM Pilot Discovery Sign-Off';
    igcConfig.hospitalityPolicy.approved = true;
    igcConfig.hospitalityPolicy.approvedAt = daysFromNow(-45).toISOString();
    igcConfig.hospitalityPolicy.approvedBy = 'GM Pilot Discovery Sign-Off';

    await tx.insert(tenantConfigs).values({
      tenantId: igc.id,
      ...igcConfig,
    });

    // Tenant 2: Victoria Island Country Club (Core plan — Hospitality & Access DISABLED)
    const [vicc] = await tx
      .insert(tenants)
      .values({
        slug: 'vi-country-club',
        shortCode: 'VICC',
        legalName: 'Victoria Island Country Club Trustees',
        displayName: 'Victoria Island Country Club',
        lifecycleStatus: 'ACTIVE',
        saasPlanId: corePlan.id,
        enabledModules: coreModules,
        maxMembers: 800,
        maxStaff: 20,
        supportTier: 'STANDARD',
        timezone: 'Africa/Lagos',
        currency: 'NGN',
        locale: 'en-NG',
        primaryContactName: 'Adaeze Nwosu',
        primaryContactEmail: 'admin@vicc.ng',
        primaryContactPhone: '+2348099002000',
        billingContactEmail: 'billing@vicc.ng',
        licenceStartAt: daysFromNow(-90),
        licenceEndAt: daysFromNow(275),
      })
      .returning();

    const viccConfig = buildDefaultTenantConfigs(
      'Victoria Island Country Club',
      'desk@vicc.ng',
      '+2348099002000'
    );
    viccConfig.branding.primaryColor = '#173753';
    viccConfig.branding.address = 'Ahmadu Bello Way, Victoria Island, Lagos';
    await tx.insert(tenantConfigs).values({
      tenantId: vicc.id,
      ...viccConfig,
    });

    // Separate Club Pro SaaS Invoices (BIL-001 / CP-004)
    await tx.insert(saasInvoices).values([
      {
        invoiceRef: 'CPINV-2026-IGC001',
        tenantId: igc.id,
        termStart: daysFromNow(-60),
        termEnd: daysFromNow(305),
        lineItems: [
          {
            type: 'ANNUAL_LICENCE',
            description: 'Club Pro Enterprise Pilot Licence (12 months)',
            amountMinor: 500_000_000,
          },
          {
            type: 'ONBOARDING',
            description: 'Ikeja Membership Register Migration & Staff Training',
            amountMinor: 75_000_000,
          },
        ],
        totalMinor: 575_000_000,
        paidMinor: 575_000_000,
        currency: 'NGN',
        status: 'PAID',
        dueAt: daysFromNow(-46),
        issuedAt: daysFromNow(-60),
      },
      {
        invoiceRef: 'CPINV-2026-VICC01',
        tenantId: vicc.id,
        termStart: daysFromNow(-90),
        termEnd: daysFromNow(275),
        lineItems: [
          {
            type: 'ANNUAL_LICENCE',
            description: 'Club Pro Core Suite Annual Licence',
            amountMinor: 180_000_000,
          },
        ],
        totalMinor: 180_000_000,
        paidMinor: 0,
        currency: 'NGN',
        status: 'ISSUED',
        dueAt: daysFromNow(14),
        issuedAt: daysFromNow(-15),
      },
    ]);

    // IGC Staff Users
    const [igcGm] = await tx
      .insert(users)
      .values({
        scope: 'TENANT',
        tenantId: igc.id,
        email: 'gm@ikejagolf.ng',
        fullName: 'Chief Olusegun Martins (GM)',
        phone: '+2348034001000',
        passwordHash: defaultPassHash,
        role: 'CLUB_ADMIN',
      })
      .returning();

    const [igcMembership, igcFinance, igcAccess, igcBarAdmin, igcWaiter, igcBarman] = await tx
      .insert(users)
      .values([
        {
          scope: 'TENANT',
          tenantId: igc.id,
          email: 'membership@ikejagolf.ng',
          fullName: 'Funke Adebayo (Membership)',
          passwordHash: defaultPassHash,
          role: 'MEMBERSHIP_ADMIN',
        },
        {
          scope: 'TENANT',
          tenantId: igc.id,
          email: 'finance@ikejagolf.ng',
          fullName: 'Ibrahim Musa (Finance)',
          passwordHash: defaultPassHash,
          role: 'FINANCE_OFFICER',
        },
        {
          scope: 'TENANT',
          tenantId: igc.id,
          email: 'access@ikejagolf.ng',
          fullName: 'Segun Ogunleye (Access Control)',
          passwordHash: defaultPassHash,
          role: 'ACCESS_ADMIN',
        },
        {
          scope: 'TENANT',
          tenantId: igc.id,
          email: 'baradmin@ikejagolf.ng',
          fullName: 'Emeka Nwankwo (Bar Admin)',
          passwordHash: defaultPassHash,
          role: 'BAR_ADMIN',
        },
        {
          scope: 'TENANT',
          tenantId: igc.id,
          email: 'waiter@ikejagolf.ng',
          fullName: 'Tunde Adeyemi (Waiter)',
          passwordHash: defaultPassHash,
          role: 'WAITER',
        },
        {
          scope: 'TENANT',
          tenantId: igc.id,
          email: 'barman@ikejagolf.ng',
          fullName: 'Chinedu Okafor (Barman)',
          passwordHash: defaultPassHash,
          role: 'BARMAN',
        },
      ])
      .returning();

    // VICC Staff User
    const [viccAdmin] = await tx
      .insert(users)
      .values({
        scope: 'TENANT',
        tenantId: vicc.id,
        email: 'admin@vicc.ng',
        fullName: 'Adaeze Nwosu (VICC Admin)',
        passwordHash: defaultPassHash,
        role: 'CLUB_ADMIN',
      })
      .returning();

    return {
      opsAdmin,
      igc,
      vicc,
      proPlan,
      igcStaff: { igcGm, igcMembership, igcFinance, igcAccess, igcBarAdmin, igcWaiter, igcBarman },
      viccAdmin,
    };
  }, handle);

  // 2. Seed Ikeja Golf Club domain data INSIDE tenant RLS context
  await withTenantContext(
    setup.igc.id,
    async (tx) => {
      const tenantId = setup.igc.id;
      const { igcGm, igcFinance, igcWaiter, igcBarman, igcAccess } = setup.igcStaff;

      // Membership Categories
      const [catFull, catLadies, catCorp, catCountry, catHonorary] = await tx
        .insert(membershipCategories)
        .values([
          {
            tenantId,
            code: 'FULL',
            name: 'Full Golf Member',
            description: 'Full 7-day course and clubhouse privileges',
            defaultCreditThresholdMinor: 10_000_000, // ₦100,000
          },
          {
            tenantId,
            code: 'LADIES',
            name: 'Lady Member',
            description: 'Full Ladies section golf & clubhouse access',
            defaultCreditThresholdMinor: 7_500_000, // ₦75,000
          },
          {
            tenantId,
            code: 'CORPORATE',
            name: 'Corporate Nominee',
            description: 'Corporate sponsored golf membership',
            defaultCreditThresholdMinor: 25_000_000, // ₦250,000
          },
          {
            tenantId,
            code: 'COUNTRY',
            name: 'Country Member',
            description: 'Non-resident Lagos visiting member',
            defaultCreditThresholdMinor: 5_000_000, // ₦50,000
          },
          {
            tenantId,
            code: 'HONORARY',
            name: 'Honorary / Life Trustee',
            description: 'Exempted honorary membership',
            defaultCreditThresholdMinor: 15_000_000, // ₦150,000
          },
        ])
        .returning();

      // Subscription Plans
      const [planFull, planLadies, planCorp, planSemi] = await tx
        .insert(subscriptionPlans)
        .values([
          {
            tenantId,
            code: 'ANNUAL-FULL',
            name: 'Annual Full Membership',
            categoryId: catFull.id,
            billingPeriod: 'ANNUAL',
            durationDays: 365,
            feeMinor: 25_000_000, // ₦250,000
            renewalRule: 'EXTEND_FROM_EXPIRY',
          },
          {
            tenantId,
            code: 'ANNUAL-LADIES',
            name: 'Annual Lady Membership',
            categoryId: catLadies.id,
            billingPeriod: 'ANNUAL',
            durationDays: 365,
            feeMinor: 18_000_000, // ₦180,000
            renewalRule: 'EXTEND_FROM_EXPIRY',
          },
          {
            tenantId,
            code: 'ANNUAL-CORP',
            name: 'Annual Corporate Nominee',
            categoryId: catCorp.id,
            billingPeriod: 'ANNUAL',
            durationDays: 365,
            feeMinor: 60_000_000, // ₦600,000
            renewalRule: 'EXTEND_FROM_EXPIRY',
          },
          {
            tenantId,
            code: 'SEMI-FULL',
            name: 'Semi-Annual Full Membership',
            categoryId: catFull.id,
            billingPeriod: 'SEMI_ANNUAL',
            durationDays: 182,
            feeMinor: 13_500_000, // ₦135,000
            renewalRule: 'START_FROM_PAYMENT',
          },
        ])
        .returning();

      // 10 realistic members covering all lifecycle statuses + shared MEM-001 overlap test
      const seededMembers = await tx
        .insert(members)
        .values([
          {
            tenantId,
            memberId: 'IGC-00101',
            firstName: 'Adewale',
            lastName: 'Balogun',
            email: 'adewale.balogun@example.ng',
            phone: '+2348031110101',
            categoryId: catFull.id,
            standing: 'ACTIVE',
            dateJoined: daysFromNow(-1200),
            address: '14 Joel Ogunnaike Street, Ikeja GRA, Lagos',
          },
          {
            tenantId,
            memberId: 'IGC-00102',
            firstName: 'Ngozi',
            lastName: 'Eze',
            email: 'ngozi.eze@example.ng',
            phone: '+2348031110102',
            categoryId: catLadies.id,
            standing: 'ACTIVE',
            dateJoined: daysFromNow(-800),
            address: '8 Isaac John Street, Ikeja GRA, Lagos',
          },
          {
            tenantId,
            memberId: 'IGC-00103',
            firstName: 'Babajide',
            lastName: 'Sanwo',
            email: 'babajide.sanwo@example.ng',
            phone: '+2348031110103',
            categoryId: catCorp.id,
            standing: 'ACTIVE',
            dateJoined: daysFromNow(-400),
          },
          {
            tenantId,
            memberId: 'IGC-00104',
            firstName: 'Yusuf',
            lastName: 'Danladi',
            email: 'yusuf.danladi@example.ng',
            phone: '+2348031110104',
            categoryId: catFull.id,
            standing: 'ACTIVE',
            dateJoined: daysFromNow(-600),
          },
          {
            tenantId,
            memberId: 'IGC-00105',
            firstName: 'Chukwuemeka',
            lastName: 'Obi',
            email: 'emeka.obi@example.ng',
            phone: '+2348031110105',
            categoryId: catCountry.id,
            standing: 'ACTIVE',
            dateJoined: daysFromNow(-500),
          },
          {
            tenantId,
            memberId: 'IGC-00106',
            firstName: 'Olufemi',
            lastName: 'Williams',
            email: 'olufemi.williams@example.ng',
            phone: '+2348031110106',
            categoryId: catFull.id,
            standing: 'SUSPENDED',
            dateJoined: daysFromNow(-900),
          },
          {
            tenantId,
            memberId: 'IGC-00107',
            firstName: 'Amina',
            lastName: 'Bello',
            email: 'amina.bello@example.ng',
            phone: '+2348031110107',
            categoryId: catHonorary.id,
            standing: 'ACTIVE',
            dateJoined: daysFromNow(-2500),
          },
          {
            tenantId,
            memberId: 'IGC-00108',
            firstName: 'Rotimi',
            lastName: 'Coker',
            email: 'rotimi.coker@example.ng',
            phone: '+2348031110108',
            categoryId: catFull.id,
            standing: 'ACTIVE',
            dateJoined: daysFromNow(-300),
          },
          {
            tenantId,
            memberId: 'IGC-00109',
            firstName: 'Sadiq',
            lastName: 'Abubakar',
            email: 'sadiq.abubakar@example.ng',
            phone: '+2348031110109',
            categoryId: catCorp.id,
            standing: 'ACTIVE',
            dateJoined: daysFromNow(-700),
          },
          {
            tenantId,
            memberId: 'MEM-001',
            firstName: 'Kunle',
            lastName: 'Afolayan',
            email: 'kunle.afolayan@example.ng',
            phone: '+2348031110999',
            categoryId: catFull.id,
            standing: 'ACTIVE',
            dateJoined: daysFromNow(-150),
          },
        ])
        .returning();

      const [m1, m2, m3, m4, m5, m6, m7, m8, m9, mOverlap] = seededMembers;

      // Portal login accounts for Adewale (m1) and Ngozi (m2)
      await tx.insert(users).values([
        {
          scope: 'TENANT',
          tenantId,
          memberUuid: m1.id,
          email: m1.email!,
          fullName: `${m1.firstName} ${m1.lastName}`,
          phone: m1.phone,
          passwordHash: defaultPassHash,
          role: 'MEMBER',
        },
        {
          scope: 'TENANT',
          tenantId,
          memberUuid: m2.id,
          email: m2.email!,
          fullName: `${m2.firstName} ${m2.lastName}`,
          phone: m2.phone,
          passwordHash: defaultPassHash,
          role: 'MEMBER',
        },
      ]);

      // Member Subscriptions across all PRD states
      const subs = await tx
        .insert(memberSubscriptions)
        .values([
          {
            tenantId,
            memberUuid: m1.id,
            planId: planFull.id,
            status: 'ACTIVE',
            feeSnapshotMinor: planFull.feeMinor,
            startDate: daysFromNow(-120),
            expiryDate: daysFromNow(245),
            isCurrent: true,
          },
          {
            tenantId,
            memberUuid: m2.id,
            planId: planLadies.id,
            status: 'EXPIRING_SOON',
            feeSnapshotMinor: planLadies.feeMinor,
            startDate: daysFromNow(-353),
            expiryDate: daysFromNow(12),
            isCurrent: true,
          },
          {
            tenantId,
            memberUuid: m3.id,
            planId: planCorp.id,
            status: 'ACTIVE',
            feeSnapshotMinor: planCorp.feeMinor,
            startDate: daysFromNow(-60),
            expiryDate: daysFromNow(305),
            isCurrent: true,
          },
          {
            tenantId,
            memberUuid: m4.id,
            planId: planFull.id,
            status: 'GRACE_PERIOD',
            feeSnapshotMinor: planFull.feeMinor,
            startDate: daysFromNow(-366),
            expiryDate: daysFromNow(-1),
            graceUntil: hoursFromNow(24),
            isCurrent: true,
          },
          {
            tenantId,
            memberUuid: m5.id,
            planId: planSemi.id,
            status: 'EXPIRED',
            feeSnapshotMinor: planSemi.feeMinor,
            startDate: daysFromNow(-210),
            expiryDate: daysFromNow(-28),
            isCurrent: true,
          },
          {
            tenantId,
            memberUuid: m6.id,
            planId: planFull.id,
            status: 'SUSPENDED',
            feeSnapshotMinor: planFull.feeMinor,
            startDate: daysFromNow(-180),
            expiryDate: daysFromNow(185),
            overrideReason: 'Disciplinary committee hold',
            approvedByUserId: igcGm.id,
            isCurrent: true,
          },
          {
            tenantId,
            memberUuid: m7.id,
            planId: planFull.id,
            status: 'EXEMPTED',
            feeSnapshotMinor: 0,
            discountOrOverrideMinor: planFull.feeMinor,
            overrideReason: 'Life Trustee Annual Fee Waiver',
            approvedByUserId: igcGm.id,
            startDate: daysFromNow(-300),
            expiryDate: daysFromNow(3650),
            isCurrent: true,
          },
          {
            tenantId,
            memberUuid: m8.id,
            planId: planFull.id,
            status: 'PENDING_PAYMENT',
            feeSnapshotMinor: planFull.feeMinor,
            startDate: daysFromNow(-370),
            expiryDate: daysFromNow(-5),
            isCurrent: true,
          },
          {
            tenantId,
            memberUuid: m9.id,
            planId: planCorp.id,
            status: 'ACTIVE',
            feeSnapshotMinor: planCorp.feeMinor,
            startDate: daysFromNow(-90),
            expiryDate: daysFromNow(275),
            isCurrent: true,
          },
          {
            tenantId,
            memberUuid: mOverlap.id,
            planId: planFull.id,
            status: 'ACTIVE',
            feeSnapshotMinor: planFull.feeMinor,
            startDate: daysFromNow(-30),
            expiryDate: daysFromNow(335),
            isCurrent: true,
          },
        ])
        .returning();

      await tx.insert(subscriptionEvents).values(
        subs.map((s) => ({
          tenantId,
          memberSubscriptionId: s.id,
          memberUuid: s.memberUuid,
          eventType: 'CREATED',
          newStatus: s.status,
          newExpiry: s.expiryDate,
          actorUserId: igcGm.id,
          reason: 'Pilot initial membership baseline',
        }))
      );

      // Verified & Pending Subscription Payments + Receipts across active/expiring/pending members
      const [subPay1, subPay2, subPayM2, subPayM9, subPayMOverlap] = await tx
        .insert(payments)
        .values([
          {
            tenantId,
            paymentRef: 'PAY-IGC-20260901-A101',
            memberUuid: m1.id,
            obligationType: 'SUBSCRIPTION',
            obligationId: subs[0].id,
            amountMinor: planFull.feeMinor,
            method: 'ONLINE_GATEWAY',
            provider: 'PAYSTACK',
            providerReference: 'PSK-900101',
            payerName: 'Adewale Balogun',
            status: 'VERIFIED',
            recordedByUserId: igcGm.id,
            verifiedByUserId: igcFinance.id,
            createdAt: daysFromNow(-120),
            verifiedAt: daysFromNow(-120),
            verificationSource: 'WEBHOOK',
          },
          {
            tenantId,
            paymentRef: 'PAY-IGC-20261015-B303',
            memberUuid: m3.id,
            obligationType: 'SUBSCRIPTION',
            obligationId: subs[2].id,
            amountMinor: planCorp.feeMinor,
            method: 'BANK_TRANSFER',
            provider: 'OFFLINE',
            providerReference: 'NIP-CORP-88412',
            payerName: 'Zenith Corporate Treasury',
            status: 'VERIFIED',
            recordedByUserId: igcGm.id,
            verifiedByUserId: igcFinance.id,
            createdAt: daysFromNow(-60),
            verifiedAt: daysFromNow(-60),
            verificationSource: 'FINANCE_VERIFICATION',
          },
          {
            tenantId,
            paymentRef: 'PAY-IGC-20251228-N201',
            memberUuid: m2.id,
            obligationType: 'SUBSCRIPTION',
            obligationId: subs[1].id,
            amountMinor: planLadies.feeMinor,
            method: 'ONLINE_GATEWAY',
            provider: 'PAYSTACK',
            providerReference: 'PSK-202588',
            payerName: 'Ngozi Eze',
            status: 'VERIFIED',
            recordedByUserId: igcGm.id,
            verifiedByUserId: igcFinance.id,
            createdAt: daysFromNow(-353),
            verifiedAt: daysFromNow(-353),
            verificationSource: 'WEBHOOK',
          },
          {
            tenantId,
            paymentRef: 'PAY-IGC-20260918-S902',
            memberUuid: m9.id,
            obligationType: 'SUBSCRIPTION',
            obligationId: subs[8].id,
            amountMinor: planCorp.feeMinor,
            method: 'BANK_TRANSFER',
            provider: 'OFFLINE',
            providerReference: 'NIP-771204',
            payerName: 'Sadiq Abubakar',
            status: 'VERIFIED',
            recordedByUserId: igcGm.id,
            verifiedByUserId: igcFinance.id,
            createdAt: daysFromNow(-90),
            verifiedAt: daysFromNow(-90),
            verificationSource: 'FINANCE_VERIFICATION',
          },
          {
            tenantId,
            paymentRef: 'PAY-IGC-20261117-K100',
            memberUuid: mOverlap.id,
            obligationType: 'SUBSCRIPTION',
            obligationId: subs[9].id,
            amountMinor: planFull.feeMinor,
            method: 'POS_CARD',
            provider: 'OFFLINE',
            providerReference: 'POS-441098',
            payerName: 'Kunle Afolayan',
            status: 'VERIFIED',
            recordedByUserId: igcGm.id,
            verifiedByUserId: igcFinance.id,
            createdAt: daysFromNow(-30),
            verifiedAt: daysFromNow(-30),
            verificationSource: 'FINANCE_VERIFICATION',
          },
          {
            tenantId,
            paymentRef: 'PAY-IGC-20261215-R801',
            memberUuid: m8.id,
            obligationType: 'SUBSCRIPTION',
            obligationId: subs[7].id,
            amountMinor: planFull.feeMinor,
            method: 'BANK_TRANSFER',
            provider: 'OFFLINE',
            providerReference: 'NIP-PENDING-801',
            payerName: 'Rotimi Coker',
            status: 'PENDING',
            recordedByUserId: igcGm.id,
            notes: 'Awaiting bank statement confirmation',
            createdAt: daysFromNow(-2),
          },
        ])
        .returning();

      await tx.insert(receipts).values([
        {
          tenantId,
          receiptRef: 'RCP-IGC-20260901-A101',
          paymentId: subPay1.id,
          memberUuid: m1.id,
          obligationType: 'SUBSCRIPTION',
          obligationSummary: 'Club Membership Subscription (Annual Full Membership)',
          amountMinor: subPay1.amountMinor,
          paymentMethod: subPay1.method,
          issuedAt: daysFromNow(-120),
          issuedByUserId: igcFinance.id,
        },
        {
          tenantId,
          receiptRef: 'RCP-IGC-20261015-B303',
          paymentId: subPay2.id,
          memberUuid: m3.id,
          obligationType: 'SUBSCRIPTION',
          obligationSummary: 'Club Membership Subscription (Annual Corporate Nominee)',
          amountMinor: subPay2.amountMinor,
          paymentMethod: subPay2.method,
          issuedAt: daysFromNow(-60),
          issuedByUserId: igcFinance.id,
        },
        {
          tenantId,
          receiptRef: 'RCP-IGC-20251228-N201',
          paymentId: subPayM2.id,
          memberUuid: m2.id,
          obligationType: 'SUBSCRIPTION',
          obligationSummary: 'Club Membership Subscription (Annual Lady Membership)',
          amountMinor: subPayM2.amountMinor,
          paymentMethod: subPayM2.method,
          issuedAt: daysFromNow(-353),
          issuedByUserId: igcFinance.id,
        },
        {
          tenantId,
          receiptRef: 'RCP-IGC-20260918-S902',
          paymentId: subPayM9.id,
          memberUuid: m9.id,
          obligationType: 'SUBSCRIPTION',
          obligationSummary: 'Club Membership Subscription (Annual Corporate Nominee)',
          amountMinor: subPayM9.amountMinor,
          paymentMethod: subPayM9.method,
          issuedAt: daysFromNow(-90),
          issuedByUserId: igcFinance.id,
        },
        {
          tenantId,
          receiptRef: 'RCP-IGC-20261117-K100',
          paymentId: subPayMOverlap.id,
          memberUuid: mOverlap.id,
          obligationType: 'SUBSCRIPTION',
          obligationSummary: 'Club Membership Subscription (Annual Full Membership)',
          amountMinor: subPayMOverlap.amountMinor,
          paymentMethod: subPayMOverlap.method,
          issuedAt: daysFromNow(-30),
          issuedByUserId: igcFinance.id,
        },
      ]);

      // Access Control Credentials, Eligibility, 1 Failed Sync Event & 1 Override
      const creds = await tx
        .insert(accessCredentials)
        .values([
          { tenantId, memberUuid: m1.id, credentialUid: 'RFID-IGC-0101', credentialType: 'RFID_CARD' },
          { tenantId, memberUuid: m2.id, credentialUid: 'RFID-IGC-0102', credentialType: 'RFID_CARD' },
          { tenantId, memberUuid: m3.id, credentialUid: 'RFID-IGC-0103', credentialType: 'RFID_CARD' },
          { tenantId, memberUuid: m4.id, credentialUid: 'RFID-IGC-0104', credentialType: 'RFID_CARD' },
          { tenantId, memberUuid: m5.id, credentialUid: 'RFID-IGC-0105', credentialType: 'RFID_CARD' },
          { tenantId, memberUuid: m6.id, credentialUid: 'RFID-IGC-0106', credentialType: 'RFID_CARD' },
          { tenantId, memberUuid: m7.id, credentialUid: 'RFID-IGC-0107', credentialType: 'RFID_CARD' },
        ])
        .returning();

      const [overrideM5] = await tx
        .insert(accessOverrides)
        .values({
          tenantId,
          memberUuid: m5.id,
          overrideEffect: 'PERMITTED',
          reason: 'Captain Invitation — Temporary 48h Tournament Courtesy Pass',
          effectiveFrom: daysFromNow(-1),
          expiresAt: daysFromNow(1),
          createdByUserId: igcAccess.id,
        })
        .returning();

      await tx.insert(accessEligibilityStates).values([
        {
          tenantId,
          memberUuid: m1.id,
          computedEligibility: 'PERMITTED',
          effectiveEligibility: 'PERMITTED',
          basisSummary: 'Standing: ACTIVE · Subscription: ACTIVE',
          syncState: 'SYNCED',
          providerReportedState: 'PERMITTED',
          lastSyncedAt: daysFromNow(-1),
        },
        {
          tenantId,
          memberUuid: m2.id,
          computedEligibility: 'PERMITTED',
          effectiveEligibility: 'PERMITTED',
          basisSummary: 'Standing: ACTIVE · Subscription: EXPIRING_SOON',
          syncState: 'SYNCED',
          providerReportedState: 'PERMITTED',
          lastSyncedAt: daysFromNow(-1),
        },
        {
          tenantId,
          memberUuid: m3.id,
          computedEligibility: 'PERMITTED',
          effectiveEligibility: 'PERMITTED',
          basisSummary: 'Standing: ACTIVE · Subscription: ACTIVE',
          syncState: 'SYNCED',
          providerReportedState: 'PERMITTED',
          lastSyncedAt: daysFromNow(-1),
        },
        {
          tenantId,
          memberUuid: m4.id,
          computedEligibility: 'PERMITTED',
          effectiveEligibility: 'PERMITTED',
          basisSummary: 'Standing: ACTIVE · Subscription: GRACE_PERIOD',
          syncState: 'SYNC_FAILED',
          providerReportedState: 'PERMITTED',
        },
        {
          tenantId,
          memberUuid: m5.id,
          computedEligibility: 'RESTRICTED',
          effectiveEligibility: 'OVERRIDE_PERMITTED',
          basisSummary: 'Standing: ACTIVE · Subscription: EXPIRED · Override: PERMITTED',
          syncState: 'SYNCED',
          providerReportedState: 'PERMITTED',
          activeOverrideId: overrideM5.id,
          lastSyncedAt: daysFromNow(-1),
        },
        {
          tenantId,
          memberUuid: m6.id,
          computedEligibility: 'RESTRICTED',
          effectiveEligibility: 'RESTRICTED',
          basisSummary: 'Standing: SUSPENDED · Subscription: SUSPENDED',
          syncState: 'SYNCED',
          providerReportedState: 'RESTRICTED',
          lastSyncedAt: daysFromNow(-2),
        },
        {
          tenantId,
          memberUuid: m7.id,
          computedEligibility: 'PERMITTED',
          effectiveEligibility: 'PERMITTED',
          basisSummary: 'Standing: ACTIVE · Subscription: EXEMPTED',
          syncState: 'SYNCED',
          providerReportedState: 'PERMITTED',
          lastSyncedAt: daysFromNow(-5),
        },
        {
          tenantId,
          memberUuid: m8.id,
          computedEligibility: 'RESTRICTED',
          effectiveEligibility: 'RESTRICTED',
          basisSummary: 'Standing: ACTIVE · Subscription: PENDING_PAYMENT',
          syncState: 'NOT_MAPPED',
        },
        {
          tenantId,
          memberUuid: m9.id,
          computedEligibility: 'PERMITTED',
          effectiveEligibility: 'PERMITTED',
          basisSummary: 'Standing: ACTIVE · Subscription: ACTIVE',
          syncState: 'NOT_MAPPED',
        },
        {
          tenantId,
          memberUuid: mOverlap.id,
          computedEligibility: 'PERMITTED',
          effectiveEligibility: 'PERMITTED',
          basisSummary: 'Standing: ACTIVE · Subscription: ACTIVE',
          syncState: 'NOT_MAPPED',
        },
      ]);

      await tx.insert(accessSyncEvents).values([
        {
          tenantId,
          memberUuid: m4.id,
          credentialId: creds[3].id,
          previousEligibility: 'PERMITTED',
          targetEligibility: 'PERMITTED',
          triggerReason: 'Subscription entered 48h grace period',
          providerName: 'SIMULATED',
          status: 'FAILED',
          attemptCount: 1,
          maxAttempts: 3,
          nextRetryAt: hoursFromNow(1),
          errorMessage: 'Main clubhouse turnstile controller timed out (demo retry ready)',
          actorUserId: igcAccess.id,
        },
      ]);

      // Bar Drink Catalogue (HOS-021)
      const [catBeer, catSpirits, catSoft] = await tx
        .insert(productCategories)
        .values([
          { tenantId, name: 'Beers & Stouts', kind: 'DRINK', sortOrder: 1 },
          { tenantId, name: 'Spirits & Wines', kind: 'DRINK', sortOrder: 2 },
          { tenantId, name: 'Soft Drinks & Cocktails', kind: 'DRINK', sortOrder: 3 },
        ])
        .returning();

      const drinkRows = await tx
        .insert(products)
        .values([
          { tenantId, categoryId: catBeer.id, sku: 'DRK-STAR', name: 'Star Lager (60cl)', unitPriceMinor: 150_000, isAvailable: true },
          { tenantId, categoryId: catBeer.id, sku: 'DRK-HEIN', name: 'Heineken (60cl)', unitPriceMinor: 200_000, isAvailable: true },
          { tenantId, categoryId: catBeer.id, sku: 'DRK-GUIN', name: 'Guinness Foreign Extra', unitPriceMinor: 220_000, isAvailable: true },
          { tenantId, categoryId: catSoft.id, sku: 'DRK-CHAP', name: 'Clubhouse Chapman Pitcher', unitPriceMinor: 450_000, isAvailable: true },
          { tenantId, categoryId: catSpirits.id, sku: 'DRK-HENN', name: 'Hennessy VSOP (Shot)', unitPriceMinor: 850_000, isAvailable: true },
          { tenantId, categoryId: catSpirits.id, sku: 'DRK-GLEN', name: 'Glenfiddich 12yr (Bottle)', unitPriceMinor: 9_500_000, isAvailable: true },
          { tenantId, categoryId: catSoft.id, sku: 'DRK-WATR', name: 'Eva Table Water (75cl)', unitPriceMinor: 60_000, isAvailable: true },
          { tenantId, categoryId: catSoft.id, sku: 'DRK-ORNG', name: 'Freshly Squeezed Orange Juice', unitPriceMinor: 300_000, isAvailable: true },
          { tenantId, categoryId: catSoft.id, sku: 'DRK-MALT', name: 'Maltina Classic', unitPriceMinor: 120_000, isAvailable: true },
          { tenantId, categoryId: catSoft.id, sku: 'DRK-ZOBO', name: 'Spiced Zobo Reserve', unitPriceMinor: 180_000, isAvailable: false },
        ])
        .returning();

      const [pStar, pHein, pGuin, pChap, pHenn, , pWatr, pOrng, pMalt] = drinkRows;
      const todayOp = new Date().toISOString().slice(0, 10);

      // Docket 1: OPEN docket for Adewale Balogun (m1)
      const [dckOpen] = await tx
        .insert(dockets)
        .values({
          tenantId,
          docketRef: 'DCK-IGC-20261204-OPEN1',
          memberUuid: m1.id,
          status: 'OPEN',
          runningTotalMinor: 850_000, // ₦8,500
          openedByUserId: igcBarman.id,
          operatingDate: todayOp,
        })
        .returning();

      const [ordOpen] = await tx
        .insert(orders)
        .values({
          tenantId,
          orderRef: 'ORD-IGC-20261204-001',
          docketId: dckOpen.id,
          memberUuid: m1.id,
          isGuestOrder: true,
          guestName: 'Engr. Kayode Femi (Visiting Guest)',
          waiterUserId: igcWaiter.id,
          barmanUserId: igcBarman.id,
          status: 'ISSUED',
          issuedAt: hoursFromNow(-2),
        })
        .returning();

      await tx.insert(docketLines).values([
        {
          tenantId,
          docketId: dckOpen.id,
          orderId: ordOpen.id,
          productId: pHein.id,
          productNameSnapshot: pHein.name,
          unitPriceSnapshotMinor: pHein.unitPriceMinor,
          qtyOrdered: 2,
          qtyIssued: 2,
          lineTotalMinor: 400_000,
          status: 'ISSUED',
        },
        {
          tenantId,
          docketId: dckOpen.id,
          orderId: ordOpen.id,
          productId: pChap.id,
          productNameSnapshot: pChap.name,
          unitPriceSnapshotMinor: pChap.unitPriceMinor,
          qtyOrdered: 1,
          qtyIssued: 1,
          lineTotalMinor: 450_000,
          status: 'ISSUED',
        },
      ]);

      // Submitted incoming order waiting for Barman confirmation
      const [ordSubmitted] = await tx
        .insert(orders)
        .values({
          tenantId,
          orderRef: 'ORD-IGC-20261204-002',
          memberUuid: m3.id,
          isGuestOrder: false,
          waiterUserId: igcWaiter.id,
          status: 'SUBMITTED',
          notes: 'Terrace table 4 — chill extra cold',
        })
        .returning();

      await tx.insert(docketLines).values([
        {
          tenantId,
          orderId: ordSubmitted.id,
          productId: pStar.id,
          productNameSnapshot: pStar.name,
          unitPriceSnapshotMinor: pStar.unitPriceMinor,
          qtyOrdered: 3,
          qtyIssued: 0,
          lineTotalMinor: 0,
          status: 'PENDING',
        },
      ]);

      // Docket 2: AWAITING_PAYMENT for Ngozi Eze (m2)
      const [dckBill] = await tx
        .insert(dockets)
        .values({
          tenantId,
          docketRef: 'DCK-IGC-20261204-BILL2',
          memberUuid: m2.id,
          status: 'AWAITING_PAYMENT',
          runningTotalMinor: 1_290_000, // ₦12,900
          openedByUserId: igcBarman.id,
          operatingDate: todayOp,
        })
        .returning();

      const [ordBill] = await tx
        .insert(orders)
        .values({
          tenantId,
          orderRef: 'ORD-IGC-20261204-003',
          docketId: dckBill.id,
          memberUuid: m2.id,
          waiterUserId: igcWaiter.id,
          barmanUserId: igcBarman.id,
          status: 'ISSUED',
          issuedAt: hoursFromNow(-3),
        })
        .returning();

      await tx.insert(docketLines).values([
        {
          tenantId,
          docketId: dckBill.id,
          orderId: ordBill.id,
          productId: pGuin.id,
          productNameSnapshot: pGuin.name,
          unitPriceSnapshotMinor: pGuin.unitPriceMinor,
          qtyOrdered: 2,
          qtyIssued: 2,
          lineTotalMinor: 440_000,
          status: 'ISSUED',
        },
        {
          tenantId,
          docketId: dckBill.id,
          orderId: ordBill.id,
          productId: pHenn.id,
          productNameSnapshot: pHenn.name,
          unitPriceSnapshotMinor: pHenn.unitPriceMinor,
          qtyOrdered: 1,
          qtyIssued: 1,
          lineTotalMinor: 850_000,
          status: 'ISSUED',
        },
      ]);

      await tx.insert(bills).values({
        tenantId,
        billRef: 'BIL-IGC-20261204-002',
        docketId: dckBill.id,
        memberUuid: m2.id,
        subtotalMinor: 1_290_000,
        totalMinor: 1_290_000,
        verifiedPaidMinor: 0,
        remainingMinor: 1_290_000,
        financialStatus: 'UNPAID',
        generatedByUserId: igcBarman.id,
      });

      // Docket 3: PAYMENT_VERIFICATION for Babajide Sanwo (m3) — awaiting Finance Officer
      const [dckVerif] = await tx
        .insert(dockets)
        .values({
          tenantId,
          docketRef: 'DCK-IGC-20261204-VRF3',
          memberUuid: m3.id,
          status: 'PAYMENT_VERIFICATION',
          runningTotalMinor: 1_700_000, // ₦17,000
          openedByUserId: igcBarman.id,
          operatingDate: todayOp,
        })
        .returning();

      const [ordVerif] = await tx
        .insert(orders)
        .values({
          tenantId,
          orderRef: 'ORD-IGC-20261204-004',
          docketId: dckVerif.id,
          memberUuid: m3.id,
          waiterUserId: igcWaiter.id,
          barmanUserId: igcBarman.id,
          status: 'ISSUED',
          issuedAt: hoursFromNow(-4),
        })
        .returning();

      await tx.insert(docketLines).values([
        {
          tenantId,
          docketId: dckVerif.id,
          orderId: ordVerif.id,
          productId: pHenn.id,
          productNameSnapshot: pHenn.name,
          unitPriceSnapshotMinor: pHenn.unitPriceMinor,
          qtyOrdered: 2,
          qtyIssued: 2,
          lineTotalMinor: 1_700_000,
          status: 'ISSUED',
        },
      ]);

      const [billVerif] = await tx
        .insert(bills)
        .values({
          tenantId,
          billRef: 'BIL-IGC-20261204-003',
          docketId: dckVerif.id,
          memberUuid: m3.id,
          subtotalMinor: 1_700_000,
          totalMinor: 1_700_000,
          verifiedPaidMinor: 0,
          remainingMinor: 1_700_000,
          financialStatus: 'UNPAID',
          generatedByUserId: igcBarman.id,
        })
        .returning();

      await tx.insert(payments).values({
        tenantId,
        paymentRef: 'PAY-IGC-20261204-H301',
        memberUuid: m3.id,
        obligationType: 'HOSPITALITY_BILL',
        obligationId: billVerif.id,
        amountMinor: 1_700_000,
        method: 'POS_CARD',
        provider: 'OFFLINE',
        providerReference: 'POS-TERM-9921',
        payerName: 'Babajide Sanwo',
        status: 'PENDING',
        recordedByUserId: igcWaiter.id,
        createdAt: hoursFromNow(-3),
        notes: 'POS slip collected at Lounge B',
        metadata: { docketId: dckVerif.id, docketRef: dckVerif.docketRef, billRef: billVerif.billRef },
      });

      // Docket 4: PENDING_PAYMENT (Deferred) for Adewale Balogun (m1)
      const [dckDef] = await tx
        .insert(dockets)
        .values({
          tenantId,
          docketRef: 'DCK-IGC-20261201-DEF4',
          memberUuid: m1.id,
          status: 'PENDING_PAYMENT',
          runningTotalMinor: 2_550_000, // ₦25,500
          openedByUserId: igcBarman.id,
          closedAt: daysFromNow(-3),
          operatingDate: daysFromNow(-3).toISOString().slice(0, 10),
        })
        .returning();

      const [ordDef] = await tx
        .insert(orders)
        .values({
          tenantId,
          orderRef: 'ORD-IGC-20261201-009',
          docketId: dckDef.id,
          memberUuid: m1.id,
          waiterUserId: igcWaiter.id,
          barmanUserId: igcBarman.id,
          status: 'ISSUED',
          issuedAt: daysFromNow(-3),
        })
        .returning();

      await tx.insert(docketLines).values([
        {
          tenantId,
          docketId: dckDef.id,
          orderId: ordDef.id,
          productId: pHenn.id,
          productNameSnapshot: pHenn.name,
          unitPriceSnapshotMinor: pHenn.unitPriceMinor,
          qtyOrdered: 3,
          qtyIssued: 3,
          lineTotalMinor: 2_550_000,
          status: 'ISSUED',
        },
      ]);

      const [billDef] = await tx
        .insert(bills)
        .values({
          tenantId,
          billRef: 'BIL-IGC-20261201-009',
          docketId: dckDef.id,
          memberUuid: m1.id,
          subtotalMinor: 2_550_000,
          totalMinor: 2_550_000,
          verifiedPaidMinor: 0,
          remainingMinor: 2_550_000,
          financialStatus: 'DEFERRED',
          generatedByUserId: igcBarman.id,
          generatedAt: daysFromNow(-3),
        })
        .returning();

      await tx.insert(outstandingBalances).values({
        tenantId,
        memberUuid: m1.id,
        billId: billDef.id,
        docketId: dckDef.id,
        originalAmountMinor: 2_550_000,
        verifiedPaidMinor: 0,
        remainingAmountMinor: 2_550_000,
        deferralReason: 'Captain flight round — settle via transfer on Friday',
        approvedByUserId: igcGm.id,
        approvedAt: daysFromNow(-3),
        status: 'OPEN',
      });

      // Docket 5: SETTLED for Sadiq Abubakar (m9)
      const [dckSettled] = await tx
        .insert(dockets)
        .values({
          tenantId,
          docketRef: 'DCK-IGC-20261203-SET5',
          memberUuid: m9.id,
          status: 'SETTLED',
          runningTotalMinor: 900_000,
          openedByUserId: igcBarman.id,
          closedAt: daysFromNow(-1),
          settledAt: daysFromNow(-1),
          operatingDate: daysFromNow(-1).toISOString().slice(0, 10),
        })
        .returning();

      const [ordSet] = await tx
        .insert(orders)
        .values({
          tenantId,
          orderRef: 'ORD-IGC-20261203-012',
          docketId: dckSettled.id,
          memberUuid: m9.id,
          waiterUserId: igcWaiter.id,
          barmanUserId: igcBarman.id,
          status: 'ISSUED',
          issuedAt: daysFromNow(-1),
        })
        .returning();

      await tx.insert(docketLines).values([
        {
          tenantId,
          docketId: dckSettled.id,
          orderId: ordSet.id,
          productId: pChap.id,
          productNameSnapshot: pChap.name,
          unitPriceSnapshotMinor: pChap.unitPriceMinor,
          qtyOrdered: 2,
          qtyIssued: 2,
          lineTotalMinor: 900_000,
          status: 'ISSUED',
        },
      ]);

      const [billSet] = await tx
        .insert(bills)
        .values({
          tenantId,
          billRef: 'BIL-IGC-20261203-012',
          docketId: dckSettled.id,
          memberUuid: m9.id,
          subtotalMinor: 900_000,
          totalMinor: 900_000,
          verifiedPaidMinor: 900_000,
          remainingMinor: 0,
          financialStatus: 'SETTLED',
          generatedByUserId: igcBarman.id,
          generatedAt: daysFromNow(-1),
          settledAt: daysFromNow(-1),
        })
        .returning();

      const [hospPay] = await tx
        .insert(payments)
        .values({
          tenantId,
          paymentRef: 'PAY-IGC-20261203-H901',
          memberUuid: m9.id,
          obligationType: 'HOSPITALITY_BILL',
          obligationId: billSet.id,
          amountMinor: 900_000,
          method: 'BANK_TRANSFER',
          provider: 'OFFLINE',
          providerReference: 'NIP-901288',
          payerName: 'Sadiq Abubakar',
          status: 'VERIFIED',
          recordedByUserId: igcWaiter.id,
          verifiedByUserId: igcFinance.id,
          createdAt: daysFromNow(-1),
          verifiedAt: daysFromNow(-1),
          verificationSource: 'FINANCE_VERIFICATION',
        })
        .returning();

      await tx.insert(receipts).values({
        tenantId,
        receiptRef: 'RCP-IGC-20261203-H901',
        paymentId: hospPay.id,
        memberUuid: m9.id,
        obligationType: 'HOSPITALITY_BILL',
        obligationSummary: 'Bar Docket Bill (DCK-IGC-20261203-SET5)',
        amountMinor: hospPay.amountMinor,
        paymentMethod: hospPay.method,
        issuedAt: daysFromNow(-1),
        issuedByUserId: igcFinance.id,
      });

      // Historical Settled Bar Dockets (populates all payment channels, Top Drinks & Member Portal ledger)
      const histTabs = [
        {
          docketRef: 'DCK-IGC-20261125-SET6',
          orderRef: 'ORD-IGC-20261125-006',
          billRef: 'BIL-IGC-20261125-006',
          paymentRef: 'PAY-IGC-20261125-H101',
          receiptRef: 'RCP-IGC-20261125-H101',
          member: m1,
          daysAgo: -22,
          method: 'POS_CARD' as const,
          provider: 'OFFLINE',
          providerReference: 'POS-882311',
          verificationSource: 'FINANCE_VERIFICATION',
          lines: [
            { prod: pStar, qty: 4 },
            { prod: pOrng, qty: 2 },
            { prod: pWatr, qty: 2 },
          ],
        },
        {
          docketRef: 'DCK-IGC-20261211-SET7',
          orderRef: 'ORD-IGC-20261211-007',
          billRef: 'BIL-IGC-20261211-007',
          paymentRef: 'PAY-IGC-20261211-H102',
          receiptRef: 'RCP-IGC-20261211-H102',
          member: m1,
          daysAgo: -6,
          method: 'CASH' as const,
          provider: 'OFFLINE',
          providerReference: 'CASH-DESK-102',
          verificationSource: 'FINANCE_VERIFICATION',
          lines: [
            { prod: pHein, qty: 3 },
            { prod: pChap, qty: 1 },
            { prod: pMalt, qty: 2 },
          ],
        },
        {
          docketRef: 'DCK-IGC-20261203-SET8',
          orderRef: 'ORD-IGC-20261203-008',
          billRef: 'BIL-IGC-20261203-008',
          paymentRef: 'PAY-IGC-20261203-H701',
          receiptRef: 'RCP-IGC-20261203-H701',
          member: m7,
          daysAgo: -14,
          method: 'CASH' as const,
          provider: 'OFFLINE',
          providerReference: 'CASH-DESK-087',
          verificationSource: 'FINANCE_VERIFICATION',
          lines: [
            { prod: pStar, qty: 5 },
            { prod: pGuin, qty: 3 },
            { prod: pChap, qty: 2 },
          ],
        },
        {
          docketRef: 'DCK-IGC-20261207-SET9',
          orderRef: 'ORD-IGC-20261207-009',
          billRef: 'BIL-IGC-20261207-009',
          paymentRef: 'PAY-IGC-20261207-H201',
          receiptRef: 'RCP-IGC-20261207-H201',
          member: m2,
          daysAgo: -10,
          method: 'ONLINE_GATEWAY' as const,
          provider: 'PAYSTACK',
          providerReference: 'PSK-778201',
          verificationSource: 'WEBHOOK',
          lines: [
            { prod: pOrng, qty: 2 },
            { prod: pChap, qty: 1 },
          ],
        },
      ];

      for (const tab of histTabs) {
        const ts = daysFromNow(tab.daysAgo);
        const totalMinor = tab.lines.reduce((s, l) => s + l.prod.unitPriceMinor * l.qty, 0);
        const [dRow] = await tx
          .insert(dockets)
          .values({
            tenantId,
            docketRef: tab.docketRef,
            memberUuid: tab.member.id,
            status: 'SETTLED',
            runningTotalMinor: totalMinor,
            openedByUserId: igcBarman.id,
            openedAt: ts,
            closedAt: ts,
            settledAt: ts,
            operatingDate: ts.toISOString().slice(0, 10),
          })
          .returning();

        const [oRow] = await tx
          .insert(orders)
          .values({
            tenantId,
            orderRef: tab.orderRef,
            docketId: dRow.id,
            memberUuid: tab.member.id,
            waiterUserId: igcWaiter.id,
            barmanUserId: igcBarman.id,
            status: 'ISSUED',
            submittedAt: ts,
            issuedAt: ts,
          })
          .returning();

        await tx.insert(docketLines).values(
          tab.lines.map((l) => ({
            tenantId,
            docketId: dRow.id,
            orderId: oRow.id,
            productId: l.prod.id,
            productNameSnapshot: l.prod.name,
            unitPriceSnapshotMinor: l.prod.unitPriceMinor,
            qtyOrdered: l.qty,
            qtyIssued: l.qty,
            lineTotalMinor: l.prod.unitPriceMinor * l.qty,
            status: 'ISSUED',
          }))
        );

        const [bRow] = await tx
          .insert(bills)
          .values({
            tenantId,
            billRef: tab.billRef,
            docketId: dRow.id,
            memberUuid: tab.member.id,
            subtotalMinor: totalMinor,
            totalMinor,
            verifiedPaidMinor: totalMinor,
            remainingMinor: 0,
            financialStatus: 'SETTLED',
            generatedByUserId: igcBarman.id,
            generatedAt: ts,
            settledAt: ts,
          })
          .returning();

        const [pRow] = await tx
          .insert(payments)
          .values({
            tenantId,
            paymentRef: tab.paymentRef,
            memberUuid: tab.member.id,
            obligationType: 'HOSPITALITY_BILL',
            obligationId: bRow.id,
            amountMinor: totalMinor,
            method: tab.method,
            provider: tab.provider,
            providerReference: tab.providerReference,
            payerName: `${tab.member.firstName} ${tab.member.lastName}`,
            status: 'VERIFIED',
            recordedByUserId: igcWaiter.id,
            verifiedByUserId: igcFinance.id,
            createdAt: ts,
            verifiedAt: ts,
            verificationSource: tab.verificationSource,
          })
          .returning();

        await tx.insert(receipts).values({
          tenantId,
          receiptRef: tab.receiptRef,
          paymentId: pRow.id,
          memberUuid: tab.member.id,
          obligationType: 'HOSPITALITY_BILL',
          obligationSummary: `Bar Docket Bill (${tab.docketRef})`,
          amountMinor: totalMinor,
          paymentMethod: tab.method,
          issuedAt: ts,
          issuedByUserId: igcFinance.id,
        });
      }

      // Sample member notifications
      await tx.insert(notifications).values([
        {
          tenantId,
          memberUuid: m1.id,
          recipientAddress: m1.email!,
          eventCode: 'DOCKET_DEFERRED',
          channel: 'IN_APP',
          title: 'Deferred Tab Recorded (DCK-IGC-20261201-DEF4)',
          body: 'An approved deferred balance of ₦25,500.00 remains open on your member account.',
          deliveryStatus: 'DELIVERED',
          sentAt: daysFromNow(-3),
          createdAt: daysFromNow(-3),
        },
        {
          tenantId,
          memberUuid: m1.id,
          recipientAddress: m1.email!,
          eventCode: 'PAYMENT_VERIFIED',
          channel: 'IN_APP',
          title: 'Receipt Issued (RCP-IGC-20261211-H102)',
          body: 'Your payment of ₦12,900.00 for bar docket DCK-IGC-20261211-SET7 has been verified.',
          deliveryStatus: 'DELIVERED',
          sentAt: daysFromNow(-6),
          createdAt: daysFromNow(-6),
          readAt: daysFromNow(-6),
        },
        {
          tenantId,
          memberUuid: m2.id,
          recipientAddress: m2.email!,
          eventCode: 'SUBSCRIPTION_REMINDER',
          channel: 'IN_APP',
          title: 'Subscription Expiring in 12 Days',
          body: 'Your Annual Lady Membership expires soon. Renew online in the Member Portal to maintain uninterrupted clubhouse access.',
          deliveryStatus: 'DELIVERED',
          sentAt: daysFromNow(-1),
          createdAt: daysFromNow(-1),
        },
      ]);

      await tx.insert(auditLogs).values({
        tenantId,
        actorUserId: igcGm.id,
        actorName: igcGm.fullName,
        actorRole: igcGm.role,
        category: 'CONFIG',
        action: 'PILOT_BASELINE_SEEDED',
        targetType: 'TENANT',
        targetId: tenantId,
        targetLabel: 'Ikeja Golf Club',
        afterState: { memberCount: seededMembers.length },
      });
    },
    handle
  );

  // 3. Seed Victoria Island Country Club (Tenant 2 — Core Plan, isolated!)
  await withTenantContext(
    setup.vicc.id,
    async (tx) => {
      const tenantId = setup.vicc.id;
      const viccAdmin = setup.viccAdmin;

      const [catSoc, catExec] = await tx
        .insert(membershipCategories)
        .values([
          { tenantId, code: 'SOCIAL', name: 'Social Member' },
          { tenantId, code: 'EXEC', name: 'Executive Member' },
        ])
        .returning();

      const [planSoc, planExec] = await tx
        .insert(subscriptionPlans)
        .values([
          {
            tenantId,
            code: 'VICC-SOC-YR',
            name: 'Annual Social Membership',
            categoryId: catSoc.id,
            billingPeriod: 'ANNUAL',
            durationDays: 365,
            feeMinor: 15_000_000,
          },
          {
            tenantId,
            code: 'VICC-EXEC-YR',
            name: 'Annual Executive Membership',
            categoryId: catExec.id,
            billingPeriod: 'ANNUAL',
            durationDays: 365,
            feeMinor: 35_000_000,
          },
        ])
        .returning();

      // Notice intentional Member ID "MEM-001" matching Tenant 1 to verify strict tenant isolation!
      const viccMembers = await tx
        .insert(members)
        .values([
          {
            tenantId,
            memberId: 'MEM-001',
            firstName: 'Chidi',
            lastName: 'Nwachukwu',
            email: 'chidi.nwachukwu@example.ng',
            phone: '+2348099002001',
            categoryId: catExec.id,
            standing: 'ACTIVE',
          },
          {
            tenantId,
            memberId: 'VICC-002',
            firstName: 'Temitope',
            lastName: 'Alabi',
            email: 'temitope.alabi@example.ng',
            phone: '+2348099002002',
            categoryId: catSoc.id,
            standing: 'ACTIVE',
          },
          {
            tenantId,
            memberId: 'VICC-003',
            firstName: 'Doris',
            lastName: 'Mensah',
            email: 'doris.mensah@example.ng',
            phone: '+2348099002003',
            categoryId: catSoc.id,
            standing: 'ACTIVE',
          },
          {
            tenantId,
            memberId: 'VICC-004',
            firstName: 'Uche',
            lastName: 'Okoro',
            email: 'uche.okoro@example.ng',
            phone: '+2348099002004',
            categoryId: catExec.id,
            standing: 'INACTIVE',
          },
        ])
        .returning();

      await tx.insert(users).values({
        scope: 'TENANT',
        tenantId,
        memberUuid: viccMembers[0].id,
        email: viccMembers[0].email!,
        fullName: `${viccMembers[0].firstName} ${viccMembers[0].lastName}`,
        passwordHash: defaultPassHash,
        role: 'MEMBER',
      });

      const vSubs = await tx
        .insert(memberSubscriptions)
        .values([
          {
            tenantId,
            memberUuid: viccMembers[0].id,
            planId: planExec.id,
            status: 'ACTIVE',
            feeSnapshotMinor: planExec.feeMinor,
            startDate: daysFromNow(-30),
            expiryDate: daysFromNow(335),
            isCurrent: true,
          },
          {
            tenantId,
            memberUuid: viccMembers[1].id,
            planId: planSoc.id,
            status: 'EXPIRING_SOON',
            feeSnapshotMinor: planSoc.feeMinor,
            startDate: daysFromNow(-350),
            expiryDate: daysFromNow(15),
            isCurrent: true,
          },
          {
            tenantId,
            memberUuid: viccMembers[2].id,
            planId: planSoc.id,
            status: 'EXPIRED',
            feeSnapshotMinor: planSoc.feeMinor,
            startDate: daysFromNow(-380),
            expiryDate: daysFromNow(-15),
            isCurrent: true,
          },
        ])
        .returning();

      const [vPay, vPay2] = await tx
        .insert(payments)
        .values([
          {
            tenantId,
            paymentRef: 'PAY-VICC-20261101-V001',
            memberUuid: viccMembers[0].id,
            obligationType: 'SUBSCRIPTION',
            obligationId: vSubs[0].id,
            amountMinor: planExec.feeMinor,
            method: 'ONLINE_GATEWAY',
            provider: 'PAYSTACK',
            payerName: 'Chidi Nwachukwu',
            status: 'VERIFIED',
            recordedByUserId: viccAdmin.id,
            verifiedByUserId: viccAdmin.id,
            createdAt: daysFromNow(-30),
            verifiedAt: daysFromNow(-30),
            verificationSource: 'WEBHOOK',
          },
          {
            tenantId,
            paymentRef: 'PAY-VICC-20261015-V002',
            memberUuid: viccMembers[1].id,
            obligationType: 'SUBSCRIPTION',
            obligationId: vSubs[1].id,
            amountMinor: planSoc.feeMinor,
            method: 'BANK_TRANSFER',
            provider: 'OFFLINE',
            providerReference: 'NIP-VICC-202',
            payerName: 'Temitope Alabi',
            status: 'VERIFIED',
            recordedByUserId: viccAdmin.id,
            verifiedByUserId: viccAdmin.id,
            createdAt: daysFromNow(-45),
            verifiedAt: daysFromNow(-45),
            verificationSource: 'FINANCE_VERIFICATION',
          },
        ])
        .returning();

      await tx.insert(receipts).values([
        {
          tenantId,
          receiptRef: 'RCP-VICC-20261101-V001',
          paymentId: vPay.id,
          memberUuid: viccMembers[0].id,
          obligationType: 'SUBSCRIPTION',
          obligationSummary: 'Club Membership Subscription (Annual Executive Membership)',
          amountMinor: vPay.amountMinor,
          paymentMethod: vPay.method,
          issuedAt: daysFromNow(-30),
          issuedByUserId: viccAdmin.id,
        },
        {
          tenantId,
          receiptRef: 'RCP-VICC-20261015-V002',
          paymentId: vPay2.id,
          memberUuid: viccMembers[1].id,
          obligationType: 'SUBSCRIPTION',
          obligationSummary: 'Club Membership Subscription (Annual Social Membership)',
          amountMinor: vPay2.amountMinor,
          paymentMethod: vPay2.method,
          issuedAt: daysFromNow(-45),
          issuedByUserId: viccAdmin.id,
        },
      ]);

      await tx.insert(auditLogs).values({
        tenantId,
        actorUserId: viccAdmin.id,
        actorName: viccAdmin.fullName,
        actorRole: viccAdmin.role,
        category: 'CONFIG',
        action: 'TENANT_SEEDED',
        targetType: 'TENANT',
        targetId: tenantId,
        targetLabel: 'Victoria Island Country Club',
      });
    },
    handle
  );

  return { alreadySeeded: false, igcId: setup.igc.id, viccId: setup.vicc.id };
}
