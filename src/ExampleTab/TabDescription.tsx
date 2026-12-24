import { type JSX, useState } from 'react';
interface TabDescriptionProps {
  descriptions: string[];
}

export default function TabDescription({ descriptions }: TabDescriptionProps): JSX.Element {
  // Phones show the first lines and a button for the rest (the button is hidden on wide screens)
  const [isExpanded, setIsExpanded] = useState<boolean>(false);

  return (
    <div className={`description-container ${isExpanded ? 'expanded' : ''}`}>
      {descriptions.map((description) => (
        <p key={description}>{description}</p>
      ))}
      <button aria-expanded={isExpanded} className="description-toggle" onClick={() => setIsExpanded(!isExpanded)} type="button">
        {isExpanded ? 'Show less' : 'Read more'}
      </button>
    </div>
  );
}
