import { ExampleTabs } from '../types';

export interface TabLink {
  icon: string;
  label: string;
  tab: ExampleTabs;
}

/** The tabs shown as tiles in the header. */
export const primaryTabs: TabLink[] = [
  { icon: '🎵', label: ExampleTabs.QUEUE_MANAGEMENT, tab: ExampleTabs.QUEUE_MANAGEMENT },
  { icon: '⏯️', label: ExampleTabs.PAUSE_RESUME, tab: ExampleTabs.PAUSE_RESUME },
  { icon: '🔊', label: ExampleTabs.VOLUME_LOOPING, tab: ExampleTabs.VOLUME_LOOPING }
];

/** The tabs under "More Examples". */
export const moreTabs: TabLink[] = [
  { icon: '🎧', label: ExampleTabs.PLAYLIST, tab: ExampleTabs.PLAYLIST },
  { icon: '🔒', label: ExampleTabs.PLAYBACK, tab: ExampleTabs.PLAYBACK },
  { icon: '📈', label: ExampleTabs.VISUALIZER, tab: ExampleTabs.VISUALIZER },
  { icon: '💬', label: ExampleTabs.SPRITES_CAPTIONS, tab: ExampleTabs.SPRITES_CAPTIONS },
  { icon: '🔔', label: ExampleTabs.NOTIFICATIONS, tab: ExampleTabs.NOTIFICATIONS },
  { icon: '🎛️', label: ExampleTabs.ADVANCED_QUEUE_MANIPULATION, tab: ExampleTabs.ADVANCED_QUEUE_MANIPULATION },
  { icon: '🦆', label: ExampleTabs.AUDIO_DUCKING, tab: ExampleTabs.AUDIO_DUCKING },
  { icon: '📊', label: ExampleTabs.AUDIO_INFO, tab: ExampleTabs.AUDIO_INFO },
  { icon: '🔝', label: 'Add Priority Sound', tab: ExampleTabs.PRIORITY_SOUNDS }
];
