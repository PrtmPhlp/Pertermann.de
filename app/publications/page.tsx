import { cn } from '@/lib/className';
import { Metadata } from 'next';

export const metadata: Metadata = {
  description: 'My IT projects, academic work, and technical publications.',
  title: 'Publications',
};

// Define the type for a publication
type Publication = {
  date: string;
  description: string;
  filename: string;
  links?: {
    icon?: 'github' | 'website' | 'demo' | 'external';
    label: string;
    url: string;
  }[];
  presentationFilename?: string;
  title: string;
  type: string;
};

// List of all available publications
const publications: Publication[] = [
  {
    date: '2025',
    description:
      'Konzept und Implementierung einer neuen quelloffenen Produktlösung für den schuleigenen DSBmobile-Vertretungsplan mithilfe von Webscraping',
    filename: 'bll.pdf',
    links: [
      {
        icon: 'github',
        label: 'DSB-Backend',
        url: 'https://github.com/PrtmPhlp/DSB-Backend',
      },
      {
        icon: 'github',
        label: 'DSB-Frontend',
        url: 'https://github.com/PrtmPhlp/DSB-Frontend',
      },
    ],
    presentationFilename: 'kolloquium.pdf',
    title: 'Besondere Lernleistung',
    type: 'BLL',
  },
  // Add more publications here
];

export default function Publications() {
  return (
    <div className="space-y-16">
      <h1>publications</h1>
      {publications.length === 0 && (
        <p className="text-tertiary">Nothing here yet.</p>
      )}
      {publications.map((publication) => (
        <Entry key={publication.filename} publication={publication} />
      ))}
    </div>
  );
}

function Entry({ publication }: { publication: Publication }) {
  const files = [
    { file: publication.filename, label: 'Paper' },
    ...(publication.presentationFilename
      ? [{ file: publication.presentationFilename, label: 'Presentation' }]
      : []),
  ];

  return (
    <article className="flex flex-col gap-4">
      <div className="flex flex-row items-baseline justify-between gap-4">
        <h2 className="text-primary">{publication.title}</h2>
        <span className="text-tertiary flex-shrink-0">
          {publication.type} · {publication.date}
        </span>
      </div>

      <p className="text-secondary">{publication.description}</p>

      <div className="space-y-2">
        {files.map(({ file, label }) => (
          <Row
            download
            hint="pdf"
            href={`/static/publications/${file}`}
            key={file}
            label={label}
          />
        ))}
        {publication.links?.map((link) => (
          <Row
            hint={link.icon ?? 'link'}
            href={link.url}
            key={link.url}
            label={link.label}
          />
        ))}
      </div>
    </article>
  );
}

/** Same row as the article list on /writing. */
function Row({
  download,
  hint,
  href,
  label,
}: {
  download?: boolean;
  hint: string;
  href: string;
  label: string;
}) {
  return (
    <a
      className={cn(
        '-mx-2 flex flex-row justify-between rounded-md px-2 py-2',
        'hover:bg-gray-200 dark:hover:bg-gray-800',
        'transition-all duration-200',
      )}
      download={download}
      href={href}
      rel="noopener noreferrer"
      target="_blank"
    >
      <span className="text-secondary mr-2 flex-grow truncate">{label}</span>
      <span className="text-tertiary flex-shrink-0">
        {hint}{' '}
        <svg
          aria-hidden="true"
          className="inline-block h-3 w-3"
          fill="none"
          stroke="currentColor"
          strokeWidth={1.5}
          viewBox="0 0 24 24"
          xmlns="http://www.w3.org/2000/svg"
        >
          <path
            d={
              download
                ? 'M12 4.5v15m0 0l-6.75-6.75M12 19.5l6.75-6.75'
                : 'M4.5 19.5l15-15m0 0H8.25m11.25 0v11.25'
            }
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </span>
    </a>
  );
}
