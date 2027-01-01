import Image from 'next/image';
import type { CSSProperties } from 'react';
import type { PileCard } from '@/lib/landing-photos';

// Where each photo lies, bottom to top: offsets from the middle in card widths,
// and a slight turn. Fixed, so the page looks the same on every visit.
const PLACES = [
  { x: -0.68, y: -0.32, r: -4 },
  { x: 0.68, y: -0.34, r: 3 },
  { x: 0, y: -0.4, r: 2 },
  { x: -0.72, y: 0.28, r: 3 },
  { x: 0.72, y: 0.32, r: -3 },
  { x: -0.28, y: 0.2, r: -3 },
  { x: 0.3, y: 0.08, r: 2 },
];

/**
 * A pile of dinner photos with their verdicts. The photos are signed storage
 * links, so Next's optimiser is skipped for them.
 */
export function PhotoPile({ cards }: { cards: PileCard[] }) {
  return (
    <div className="lp-pile" role="group" aria-label="Recently cooked dinners">
      {cards.map((card, index) => {
        const place = PLACES[index % PLACES.length];
        return (
          <figure
            key={`${index}-${card.src}`}
            className="lp-pile-card"
            style={{ '--x': place.x, '--y': place.y, '--r': `${place.r}deg` } as CSSProperties}
          >
            <Image
              src={card.src}
              alt={card.alt}
              width={288}
              height={288}
              className="lp-pile-photo"
              unoptimized
              priority
            />
            {card.label && (
              <figcaption className="lp-badge" data-verdict={card.verdict}>
                {card.label}
              </figcaption>
            )}
          </figure>
        );
      })}
    </div>
  );
}
