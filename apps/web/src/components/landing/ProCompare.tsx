interface Feature {
  title: string;
  description: string;
}

const FREE: Feature[] = [
  { title: 'Log meals with photos', description: 'Snap the plate and note what you made.' },
  { title: 'Everyone rates the dinner', description: "Scores from Can't eat to Amazing." },
  { title: 'Dinner parties for any group', description: 'Family, friends or housemates in one shared diary.' },
  { title: 'Your recipes and meal history', description: "Everything you've cooked, in one place." },
];

const PRO: Feature[] = [
  { title: 'Health score', description: 'A score for every recipe, with the reasoning, macros and flavours behind it.' },
  { title: 'Why a score is what it is', description: 'The cuisines, ingredients and history behind every rating.' },
  { title: 'Taste match', description: "See how each member's taste lines up with the group." },
  { title: 'Ratings over time', description: 'Member by member, for the whole party.' },
  { title: 'Recipe suggestions', description: 'Picked from what your group rates highest.' },
];

function FeatureList({ features }: { features: Feature[] }) {
  return (
    <ul className="lp-features">
      {features.map((feature) => (
        <li key={feature.title}>
          <strong>{feature.title}</strong>
          <span>{feature.description}</span>
        </li>
      ))}
    </ul>
  );
}

export function ProCompare() {
  return (
    <section className="lp-section" aria-labelledby="lp-pro-title">
      <h2 id="lp-pro-title" className="lp-heading">
        What Pro adds
      </h2>
      <p className="lp-lead">
        The free app keeps the diary. Pro tells you why your group eats the way
        it does.
      </p>
      <div className="lp-compare">
        <div className="lp-free">
          <h3 className="lp-card-title">Free</h3>
          <FeatureList features={FREE} />
        </div>
        <div className="lp-card" data-tone="pro">
          <h3 className="lp-card-title">Pro has all of that, and</h3>
          <FeatureList features={PRO} />
        </div>
      </div>
    </section>
  );
}
