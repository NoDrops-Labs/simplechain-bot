import inquirer from 'inquirer';
import fs from 'fs';
import path from 'path';

export async function setupConfig(projectRoot) {
  console.log('\n=== Config.js Setup ===\n');

  const configAnswers = await inquirer.prompt([
    {
      type: 'confirm',
      name: 'debug',
      message: 'Enable debug mode (verbose logging)?',
      default: true,
    },
    {
      type: 'confirm',
      name: 'enableLoop',
      message: 'Enable loop mode (continuous running)?',
      default: false,
    },
    {
      type: 'number',
      name: 'loopDelay',
      message: 'Loop delay (minutes):',
      default: 720,
      when: (answers) => answers.enableLoop,
    },
    {
      type: 'number',
      name: 'maxProxyRetries',
      message: 'Max proxy retries:',
      default: 3,
    },
    {
      type: 'number',
      name: 'maxApiRetries',
      message: 'Max API retries:',
      default: 3,
    },
    {
      type: 'confirm',
      name: 'noProxyOnExhausted',
      message: 'Fallback to direct connection when proxies exhausted?',
      default: false,
    },
  ]);

  const configContent = `export default {
  // Debug mode - verbose logging
  debug: ${configAnswers.debug},

  enableLoop: ${configAnswers.enableLoop},
  loopDelay: ${configAnswers.loopDelay || 720}, // minutes

  retry: {
    maxProxyRetries: ${configAnswers.maxProxyRetries},
    maxApiRetries: ${configAnswers.maxApiRetries},
  },

  fallback: {
    noProxyOnExhausted: ${configAnswers.noProxyOnExhausted}, // One-shot direct (no-proxy) fallback after proxy exhaustion
  },

  delays: {
    betweenAccounts: 3000, // 3-10 seconds random
    betweenAccountsMax: 10000,
    afterTaskComplete: 2000,
    afterError: 5000,
  },
};
`;

  fs.writeFileSync(path.join(projectRoot, 'config.js'), configContent);
  console.log('✓ config.js updated');
}

export async function setupEnv(projectRoot) {
  console.log('\n=== .env Setup ===\n');

  const envPath = path.join(projectRoot, '.env');
  const envExists = fs.existsSync(envPath);

  if (envExists) {
    const existingEnv = fs.readFileSync(envPath, 'utf-8');
    const pkCount = (existingEnv.match(/^PK_\d+=/gm) || []).length;
    const hasInviteCode = /^INVITE_CODE=/m.test(existingEnv);

    console.log(`Found existing .env file:`);
    console.log(`  - ${pkCount} private key(s)`);
    console.log(`  - Invite code: ${hasInviteCode ? 'Set' : 'Not set'}\n`);

    const { envAction } = await inquirer.prompt([
      {
        type: 'list',
        name: 'envAction',
        message: 'What would you like to do?',
        choices: [
          { name: 'Keep existing .env (skip)', value: 'skip' },
          { name: 'Overwrite with new configuration', value: 'overwrite' },
          { name: 'Add more private keys', value: 'append' },
        ],
      },
    ]);

    if (envAction === 'skip') {
      console.log('✓ Keeping existing .env file');
      return;
    }

    if (envAction === 'append') {
      const { additionalKeys } = await inquirer.prompt([
        {
          type: 'input',
          name: 'additionalKeys',
          message: 'Enter additional private keys (comma or space separated):',
          validate: (input) => {
            if (!input.trim()) return 'At least one private key is required';
            return true;
          },
        },
      ]);

      const newKeys = additionalKeys
        .split(/[,\s]+/)
        .map(k => k.trim())
        .filter(k => k.length > 0);

      let envContent = existingEnv;
      if (!envContent.endsWith('\n')) envContent += '\n';

      newKeys.forEach((key, index) => {
        envContent += `PK_${pkCount + index + 1}=${key}\n`;
      });

      fs.writeFileSync(envPath, envContent);
      console.log(`✓ Added ${newKeys.length} private key(s) to .env`);
      return;
    }
  }

  const envAnswers = await inquirer.prompt([
    {
      type: 'input',
      name: 'privateKeys',
      message: 'Enter private keys (comma or space separated):',
      validate: (input) => {
        if (!input.trim()) return 'At least one private key is required';
        return true;
      },
    },
    {
      type: 'input',
      name: 'inviteCode',
      message: 'Enter invite code (optional):',
      default: '',
    },
  ]);

  const keys = envAnswers.privateKeys
    .split(/[,\s]+/)
    .map(k => k.trim())
    .filter(k => k.length > 0);

  let envContent = '# SimpleChain Bot Configuration\n\n';
  envContent += '# Private Keys\n';
  keys.forEach((key, index) => {
    envContent += `PK_${index + 1}=${key}\n`;
  });

  if (envAnswers.inviteCode) {
    envContent += `\n# Invite Code\nINVITE_CODE=${envAnswers.inviteCode}\n`;
  }

  fs.writeFileSync(path.join(projectRoot, '.env'), envContent);
  console.log(`✓ .env created with ${keys.length} private key(s)`);
}

