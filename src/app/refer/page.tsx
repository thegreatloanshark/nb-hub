"use client";

import { useMutation, useQuery } from "convex/react";
import { useSearchParams } from "next/navigation";
import { Suspense, useEffect, useRef, useState, type FormEvent } from "react";
import { api } from "@convex/_generated/api";
import { device } from "@/lib/referrals";
import "../referrals/referrals.css";

// The public Loan Partner referral form (was /form). Reached from a VH's link or QR: /r/<id>.
// No sign-in. The link decides which VH the lead belongs to.

const CITIES = ["Agartala","Agra","Ahmedabad","Ahmednagar","Aizawl","Ajmer","Aligarh","Alappuzha","Allahabad","Amravati","Amritsar","Anantapur","Aurangabad","Ayodhya","Ballari","Bareilly","Bathinda","Belagavi","Bengaluru","Berhampur","Bhagalpur","Bharatpur","Bhavnagar","Bhilai","Bhilwara","Bhopal","Bhubaneswar","Bidar","Bikaner","Bilaspur","Bokaro","Chandigarh","Chennai","Coimbatore","Cuttack","Davanagere","Dehradun","Delhi","Dhanbad","Dharamshala","Dharwad","Dibrugarh","Durgapur","Erode","Faridabad","Firozabad","Gandhinagar","Gangtok","Gaya","Ghaziabad","Gorakhpur","Guntur","Gurugram","Guwahati","Gwalior","Haldwani","Haridwar","Hassan","Hubballi","Hyderabad","Imphal","Indore","Jabalpur","Jaipur","Jalandhar","Jalgaon","Jammu","Jamnagar","Jamshedpur","Jhansi","Jodhpur","Kalaburagi","Kalyan","Kanpur","Karimnagar","Karnal","Kochi","Kohima","Kolhapur","Kolkata","Kollam","Kota","Kozhikode","Kurnool","Latur","Lucknow","Ludhiana","Madurai","Mangaluru","Mathura","Meerut","Mohali","Moradabad","Mumbai","Muzaffarpur","Mysuru","Nagpur","Nanded","Nashik","Navi Mumbai","Nellore","Noida","Palakkad","Panaji","Patiala","Patna","Pondicherry","Prayagraj","Pune","Raichur","Raipur","Rajahmundry","Rajkot","Ranchi","Rohtak","Rourkela","Salem","Sangli","Satara","Shillong","Shimla","Shivamogga","Silchar","Siliguri","Solapur","Sonipat","Srinagar","Surat","Thane","Thanjavur","Thiruvananthapuram","Thrissur","Tiruchirappalli","Tirunelveli","Tirupati","Tumakuru","Udaipur","Udupi","Ujjain","Vadodara","Varanasi","Vasai-Virar","Vellore","Vijayawada","Visakhapatnam","Warangal","Yamunanagar"];

const TERMS = [
  "New referrals only: A referred Loan Partner/DSA must not already exist in NoBroker Loans' records to qualify for the referral reward. Eligibility is subject to verification.",
  "Loan Partners/DSAs brought in through a Vertical Head, Aggregator, sub-aggregator or their associated Loan Partners/DSAs will be attributed to the relevant channel for future business, subject to verification.",
  "A referral will be considered for reward only after the referred Loan Partner/DSA claims their first payout through FastPay.",
  "Eligible existing Loan Partners/DSAs may generate unlimited referrals. A referral reward is payable only in relation to each new referred Loan Partner/DSA's first claimed payout.",
  "Eligible referral rewards will be credited directly to the referring Loan Partner/DSA's account.",
  "The referral bonus is ₹5,000 per eligible referral for an existing Loan Partner/DSA. Separate contests may apply for Vertical Heads and high-performing Loan Partners/DSAs, subject to announced contest terms.",
  "First payouts processed for newly referred Loan Partners/DSAs between the 1st and 31st of a month will be considered for referral bonus processing in the following month.",
  "Referral payouts will be processed in the third week of each month, subject to eligibility and verification.",
];

type Field = { name: string; label: string; type?: string; pattern?: string; hint?: string; city?: boolean };
const YOU: Field[] = [
  { name: "referrerName", label: "Your Name" },
  { name: "referrerDsaCode", label: "Your DSA Code", pattern: "[A-Za-z0-9_\\-]{3,40}", hint: "Your DSA Code is the NBST ID on your FastPay profile page." },
  { name: "referrerMobile", label: "Your Mobile", type: "tel", pattern: "[6-9][0-9]{9}" },
  { name: "referrerEmail", label: "Your Email", type: "email" },
  { name: "referrerCity", label: "Your City", city: true },
];
const THEM: Field[] = [
  { name: "referredName", label: "Referred Loan Partner Name" },
  { name: "referredMobile", label: "Referred Mobile", type: "tel", pattern: "[6-9][0-9]{9}" },
  { name: "referredEmail", label: "Referred Email", type: "email" },
  { name: "referredCity", label: "Referred City", city: true, hint: "Start typing to search Indian cities. If your city is not listed, enter its name." },
];

export default function ReferPage() {
  return (
    <Suspense fallback={null}>
      <Refer />
    </Suspense>
  );
}

