import { type JSX, useState } from 'react';
import './Header.css';
import { useIsPhone } from '../hooks/useIsPhone';
import { ExampleTabs } from '../types';
import PhoneHeader from './PhoneHeader';
import { moreTabs, primaryTabs } from './tabs';

interface HeaderProps {
  currentExampleTab: ExampleTabs;
  onTabChange: (tab: ExampleTabs) => void;
}

function Header({ currentExampleTab, onTabChange }: HeaderProps): JSX.Element {
  const [isDropdownOpen, setIsDropdownOpen] = useState<boolean>(false);

  const isPhone: boolean = useIsPhone();

  const handleTabClick = (tab: ExampleTabs): void => {
    if (tab === ExampleTabs.OTHER_FEATURES) {
      setIsDropdownOpen(!isDropdownOpen);
    } else {
      onTabChange(tab);
      setIsDropdownOpen(false);
    }
  };

  const handleDropdownItemClick = (tab: ExampleTabs): void => {
    onTabChange(tab);
    setIsDropdownOpen(false);
  };

  const isAdvancedFeatureActive = (): boolean => {
    return moreTabs.some((option) => option.tab === currentExampleTab);
  };

  if (isPhone) return <PhoneHeader currentExampleTab={currentExampleTab} onTabChange={onTabChange} />;

  return (
    <div className="header-container">
      <div className="hero-content">
        <h1>AudioQ</h1>
        <p className="hero-description">
          Multi-channel audio queue management for browsers with real-time progress tracking, volume control, and advanced event handling.
          Perfect for games, interactive applications, and web-based audio experiences.
        </p>

        <div className="feature-highlights">
          {primaryTabs.map(({ icon, label, tab }) => (
            <button className={`feature ${currentExampleTab === tab ? 'active' : ''}`} key={tab} onClick={() => handleTabClick(tab)}>
              <span className="feature-icon">{icon}</span>
              <span className="feature-text">{label}</span>
            </button>
          ))}
          <div className="advanced-features-container">
            <button
              className={`feature ${isAdvancedFeatureActive() ? 'active' : ''}`}
              onClick={() => handleTabClick(ExampleTabs.OTHER_FEATURES)}
            >
              <span className="feature-icon">⚙️</span>
              <div className="feature-text-with-arrow">
                <span className="feature-text">{ExampleTabs.OTHER_FEATURES}</span>
                <span className={`dropdown-arrow ${isDropdownOpen ? 'open' : ''}`}>▼</span>
              </div>
            </button>
            {isDropdownOpen && (
              <>
                <div className="dropdown-backdrop" onClick={() => setIsDropdownOpen(false)} />
                <div className="dropdown-menu">
                  {moreTabs.map((option) => (
                    <button
                      className={`dropdown-item ${currentExampleTab === option.tab ? 'active' : ''}`}
                      key={option.tab}
                      onClick={() => handleDropdownItemClick(option.tab)}
                    >
                      <span className="dropdown-icon">{option.icon}</span>
                      {option.label}
                    </button>
                  ))}
                </div>
              </>
            )}
          </div>
        </div>

        <div className="hero-actions">
          <a className="action-button primary" href="https://www.npmjs.com/package/audioq" rel="noopener noreferrer" target="_blank">
            <span className="button-icon">📦</span>
            Install Package
          </a>
          <a className="action-button secondary" href="https://github.com/tonycarpenter21/audioq" rel="noopener noreferrer" target="_blank">
            <span className="button-icon">⭐</span>
            View on GitHub
          </a>
          <a
            className="action-button secondary"
            href="https://tonycarpenter21.github.io/audio-queue-docs/"
            rel="noopener noreferrer"
            target="_blank"
          >
            <span className="button-icon">📖</span>
            Documentation
          </a>
        </div>
      </div>
    </div>
  );
}

export default Header;
