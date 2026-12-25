/* eslint-disable no-console */
import { type JSX, useState, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { setQueueConfig } from 'audioq';
import { isSessionRecording, RECORDING_STARTED_EVENT, recordingRequested, setEventsShownInConsole } from '../Diagnostics/sessionRecorder';
import './DebugConsole.css';

const SHOW_EVENT: string = 'audioq-demo:show-debug-console';

/** Opens the debug console, for buttons whose result is a log. */
export function showDebugConsole(): void {
  window.dispatchEvent(new Event(SHOW_EVENT));
}

interface LogEntry {
  message: string;
  timestamp: string;
  type: 'log' | 'warn' | 'error' | 'info';
}

function DebugConsole(): JSX.Element {
  const [logs, setLogs] = useState<LogEntry[]>([]);
  const [isVisible, setIsVisible] = useState<boolean>(false);
  // audioq's debug log: every queue event, logged through console.debug into this console
  // (already on when the page is opened with ?record)
  const [isEventLogOn, setIsEventLogOn] = useState<boolean>(recordingRequested());
  const [isRecording, setIsRecording] = useState<boolean>(isSessionRecording());

  const toggleEventLog = (): void => {
    const on: boolean = !isEventLogOn;
    setEventsShownInConsole(on);
    // A session recording needs audioq's debug log whatever this console shows, and keeps it on
    if (!isSessionRecording()) setQueueConfig({ debug: on });
    setIsEventLogOn(on);
  };
  const eventLogState: string = isEventLogOn ? 'On' : isRecording ? 'Off (still recorded)' : 'Off';
  const logsEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    // Store original console methods
    const originalLog = console.log;
    const originalWarn = console.warn;
    const originalError = console.error;
    const originalInfo = console.info;
    const originalDebug = console.debug;

    // Helper to format arguments
    const formatArgs = (...args: unknown[]): string => {
      return args
        .map((arg) => {
          if (typeof arg === 'function') return `[function ${arg.name}]`;
          if (typeof arg !== 'object' || arg === null) {
            return String(arg);
          }
          try {
            return JSON.stringify(arg, null, 2);
          } catch {
            return Object.prototype.toString.call(arg);
          }
        })
        .join(' ');
    };

    // Helper to add log entry
    const addLog = (type: LogEntry['type'], ...args: unknown[]): void => {
      const timestamp: string = new Date().toLocaleTimeString('en-US', {
        hour: '2-digit',
        hour12: false,
        minute: '2-digit',
        second: '2-digit'
      });

      setLogs((prev) => [
        ...prev,
        {
          message: formatArgs(...args),
          timestamp,
          type
        }
      ]);
    };

    // Override console methods
    console.log = (...args: unknown[]): void => {
      originalLog(...args);
      addLog('log', ...args);
    };

    console.warn = (...args: unknown[]): void => {
      originalWarn(...args);
      addLog('warn', ...args);
    };

    console.error = (...args: unknown[]): void => {
      originalError(...args);
      addLog('error', ...args);
    };

    console.info = (...args: unknown[]): void => {
      originalInfo(...args);
      addLog('info', ...args);
    };

    // audioq's debug log (setQueueConfig({ debug: true })) writes through console.debug
    console.debug = (...args: unknown[]): void => {
      originalDebug(...args);
      addLog('info', ...args);
    };

    // Cleanup: restore original console methods
    return (): void => {
      console.log = originalLog;
      console.warn = originalWarn;
      console.error = originalError;
      console.info = originalInfo;
      console.debug = originalDebug;
    };
  }, []);

  useEffect(() => {
    const show = (): void => setIsVisible(true);
    const recordingStarted = (): void => setIsRecording(true);
    window.addEventListener(SHOW_EVENT, show);
    window.addEventListener(RECORDING_STARTED_EVENT, recordingStarted);
    return (): void => {
      window.removeEventListener(SHOW_EVENT, show);
      window.removeEventListener(RECORDING_STARTED_EVENT, recordingStarted);
    };
  }, []);

  // Auto-scroll to bottom when new logs added
  useEffect(() => {
    logsEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [logs]);

  const handleCopy = async (): Promise<void> => {
    const logText: string = logs.map((log) => `[${log.timestamp}] [${log.type.toUpperCase()}] ${log.message}`).join('\n');

    try {
      await navigator.clipboard.writeText(logText);
      alert('Logs copied to clipboard!');
    } catch {
      // The Clipboard API needs HTTPS (or localhost) and permission; there is no fallback left
      // (document.execCommand('copy') is deprecated).
      alert('Failed to copy logs');
    }
  };

  const handleClear = (): void => {
    setLogs([]);
  };

  const handleClose = (): void => {
    setIsVisible(false);
  };

  const consolePanel: JSX.Element = (
    <div className="debug-console">
      <div className="debug-console-header">
        <span className="debug-console-title">Debug Console ({logs.length})</span>
        <div className="debug-console-actions">
          <button
            aria-pressed={isEventLogOn}
            className={`debug-console-button ${isEventLogOn ? 'debug-console-button-on' : ''}`}
            onClick={toggleEventLog}
            title="setQueueConfig({ debug: true }): log every audioq event here. A session recording keeps the events either way."
          >
            audioq events: {eventLogState}
          </button>
          <button className="debug-console-button" onClick={handleClear} title="Clear logs">
            Clear
          </button>
          <button className="debug-console-button" onClick={() => void handleCopy()} title="Copy all logs">
            Copy
          </button>
          <button className="debug-console-button" onClick={handleClose} title="Close">
            ✕
          </button>
        </div>
      </div>
      <div className="debug-console-body">
        {logs.length === 0 ? (
          <div className="debug-console-empty">No logs yet...</div>
        ) : (
          logs.map((log, index) => (
            <div className={`debug-console-entry debug-console-${log.type}`} key={index}>
              <span className="debug-console-timestamp">{log.timestamp}</span>
              <span className="debug-console-type">[{log.type.toUpperCase()}]</span>
              <pre className="debug-console-message">{log.message}</pre>
            </div>
          ))
        )}
        <div ref={logsEndRef} />
      </div>
    </div>
  );

  return (
    <>
      <button className="debug-console-show-button" onClick={() => setIsVisible(true)}>
        Show Debug Console
      </button>
      {isVisible && createPortal(consolePanel, document.body)}
    </>
  );
}

export default DebugConsole;