function Refer() {
  const params = useSearchParams();
  const slug = params.get("s") ?? "";
  const flyer = (params.get("f") ?? "").slice(0, 20) || undefined;
  const link = useQuery(api.referrals.public.link, { slug });
  const track = useMutation(api.referrals.public.track);
  const submit = useMutation(api.referrals.public.submit);
  const formRef = useRef<HTMLFormElement>(null);
  const opened = useRef(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("Enter the Referral details below.");
  const [done, setDone] = useState<string | null>(null);
  const [consentError, setConsentError] = useState(false);
  const [showTerms, setShowTerms] = useState(false);
  const [showDsa, setShowDsa] = useState(false);

  useEffect(() => {
    if (link?.valid && !opened.current) {
      opened.current = true;
      void track({ slug, event: "form_open", f: flyer, device: device() }).catch(() => {});
    }
  }, [link, slug, flyer, track]);

  if (link === undefined) return <main className="rf-public"><p className="muted">Checking referral link…</p></main>;
  if (!link.valid)
    return (
      <main className="rf-public">
        <p className="rf-link-error">A referral link from a Vertical Head is required to access this page.</p>
      </main>
    );

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const consent = (form.elements.namedItem("consent") as HTMLInputElement).checked;
    if (!consent) {
      setConsentError(true);
      return;
    }
    setConsentError(false);
    if (!form.reportValidity()) return;
    const answers = Object.fromEntries([...YOU, ...THEM].map((f) => [f.name, String(new FormData(form).get(f.name) ?? "")]));
    setBusy(true);
    setMessage("Submitting your referral…");
    try {
      const r = await submit({ slug, f: flyer, answers, consent: true });
      setDone(r.leadId);
      setMessage("Thank you for your referral.");
    } catch (err) {
      const msg = err instanceof Error ? err.message : "";
      setMessage(msg.replace(/^.*ConvexError: /, "").split("\n")[0] || "Could not submit. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  const input = (f: Field) => (
    <label key={f.name} className={f.name === "referrerDsaCode" ? "rf-dsa" : undefined}>
      <span>
        {f.label}
        {f.name === "referrerDsaCode" && (
          <button type="button" className="rf-link-btn" onClick={() => setShowDsa((x) => !x)}>
            See example
          </button>
        )}
      </span>
      {f.hint && f.name === "referrerDsaCode" && <small className="muted">{f.hint}</small>}
      {f.name === "referrerDsaCode" && showDsa && (
        <span className="rf-dsa-pop">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/referrals/dsa-code-example.webp" alt="Where to find your NBST ID on the FastPay profile page" />
        </span>
      )}
      <input
        name={f.name}
        type={f.type ?? "text"}
        required
        maxLength={180}
        pattern={f.pattern}
        list={f.city ? "rf-cities" : undefined}
        inputMode={f.type === "tel" ? "numeric" : undefined}
        autoComplete="off"
      />
      {f.hint && f.city && <small className="muted">{f.hint}</small>}
    </label>
  );

  return (
    <main className="rf-public">
      <header className="rf-public-head">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/assets/nbl-logo-trim.png" alt="NoBroker Loans" />
      </header>
      <div className="rf-public-title">
        <span className="rf-kicker">Your Partner in Growth.</span>
        <h1>Refer a Loan Partner.</h1>
        <p className="muted">{message}</p>
      </div>
      {done ? (
        <div className="card rf-success">
          <h2>Referral submitted!</h2>
          <p>Your lead has been recorded successfully. Reference: <span className="mono">{done}</span></p>
          <button
            className="btn"
            onClick={() => {
              setDone(null);
              formRef.current?.reset();
              setMessage("Enter the next Loan Partner’s details below.");
            }}
          >
            Refer Another Loan Partner
          </button>
          <p className="small muted">The same secure referral link will be used for the next lead.</p>
        </div>
      ) : (
        <form ref={formRef} className="card rf-form" onSubmit={onSubmit} noValidate={false}>
          <h2>Your Details</h2>
          <div className="rf-form-grid">{YOU.map(input)}</div>
          <h2>Details of the person you&apos;re referring</h2>
          <div className="rf-form-grid">{THEM.map(input)}</div>
          <datalist id="rf-cities">
            {CITIES.map((c) => (
              <option key={c} value={c} />
            ))}
          </datalist>
          <label className="rf-consent">
            <input type="checkbox" name="consent" onChange={(e) => e.target.checked && setConsentError(false)} />
            <span>
              I confirm I have the referred person&apos;s permission to share their contact details and I have read and accept the{" "}
              <button type="button" className="rf-link-btn" onClick={() => setShowTerms(true)}>
                Terms &amp; Conditions
              </button>
              .
            </span>
          </label>
          {consentError && <p className="error">Please read and accept the Terms &amp; Conditions before submitting.</p>}
          <button className="btn" type="submit" disabled={busy}>
            Submit referral
          </button>
        </form>
      )}
      {showTerms && (
        <div className="rf-modal" role="dialog" aria-modal="true" aria-label="Terms & Conditions" onClick={() => setShowTerms(false)}>
          <div className="card" onClick={(e) => e.stopPropagation()}>
            <button className="rf-close" aria-label="Close" onClick={() => setShowTerms(false)}>
              ×
            </button>
            <h2>Terms &amp; Conditions</h2>
            <p className="muted">Please review the programme conditions before submitting.</p>
            <ol>
              {TERMS.map((t) => (
                <li key={t}>{t}</li>
              ))}
            </ol>
          </div>
        </div>
      )}
      <footer className="rf-foot">NoBroker Loans · Your Partner in Growth.</footer>
    </main>
  );
}
