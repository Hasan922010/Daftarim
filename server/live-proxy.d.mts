export function attachLiveProxy(
  httpServer: unknown,
  getConfig: () => {
    apiKey: string;
    liveModel?: string;
    apiSecret?: string;
    isRateLimited?: (ip: string) => boolean;
  }
): () => void;
