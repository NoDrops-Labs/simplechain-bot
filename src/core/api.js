import { gotScraping } from 'got-scraping';
import { HttpsProxyAgent } from 'hpagent';
import { SocksProxyAgent } from 'socks-proxy-agent';

export function createApiClient(proxy = null) {
  const headers = {
    'Accept': '*/*',
    'Accept-Language': 'en-US,en;q=0.9',
    'Cache-Control': 'no-cache',
    'Connection': 'keep-alive',
    'Content-Type': 'application/json',
    'DNT': '1',
    'Origin': 'https://task.simplechain.com',
    'Pragma': 'no-cache',
    'Referer': 'https://task.simplechain.com/',
    'Sec-Fetch-Dest': 'empty',
    'Sec-Fetch-Mode': 'cors',
    'Sec-Fetch-Site': 'same-origin',
    'Sec-GPC': '1',
    'User-Agent': 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/147.0.0.0 Safari/537.36',
    'sec-ch-ua': '"Brave";v="147", "Not.A/Brand";v="8", "Chromium";v="147"',
    'sec-ch-ua-mobile': '?0',
    'sec-ch-ua-platform': '"Linux"',
  };

  const options = {
    headers,
    timeout: { request: 30000 },
    retry: { limit: 0 },
    throwHttpErrors: false,
  };

  if (proxy) {
    if (proxy.startsWith('socks4://') || proxy.startsWith('socks5://')) {
      options.agent = { https: new SocksProxyAgent(proxy) };
    } else {
      options.agent = { https: new HttpsProxyAgent({ proxy }) };
    }
  }

  return {
    async getNonce(address) {
      const response = await gotScraping.post('https://task.simplechain.com/api/v1/get/nonce', {
        ...options,
        json: { address },
      });
      return JSON.parse(response.body);
    },

    async login(address, signature, message, inviteCode = '') {
      const response = await gotScraping.post('https://task.simplechain.com/api/v1/login', {
        ...options,
        json: { address, signature, message, inviteCode },
      });
      return JSON.parse(response.body);
    },

    async getUserInfo(token) {
      const response = await gotScraping.get('https://task.simplechain.com/api/v1/user/get/info', {
        ...options,
        headers: {
          ...headers,
          'authorization': `Bearer ${token}`,
        },
      });
      return JSON.parse(response.body);
    },

    async getTaskList(token) {
      const response = await gotScraping.get('https://task.simplechain.com/api/v1/task/list', {
        ...options,
        headers: {
          ...headers,
          'authorization': `Bearer ${token}`,
        },
      });
      return JSON.parse(response.body);
    },

    async getPublicTaskList() {
      const response = await gotScraping.get('https://task.simplechain.com/api/v1/task/public/list', {
        ...options,
      });
      return JSON.parse(response.body);
    },

    async getCheckinStatus(token) {
      const response = await gotScraping.get('https://task.simplechain.com/api/v1/campaign/checkin/status', {
        ...options,
        headers: {
          ...headers,
          'authorization': `Bearer ${token}`,
        },
      });
      return JSON.parse(response.body);
    },

    async getCheckinHistory(token) {
      const response = await gotScraping.get('https://task.simplechain.com/api/v1/campaign/checkin/history', {
        ...options,
        headers: {
          ...headers,
          'authorization': `Bearer ${token}`,
        },
      });
      return JSON.parse(response.body);
    },

    async checkin(token) {
      const response = await gotScraping.post('https://task.simplechain.com/api/v1/campaign/checkin', {
        ...options,
        headers: {
          ...headers,
          'authorization': `Bearer ${token}`,
        },
        json: {},
      });
      return JSON.parse(response.body);
    },

    async completeTask(token, taskId) {
      const response = await gotScraping.post('https://task.simplechain.com/api/v1/task/complete', {
        ...options,
        headers: {
          ...headers,
          'authorization': `Bearer ${token}`,
        },
        json: { taskId },
      });
      return JSON.parse(response.body);
    },

    async claimTask(token, taskId) {
      const response = await gotScraping.post('https://task.simplechain.com/api/v1/task/claim', {
        ...options,
        headers: {
          ...headers,
          'authorization': `Bearer ${token}`,
        },
        json: { taskId },
      });
      return JSON.parse(response.body);
    },
  };
}
