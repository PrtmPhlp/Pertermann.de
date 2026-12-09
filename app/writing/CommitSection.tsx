// app/writing/CommitSection.tsx
import CommitsList from '@/app/components/CommitsList';

interface CommitSectionProps {
  slug: string;
}

const CommitSection: React.FC<CommitSectionProps> = ({ slug }) => {
  return slug !== 'dsb' && slug !== 'dsb-publication' ? null : <CommitsList />;
};

export default CommitSection;
