import { createApiClient } from '../core/api.js';

export async function performDailyCheckin(token, proxy, logger) {
  const api = createApiClient(proxy);

  try {
    const statusResponse = await api.getCheckinStatus(token);
    
    if (statusResponse.code !== 0) {
      throw new Error(`Failed to get checkin status: ${statusResponse.message}`);
    }

    const { todayChecked, currentStreak } = statusResponse.data;

    if (todayChecked) {
      logger.info(`Already checked in today. Streak: ${currentStreak}`);
      return { success: true, alreadyChecked: true, streak: currentStreak };
    }

    logger.info(`Performing daily check-in...`);
    const checkinResponse = await api.checkin(token);

    if (checkinResponse.code !== 0) {
      throw new Error(`Check-in failed: ${checkinResponse.message}`);
    }

    const { totalReward, currentStreak: newStreak } = checkinResponse.data;
    logger.info(`Check-in successful! Reward: ${totalReward} points, Streak: ${newStreak}`);

    return { success: true, alreadyChecked: false, reward: totalReward, streak: newStreak };
  } catch (error) {
    logger.error(`Daily check-in failed: ${error.message}`);
    throw error;
  }
}

export async function visitWebsite(token, taskId, proxy, logger) {
  const api = createApiClient(proxy);

  try {
    logger.info(`Completing visit website task...`);
    const response = await api.completeTask(token, taskId);

    if (response.code !== 0) {
      throw new Error(`Task completion failed: ${response.message}`);
    }

    logger.info(`Visit website task completed successfully`);
    return { success: true };
  } catch (error) {
    logger.error(`Visit website task failed: ${error.message}`);
    throw error;
  }
}

export async function processTasks(token, proxy, logger) {
  const api = createApiClient(proxy);

  try {
    const tasksResponse = await api.getTaskList(token);

    if (tasksResponse.code !== 0) {
      throw new Error(`Failed to get task list: ${tasksResponse.message}`);
    }

    const tasks = tasksResponse.data.tasks;
    const results = [];

    for (const task of tasks) {
      const { taskId, taskName, taskCode, completionStatus, canClaim, eligibilityMet } = task;

      if (!eligibilityMet) {
        logger.debug(`Task ${taskName} not eligible: ${task.eligibilityMessage}`);
        continue;
      }

      if (completionStatus === 'COMPLETED') {
        logger.debug(`Task ${taskName} already completed`);
        continue;
      }

      if (taskCode === 'DAILY_CHECK_IN') {
        continue;
      }

      if (taskCode === 'ACCESS_LINK') {
        try {
          await visitWebsite(token, taskId, proxy, logger);
          results.push({ taskId, taskName, success: true });
        } catch (error) {
          results.push({ taskId, taskName, success: false, error: error.message });
        }
        continue;
      }

      if (canClaim) {
        try {
          logger.info(`Claiming task: ${taskName}`);
          const claimResponse = await api.claimTask(token, taskId);
          
          if (claimResponse.code === 0) {
            logger.info(`Task ${taskName} claimed successfully`);
            results.push({ taskId, taskName, success: true, claimed: true });
          } else {
            logger.warn(`Failed to claim task ${taskName}: ${claimResponse.message}`);
            results.push({ taskId, taskName, success: false, error: claimResponse.message });
          }
        } catch (error) {
          logger.error(`Error claiming task ${taskName}: ${error.message}`);
          results.push({ taskId, taskName, success: false, error: error.message });
        }
      }
    }

    return { success: true, results };
  } catch (error) {
    logger.error(`Task processing failed: ${error.message}`);
    throw error;
  }
}
