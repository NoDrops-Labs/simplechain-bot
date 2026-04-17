export default {
  // Debug mode - verbose logging
  debug: false,

  enableLoop: false,
  loopDelay: 720, // minutes

  retry: {
    maxProxyRetries: 3,
    maxApiRetries: 3,
  },

  fallback: {
    noProxyOnExhausted: true, // One-shot direct (no-proxy) fallback after proxy exhaustion
  },

  delays: {
    betweenAccounts: 3000, // 3-10 seconds random
    betweenAccountsMax: 10000,
    afterTaskComplete: 2000,
    afterError: 5000,
  },
};
