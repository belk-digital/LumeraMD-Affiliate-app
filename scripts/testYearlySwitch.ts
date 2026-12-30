// Moving a rep who pays $79 monthly by card to yearly billing, against the Authorize.net SANDBOX and a
// non-prod database: the monthly subscription is cancelled and a 12-month one starts the day the paid
// period ends, nothing is charged, they keep their period, a retry is refused, a rep with no card only
// changes setting, and free or customer memberships are refused. Logs emails, never touches Shopify,
// deletes what it makes.
//
//   pnpm dlx tsx --env-file=.env.local scripts/testYearlySwitch.ts
import "dotenv/config";
delete process.env.RESEND_API_KEY;
import assert from "node:assert/strict";
import { prisma } from "../src/lib/prisma";
import { customerTag, getSubscription } from "../src/lib/authnet/client";
import { handleAuthnetPayment } from "../src/lib/authnet/handlePayment";
import { cancelMembership, switchToYearlyBilling } from "../src/lib/membership/lifecycle";

const TAG = `yrsw${Date.now()}`;
const ok = (label: string) => console.log("  ✓", label);
const API = "https://apitest.authorize.net/xml/v1/request.api";
const day = (d: Date) => d.toISOString().slice(0, 10);

async function api(name: string, body: object) {
  const res = await fetch(API, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      [name]: {
        merchantAuthentication: { name: process.env.AUTHNET_API_LOGIN_ID, transactionKey: process.env.AUTHNET_TRANSACTION_KEY },
        ...body,
      },
    }),
  });
  return JSON.parse((await res.text()).replace(/^﻿/, ""));
}

async function main() {
  const host = (process.env.DATABASE_URL ?? "").replace(/.*@([^/]+)\/.*/, "$1");
  console.log("database host:", host);
  if (!host || host.match(/cold-forest|silent-breeze/)) throw new Error("Refusing to run against production.");
  if (process.env.AUTHNET_ENV !== "sandbox") throw new Error("Refusing to run: AUTHNET_ENV must be 'sandbox'.");

  const email = `${TAG}@example.test`;
  // A rep who signed up before the change: billed monthly.
  const member = await prisma.customerSignup.create({
    data: { firstName: "Mo", lastName: "Monthly", email, plan: "agent", billingInterval: "month" },
  });
  const emails: string[] = [];
  const realLog = console.log;

  try {
    const chargeAmount = 79 + (Date.now() % 4000) / 100; // varied: Authorize.net refuses an identical charge within two minutes
    const out = await api("createTransactionRequest", {
      transactionRequest: {
        transactionType: "authCaptureTransaction",
        amount: chargeAmount.toFixed(2),
        payment: { creditCard: { cardNumber: "5424000000000015", expirationDate: "2030-12", cardCode: "123" } },
        order: { description: customerTag(member.id) },
        customer: { email },
        billTo: { firstName: "Mo", lastName: "Monthly" },
      },
    });
    const transId: string = out.transactionResponse?.transId;
    assert.ok(transId && transId !== "0", `charge failed: ${JSON.stringify(out.transactionResponse?.errors ?? out.messages)}`);
    let result = await handleAuthnetPayment(transId, { skipShopify: true });
    if (result.outcome === "ignored" && /FDSPendingReview/.test(result.reason)) {
      await api("updateHeldTransactionRequest", { heldTransactionRequest: { action: "approve", refTransId: transId } });
      result = await handleAuthnetPayment(transId, { skipShopify: true });
    }
    assert.equal(result.outcome, "recorded", JSON.stringify(result));
    const before = await prisma.customerSignup.findUniqueOrThrow({ where: { id: member.id } });
    assert.equal(before.billingInterval, "month");
    const monthly = await getSubscription(before.authnetSubscriptionId!);
    assert.equal(monthly.intervalMonths, 1);
    assert.equal(monthly.status, "active");
    ok("a rep who has paid is on a monthly card subscription");

    console.log = (...args: unknown[]) => void emails.push(args.map(String).join(" "));
    const done = await switchToYearlyBilling(member.id);
    console.log = realLog;
    assert.deepEqual(done.warnings, []);

    const after = await prisma.customerSignup.findUniqueOrThrow({ where: { id: member.id }, include: { payments: true } });
    assert.equal(after.billingInterval, "year");
    assert.notEqual(after.authnetSubscriptionId, before.authnetSubscriptionId);
    assert.equal(after.currentPeriodEnd!.getTime(), before.currentPeriodEnd!.getTime());
    assert.equal(after.status, "active");
    assert.equal(after.payments.length, 1);
    ok("they keep the period they paid for, and nothing new was charged");

    assert.equal((await getSubscription(before.authnetSubscriptionId!)).status, "canceled");
    const yearly = await getSubscription(after.authnetSubscriptionId!);
    assert.equal(yearly.status, "active");
    assert.equal(yearly.intervalMonths, 12);
    assert.equal(yearly.amount, 79);
    assert.equal(yearly.startDate, day(before.currentPeriodEnd!));
    ok("the monthly subscription is cancelled; a $79 12-month one starts the day the paid period ends");

    const mail = emails.join("\n");
    assert.ok(mail.includes("billed once a year") && mail.includes("$79"));
    ok("the rep is emailed what changes and when they are next charged");

    await assert.rejects(switchToYearlyBilling(member.id), /already billed yearly/);
    ok("doing it twice is refused");

    realLog("\nA rep with no card on file");
    const manual = await prisma.customerSignup.create({
      data: { firstName: "Ma", lastName: "Manual", email: `${TAG}-manual@example.test`, plan: "agent", billingInterval: "month", status: "active", activatedAt: new Date(), currentPeriodEnd: new Date(Date.now() + 10 * 86400000), lockedMonthlyPrice: 79 },
    });
    const manualDone = await switchToYearlyBilling(manual.id);
    assert.equal(manualDone.customer.billingInterval, "year");
    assert.equal(manualDone.customer.authnetSubscriptionId, null);
    ok("only their setting changes; their next payment starts a year");

    realLog("\nWho can't be switched");
    const free = await prisma.customerSignup.create({
      data: { firstName: "Fr", lastName: "Free", email: `${TAG}-free@example.test`, plan: "agent", status: "active", complimentary: true, activatedAt: new Date() },
    });
    await assert.rejects(switchToYearlyBilling(free.id), /free/);
    const plus = await prisma.customerSignup.create({
      data: { firstName: "Pl", lastName: "Plus", email: `${TAG}-plus@example.test`, plan: "customer_plus" },
    });
    await assert.rejects(switchToYearlyBilling(plus.id), /sales rep/);
    await assert.rejects(switchToYearlyBilling("does-not-exist"), /not found/);
    ok("free reps, customer plans and unknown memberships are refused");

    await cancelMembership(member.id, { skipShopify: true });
    realLog("\nAll yearly switch checks passed.");
  } finally {
    console.log = realLog;
    const left = await prisma.customerSignup.findMany({ where: { email: { startsWith: TAG } } });
    for (const m of left) {
      if (m.authnetSubscriptionId) await api("ARBCancelSubscriptionRequest", { subscriptionId: m.authnetSubscriptionId });
    }
    const ids = left.map((m) => m.id);
    await prisma.membershipPayment.deleteMany({ where: { customerId: { in: ids } } });
    await prisma.customerSignup.deleteMany({ where: { id: { in: ids } } });
    await prisma.emailLog.deleteMany({ where: { toEmail: { startsWith: TAG } } });
  }
}

main()
  .catch((err) => {
    console.error("\nFAILED:", err instanceof Error ? err.message : err);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
