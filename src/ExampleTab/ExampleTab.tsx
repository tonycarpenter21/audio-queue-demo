import type { JSX } from 'react';
import { ExampleTabProps, ExampleTabs, Example } from '../types';
import './ExampleTab.css';
import './ChannelGroupedLayout.css';
import './PhoneLayout.css';
import GlobalControls from '../GlobalControls/GlobalControls';
import TabDescription from './TabDescription';
import ChannelsLayout from './ChannelsLayout';
import { tabContentDescriptions } from './exampleTabContent';
import { organizeExamplesByChannel } from './exampleOrganizer';
import { useQueueManipulation } from '../hooks/useQueueManipulation';
import { getTabSpecificComponents } from './tabComponentConfig';
import { useAudioQueue } from '../context/AudioQueueContext';
import { useIsPhone } from '../hooks/useIsPhone';
import { usePhoneUi } from '../LiveDock/phoneUi';

function ExampleTab(props: ExampleTabProps): JSX.Element {
  const { currentExampleTab, examples, onFadeOptionChange, visualizerRefs } = props;

  // Get state from context
  const { state } = useAudioQueue();
  const { pauseState, queueLengths, queueState, selectedFadeOption } = state;

  // Get descriptions for current tab
  const currentContent = tabContentDescriptions[currentExampleTab];
  const currentExamples: Example[] = examples[currentExampleTab] ?? [];

  // Organize examples by channel
  const { channel0, channel1, global } = organizeExamplesByChannel(currentExamples);

  // Use queue manipulation hook
  const { handleMoveDown, handleMoveUp, handleRemoveItem } = useQueueManipulation();

  // Get tab-specific components
  const { above, beside } = getTabSpecificComponents(currentExampleTab, selectedFadeOption, onFadeOptionChange);

  // Determine which features are enabled for current tab
  const enableReordering = currentExampleTab === ExampleTabs.ADVANCED_QUEUE_MANIPULATION;
  const showAudioInfo = currentExampleTab === ExampleTabs.AUDIO_INFO;

  // Phones: a compact grid of buttons, with the queues and the live panel in the dock (LiveDock)
  const isPhone: boolean = useIsPhone();
  const { showCode } = usePhoneUi();
  const channelCount: number = [channel0, channel1].filter((channelExamples) => channelExamples.length > 0).length;
  const phoneClasses: string = isPhone
    ? ` phone-layout ${showCode ? 'code-on' : 'code-off'} ${channelCount > 1 ? 'two-channels' : 'one-channel'}`
    : '';

  const controls: JSX.Element = (
    <div className="channel-grouped-layout">
      {global.length > 0 && <GlobalControls examples={global} pauseState={pauseState} queueState={queueState} />}
      <ChannelsLayout
        channel0Examples={channel0}
        channel1Examples={channel1}
        enableReordering={enableReordering}
        onMoveDown={handleMoveDown}
        onMoveUp={handleMoveUp}
        onRemoveItem={handleRemoveItem}
        pauseState={pauseState}
        queueLengths={queueLengths}
        queueState={queueState}
        showAudioInfo={showAudioInfo}
        visualizerRefs={visualizerRefs}
      />
    </div>
  );

  return (
    <div className={`description-and-channel-example-container${phoneClasses}`}>
      <TabDescription descriptions={currentContent.description} />

      {above}

      {beside === undefined || isPhone ? (
        controls
      ) : (
        <div className="example-with-panel">
          {controls}
          <aside className="example-side-panel">{beside}</aside>
        </div>
      )}
    </div>
  );
}

export default ExampleTab;
