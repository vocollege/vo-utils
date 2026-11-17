import I18n from '../Services/I18n';
import { Draft, DraftStore } from './DocumentSync';
/** One journal per editor instance. Tabs cannot overwrite each other's drafts. */
export class IndexedDraftStore<T> implements DraftStore<T> {
  private open(): Promise<IDBDatabase> {
    return new Promise((resolve, reject) => {
      if (typeof indexedDB === 'undefined') return reject(Error(I18n.get.autosave.indexedDbUnavailable));
      const request = indexedDB.open('vocollege-document-drafts', 1);
      const timer = setTimeout(() => reject(Error(I18n.get.autosave.indexedDbTimeout)), 3000);
      request.onupgradeneeded = () => {
        const store = request.result.createObjectStore('drafts', {keyPath:'key'});
        store.createIndex('document', 'document');
      };
      request.onerror = () => { clearTimeout(timer); reject(request.error); };
      request.onblocked = () => { clearTimeout(timer); reject(Error(I18n.get.autosave.indexedDbBlocked)); };
      request.onsuccess = () => { clearTimeout(timer); resolve(request.result); };
    });
  }
  private async transaction<R>(mode: IDBTransactionMode, operation: (store: IDBObjectStore) => IDBRequest<R>): Promise<R> {
    const db = await this.open();
    return new Promise((resolve, reject) => {
      const tx = db.transaction('drafts', mode);
      const timer = setTimeout(() => { try {tx.abort();} catch {} db.close(); reject(Error(I18n.get.autosave.indexedDbTransactionTimeout)); }, 3000);
      const request = operation(tx.objectStore('drafts'));
      tx.oncomplete = () => { clearTimeout(timer); db.close(); resolve(request.result); };
      tx.onabort = tx.onerror = () => { clearTimeout(timer); db.close(); reject(tx.error || request.error); };
    });
  }
  list(document: string) { return this.transaction('readonly', s => s.index('document').getAll(document)) as Promise<Draft<T>[]>; }
  async put(draft: Draft<T>) { await this.transaction('readwrite', s => s.put(draft)); }
  async remove(key: string) { await this.transaction('readwrite', s => s.delete(key)); }
}
