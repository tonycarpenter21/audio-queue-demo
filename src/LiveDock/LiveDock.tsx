import { type JSX, useState } from 'react';
import { Prism as SyntaxHighlighter } from 'react-syntax-highlighter';
import { vscDarkPlus } from 'react-syntax-highlighter/dist/esm/styles/prism';
import { displayName } from '../audio/displayName';
import { useChannel } from '../hooks/useChannel';
import { useQueueManipulation } from '../hooks/useQueueManipulation';
import './LiveDock.css';
import { toggleShowCode, usePhoneUi } from './phoneUi';

interface LiveDockProps {
  /** The channels the tab has buttons for: their strips show even while idle. */
  channels: number[];
  /** Whether queued items get move and remove buttons (the queue manipulation tab). */
  enableReordering: boolean;
  /** The tab's live panel (now playing, captions, spectrums), shown in the open dock. */
  panel: JSX.Element | undefined;
  /** Whether the dock starts open (tabs whose point is the panel or the queue order). */
  startOpen: boolean;
}

interface ChannelStripProps {
  channel: number;
  enableReordering: boolean;
  /** Whether the queued items are listed under what plays. */
  showsQueue: boolean;
  isPinned: boolean;
}

const formatTime = (ms: number): string => {
  const seconds: number = Number.isFinite(ms) ? Math.max(0, Math.floor(ms / 1000)) : 0;
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
};

const titleOf = (item: { fileName: string; metadata?: { title?: unknown } | undefined }): string =>
  typeof item.metadata?.title === 'string' ? item.metadata.title : displayName(item.fileName);

/** One channel in the dock: what plays, how far along it is, and what waits behind it. */
function ChannelStrip({ channel, enableReordering, isPinned, showsQueue }: ChannelStripProps): JSX.Element | null {
  const { current, items } = useChannel(channel);
  const { handleMoveDown, handleMoveUp, handleRemoveItem } = useQueueManipulation();
  if (!isPinned && items.length === 0) return null;

  const status: 'idle' | 'paused' | 'playing' = current === null ? 'idle' : current.isPaused ? 'paused' : 'playing';
  const waiting: number = Math.max(0, items.length - 1);

  return (
    <div className={`dock-strip dock-strip-${status}`} data-channel={channel}>
      <div className="dock-strip-now">
        <span className="dock-strip-channel">CH {channel}</span>
        <span className="dock-strip-title">
          {current?.isLooping === true && '🔁 '}
          {current ? titleOf(current) : 'Nothing queued'}
        </span>
        {waiting > 0 && <span className="dock-strip-count">+{waiting}</span>}
      </div>
      <div className="dock-strip-progress">
        <div className="dock-strip-progress-fill" style={{ width: `${current ? Math.round(current.progress * 1000) / 10 : 0}%` }} />
      </div>
      <div className="dock-strip-meta">
        {current ? `${status} · ${formatTime(current.currentTime)} / ${formatTime(current.duration)}` : 'idle'}
      </div>
      {showsQueue && waiting > 0 && (
        <ol className="dock-queue">
          {items.slice(1).map((item, offset) => {
            const index: number = offset + 1;
            return (
              <li className="dock-queue-item" key={item.id}>
                <span className="dock-queue-title">
                  {item.isLooping && '🔁 '}
                  {titleOf(item)}
                </span>
                {enableReordering && (
                  <span className="dock-queue-buttons">
                    <button
                      aria-label={`Move ${titleOf(item)} up (Channel ${channel})`}
                      disabled={index === 1}
                      onClick={() => void handleMoveUp(index, channel)}
                      type="button"
                    >
                      ▲
                    </button>
                    <button
                      aria-label={`Move ${titleOf(item)} down (Channel ${channel})`}
                      disabled={index === items.length - 1}
                      onClick={() => void handleMoveDown(index, channel)}
                      type="button"
                    >
                      ▼
                    </button>
                    <button
                      aria-label={`Remove ${titleOf(item)} (Channel ${channel})`}
                      className="dock-queue-remove"
                      onClick={() => void handleRemoveItem(index, channel)}
                      type="button"
                    >
                      ✕
                    </button>
                  </span>
                )}
              </li>
            );
          })}
        </ol>
      )}
    </div>
  );
}

/**
 * The live view on phones, kept at the bottom of the screen: what every channel is playing, the
 * code the last button ran, and (opened) each queue and the tab's live panel. It replaces the
 * per-channel queue boxes and the side panel of the wide layout.
 */
function LiveDock({ channels, enableReordering, panel, startOpen }: LiveDockProps): JSX.Element {
  const { lastCall, showCode } = usePhoneUi();
  const [isOpen, setIsOpen] = useState<boolean>(startOpen);
  const opensTo: string = panel === undefined ? 'queues' : 'panel';

  return (
    <section aria-label="Live playback" className={`live-dock ${isOpen ? 'open' : ''}`}>
      <div className="live-dock-bar">
        <button aria-expanded={isOpen} className="live-dock-toggle" onClick={() => setIsOpen(!isOpen)} type="button">
          <span aria-hidden="true" className="live-dock-chevron">
            {isOpen ? '▾' : '▴'}
          </span>
          {isOpen ? `Hide ${opensTo}` : `Show ${opensTo}`}
        </button>
        <button aria-pressed={showCode} className={`live-dock-code-toggle ${showCode ? 'on' : ''}`} onClick={toggleShowCode} type="button">
          {'</>'} Code: {showCode ? 'on' : 'off'}
        </button>
      </div>

      {!showCode && (
        <div className="live-dock-call">
          {lastCall ? (
            <SyntaxHighlighter
              customStyle={{ background: 'transparent', fontSize: '0.75rem', margin: 0, padding: 0 }}
              language="typescript"
              style={vscDarkPlus}
            >
              {lastCall.code}
            </SyntaxHighlighter>
          ) : (
            <span className="live-dock-hint">Tap a button: the code it runs shows here.</span>
          )}
        </div>
      )}

      {/* Kept mounted while closed: a panel's setup (captions, ducking) belongs to the tab */}
      {panel !== undefined && (
        <div className="live-dock-panel" hidden={!isOpen}>
          {panel}
        </div>
      )}

      <div className="live-dock-strips">
        {[0, 1].map((channel) => (
          <ChannelStrip
            channel={channel}
            enableReordering={enableReordering}
            isPinned={channels.includes(channel)}
            key={channel}
            // A tab's panel lists what is coming up itself
            showsQueue={isOpen && panel === undefined}
          />
        ))}
      </div>
    </section>
  );
}

export default LiveDock;
