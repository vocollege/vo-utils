import I18n from '@vocollege/app/dist/modules/Services/I18n';
import { useEffect, useRef, useState } from 'react';
import { useApolloClient } from '@apollo/client';
import { DocumentSync, IndexedDraftStore, SaveMode, SyncState, VoAuth, VoConfig } from '@vocollege/app';
import { documentOperation } from './documentOperations';

export function useFormAutosave(options: {
  enabled: boolean; readOnlyDrafts?: boolean; ready: boolean; documentKey: string;
  initial: any; primaryField?: string; revision: string | null; recordId: any; interval: number;
  client?: any; operations: any; prepare: (value: any, mode: SaveMode) => any;
  validate: () => Promise<boolean>; apply: (value: any) => void;
  onReceipt: (data: any, value: any, recordId: any, mode: SaveMode) => void;
}) {
  const client = useApolloClient(options.client);
  const current = useRef(options); current.current = options;
  const engine = useRef<DocumentSync<any>>();
  const [state, setState] = useState<SyncState<any>>({status:'loading',dirty:false,localSaved:false,storageError:false,drafts:[]});
  useEffect(() => {
    if ((!options.enabled && !options.readOnlyDrafts) || !options.ready) return;
    const owner = String(VoAuth.currentUser?.id || '');
    if (!owner) {
      setState(s => ({...s,status:'error',message:I18n.get.autosave.missingUser}));
      return;
    }
    const document = JSON.stringify([VoConfig.get.API_BASE_URL, VoConfig.get.API_GRAPHQL, owner, options.documentKey]);
    if (!options.enabled) {
      let active = true;
      setState({status:'loading',dirty:false,localSaved:false,storageError:false,drafts:[]});
      void new IndexedDraftStore().list(document).then(drafts => {
        if (active) setState({status:'recovery',dirty:false,localSaved:false,storageError:false,
          drafts:drafts.filter(d => d.pending || d.sequence > d.acknowledged)});
      }).catch(() => {
        if (active) setState({status:'error',dirty:false,localSaved:false,storageError:true,drafts:[]});
      });
      return () => { active = false; };
    }
    const instance = new DocumentSync({
      document,
      value: options.initial, revision: options.revision, recordId: options.recordId,
      store: new IndexedDraftStore(), interval: options.interval,
      canSend: () => owner === String(VoAuth.currentUser?.id || ''),
      validate: () => current.current.validate(),
      prepare: (value, mode, id) => {
        const variables = current.current.prepare(value, mode);
        if (id != null) variables[current.current.primaryField || "id"] = id;
        return variables;
      },
      send: async request => {
        const operation = request.recordId == null ? current.current.operations.create : current.current.operations.update;
        if (!operation) throw Object.assign(Error(I18n.get.autosave.missingOperation), {permanent:true});
        const variables = request.payload;
        const result = await client.mutate({mutation:documentOperation(operation, true),
          variables:{...variables, _documentSync:{requestId:request.id, expectedRevision:request.revision}},
          fetchPolicy:'no-cache', errorPolicy:'none'});
        const record: any = Object.values(result.data || {}).find((v:any) => v && typeof v === 'object' && v[current.current.primaryField || 'id'] != null);
        return {id:record?.documentSaveId, revision:record?.documentRevision, recordId:record?.[current.current.primaryField || 'id'], result:result.data};
      },
      onReceipt: (receipt, value, mode) => current.current.onReceipt(receipt.result, value, receipt.recordId, mode),
    });
    engine.current = instance;
    const unsubscribe = instance.subscribe(() => setState(instance.state));
    void instance.initialize();
    const online = () => { if (instance.state.status === 'offline') void instance.flush('autosave').catch(() => {}); };
    const beforeUnload = (event: BeforeUnloadEvent) => {
      if (instance.state.dirty) { event.preventDefault(); event.returnValue = ''; }
    };
    window.addEventListener('online', online);
    window.addEventListener('beforeunload', beforeUnload);
    return () => { unsubscribe(); instance.dispose(); engine.current = undefined;
      window.removeEventListener('online', online); window.removeEventListener('beforeunload', beforeUnload); };
  }, [options.enabled, options.readOnlyDrafts, options.ready, options.documentKey, client]);
  return {
    state,
    change: (value: any) => {
      if (engine.current) engine.current.change(value);
    },
    flush: (mode: SaveMode = 'save', value?: any) => {
      if (!engine.current) return Promise.reject(Error(I18n.get.autosave.notReady));
      if (mode !== 'autosave' && value) engine.current.change(value);
      return engine.current.flush(mode);
    },
    retry: () => engine.current?.flush('autosave').catch(() => {}),
    restore: async (key: string) => { const value = await engine.current?.restore(key); if (value) current.current.apply(value); },
    discard: () => engine.current?.discardRecovery().catch(() => {}),
  };
}
