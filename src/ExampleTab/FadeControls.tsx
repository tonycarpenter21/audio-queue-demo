import { type JSX, useEffect, useState } from 'react';
import { FadeOption } from '../types';
import { FadeType, getChannelWebAudio, setChannelWebAudio, type WebAudioMode } from 'audioq';
import { Prism as SyntaxHighlighter } from 'react-syntax-highlighter';
import { vscDarkPlus } from 'react-syntax-highlighter/dist/esm/styles/prism';
import './FadeControls.css';

interface FadeControlsProps {
  selectedFadeOption: FadeOption;
  onFadeOptionChange: (option: FadeOption) => void;
}

interface FadeOptionConfig {
  value: FadeOption;
  label: string;
  description: string;
}

const fadeOptions: FadeOptionConfig[] = [
  {
    description: 'Instant pause/resume (original behavior)',
    label: 'No Fade',
    value: 'None'
  },
  {
    description: 'Constant rate fade (mechanical)',
    label: 'Linear',
    value: FadeType.Linear
  },
  {
    description: 'Smooth, natural fade (recommended)',
    label: 'Gentle',
    value: FadeType.Gentle
  },
  {
    description: 'Quick, impactful fade (intense)',
    label: 'Dramatic',
    value: FadeType.Dramatic
  }
];

/** Channel 0's Web Audio mode. On iOS, fades need Web Audio, and routing a playing sound stalls it. */
const webAudioOptions: { description: string; label: string; value: WebAudioMode }[] = [
  {
    description: 'Routes a sound when it first fades; on iOS that fade starts with a brief gap. Lock screen keeps working.',
    label: 'Auto',
    value: 'auto'
  },
  {
    description: 'Routes every sound from the start: smooth fades on iOS, but silent while the phone is locked.',
    label: 'Force',
    value: 'force'
  }
];

export default function FadeControls({ onFadeOptionChange, selectedFadeOption }: FadeControlsProps): JSX.Element {
  const [webAudioMode, setWebAudioMode] = useState<WebAudioMode>(() => getChannelWebAudio(0));
  // Leaving the tab puts channel 0 back on the queue's setting.
  useEffect(() => (): void => setChannelWebAudio(0), []);
  const chooseWebAudio = (mode: WebAudioMode): void => {
    setChannelWebAudio(0, mode);
    setWebAudioMode(mode);
  };

  return (
    <div className="fade-controls">
      <h3 className="fade-controls-title">🎵 Audio Fade Options</h3>
      <p className="fade-controls-description">
        Choose how audio fades when pausing/resuming. The code examples below will update automatically.
      </p>
      <div className="fade-options-buttons">
        {fadeOptions.map((option) => (
          <button
            className={`fade-option-button ${selectedFadeOption === option.value ? 'active' : ''}`}
            key={option.value}
            onClick={() => onFadeOptionChange(option.value)}
          >
            <div className="fade-option-label">{option.label}</div>
            <div className="fade-option-description">{option.description}</div>
          </button>
        ))}
      </div>
      <p className="fade-option-selected-description">{fadeOptions.find((option) => option.value === selectedFadeOption)?.description}</p>
      <h3 className="fade-controls-title fade-controls-subtitle">Web Audio for Channel 0 (matters on iOS)</h3>
      <div className="fade-options-buttons">
        {webAudioOptions.map((option) => (
          <button
            className={`fade-option-button ${webAudioMode === option.value ? 'active' : ''}`}
            key={option.value}
            onClick={() => chooseWebAudio(option.value)}
          >
            <div className="fade-option-label">{option.label}</div>
            <div className="fade-option-description">{option.description}</div>
          </button>
        ))}
      </div>
      <p className="fade-option-selected-description">{webAudioOptions.find((option) => option.value === webAudioMode)?.description}</p>
      <div className="fade-controls-code">
        <SyntaxHighlighter customStyle={{ borderRadius: '10px', padding: '10px 20px' }} language="typescript" style={vscDarkPlus}>
          {`setChannelWebAudio(0, '${webAudioMode}');`}
        </SyntaxHighlighter>
      </div>
    </div>
  );
}
