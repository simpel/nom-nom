import type { Metadata } from 'next';
import { DownloadButton } from '@/components/DownloadButton';
import { Footer } from '@/components/Footer';
import { SiteHeader } from '@/components/SiteHeader';
import '../landing.css';

type SearchParams = { [key: string]: string | string[] | undefined };

function copyFor(searchParams: SearchParams) {
  const isMeal = !!searchParams.meal_id && !searchParams.party_id;

  if (isMeal) {
    return {
      title: "You're invited to rate a meal on Nom Nom",
      description: 'Someone shared a meal with you on Nom Nom. Download the app to rate it.',
      heading: "You're invited to rate a meal",
      body: 'If you have Nom Nom, this link should open the meal there. If not, download the app and open the link again.',
    };
  }

  return {
    title: 'Join this dinner party on Nom Nom',
    description: 'Anyone with this link can view and join the dinner party. Download Nom Nom to get started.',
    heading: "You're invited to a dinner party",
    body: 'If you have Nom Nom, this link should open the party there. If not, download the app and open the link again.',
  };
}

export async function generateMetadata({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}): Promise<Metadata> {
  const { title, description } = copyFor(await searchParams);
  return {
    title,
    description,
    openGraph: {
      title,
      description,
      images: ['/icon.png'],
    },
  };
}

export default async function InvitePage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  const { heading, body } = copyFor(await searchParams);

  return (
    <div className="lp">
      <SiteHeader variant="home" />
      <div className="lp-page">
        <main id="main-content" className="lp-hero">
          <div className="lp-hero-copy">
            <h1 className="lp-display">{heading}</h1>
            <p className="lp-lead">{body}</p>
            <DownloadButton location="invite" />
          </div>
        </main>
      </div>
      <Footer />
    </div>
  );
}