export async function setupProxies(projectRoot) {
  console.log('\n=== Proxies Setup ===\n');

  const proxyPath = path.join(projectRoot, 'proxies.txt');
  const proxyExists = fs.existsSync(proxyPath);

  if (proxyExists) {
    const existingProxies = fs.readFileSync(proxyPath, 'utf-8');
    const proxyLines = existingProxies.split('\n').filter(line => {
      const trimmed = line.trim();
      return trimmed && !trimmed.startsWith('#');
    });
    const proxyCount = proxyLines.length;

    console.log(`Found existing proxies.txt file:`);
    console.log(`  - ${proxyCount} proxy(ies)\n`);

    const { proxyAction } = await inquirer.prompt([
      {
        type: 'list',
        name: 'proxyAction',
        message: 'What would you like to do?',
        choices: [
          { name: 'Keep existing proxies.txt (skip)', value: 'skip' },
          { name: 'Overwrite with new configuration', value: 'overwrite' },
          { name: 'Add more proxies', value: 'append' },
        ],
      },
    ]);

    if (proxyAction === 'skip') {
      console.log('✓ Keeping existing proxies.txt file');
      return;
    }

    if (proxyAction === 'append') {
      const { additionalProxies } = await inquirer.prompt([
        {
          type: 'input',
          name: 'additionalProxies',
          message: 'Enter additional proxies (comma or space separated):',
          validate: (input) => {
            if (!input.trim()) return 'At least one proxy is required';
            return true;
          },
        },
      ]);

      const newProxies = additionalProxies
        .split(/[,\s]+/)
        .map(p => p.trim())
        .filter(p => p.length > 0);

      let proxyContent = existingProxies;
      if (!proxyContent.endsWith('\n')) proxyContent += '\n';

      newProxies.forEach(proxy => {
        proxyContent += `${proxy}\n`;
      });

      fs.writeFileSync(proxyPath, proxyContent);
      console.log(`✓ Added ${newProxies.length} proxy(ies) to proxies.txt`);
      return;
    }
  }

  const proxyAnswers = await inquirer.prompt([
    {
      type: 'input',
      name: 'proxies',
      message: 'Enter proxies (comma or space separated, leave empty to skip):',
      default: '',
    },
  ]);

  let proxyContent = `# SimpleChain Bot - Proxy Configuration
# Add one proxy per line
# Format: protocol://user:pass@host:port
# Example: http://user:pass@proxy.example.com:8080
#
# Supported protocols: http, https, socks4, socks5
# If no protocol specified, http:// will be assumed
#
# Lines starting with # are ignored

`;

  if (proxyAnswers.proxies.trim()) {
    const proxies = proxyAnswers.proxies
      .split(/[,\s]+/)
      .map(p => p.trim())
      .filter(p => p.length > 0);

    proxies.forEach(proxy => {
      proxyContent += `${proxy}\n`;
    });

    console.log(`✓ proxies.txt updated with ${proxies.length} proxy(ies)`);
  } else {
    proxyContent += `# http://user:pass@proxy1.example.com:8080
# socks5://user:pass@proxy2.example.com:1080
`;
    console.log('✓ proxies.txt created (no proxies added)');
  }

  fs.writeFileSync(path.join(projectRoot, 'proxies.txt'), proxyContent);
}

export async function runSetup(projectRoot) {
  console.log('\n╔════════════════════════════════════════╗');
  console.log('║   SimpleChain Bot - Interactive Setup  ║');
  console.log('╚════════════════════════════════════════╝\n');

  try {
    await setupConfig(projectRoot);
    await setupEnv(projectRoot);
    await setupProxies(projectRoot);

    console.log('\n✓ Setup completed successfully!\n');
    console.log('Run "npm start" to start the bot.\n');
  } catch (error) {
    if (error.isTtyError) {
      console.error('Error: Prompt could not be rendered in this environment');
    } else {
      console.error('Setup error:', error.message);
    }
    process.exit(1);
  }
}
