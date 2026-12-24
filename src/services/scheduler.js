import { publishEngine } from './publishEngine.js';
import { store } from './store.js';

class TaskScheduler {
  constructor() {
    this.timer = null;
  }

  start() {
    if (this.timer) return;
    this.timer = setInterval(() => this.tick(), 15000);
    // 启动后立即检查一次是否有到期的定时任务
    setTimeout(() => this.tick(), 2000);
  }

  stop() {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  tick() {
    const settings = store.getSettings();
    if (!settings.schedulerEnabled) return;

    const now = Date.now();
    const tasks = store.listTasks();
    for (const task of tasks) {
      if (task.status === 'scheduled' && task.scheduledAt) {
        const targetTime = new Date(task.scheduledAt).getTime();
        if (!Number.isNaN(targetTime) && targetTime <= now) {
          console.log(`[Scheduler] Triggering scheduled task ${task.id} (${task.title})`);
          publishEngine.executeTask(task.id);
        }
      }
    }
  }
}

export const scheduler = new TaskScheduler();
