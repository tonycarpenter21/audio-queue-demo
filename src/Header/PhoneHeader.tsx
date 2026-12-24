import { type JSX, useEffect, useRef } from 'react';
import './PhoneHeader.css';
import { ExampleTabs } from '../types';
import { moreTabs, primaryTabs, type TabLink } from './tabs';

interface PhoneHeaderProps {
  currentExampleTab: ExampleTabs;
  onTabChange: (tab: ExampleTabs) => void;
}

const tabs: TabLink[] = [...primaryTabs, ...moreTabs];

/** Short names for the strip: every tab stays one swipe away. */
const SHORT_LABELS: Partial<Record<ExampleTabs, string>> = {
  [ExampleTabs.ADVANCED_QUEUE_MANIPULATION]: 'Reorder',
  [ExampleTabs.AUDIO_DUCKING]: 'Ducking',
  [ExampleTabs.NOTIFICATIONS]: 'Notifications',
  [ExampleTabs.PAUSE_RESUME]: 'Pause',
  [ExampleTabs.PLAYBACK]: 'Lock Screen',
  [ExampleTabs.PRIORITY_SOUNDS]: 'Priority',
  [ExampleTabs.QUEUE_MANAGEMENT]: 'Queue',
  [ExampleTabs.SPRITES_CAPTIONS]: 'Captions',
  [ExampleTabs.VOLUME_LOOPING]: 'Volume'
};

/** The header on phones: one slim bar that stays in view, with every tab in a strip to swipe. */
function PhoneHeader({ currentExampleTab, onTabChange }: PhoneHeaderProps): JSX.Element {
  const activeTab = useRef<HTMLButtonElement>(null);

  // A new tab starts at its top, with its name in view in the strip (also after the back button
  // or a deep link)
  useEffect(() => {
    window.scrollTo({ top: 0 });
    activeTab.current?.scrollIntoView({ block: 'nearest', inline: 'center' });
  }, [currentExampleTab]);

  return (
    <header className="phone-header">
      <div className="phone-header-bar">
        <h1 className="phone-header-title">AudioQ</h1>
        <nav aria-label="Project links" className="phone-header-links">
          <a href="https://www.npmjs.com/package/audioq" rel="noopener noreferrer" target="_blank">
            npm
          </a>
          <a href="https://github.com/tonycarpenter21/audioq" rel="noopener noreferrer" target="_blank">
            GitHub
          </a>
          <a href="https://tonycarpenter21.github.io/audio-queue-docs/" rel="noopener noreferrer" target="_blank">
            Docs
          </a>
        </nav>
      </div>
      <nav aria-label="Examples" className="phone-tabs">
        {tabs.map(({ icon, label, tab }) => {
          const isActive: boolean = tab === currentExampleTab;
          return (
            <button
              aria-current={isActive ? 'page' : undefined}
              aria-label={label}
              className={`phone-tab ${isActive ? 'active' : ''}`}
              key={tab}
              onClick={() => onTabChange(tab)}
              ref={isActive ? activeTab : undefined}
            >
              <span aria-hidden="true">{icon}</span>
              {SHORT_LABELS[tab] ?? label}
            </button>
          );
        })}
      </nav>
    </header>
  );
}

export default PhoneHeader;
