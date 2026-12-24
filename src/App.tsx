import {
  queueAudio,
  queueAudioPriority,
  stopAllAudio,
  stopAllAudioInChannel,
  stopCurrentAudioInChannel,
  pauseChannel,
  resumeChannel,
  togglePauseChannel,
  pauseAllChannels,
  resumeAllChannels,
  togglePauseAllChannels,
  pauseWithFade,
  resumeWithFade,
  togglePauseWithFade,
  pauseAllWithFade,
  resumeAllWithFade,
  togglePauseAllWithFade,
  onQueueChange,
  onAudioStart,
  onAudioComplete,
  onAudioPause,
  onAudioResume,
  QueueSnapshot,
  AudioCompleteInfo,
  QueueItem,
  Unsubscribe,
  clearQueueAfterCurrent,
  connectMediaSession,
  getCurrentAudioInfo,
  getQueueItemInfo,
  getQueueLength,
  setGlobalVolume,
  clearVolumeDucking,
  setVolumeDucking
} from 'audioq';
import { type JSX, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import './App.css';
import './shared.css';
import { audioFilesSoundEffectExamples, audioFilesVocalExamples, backgroundMusic, getRandomAudioFile } from './audio/audioFilesAndUtils';
import { AudioQueueVisualizerHandle } from './AudioQueueVisualizer/AudioQueueVisualizer';
import { createHandleAudioAndVisualizer } from './AudioQueueVisualizer/audioQueueVisualizerUtils';
import { displayName } from './audio/displayName';
import BackgroundVisualizer from './BackgroundVisualizer/BackgroundVisualizer';
import Footer from './Footer/Footer';
import Header from './Header/Header';
import { createExamples, DEMO_DUCKING } from './MultiChannelExampleBlock/exampleData';
import { Example, ExampleTabs, ExampleTabRoutes, FadeOption } from './types';
import AppRoutes from './routes/AppRoutes';
import { usePageTitle } from './hooks/usePageTitle';
import { traceProgressBars, traceRequested } from './Diagnostics/progressTrace';
import { startSessionRecording } from './Diagnostics/sessionRecorder';
import { useAudioQueue } from './context/AudioQueueContext';
import { useAudioQueueActions } from './hooks/useAudioQueueActions';
import { usePlaylistSettings } from './hooks/usePlaylistSettings';
import { createV3Examples } from './MultiChannelExampleBlock/v3Examples';
import { getTabSpecificComponents } from './ExampleTab/tabComponentConfig';
import { useIsPhone } from './hooks/useIsPhone';
import LiveDock from './LiveDock/LiveDock';
import { clearLastCall } from './LiveDock/phoneUi';

function App(): JSX.Element {
  const visualizerRef0 = useRef<AudioQueueVisualizerHandle>(null);
  const visualizerRef1 = useRef<AudioQueueVisualizerHandle>(null);

  const visualizerRefs = useMemo(() => [visualizerRef0, visualizerRef1], []);

  const getVisualizer = useCallback(
    (channelNumber: number): AudioQueueVisualizerHandle | null => visualizerRefs[channelNumber]?.current ?? null,
    [visualizerRefs]
  );

  const location = useLocation();
  const navigate = useNavigate();

  // Get state and actions from context
  const { state } = useAudioQueue();
  const { pauseState, selectedFadeOption } = state;
  const { resetAllStates, setFadeOption, setPauseState, setQueueLength, setQueueState } = useAudioQueueActions();

  const [isDuckingEnabled, setIsDuckingEnabled] = useState<boolean>(false);
  const [playlistSettings, playlistActions] = usePlaylistSettings();
  const resetPlaylistSettings = playlistActions.reset;

  // Get current tab from route
  const getCurrentTabFromRoute = useCallback((): ExampleTabs => {
    const route: string = location.pathname;
    return Object.values(ExampleTabs).find((tab) => ExampleTabRoutes[tab] === route) ?? ExampleTabs.QUEUE_MANAGEMENT;
  }, [location.pathname]);

  const currentExampleTab: ExampleTabs = getCurrentTabFromRoute();

  // The Audio Ducking tab opens with ducking on (leaving any tab turns it off again)
  useEffect(() => {
    if (currentExampleTab !== ExampleTabs.AUDIO_DUCKING) return;
    setVolumeDucking(DEMO_DUCKING);
    setIsDuckingEnabled(true);
  }, [currentExampleTab]);

  // Update page title based on current tab
  usePageTitle(currentExampleTab);

  const handleAudioAndVisualizer = createHandleAudioAndVisualizer();

  // Comprehensive cleanup function to ensure all audio stops
  // Synchronous on purpose: stopAllAudio takes effect immediately, and the next tab's own setup
  // (ducking on the Audio Ducking tab) must come after this, never be undone by it.
  const performFullCleanup = useCallback((): void => {
    void stopAllAudio();

    visualizerRefs.forEach((ref) => {
      if (ref.current) {
        ref.current.clearQueue();
        ref.current.setPlayingState(false);
      }
    });

    // Reset all state
    resetAllStates();
    setIsDuckingEnabled(false);
    clearVolumeDucking();

    // Reset global volume and the settings the playlist tab changes
    void setGlobalVolume(1);
    resetPlaylistSettings();
    clearLastCall();
  }, [visualizerRefs, resetAllStates, resetPlaylistSettings]);

  // Custom fade option change handler that clears queues on pause/resume tab
  const handleFadeOptionChange = useCallback(
    async (newFadeOption: FadeOption): Promise<void> => {
      setFadeOption(newFadeOption);

      // Clear audio but preserve the fade option when on pause/resume tab
      if (currentExampleTab === ExampleTabs.PAUSE_RESUME) {
        await stopAllAudio();

        // Clear all visualizers
        visualizerRefs.forEach((ref) => {
          if (ref.current) {
            ref.current.clearQueue();
            ref.current.setPlayingState(false);
          }
        });

        // Reset queue and pause states, but NOT the fade option
        setQueueState(0, true);
        setQueueState(1, true);
        setQueueLength(0, 0);
        setQueueLength(1, 0);
        setPauseState(0, false);
        setPauseState(1, false);
        setIsDuckingEnabled(false);
      }
    },
    [currentExampleTab, setFadeOption, visualizerRefs, setQueueState, setQueueLength, setPauseState]
  );

  const pauseChannelWithFade = useCallback(
    async (channelNumber: number = 0): Promise<void> => {
      // Immediately update UI state for responsive feedback
      setPauseState(channelNumber, true);
      if (selectedFadeOption === 'None') {
        void pauseChannel(channelNumber);
      } else {
        await pauseWithFade(selectedFadeOption, channelNumber);
      }
    },
    [selectedFadeOption, setPauseState]
  );

  const resumeChannelWithFade = useCallback(
    async (channelNumber: number = 0): Promise<void> => {
      // Immediately update UI state for responsive feedback
      setPauseState(channelNumber, false);
      if (selectedFadeOption === 'None') {
        void resumeChannel(channelNumber);
      } else {
        await resumeWithFade(selectedFadeOption, channelNumber);
      }
    },
    [selectedFadeOption, setPauseState]
  );

  const togglePauseChannelWithFade = useCallback(
    async (channelNumber: number = 0): Promise<void> => {
      // Determine new state before toggle operation
      const currentlyPaused: boolean = pauseState[channelNumber] ?? false;
      const newPausedState: boolean = !currentlyPaused;

      // Update UI state immediately for responsive feedback
      setPauseState(channelNumber, newPausedState);

      if (selectedFadeOption === 'None') {
        void togglePauseChannel(channelNumber);
      } else {
        await togglePauseWithFade(selectedFadeOption, channelNumber);
      }
    },
    [selectedFadeOption, pauseState, setPauseState]
  );

  const pauseAllChannelsWithFade = useCallback(async (): Promise<void> => {
    // Immediately update UI state for responsive feedback
    setPauseState(0, true);
    setPauseState(1, true);
    if (selectedFadeOption === 'None') {
      void pauseAllChannels();
    } else {
      await pauseAllWithFade(selectedFadeOption);
    }
  }, [selectedFadeOption, setPauseState]);

  const resumeAllChannelsWithFade = useCallback(async (): Promise<void> => {
    // Immediately update UI state for responsive feedback
    setPauseState(0, false);
    setPauseState(1, false);
    if (selectedFadeOption === 'None') {
      void resumeAllChannels();
    } else {
      await resumeAllWithFade();
    }
  }, [selectedFadeOption, setPauseState]);

  const togglePauseAllChannelsWithFade = useCallback(async (): Promise<void> => {
    // Determine if any channel is currently playing (not paused)
    const anyChannelPlaying: boolean = Object.values(pauseState).some((isPaused) => !isPaused);
    // If any channel is playing, pause all. If all are paused, resume all.
    const newPausedState: boolean = anyChannelPlaying;

    // Update UI state immediately for responsive feedback
    setPauseState(0, newPausedState);
    setPauseState(1, newPausedState);

    if (selectedFadeOption === 'None') {
      void togglePauseAllChannels();
    } else {
      await togglePauseAllWithFade(selectedFadeOption);
    }
  }, [selectedFadeOption, pauseState, setPauseState]);

  // Pauses can also come from outside the app (lock screen, phone calls, unplugged headphones),
  // so the buttons follow the library's pause and resume events.
  const handleAudioPause = useCallback((channelNumber: number) => (): void => setPauseState(channelNumber, true), [setPauseState]);
  const handleAudioResume = useCallback((channelNumber: number) => (): void => setPauseState(channelNumber, false), [setPauseState]);

  // The browser's back and forward buttons change tabs without handleTabChange, so they clean up
  // here. popstate fires before the router renders the new tab, so its own setup is kept.
  useEffect(() => {
    const onHistoryNavigation = (): void => performFullCleanup();
    window.addEventListener('popstate', onHistoryNavigation);
    return (): void => window.removeEventListener('popstate', onHistoryNavigation);
  }, [performFullCleanup]);

  const handleTabChange = useCallback(
    (newTab: ExampleTabs): void => {
      performFullCleanup();

      // Navigate to new tab
      void navigate(ExampleTabRoutes[newTab]);
    },
    [navigate, performFullCleanup]
  );

  const handleQueueChange = useCallback(
    (channelNumber: number) =>
      (snapshot: QueueSnapshot): void => {
        const visualizer: AudioQueueVisualizerHandle | null = getVisualizer(channelNumber);
        if (!visualizer) return;

        visualizer.clearQueue();

        snapshot.items.forEach((item: QueueItem) => {
          const title: unknown = item.metadata?.title;
          visualizer.addAudioFile(typeof title === 'string' ? title : displayName(item.fileName), item.duration, item.isLooping);
        });

        const hasItems: boolean = snapshot.totalItems > 0;
        const isPlaying: boolean = snapshot.items[0]?.isCurrentlyPlaying ?? false;

        visualizer.setPlayingState(isPlaying);
        // Update queue state: true = empty, false = has items
        setQueueState(channelNumber, !hasItems);
        // Update queue lengths
        setQueueLength(channelNumber, snapshot.totalItems);
      },
    [getVisualizer, setQueueState, setQueueLength]
  );

  const handleAudioStart = useCallback(
    (channelNumber: number) => (): void => {
      // A new item starts at 0: without this the bar keeps the previous item's position until
      // the new file's duration is known.
      getVisualizer(channelNumber)?.updateProgress(0);
      getVisualizer(channelNumber)?.setPlayingState(true);
      setQueueState(channelNumber, false);
      // Opened with ?trace (from the diagnostics page): record what the progress bars show.
      if (channelNumber === 0 && traceRequested()) traceProgressBars(currentExampleTab);
    },
    [currentExampleTab, getVisualizer, setQueueState]
  );

  const handleAudioComplete = useCallback(
    (channelNumber: number) =>
      (info: AudioCompleteInfo): void => {
        const visualizer: AudioQueueVisualizerHandle | null = getVisualizer(channelNumber);

        if (info.remainingInQueue === 0) {
          visualizer?.setPlayingState(false);
          // Set queue as empty (true = empty)
          setQueueState(channelNumber, true);
        }
      },
    [getVisualizer, setQueueState]
  );

  const calculateProgress = useCallback((): void => {
    [0, 1].forEach((channelNumber) => {
      const visualizer: AudioQueueVisualizerHandle | null = getVisualizer(channelNumber);
      const info = getCurrentAudioInfo(channelNumber);
      if (!visualizer || !info) return;
      // Until the duration is known, progress is 0 (not whatever the last item reached).
      visualizer.updateProgress(info.duration > 0 ? info.progress : 0);
      visualizer.setPlayingState(true);
    });
  }, [getVisualizer]);

  // Show channel 0 on the lock screen and in media notifications; pause and play act on every channel
  useEffect(() => connectMediaSession({ channel: 0, seekOffsetMs: 10000 }), []);

  // Opened with ?record (from the diagnostics page): record the session for device QA.
  useEffect(() => startSessionRecording(), []);

  useEffect(() => {
    const channels: number[] = [0, 1];

    // Set up audio event listeners; each on* call returns its own unsubscribe function
    const unsubscribes: Unsubscribe[] = channels.flatMap((channel) => [
      onQueueChange(channel, handleQueueChange(channel)),
      onAudioStart(channel, handleAudioStart(channel)),
      onAudioComplete(channel, handleAudioComplete(channel)),
      onAudioPause(channel, handleAudioPause(channel)),
      onAudioResume(channel, handleAudioResume(channel))
    ]);

    // Start animation loop
    let animationFrameId: number;
    const animationLoop = (): void => {
      calculateProgress();
      animationFrameId = requestAnimationFrame(animationLoop);
    };
    animationFrameId = requestAnimationFrame(animationLoop);

    // Cleanup function
    return (): void => {
      unsubscribes.forEach((unsubscribe) => unsubscribe());

      // Cancel animation frame
      cancelAnimationFrame(animationFrameId);

      // Perform full cleanup on unmount
      performFullCleanup();
    };
  }, [
    handleQueueChange,
    handleAudioStart,
    handleAudioComplete,
    handleAudioPause,
    handleAudioResume,
    calculateProgress,
    performFullCleanup
  ]);

  const examples: Record<string, Example[]> = {
    ...createV3Examples(playlistSettings, playlistActions),
    ...createExamples(
      handleAudioAndVisualizer,
      queueAudio,
      stopCurrentAudioInChannel,
      stopAllAudioInChannel,
      stopAllAudio,
      pauseChannelWithFade,
      resumeChannelWithFade,
      togglePauseChannelWithFade,
      pauseAllChannelsWithFade,
      resumeAllChannelsWithFade,
      togglePauseAllChannelsWithFade,
      queueAudioPriority,
      getRandomAudioFile,
      audioFilesVocalExamples,
      audioFilesSoundEffectExamples,
      backgroundMusic,
      selectedFadeOption,
      clearQueueAfterCurrent,
      getQueueItemInfo,
      getQueueLength,
      isDuckingEnabled,
      setIsDuckingEnabled
    )
  };

  // Phones: the queues and the tab's live panel sit in a dock at the bottom of the screen
  const isPhone: boolean = useIsPhone();
  const isExampleRoute: boolean = Object.values(ExampleTabRoutes).includes(location.pathname);
  // The dock starts open where its content is the point of the tab, and small
  const DOCK_OPEN_TABS: ExampleTabs[] = [
    ExampleTabs.ADVANCED_QUEUE_MANIPULATION,
    ExampleTabs.NOTIFICATIONS,
    ExampleTabs.SPRITES_CAPTIONS,
    ExampleTabs.VISUALIZER
  ];
  const dockChannels: number[] = [0, 1].filter((channel) =>
    (examples[currentExampleTab] ?? []).some((example) => example.channel === channel)
  );

  return (
    <div className="app">
      <BackgroundVisualizer />
      <div className="example-container">
        <Header currentExampleTab={currentExampleTab} onTabChange={handleTabChange} />
        <AppRoutes
          examples={examples}
          onFadeOptionChange={(option) => void handleFadeOptionChange(option)}
          visualizerRefs={visualizerRefs}
        />
        <Footer />
        {isPhone && isExampleRoute && (
          <LiveDock
            channels={dockChannels}
            enableReordering={currentExampleTab === ExampleTabs.ADVANCED_QUEUE_MANIPULATION}
            key={currentExampleTab}
            panel={getTabSpecificComponents(currentExampleTab).beside}
            startOpen={DOCK_OPEN_TABS.includes(currentExampleTab)}
          />
        )}
      </div>
    </div>
  );
}

export default App;
