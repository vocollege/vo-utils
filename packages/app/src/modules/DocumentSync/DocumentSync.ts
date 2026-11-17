import I18n from '../Services/I18n';
/** Framework-independent, single-flight document autosave. Server acknowledgements
 * refer to an immutable request, never to whatever happens to be in the editor. */
export type SaveMode = 'autosave' | 'save' | 'submit';
export interface SaveRequest<T> {
  id: string; sequence: number; value: T; revision: string | null;
  recordId: string | number | null; mode: SaveMode; payload?: any;
}
export interface SaveReceipt<R = any> {
  id: string; revision: string; recordId: string | number; result: R;
}
export interface Draft<T> {
  key: string; document: string; updatedAt: number; value: T; sequence: number;
  acknowledged: number; revision: string | null; recordId: string | number | null;
  pending: SaveRequest<T> | null; conflicted?: boolean;
}
export interface DraftStore<T> {
  list(document: string): Promise<Draft<T>[]>;
  put(draft: Draft<T>): Promise<void>;
  remove(key: string): Promise<void>;
}
export type SyncStatus = 'loading' | 'saved' | 'local' | 'saving' | 'offline' | 'conflict' | 'error' | 'recovery';
export interface SyncState<T> {
  status: SyncStatus; dirty: boolean; localSaved: boolean; storageError: boolean;
  message?: string; drafts: Draft<T>[];
}
export const documentId = (): string => {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  bytes[6] = (bytes[6] & 15) | 64; bytes[8] = (bytes[8] & 63) | 128;
  const hex = Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0,8)}-${hex.slice(8,12)}-${hex.slice(12,16)}-${hex.slice(16,20)}-${hex.slice(20)}`;
};
const clone = <T>(value: T): T => JSON.parse(JSON.stringify(value));
export class DocumentSync<T, R = any> {
  private draft: Draft<T>;
  private listeners = new Set<() => void>();
  private timer: ReturnType<typeof setTimeout> | undefined;
  private firstDirtyAt = 0;
  private disposed = false;
  private initialized = false;
  private running: Promise<SaveReceipt<R> | undefined> | undefined;
  private persistence: Promise<void> = Promise.resolve();
  private retryCount = 0;
  private lastReceipt: SaveReceipt<R> | undefined;
  state: SyncState<T> = {status: 'loading', dirty: false, localSaved: false, storageError: false, drafts: []};
  constructor(private options: {
    document: string; value: T; revision: string | null; recordId: string | number | null;
    store: DraftStore<T>; send: (request: SaveRequest<T>) => Promise<SaveReceipt<R>>;
    prepare?: (value: T, mode: SaveMode, recordId: string | number | null) => any;
    validate?: (value: T) => Promise<boolean>;
    onReceipt?: (receipt: SaveReceipt<R>, value: T, mode: SaveMode) => void;
    interval?: number; maxWait?: number; timeout?: number;
    canSend?: () => boolean;
  }) {
    this.draft = {key: documentId(), document: options.document, value: clone(options.value),
      sequence: 0, acknowledged: 0, revision: options.revision, recordId: options.recordId,
      pending: null, updatedAt: Date.now()};
  }
  subscribe = (listener: () => void) => { this.listeners.add(listener); return () => { this.listeners.delete(listener); }; };
  private emit(patch: Partial<SyncState<T>> = {}) {
    this.state = {...this.state, ...patch, dirty: this.draft.sequence > this.draft.acknowledged || !!this.draft.pending};
    this.listeners.forEach(fn => fn());
  }
  async initialize() {
    try {
      const drafts = (await this.options.store.list(this.draft.document)).filter(d => d.pending || d.sequence > d.acknowledged);
      if (this.disposed) return;
      this.initialized = true;
      this.emit({status: drafts.length ? 'recovery' : 'saved', drafts});
    } catch {
      this.initialized = true;
      this.emit({status: 'saved', storageError: true, message: I18n.get.autosave.storageUnavailable});
    }
  }
  get value(): T { return clone(this.draft.value); }
  change(value: T) {
    if (this.disposed || JSON.stringify(value) === JSON.stringify(this.draft.value)) return;
    this.draft.value = clone(value); this.draft.sequence++; this.draft.updatedAt = Date.now();
    this.firstDirtyAt ||= Date.now();
    this.emit({localSaved: false, ...(['saved','error'].includes(this.state.status) ? {status: 'local' as SyncStatus, message: undefined} : {})});
    void this.persist();
    this.schedule();
  }
  private persist(required = false) {
    const snapshot = clone(this.draft);
    this.persistence = this.persistence.then(async () => {
      if (!required && snapshot.sequence < this.draft.sequence) return;
      try {
        await this.options.store.put(snapshot);
        this.emit({storageError: false, localSaved: snapshot.sequence === this.draft.sequence});
      } catch { this.emit({storageError: true, localSaved: false}); }
    });
    return this.persistence;
  }
  private schedule(delay?: number) {
    clearTimeout(this.timer);
    if (!this.initialized || this.disposed || ['conflict','error','recovery'].includes(this.state.status)) return;
    const wait = delay ?? Math.max(0, Math.min(this.options.interval ?? 2000,
      (this.options.maxWait ?? 5000) - (Date.now() - this.firstDirtyAt)));
    this.timer = setTimeout(() => { void this.flush('autosave', false).catch(() => {}); }, wait);
  }
  async restore(key: string) {
    const saved = this.state.drafts.find(d => d.key === key);
    if (!saved) return;
    const currentRevision = this.draft.revision;
    const currentId = this.draft.recordId;
    this.draft = {...clone(saved), key: this.draft.key};
    // An explicit recovery decision rebases an unsent or rejected edit onto the
    // newly loaded version. Ambiguous requests retain their original ID/base.
    if (!saved.pending) {
      this.draft.revision = currentRevision;
      this.draft.recordId = currentId;
      this.draft.pending = null;
      this.draft.conflicted = false;
    }
    // Never silently write a recovered snapshot. The caller displays it first.
    this.emit({status: 'local', drafts: []});
    await this.persist();
    if (!this.state.storageError) await this.options.store.remove(key).catch(() => {});
    this.firstDirtyAt = Date.now(); this.schedule();
    return this.value;
  }
  async discardRecovery() {
    for (const d of this.state.drafts) await this.options.store.remove(d.key);
    this.emit({drafts: [], status: 'saved'});
  }
  async flush(mode: SaveMode = 'autosave', waitForLatest = true): Promise<SaveReceipt<R> | undefined> {
    clearTimeout(this.timer);
    if (!this.initialized || this.disposed) throw Error(I18n.get.autosave.saveNotReady);
    if (['conflict','recovery'].includes(this.state.status)) throw Error(I18n.get.autosave.resolveDraft);
    if (this.running) {
      await this.running;
      return this.flush(mode, waitForLatest);
    }
    if (!this.state.dirty && mode !== 'submit' && !(mode === 'save' && this.draft.recordId == null)) return this.lastReceipt;
    if (this.options.canSend && !this.options.canSend()) {
      this.emit({status: 'error', message: I18n.get.autosave.accountChanged});
      throw Error(this.state.message);
    }
    const work = async () => {
      if (!this.draft.pending) {
        if (this.options.validate && !await this.options.validate(this.value)) {
          this.emit({status:'error', message:I18n.get.autosave.validationFailed});
          throw Error(this.state.message);
        }
        this.draft.pending = {id: documentId(), sequence: this.draft.sequence, value: this.value,
          revision: this.draft.revision, recordId: this.draft.recordId, mode, payload: this.options.prepare?.(this.value, mode, this.draft.recordId)};
        await this.persist(true);
      }
      const request = clone(this.draft.pending!);
      this.firstDirtyAt = Date.now();
      this.emit({status: 'saving', message: undefined});
      let timeout: ReturnType<typeof setTimeout> | undefined;
      try {
        const receipt = await Promise.race([this.options.send(request), new Promise<never>((_, reject) => {
          timeout = setTimeout(() => reject(Error(I18n.get.autosave.timeout)), this.options.timeout ?? 45000);
        })]);
        if (receipt.id !== request.id || !receipt.revision || receipt.recordId == null) throw Object.assign(Error(I18n.get.autosave.invalidReceipt), {permanent: true});
        this.draft.acknowledged = request.sequence;
        this.draft.revision = receipt.revision; this.draft.recordId = receipt.recordId;
        this.draft.pending = null; this.retryCount = 0; this.lastReceipt = receipt;
        await this.persist();
        this.emit({status: this.draft.sequence > request.sequence ? 'local' : 'saved'});
        if (!this.disposed) { try { this.options.onReceipt?.(receipt, request.value, request.mode); } catch { /* UI callbacks cannot undo a committed receipt. */ } }
        if (!this.state.dirty) {
          await this.persistence;
          // Serialize deletion with edits that might arrive during the await.
          this.persistence = this.persistence.then(async () => {
            if (!this.state.dirty) await this.options.store.remove(this.draft.key).catch(() => {});
          });
          await this.persistence;
          this.firstDirtyAt = 0;
        }
        return receipt;
      } catch (error: any) {
        const errors = error?.graphQLErrors || [];
        const conflict = error?.conflict || errors.some((e: any) => e.extensions?.reason === 'DOCUMENT_CONFLICT');
        const permanent = error?.permanent || errors.length > 0;
        if (conflict) { this.draft.pending = null; this.draft.conflicted = true; await this.persist(true); }
        else if (permanent) { this.draft.pending = null; await this.persist(true); }
        this.emit({status: conflict ? 'conflict' : permanent ? 'error' : 'offline',
          message: conflict ? I18n.get.autosave.conflict : error.message});
        if (!conflict && !permanent) this.schedule(Math.min(30000, 1000 * Math.pow(2, this.retryCount++)));
        throw error;
      } finally { clearTimeout(timeout); }
    };
    this.running = work();
    try {
      const result = await this.running;
      this.running = undefined;
      if (this.state.dirty && !this.disposed) {
        if (waitForLatest) return await this.flush(mode, true);
        this.schedule();
      }
      return result;
    } finally { this.running = undefined; }
  }
  retry() {
    if (['conflict','recovery'].includes(this.state.status)) return Promise.reject(Error(I18n.get.autosave.resolveConflict));
    this.emit({status: 'local', message: undefined}); return this.flush('save');
  }
  dispose() { this.disposed = true; clearTimeout(this.timer); this.listeners.clear(); }
}
