import { Wallet } from 'ethers';
import { createApiClient } from '../core/api.js';

export async function authenticate(privateKey, proxy, inviteCode = '', logger) {
  const wallet = new Wallet(privateKey);
  const address = wallet.address;
  
  logger.info(`Authenticating ${address}...`);

  const api = createApiClient(proxy);

  try {
    const nonceResponse = await api.getNonce(address);
    
    if (nonceResponse.code !== 0) {
      throw new Error(`Failed to get nonce: ${nonceResponse.message}`);
    }

    const { message, nonce } = nonceResponse.data;
    logger.debug(`Got nonce: ${nonce}`);

    const signature = await wallet.signMessage(message);
    logger.debug(`Signed message`);

    const loginResponse = await api.login(address, signature, message, inviteCode);
    
    if (loginResponse.code !== 0) {
      throw new Error(`Login failed: ${loginResponse.message}`);
    }

    const { token, expiresAt, isNewUser } = loginResponse.data;
    logger.info(`Login successful. New user: ${isNewUser}`);

    return {
      token,
      expiresAt: parseInt(expiresAt),
      address,
      isNewUser,
    };
  } catch (error) {
    logger.error(`Authentication failed: ${error.message}`);
    throw error;
  }
}

export function isTokenValid(expiresAt) {
  const now = Math.floor(Date.now() / 1000);
  const buffer = 300;
  return expiresAt > (now + buffer);
}
