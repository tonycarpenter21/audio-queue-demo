/**
 * Queues a sound for an example button. The visual queue follows audioq's queue-change events,
 * including whether an item loops, so nothing else needs to be tracked here.
 */
export const createHandleAudioAndVisualizer = () => {
  return (
    fileName: string,
    channelNumber: number,
    queueFunction: (url: string, channelNumber: number, options?: Record<string, unknown>) => unknown,
    isLooping: boolean = false
  ): void => {
    queueFunction(fileName, channelNumber, isLooping ? { loop: true } : {});
  };
};
