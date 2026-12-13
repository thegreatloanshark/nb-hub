// Brand rules for generated creatives, from the NoBroker Loans Master Brand Charter v1.0
// (November 2026, draft pending sign-off) as summarised in the CreateE brief of 7 Dec 2026.
// Versioned: when the charter changes, update BRAND_VERSION and these rules.
// Pure module: no Convex imports, so it can be unit tested and used by the page too.

export const BRAND_VERSION = "charter-v1.0-draft";

export type Audience = "partners" | "borrowers";

export const AUDIENCE_LABEL: Record<Audience, string> = {
  partners: "Partners and DSAs (B2B)",
  borrowers: "Borrowers (B2C)",
};

/** The audience line printed in the footer. */
export const AUDIENCE_LINE: Record<Audience, string> = {
  partners: "Your Partner in Growth.",
  borrowers: "One team, one loan journey, end to end.",
};

/** Per-audience direction from the charter (sections 05, 06, 11 and 12). */
export const AUDIENCE_BRIEF: Record<Audience, string[]> = {
  partners: [
    'Audience: Loan Partners (DSAs and connectors). Call them "Loan Partners" or "partners".',
    "Core message: NoBroker Loans enables business growth through a broad lender ecosystem, dedicated support and faster access to eligible earned commissions.",
    "Emotional value: confidence, momentum and financial flexibility.",
    'Action language: "Complete onboarding", "Connect with your RM", "Explore lender options", "Start onboarding".',
    "Content pillars: lending intelligence, business growth, liquidity and payouts (FastPay), operational excellence, partner recognition.",
    "Payout claims need their conditions: say \"eligible\" commissions and \"subject to terms\" where payouts are mentioned.",
  ],
  borrowers: [
    "Audience: borrowers (home buyers and other loan customers).",
    'Core message: "NoBroker Loans takes care of your entire loan journey, so you do not have to run around or chase updates." It is NoBroker Loans itself, not a named person or team.',
    "Emotional value: relief, convenience and confidence. Clear, calm, credible and reassuring.",
    'Action language: "Enquire", "Get assistance", "Start your loan journey".',
    "Never use partner language with borrowers: no MIS, file movement, payout cycles, commissions, DSA or FastPay.",
    "Never make the borrower responsible for moving files or coordinating lenders. The borrower still has to meet lender eligibility.",
  ],
};

/** Rules for every generated line (charter sections 04, 06.4, 08.3, 10 and 15). */
export const BRAND_RULES = [
  'Write the name as "NoBroker Loans" only. Never "NB Loans", "NoBroker Loan" or "NoBroker" alone.',
  'Positioning: "The Effortless Lending Experience". Promise: "We handle the complexity, so you can move forward." Use them as direction, not necessarily verbatim.',
  "Voice: authoritative and insightful. Professional not stiff, confident not boastful, empowering not pushy, precise not technical. No exclamation marks, no hype.",
  'Never promise or imply guaranteed approval, or that NoBroker Loans controls lender decisions. Never use "guaranteed", "best", "fastest", "lowest", "No. 1", "#1" or "India\'s most trusted".',
  "Never invent interest rates, numbers, fees, dates, lender names or offers that are not in the brief. Qualify claims where eligibility or lender choice affects the outcome.",
  "Banks, NBFCs and HFCs are independent partners: never imply NoBroker Loans owns a lender brand.",
  "Products are descriptive: Home Loans, Balance Transfer, Top-up, Loan Against Property, Personal, Business, Education and Auto Loans.",
  "English, plain Indian usage. Use ₹ and lakh/crore when an amount is in the brief.",
];

/** Words that a generated line may not contain. A line with one is dropped. */
const BANNED = [
  /\bNB Loans\b/,
  /\bguaranteed? approval/i,
  /\bguarantee/i,
  /\bbest\b/i,
  /\bfastest\b/i,
  /\blowest\b/i,
  /\bno\.?\s*1\b/i,
  /#1\b/,
  /most trusted/i,
  /\bNB Loans\b/,
  /!/,
];

export function breaksRules(line: string): boolean {
  return BANNED.some((re) => re.test(line));
}
