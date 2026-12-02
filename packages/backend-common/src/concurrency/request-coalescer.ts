export class RequestCoalescer<T> {
  private readonly pending = new Map<string, Promise<T>>();

  constructor(private readonly capacity: number) {}

  run(key: string, operation: () => Promise<T>): Promise<T> {
    const existing = this.pending.get(key);

    if (existing) {
      return existing;
    }

    if (this.pending.size >= this.capacity) {
      return Promise.reject(new Error('Request capacity reached'));
    }

    const task = operation();
    this.pending.set(key, task);
    void task.finally(() => this.pending.delete(key)).catch(() => undefined);

    return task;
  }

  get size(): number {
    return this.pending.size;
  }
}
