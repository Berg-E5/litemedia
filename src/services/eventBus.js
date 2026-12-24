class EventBus {
  constructor() {
    this.clients = new Set();
  }

  addClient(res) {
    this.clients.add(res);
    res.on('close', () => {
      this.clients.delete(res);
    });
  }

  emit(event, payload) {
    const data = JSON.stringify({
      event,
      payload,
      timestamp: new Date().toISOString()
    });
    for (const res of this.clients) {
      try {
        res.write(`event: ${event}\ndata: ${data}\n\n`);
      } catch {
        this.clients.delete(res);
      }
    }
  }

  log(taskId, accountId, level, message) {
    this.emit('task:log', {
      taskId,
      accountId,
      level,
      message,
      time: new Date().toLocaleTimeString('zh-CN', { hour12: false })
    });
  }
}

export const eventBus = new EventBus();
