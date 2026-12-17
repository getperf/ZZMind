/** Snapshots belong to the editor session; camera and layout never enter history. */
export class History<T> {
  private past: T[] = [];
  private future: T[] = [];

  get canUndo(): boolean {
    return this.past.length > 0;
  }
  /** Entries that undo can take back; view undo orders itself against it. */
  get depth(): number {
    return this.past.length;
  }
  get canRedo(): boolean {
    return this.future.length > 0;
  }

  record(previous: T): void {
    this.past.push(previous);
    this.future = [];
  }

  undo(current: T): T | undefined {
    const previous = this.past.pop();
    if (previous !== undefined) this.future.push(current);
    return previous;
  }

  redo(current: T): T | undefined {
    const next = this.future.pop();
    if (next !== undefined) this.past.push(current);
    return next;
  }
}
