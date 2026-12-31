import "@fontsource-variable/manrope";
import "./landing.css";
import {
  Activity, ArrowRight, BarChart3, BellRing, CalendarClock, Check, Code2, Lock, PhoneCall, Radio, ShieldCheck, Siren, Sparkles, Users, X,
} from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { LanguageSwitch } from "@/components/LanguageSwitch";
import { getUser } from "@/lib/auth";
import { getT } from "@/lib/i18n/server";
import { landingCopy } from "@/lib/landing-copy";
import { billingEnabled, PLAN_LIMITS, TRIAL_DAYS, type PlanId } from "@/lib/plans";
import { priceIdFor, priceInfo } from "@/lib/stripe";

/** Self-hosters who don't want a marketing page set LANDING_PAGE=false: "/" then goes to login or the dashboard. */
const landingEnabled = () => process.env.LANDING_PAGE !== "false";

export async function generateMetadata(): Promise<Metadata> {
  const { locale } = await getT();
  const c = landingCopy[locale];
  const name = process.env.APP_NAME ?? "Uptime";
  return { title: `${name} – ${c.metaTitle}`, description: c.metaDescription };
}

const CHANNELS = ["E-Mail", "Slack", "Microsoft Teams", "Discord", "Telegram", "Google Chat", "Mattermost", "Matrix", "ntfy", "Pushover", "Gotify", "PagerDuty", "Opsgenie", "Webhooks"];
const ICONS = { phone: PhoneCall, siren: Siren, calendar: CalendarClock, chart: BarChart3, code: Code2, users: Users };

function Title({ a, b, as: Tag = "h2" }: { a: string; b: string; as?: "h1" | "h2" }) {
  return (
    <Tag>
      {a} <span className="dim">{b}</span>
    </Tag>
  );
}

function Eyebrow({ children }: { children: React.ReactNode }) {
  return (
    <span className="lp-eyebrow">
      <Sparkles size={13} aria-hidden /> {children}
    </span>
  );
}

function interval(sec: number, locale: "de" | "en") {
  if (sec < 60) return `${sec} s`;
  const m = sec / 60;
  return locale === "de" ? `${m} Min.` : `${m} min`;
}

