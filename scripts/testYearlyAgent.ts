// The yearly sales agent plan: a new rep's first payment buys 12 months and fixes the yearly interval,
// a renewal adds another year, members who already paid monthly stay monthly, customer plans stay
// monthly, and the admin switch works. Never touches Shopify; logs emails instead of sending them;
// refuses production; deletes what it makes and puts the plan setting back.
//
//   export DATABASE_URL="$(grep '^DATABASE_URL=' .env.local | cut -d= -f2-)"
//   pnpm dlx tsx --env-file=.env.local scripts/testYearlyAgent.ts
import "dotenv/config";
delete process.env.RESEND_API_KEY;
import assert from "node:assert/strict";
import { prisma } from "../src/lib/prisma";
import { addOneYear, addPeriod, recordMembershipPayment } from "../src/lib/membership/lifecycle";
import { getCatalog } from "../src/lib/membership/plans.server";
import { DEFAULT_PLANS, billingIntervalFor, monthlyPriceFor, perSlash, pricePer, renewsWord } from "../src/lib/membership/plans";
import { parsePlanInput } from "../src/lib/membership/planInput";
import { notifyMembershipPaymentLink } from "../src/lib/email/membership";

const TAG = `yr${Date.now()}`;
const ok = (label: string) => console.log("  ✓", label);
const SKIP = { skipShopify: true };
const sent: string[] = [];
const realLog = console.log;

