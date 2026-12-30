import { Logo } from '@/components/ui/logo';
import Link from 'next/link';
import { ChevronDown, Mail, Phone } from 'lucide-react';
import { Facets } from '@/components/auth/AuthCard';
import { ThemeToggle } from '@/components/layout/ThemeToggle';
import { AccountLinks } from '@/components/site/AccountLinks';
import { LeadStory } from '@/components/site/LeadStory';
import { LiveDashboard } from '@/components/site/LiveDashboard';
import { PipelineBoard } from '@/components/site/PipelineBoard';
import { ScreenTour } from '@/components/site/ScreenTour';

/** Public page about the CRM. Sign in opens /login, Create account opens /register. Everything that moves uses sample data. */
export const metadata = {
  title: { absolute: 'RMW CRM | Leads, follow-ups and reports in one place' },
  description: 'RMW CRM collects website, Facebook, Instagram and client enquiries for the Ritz Media World group, gives each one an owner and tracks it until it converts.',
};

const NAV = [['#day', 'A lead\u2019s day'], ['#dashboard', 'Dashboard'], ['#screens', 'Screens'], ['#questions', 'Questions']];
const BUSINESSES = [['/mpf-mark.png', 'My Property Fact', 'Real estate enquiries'], ['/rmw-mark.png', 'Ritz Media World', 'Media and advertising'], ['/ct-mark.png', 'Contenaissance', 'Content services'], ['/ctmpl-mark.png', 'Creative Thinks Media', 'Creative and digital']];
const QUESTIONS = [
  ['Who can use RMW CRM?', 'People working with Ritz Media World and its group businesses. Every account is approved by a Super Admin.'],
  ['How do I get an account?', 'Choose Create account and send your details with a photo. A Super Admin reviews the request and sets your role. You get an email once it is approved, then you can sign in.'],
  ['Do I need a password every time?', 'No. You can use a code on your mobile. After your first sign-in you can also turn on Face ID, fingerprint or Touch ID on a supported device.'],
  ['Where do the leads come from?', 'From the group websites, Facebook and Instagram lead forms, client landing pages, and leads your team adds by hand.'],
  ['Can I use it on my phone?', 'Yes. Open this site in your phone browser and sign in. You can add it to your home screen to open it like an app.'],
];

const WRAP = 'relative mx-auto w-full max-w-[1520px] px-5 sm:px-8 lg:px-12';
const H2 = 'text-[28px] font-semibold leading-[1.12] tracking-[-0.03em] text-balance sm:text-[40px]';
const SECTION = 'scroll-mt-16 py-12 sm:py-16';

const Head = ({ title, children }) => (
  <div className="mb-7 flex flex-wrap items-end justify-between gap-x-12 gap-y-3 sm:mb-9">
    <h2 className={H2}>{title}</h2>
    <p className="max-w-[52ch] text-[16px] leading-relaxed text-soft">{children}</p>
  </div>
);