export default async function Home() {
  const user = await getUser();
  if (!landingEnabled()) redirect(user ? "/dashboard" : "/login");
  const { locale } = await getT();
  const c = landingCopy[locale];
  const name = process.env.APP_NAME ?? "Uptime";
  const billing = billingEnabled();
  const trial = billing && TRIAL_DAYS > 0;
  const shot = (base: string) => `/landing/${base}-${locale}.webp`;
  const primaryHref = user ? "/dashboard" : "/register";
  const primaryLabel = user ? c.nav.dashboard : trial ? c.hero.cta.replace("{days}", String(TRIAL_DAYS)) : c.hero.ctaFree;

  const plans: PlanId[] = ["free", "solo", "team", "business"];
  const prices = Object.fromEntries(
    await Promise.all(plans.map(async (p) => [p, p === "free" || !billing ? null : await priceInfo(priceIdFor(p, "month"))] as const)),
  );
  const money = (amount: number, currency: string) =>
    new Intl.NumberFormat(locale === "de" ? "de-DE" : "en-IE", { style: "currency", currency, maximumFractionDigits: amount % 1 ? 2 : 0 }).format(amount);

  return (
    <div className="lp">
      <header className="lp-nav">
        <div className="lp-wrap lp-nav-inner">
          <Link href="/" className="lp-logo">
            <span className="lp-logo-mark"><Activity size={17} strokeWidth={2.6} aria-hidden /></span>
            {name}
          </Link>
          <nav className="lp-links" aria-label="Main">
            <a href="#features">{c.nav.features}</a>
            <a href="#how">{c.nav.how}</a>
            <a href="#gdpr">{c.nav.gdpr}</a>
            {billing && <a href="#pricing">{c.nav.pricing}</a>}
            <a href="#faq">{c.nav.faq}</a>
          </nav>
          <div className="lp-nav-right">
            <LanguageSwitch locale={locale} signedIn={!!user} next="/" className="lp-lang" />
            {!user && <Link href="/login" className="lp-login">{c.nav.login}</Link>}
            <Link href={primaryHref} className="lp-btn lp-btn-sm">
              {user ? c.nav.dashboard : c.nav.cta} <ArrowRight size={15} />
            </Link>
          </div>
        </div>
      </header>

      <main>
        {/* hero */}
        <section className="lp-hero">
          <div className="lp-glow lp-glow-top" aria-hidden />
          <div className="lp-wrap lp-center">
            <Eyebrow>{c.hero.eyebrow}</Eyebrow>
            <Title as="h1" a={c.hero.titleA} b={c.hero.titleB} />
            <p className="lp-lede">{c.hero.text}</p>
            <div className="lp-cta-row">
              <Link href={primaryHref} className="lp-btn">
                {primaryLabel} <ArrowRight size={16} />
              </Link>
              <a href="#how" className="lp-btn lp-btn-ghost">{c.nav.how}</a>
            </div>
            <ul className="lp-micro">
              {c.hero.micro.map((m) => (
                <li key={m}><Check size={14} aria-hidden /> {m}</li>
              ))}
            </ul>
          </div>
          <div className="lp-wrap">
            <div className="lp-shot-stage">
              <div className="lp-glow lp-glow-shot" aria-hidden />
              <figure className="lp-browser">
                <div className="lp-browser-bar" aria-hidden>
                  <i /><i /><i />
                  <span>{(process.env.APP_URL ?? "https://uptime.example.de").replace(/^https?:\/\//, "")}/dashboard</span>
                </div>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={shot("overview-dark")} alt={c.shotAlt} width={2880} height={1800} fetchPriority="high" />
              </figure>
            </div>
          </div>
        </section>

        {/* channels marquee */}
        <section className="lp-strip" aria-label={c.strip}>
          <div className="lp-center">
            <span className="lp-eyebrow lp-eyebrow-sm"><BellRing size={13} aria-hidden /> {c.strip}</span>
          </div>
          <div className="lp-marquee">
            <div className="lp-marquee-track">
              {[...CHANNELS, ...CHANNELS].map((ch, i) => (
                <span className="lp-chip" key={i} aria-hidden={i >= CHANNELS.length}>{ch}</span>
              ))}
            </div>
          </div>
        </section>

        {/* stats */}
        <section className="lp-section lp-wrap lp-split">
          <div>
            <Eyebrow>{c.stats.eyebrow}</Eyebrow>
            <Title a={c.stats.titleA} b={c.stats.titleB} />
            <p className="lp-muted">{c.stats.text}</p>
          </div>
          <dl className="lp-stats">
            {c.stats.items.map((s) => (
              <div key={s.label}>
                <dt>{s.value}</dt>
                <dd>{s.label}</dd>
              </div>
            ))}
          </dl>
        </section>

        {/* features bento */}
        <section className="lp-section lp-wrap" id="features">
          <div className="lp-head-split">
            <div>
              <Eyebrow>{c.features.eyebrow}</Eyebrow>
              <Title a={c.features.titleA} b={c.features.titleB} />
            </div>
            <p className="lp-muted">{c.features.text}</p>
          </div>
          <div className="lp-bento">
            <article className="lp-card lp-card-wide">
              <div className="lp-card-copy">
                <h3>{c.features.monitor.title}</h3>
                <p>{c.features.monitor.text}</p>
              </div>
              <div className="lp-card-shot">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={shot("monitor-dark")} alt="" width={2880} height={1800} loading="lazy" />
              </div>
            </article>
            <article className="lp-card">
              <div className="lp-art lp-art-alert" aria-hidden>
                <div className="lp-toast"><Siren size={15} /> <b>Checkout</b> HTTP 502 · <em>03:12</em></div>
                <div className="lp-toast lp-toast-2"><PhoneCall size={15} /> <b>Lena</b> · On-call</div>
                <div className="lp-toast lp-toast-3"><Check size={15} /> Acknowledged</div>
              </div>
              <h3>{c.features.alert.title}</h3>
              <p>{c.features.alert.text}</p>
            </article>
            <article className="lp-card">
              <div className="lp-art lp-art-status" aria-hidden>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={shot("statuspage-crop")} alt="" width={800} height={620} loading="lazy" />
              </div>
              <h3>{c.features.status.title}</h3>
              <p>{c.features.status.text}</p>
            </article>
          </div>
        </section>

        {/* incident story */}
        <section className="lp-section lp-wrap" id="how">
          <div className="lp-center">
            <Eyebrow>{c.story.eyebrow}</Eyebrow>
            <Title a={c.story.titleA} b={c.story.titleB} />
          </div>
          <ol className="lp-story">
            {c.story.steps.map((s, i) => (
              <li key={s.time} className="lp-card">
                <span className="lp-step-time"><span className={`lp-dot lp-dot-${i}`} /> {s.time}</span>
                <h3>{s.title}</h3>
                <p>{s.text}</p>
              </li>
            ))}
          </ol>
        </section>

        {/* platform grid */}
        <section className="lp-section lp-wrap">
          <div className="lp-center">
            <Eyebrow>{c.platform.eyebrow}</Eyebrow>
            <Title a={c.platform.titleA} b={c.platform.titleB} />
          </div>
          <div className="lp-grid3">
            {c.platform.items.map((p) => {
              const Icon = ICONS[p.icon as keyof typeof ICONS];
              return (
                <article key={p.title} className="lp-card lp-card-small">
                  <span className="lp-icon"><Icon size={19} aria-hidden /></span>
                  <h3>{p.title}</h3>
                  <p>{p.text}</p>
                </article>
              );
            })}
          </div>
        </section>

        {/* GDPR band */}
        <section className="lp-band" id="gdpr">
          <div className="lp-wrap lp-split lp-split-media">
            <div>
              <Eyebrow>{c.gdpr.eyebrow}</Eyebrow>
              <Title a={c.gdpr.titleA} b={c.gdpr.titleB} />
              <p className="lp-muted">{c.gdpr.text}</p>
              <ul className="lp-checks">
                {c.gdpr.points.map((p) => (
                  <li key={p}><ShieldCheck size={17} aria-hidden /> {p}</li>
                ))}
              </ul>
              <Link href="/avv" className="lp-btn">
                {c.gdpr.cta} <ArrowRight size={16} />
              </Link>
            </div>
            <div className="lp-gdpr-visual">
              <div className="lp-glow lp-glow-side" aria-hidden />
              <figure className="lp-browser lp-browser-tilt">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={shot("oncall-dark")} alt="" width={2880} height={1800} loading="lazy" />
              </figure>
              <div className="lp-badge-float"><Lock size={15} aria-hidden /> {c.gdpr.badge} 🇩🇪</div>
            </div>
          </div>
        </section>

        {/* comparison */}
        <section className="lp-section lp-wrap">
          <div className="lp-center">
            <Eyebrow>{c.compare.eyebrow}</Eyebrow>
            <Title a={c.compare.titleA} b={c.compare.titleB} />
          </div>
          <div className="lp-compare lp-card">
            <div className="lp-compare-row lp-compare-head">
              <span />
              <span>{c.compare.them}<small>{c.compare.themNote}</small></span>
              <span className="us">{c.compare.us}<small>{c.compare.usNote}</small></span>
            </div>
            {c.compare.rows.map((r, i) => (
              <div className="lp-compare-row" key={r}>
                <span>{r}</span>
                <span className="them">{i === c.compare.rows.length - 1 ? <X size={17} aria-label="no" /> : <span className="lp-pill-muted">+1 Tool</span>}</span>
                <span className="us"><Check size={18} aria-label="yes" /></span>
              </div>
            ))}
          </div>
        </section>

        {/* pricing */}
        {billing && (
          <section className="lp-section lp-wrap" id="pricing">
            <div className="lp-center">
              <Eyebrow>{c.pricing.eyebrow}</Eyebrow>
              <Title a={c.pricing.titleA} b={c.pricing.titleB} />
              <p className="lp-muted lp-narrow">{c.pricing.text.replace("{days}", String(TRIAL_DAYS))}</p>
            </div>
            <div className="lp-pricing">
              {plans.map((p) => {
                const l = PLAN_LIMITS[p];
                const price = prices[p];
                const features = [
                  c.pricing.f.monitors.replace("{n}", String(l.monitors)),
                  c.pricing.f.interval.replace("{n}", interval(l.minIntervalSec, locale)),
                  c.pricing.f.pages.replace("{n}", String(l.statusPages)),
                  l.members > 1 ? c.pricing.f.members.replace("{n}", String(l.members)) : c.pricing.f.member,
                  ...(l.customDomain ? [c.pricing.f.domain] : []),
                  ...(l.subscribers ? [c.pricing.f.subscribers] : []),
                  ...(l.enterprise ? [c.pricing.f.enterprise] : []),
                  c.pricing.f.avv,
                ];
                return (
                  <article key={p} className={`lp-card lp-plan${p === "team" ? " lp-plan-hot" : ""}`}>
                    {p === "team" && <span className="lp-popular">{c.pricing.popular}</span>}
                    <h3>{c.pricing.plans[p].name}</h3>
                    <p className="lp-plan-tag">{c.pricing.plans[p].tagline}</p>
                    {(p === "free" || price) && (
                      <div className="lp-price">
                        {p === "free" ? c.pricing.free : money(price!.amount, price!.currency)}
                        <small>{p === "free" ? "\u00a0" : `${c.pricing.perMonth}${price?.taxBehavior === "exclusive" ? ` · ${c.pricing.plusVat}` : ""}`}</small>
                      </div>
                    )}
                    <Link href={user ? "/dashboard/billing" : "/register"} className={`lp-btn ${p === "team" ? "" : "lp-btn-ghost"} lp-btn-block`}>
                      {p === "free" ? c.pricing.freeCta : c.pricing.cta}
                    </Link>
                    <ul>
                      {features.map((f) => (
                        <li key={f}><Check size={15} aria-hidden /> {f}</li>
                      ))}
                    </ul>
                  </article>
                );
              })}
            </div>
          </section>
        )}

        {/* FAQ */}
        <section className="lp-section lp-wrap" id="faq">
          <div className="lp-head-split">
            <div>
              <Eyebrow>{c.faq.eyebrow}</Eyebrow>
              <Title a={c.faq.titleA} b={c.faq.titleB} />
            </div>
            <p className="lp-muted">{c.faq.text}</p>
          </div>
          <div className="lp-faq">
            {c.faq.items.map((f, i) => (
              <details key={f.q} open={i === 0}>
                <summary>
                  <span className="lp-faq-n">({String(i + 1).padStart(2, "0")})</span>
                  <span className="lp-faq-q">{f.q}</span>
                  <span className="lp-faq-icon" aria-hidden />
                </summary>
                <p>{f.a}</p>
              </details>
            ))}
          </div>
        </section>

        {/* final CTA */}
        <section className="lp-wrap lp-section">
          <div className="lp-final">
            <div className="lp-final-glow" aria-hidden />
            <Title a={c.final.titleA} b={c.final.titleB} />
            <p>{c.final.text}</p>
            <Link href={primaryHref} className="lp-btn">
              {user ? c.nav.dashboard : c.final.cta} <ArrowRight size={16} />
            </Link>
          </div>
        </section>
      </main>

      <footer className="lp-footer">
        <div className="lp-wrap lp-footer-grid">
          <div>
            <Link href="/" className="lp-logo">
              <span className="lp-logo-mark"><Activity size={17} strokeWidth={2.6} aria-hidden /></span>
              {name}
            </Link>
            <p className="lp-muted">{c.footer.tagline}</p>
          </div>
          <div>
            <h4>{c.footer.product}</h4>
            <a href="#features">{c.nav.features}</a>
            <a href="#how">{c.nav.how}</a>
            {billing && <a href="#pricing">{c.nav.pricing}</a>}
            <a href="#faq">{c.nav.faq}</a>
          </div>
          <div>
            <h4>{c.footer.legal}</h4>
            <Link href="/impressum">{locale === "de" ? "Impressum" : "Imprint"}</Link>
            <Link href="/datenschutz">{locale === "de" ? "Datenschutz" : "Privacy"}</Link>
            <Link href="/avv">{locale === "de" ? "AVV" : "DPA"}</Link>
            <Link href="/subprocessors">{locale === "de" ? "Unterauftragsverarbeiter" : "Subprocessors"}</Link>
            {billing && <Link href={process.env.TERMS_URL || "/agb"}>{locale === "de" ? "AGB" : "Terms"}</Link>}
          </div>
          <div>
            <h4>{c.footer.account}</h4>
            <Link href="/login">{c.nav.login}</Link>
            <Link href="/register">{c.footer.register}</Link>
            <span className="lp-made"><Radio size={14} aria-hidden /> {c.gdpr.badge} 🇩🇪</span>
          </div>
        </div>
        <div className="lp-wrap lp-copy">
          © {new Date().getFullYear()} {process.env.LEGAL_NAME || name}. {c.footer.rights}
        </div>
      </footer>
    </div>
  );
}