async function main() {
  const host = (process.env.DATABASE_URL ?? "").replace(/.*@([^/]+)\/.*/, "$1");
  realLog("database host:", host);
  if (!host || host.match(/cold-forest|silent-breeze/)) throw new Error("Refusing to run against production.");

  const planBefore = await prisma.membershipPlanConfig.findUnique({ where: { key: "agent" } });
  await prisma.membershipPlanConfig.deleteMany({ where: { key: "agent" } });

  const rep = async (name: string) =>
    prisma.customerSignup.create({
      data: { firstName: name, lastName: "Rep", email: `${TAG}-${name.toLowerCase()}@example.test`, plan: "agent" },
    });

  try {
    realLog("\nDefaults and arithmetic");
    assert.equal(DEFAULT_PLANS.agent.interval, "year");
    assert.equal(DEFAULT_PLANS.agent.monthlyPrice, 79);
    assert.equal(DEFAULT_PLANS.customer_plus.interval, "month");
    assert.equal(addOneYear(new Date("2028-02-29T10:00:00Z")).toISOString(), "2029-02-28T10:00:00.000Z");
    assert.equal(addOneYear(new Date("2026-12-31T23:00:00Z")).toISOString(), "2027-12-31T23:00:00.000Z");
    assert.equal(addPeriod(new Date("2026-01-31T10:00:00Z"), "month").toISOString(), "2026-02-28T10:00:00.000Z");
    assert.equal(pricePer(79, "year"), "$79 per year");
    assert.equal(perSlash("month"), "/ month");
    assert.equal(renewsWord("year"), "yearly");
    ok("the agent plan is $79 a year by default, and the year and month sums are right");

    realLog("\nA new rep pays once for a year");
    const alex = await rep("Alex");
    const first = await recordMembershipPayment({ customerId: alex.id, amount: 79, source: "manual", externalId: `${TAG}-1` }, SKIP);
    const start = first.payment.periodStart;
    assert.equal(first.customer.billingInterval, "year");
    assert.equal(first.customer.lockedMonthlyPrice, 79);
    assert.equal(first.payment.periodEnd.getTime(), addOneYear(start).getTime());
    assert.equal(first.customer.currentPeriodEnd!.getTime(), addOneYear(start).getTime());
    ok("first payment: active for 12 months, yearly and $79 locked in");

    const second = await recordMembershipPayment({ customerId: alex.id, amount: 79, source: "manual", externalId: `${TAG}-2` }, SKIP);
    assert.equal(second.payment.periodStart.getTime(), first.customer.currentPeriodEnd!.getTime());
    assert.equal(second.customer.currentPeriodEnd!.getTime(), addOneYear(first.customer.currentPeriodEnd!).getTime());
    ok("a renewal adds another year onto the end of the paid one");

    realLog("\nSomeone already paying monthly stays monthly");
    const sam = await rep("Sam");
    await prisma.customerSignup.update({ where: { id: sam.id }, data: { billingInterval: "month", lockedMonthlyPrice: 79, activatedAt: new Date(), status: "active", currentPeriodEnd: new Date(Date.now() + 86400000) } });
    const renewed = await recordMembershipPayment({ customerId: sam.id, amount: 79, source: "manual", externalId: `${TAG}-3` }, SKIP);
    const periodDays = (renewed.payment.periodEnd.getTime() - renewed.payment.periodStart.getTime()) / 86400000;
    assert.ok(periodDays >= 28 && periodDays <= 31, `period was ${periodDays} days`);
    assert.equal(renewed.customer.billingInterval, "month");
    ok("their renewal is still one month, even though new reps are yearly");

    realLog("\nCustomer plans stay monthly");
    const pat = await prisma.customerSignup.create({
      data: { firstName: "Pat", lastName: "Plus", email: `${TAG}-pat@example.test`, plan: "customer_plus" },
    });
    const patPaid = await recordMembershipPayment({ customerId: pat.id, amount: 79, source: "manual", externalId: `${TAG}-4` }, SKIP);
    assert.equal(patPaid.customer.billingInterval, "month");
    const patDays = (patPaid.payment.periodEnd.getTime() - patPaid.payment.periodStart.getTime()) / 86400000;
    assert.ok(patDays <= 31);
    ok("a $79 customer Plus membership is still one month");

    realLog("\nThe admin switch");
    const catalog = async () => (await getCatalog()).plans;
    assert.equal(
      parsePlanInput({ name: "Premium", monthlyPrice: "79", webDiscountPercent: "15", consultations: "2", benefits: "x", billingInterval: "month" }, "agent").ok &&
        (parsePlanInput({ name: "Premium", monthlyPrice: "79", webDiscountPercent: "15", consultations: "2", benefits: "x", billingInterval: "month" }, "agent") as { value: { billingInterval: string } }).value.billingInterval,
      "month",
    );
    const yearlyAsked = parsePlanInput({ name: "Plus", monthlyPrice: "79", webDiscountPercent: "10", consultations: "1", benefits: "x", billingInterval: "year" }, "customer_plus");
    assert.ok(yearlyAsked.ok && yearlyAsked.value.billingInterval === "month");
    ok("only the agent plan can be set yearly");

    await prisma.membershipPlanConfig.create({
      data: { key: "agent", name: "Premium", monthlyPrice: 79, webDiscountPercent: 15, consultations: 2, overrideEligible: true, benefits: ["x"], billingInterval: "month" },
    });
    assert.equal((await catalog()).agent.interval, "month");
    const jo = await rep("Jo");
    const joPaid = await recordMembershipPayment({ customerId: jo.id, amount: 79, source: "manual", externalId: `${TAG}-5` }, SKIP);
    assert.equal(joPaid.customer.billingInterval, "month");
    await prisma.membershipPlanConfig.update({ where: { key: "agent" }, data: { billingInterval: "year" } });
    assert.equal((await catalog()).agent.interval, "year");
    assert.equal(billingIntervalFor(joPaid.customer, (await catalog()).agent), "month"); // locked at first payment
    assert.equal(monthlyPriceFor(joPaid.customer, (await catalog()).agent), 79);
    ok("changing the plan to yearly doesn't change someone who has already paid");

    realLog("\nWording in emails");
    console.log = (...args: unknown[]) => void sent.push(args.map(String).join(" "));
    await notifyMembershipPaymentLink(await prisma.customerSignup.findUniqueOrThrow({ where: { id: alex.id } }), "https://example.test/pay/x");
    await notifyMembershipPaymentLink(await prisma.customerSignup.findUniqueOrThrow({ where: { id: sam.id } }), "https://example.test/pay/y");
    console.log = realLog;
    const text = sent.join("\n");
    assert.ok(text.includes("$79 per year"), "yearly price missing");
    assert.ok(text.includes("$79 per month"), "monthly price missing");
    assert.ok(text.includes("renews yearly") && text.includes("renews monthly"));
    ok("emails say $79 per year / renews yearly for new reps, and per month for grandfathered ones");
    realLog("\nALL CHECKS PASSED");
  } finally {
    console.log = realLog;
    const ids = (await prisma.customerSignup.findMany({ where: { email: { startsWith: TAG } }, select: { id: true } })).map((c) => c.id);
    await prisma.membershipPayment.deleteMany({ where: { customerId: { in: ids } } });
    await prisma.customerSignup.deleteMany({ where: { id: { in: ids } } });
    await prisma.membershipPlanConfig.deleteMany({ where: { key: "agent" } });
    if (planBefore) await prisma.membershipPlanConfig.create({ data: planBefore });
    await prisma.emailLog.deleteMany({ where: { toEmail: { startsWith: TAG } } });
    realLog(`cleaned up ${ids.length} members; the agent plan setting is back as it was`);
  }
}

main()
  .catch((e) => {
    console.error("\nFAILED:", e instanceof Error ? e.message : e);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
