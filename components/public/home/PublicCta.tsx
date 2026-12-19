import Link from 'next/link';
import { FiArrowRight } from 'react-icons/fi';

/** Reusable dark call-to-action banner for public inner pages. */
export default function PublicCta({
  title = 'Ready to simplify your inventory?',
  subtitle = 'Create a company account or talk to us about your material workflow.',
}: {
  title?: string;
  subtitle?: string;
}) {
  return (
    <section className="w-full px-5 pb-20 pt-4 sm:px-8 lg:px-12 xl:px-16">
      <div className="relative w-full overflow-hidden rounded-3xl bg-gradient-to-r from-blue-600 via-indigo-600 to-violet-600 px-6 py-14 text-center shadow-2xl shadow-blue-950/40 sm:px-10 lg:py-16">
        <div className="pointer-events-none absolute -left-16 -top-20 h-64 w-64 rounded-full bg-white/15 blur-3xl" aria-hidden="true" />
        <div className="pointer-events-none absolute -bottom-24 -right-10 h-72 w-72 rounded-full bg-fuchsia-400/25 blur-3xl" aria-hidden="true" />
        <div className="relative mx-auto max-w-3xl">
          <h2 className="text-3xl font-semibold text-white sm:text-4xl lg:text-5xl">{title}</h2>
          <p className="mt-4 text-base text-blue-100/90 lg:text-lg">{subtitle}</p>
          <div className="mt-8 flex flex-wrap items-center justify-center gap-4">
            <Link href="/demo" className="inline-flex items-center gap-2 rounded-lg bg-white px-7 py-3.5 text-base font-medium text-[#0B1026] shadow-lg shadow-blue-950/20 transition-transform hover:-translate-y-0.5">
              Book a Demo <FiArrowRight />
            </Link>
            <Link href="/register" className="rounded-lg border border-white/40 bg-white/10 px-7 py-3.5 text-base font-medium text-white backdrop-blur transition-colors hover:bg-white/20">
              Register Company
            </Link>
          </div>
        </div>
      </div>
    </section>
  );
}