export default function HomePage() {
  return (
    <div className="site min-h-screen bg-white text-ink">
      <a href="#content" className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-50 focus:rounded-md focus:bg-white focus:px-4 focus:py-2">Skip to content</a>
      <header className="sticky top-0 z-40 border-b border-line bg-white">
        <div className={`${WRAP} flex h-[68px] items-center justify-between gap-4`}>
          <Link href="/" className="shrink-0 lg:w-[270px]"><Logo className="h-9 sm:h-10" /></Link>
          <nav aria-label="Page sections" className="hidden items-center gap-7 lg:flex">{NAV.map(([href, label]) => <a key={href} href={href} className="text-[14.5px] font-medium text-mid hover:text-brand-deep">{label}</a>)}</nav>
          <div className="flex items-center justify-end gap-1 lg:w-[270px]"><ThemeToggle className="text-mid hover:bg-tint" /><AccountLinks look="header" /></div>
        </div>
      </header>

      <div id="content">
        <section className="site-facets pb-8 pt-9 sm:pb-10 sm:pt-14">
          <Facets />
          <div className={WRAP}>
            <div className="flex flex-wrap items-end justify-between gap-x-16 gap-y-5">
              <h1 className="max-w-[17ch] text-balance text-[40px] font-semibold leading-[1.03] tracking-[-0.04em] sm:text-[64px]">Watch a lead become a customer</h1>
              <div className="lg:pb-1.5">
                <p className="max-w-[44ch] text-[17px] leading-relaxed text-[color:var(--ink-hero)] sm:text-[18px]">RMW CRM collects every enquiry, gives it an owner and keeps it moving until there is an answer.</p>
                <AccountLinks className="mt-5" />
              </div>
            </div>
            <div className="mt-8 sm:mt-10"><PipelineBoard /></div>
            <p className="mt-3 text-[13px] text-soft">Names and numbers on this page are sample data.</p>
          </div>
        </section>

        <section aria-label="Businesses using the CRM" className="border-y border-line">
          <div className={`${WRAP} grid grid-cols-2 gap-x-6 gap-y-5 py-6 lg:grid-cols-4`}>
            {BUSINESSES.map(([src, name, note]) => <div key={name} className="flex items-center gap-3"><img src={src} alt="" className="h-9 w-9 shrink-0 object-contain sm:h-10 sm:w-10" /><div className="min-w-0"><p className="text-[14px] font-semibold leading-tight sm:text-[16px]">{name}</p><p className="mt-0.5 text-[12.5px] leading-snug text-soft sm:text-[13.5px]">{note}</p></div></div>)}
          </div>
        </section>

        <section id="day" className={SECTION}>
          <div className={WRAP}>
            <Head title="One lead, from form to booking">Follow a single enquiry through the CRM. Choose any step to see what the team sees.</Head>
            <LeadStory />
          </div>
        </section>

        <section id="dashboard" className={`${SECTION} bg-tint`}>
          <div className={WRAP}>
            <Head title="The numbers move when leads do">See busy hours, the source that is ahead and what your team is doing, without refreshing.</Head>
            <LiveDashboard />
          </div>
        </section>

        <section id="screens" className={SECTION}>
          <div className={WRAP}>
            <Head title="This is the CRM you sign in to">Actual screens from RMW CRM, filled with sample leads.</Head>
            <ScreenTour />
          </div>
        </section>

        <section id="questions" className={`${SECTION} border-t border-line`}>
          <div className={`${WRAP} grid gap-7 lg:grid-cols-[1fr_2fr] lg:gap-12`}>
            <div>
              <h2 className={H2}>Questions</h2>
              <p className="mt-3 max-w-[34ch] text-[16px] leading-relaxed text-soft">Something else? Call or write to the Ritz Media World office.</p>
              <div className="mt-4 flex flex-col items-start gap-1 text-[15.5px] font-medium text-brand-deep">
                <a href="tel:+917290002168" className="inline-flex min-h-10 items-center gap-2.5 hover:underline"><Phone className="h-[18px] w-[18px]" />+91 72900 02168</a>
                <a href="mailto:info@ritzmediaworld.com" className="inline-flex min-h-10 items-center gap-2.5 hover:underline"><Mail className="h-[18px] w-[18px]" />info@ritzmediaworld.com</a>
              </div>
            </div>
            <div className="divide-y divide-line rounded-xl border border-line-2">
              {QUESTIONS.map(([q, a]) => (
                <details key={q} className="group px-5 sm:px-6">
                  <summary className="flex min-h-[60px] cursor-pointer list-none items-center justify-between gap-4 py-3 text-[16px] font-semibold [&::-webkit-details-marker]:hidden">{q}<ChevronDown className="h-5 w-5 shrink-0 text-mid transition-transform group-open:rotate-180" /></summary>
                  <p className="max-w-[72ch] pb-5 text-[15px] leading-relaxed text-soft">{a}</p>
                </details>
              ))}
            </div>
          </div>
        </section>
      </div>

      <footer className="site-facets border-t border-line">
        <Facets />
        <div className={`${WRAP} flex flex-wrap items-center justify-between gap-x-12 gap-y-5 py-10 sm:py-12`}>
          <div><h2 className={H2}>Who are you calling next?</h2><p className="mt-2 text-[15px] text-soft">New accounts are approved by a Super Admin.</p></div>
          <AccountLinks />
        </div>
        <div className={`${WRAP} flex flex-wrap justify-between gap-x-8 gap-y-1.5 pb-6 text-[13.5px] text-soft`}>
          <span>© {new Date().getFullYear()} Ritz Media World</span>
          <span>7th Floor, Tower A2, Corporate Park, Sector 142, Noida 201305</span>
        </div>
      </footer>
    </div>
  );
}
