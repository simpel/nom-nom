import type { LandingStats } from '@/lib/landing-stats';

const count = (value: number, one: string, many: string) =>
  `${new Intl.NumberFormat('en').format(value)} ${value === 1 ? one : many}`;

/** What people have logged so far, as one sentence. Rendered only when the counts could be read. */
export function StatsSection({ stats }: { stats: LandingStats }) {
  return (
    <p className="lp-count">
      So far, {count(stats.parties, 'dinner party has', 'dinner parties have')} logged{' '}
      {count(stats.meals, 'meal', 'meals')} and given {count(stats.ratings, 'rating', 'ratings')}.
    </p>
  );
}
