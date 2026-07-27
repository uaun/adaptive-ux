// Local-first stores (TODO items 10, 13, 14): in-memory for v0, JSON export,
// nothing leaves the device. IndexedDB persistence is a later adapter behind
// the same shapes.

import type { Receipt, TelemetryEvent } from './types';

export class ReceiptLog {
  private items: Receipt[] = [];
  add(r: Receipt): void {
    this.items.push(r);
  }
  all(): readonly Receipt[] {
    return this.items;
  }
}

export class TelemetryLog {
  private items: TelemetryEvent[] = [];
  add(e: TelemetryEvent): void {
    this.items.push(e);
  }
  all(): readonly TelemetryEvent[] {
    return this.items;
  }
  exportJson(): string {
    return JSON.stringify(this.items, null, 2);
  }
}
