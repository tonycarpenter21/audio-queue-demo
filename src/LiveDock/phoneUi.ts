import { useSyncExternalStore } from 'react';

/** The example a button ran last: shown in the dock while the code blocks are hidden. */
interface LastCall {
  code: string;
  label: string;
}

interface PhoneUi {
  /** The last example button pressed on this tab. */
  lastCall: LastCall | undefined;
  /** Whether every button shows its code block (off: a compact grid of buttons). */
  showCode: boolean;
}

let state: PhoneUi = { lastCall: undefined, showCode: false };
const listeners = new Set<() => void>();

const update = (next: Partial<PhoneUi>): void => {
  state = { ...state, ...next };
  listeners.forEach((listener) => listener());
};

const subscribe = (listener: () => void): (() => void) => {
  listeners.add(listener);
  return (): void => {
    listeners.delete(listener);
  };
};

const getState = (): PhoneUi => state;

/** State of the phone layout: the code switch and the last example run. */
export function usePhoneUi(): PhoneUi {
  return useSyncExternalStore(subscribe, getState, getState);
}

/** Remembers the example a button just ran, for the dock's "You ran" strip. */
export function recordCall(label: string, code: string): void {
  update({ lastCall: { code, label } });
}

/** Forgets the last example (on leaving a tab). */
export function clearLastCall(): void {
  if (state.lastCall !== undefined) update({ lastCall: undefined });
}

/** Shows or hides the code block under every button. */
export function toggleShowCode(): void {
  update({ showCode: !state.showCode });
}
