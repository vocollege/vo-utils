import I18n from '@vocollege/app/dist/modules/Services/I18n';
import React from 'react';
import { Alert, Button, Stack, Typography } from '@mui/material';
import { SyncState } from '@vocollege/app';
export default function AutosaveStatus({state, retry, restore, discard, leave, readOnly = false, manualChanges = false, fields = [], currentValue = {}}: {
  leave?: () => void; readOnly?: boolean; manualChanges?: boolean;
  fields?: {name: string; label: React.ReactNode; type: string; hidden?: boolean}[]; currentValue?: any;
  state: SyncState<any>; retry: () => void; restore: (key: string) => void; discard: () => void;
}) {
  const preview = (value: any) => fields.filter(f => !f.hidden && ['text','textarea','editor'].includes(f.type) && typeof value?.[f.name] === 'string').map(f => {
    const content = f.type === 'editor' && typeof DOMParser !== 'undefined'
      ? new DOMParser().parseFromString(value[f.name], 'text/html').body.textContent : value[f.name];
    return <div key={f.name}><Typography variant="caption">{f.label || I18n.get.autosave.text}</Typography><pre style={{whiteSpace:'pre-wrap',maxHeight:250,overflow:'auto'}}>{content}</pre></div>;
  });
  if (readOnly) return <>
    {state.storageError && <Alert severity="warning">{I18n.get.autosave.storageWarning}</Alert>}
    {state.drafts.length > 0 && <Alert severity="warning" sx={{mt:1,mb:4}}>
      {I18n.get.autosave.lockedDraftWarning}
      {state.drafts.map(d => <details key={d.key}>
        <summary>{I18n.trans(I18n.get.autosave.draftFrom, {date:new Date(d.updatedAt).toLocaleString()})}</summary>
        {preview(d.value)}
      </details>)}
    </Alert>}
  </>;
  const text = state.status === 'saved' ? I18n.get.autosave.saved : state.status === 'saving' ? I18n.get.autosave.saving
    : state.status === 'loading' ? I18n.get.autosave.loading
    : state.localSaved ? I18n.get.autosave.localSaved : I18n.get.autosave.pending;
  return <Stack spacing={1} sx={{mt:1,mb:4}}>
    {!['recovery','error','offline','conflict'].includes(state.status) && (
      <Alert severity={state.status === 'saved' && !manualChanges ? 'success' : 'info'} role="status" aria-live="polite">
        {manualChanges && state.status === 'saved' ? I18n.get.autosave.manualChanges : text}
      </Alert>
    )}
    {state.storageError && <Alert severity="warning">{I18n.get.autosave.storageWarning}</Alert>}
    {state.status === 'recovery' && <Alert severity="warning">
      {I18n.get.autosave.recoveryWarning}
      {state.drafts.map(d => <div key={d.key}>
        <details><summary>{I18n.trans(I18n.get.autosave.draftFrom, {date: new Date(d.updatedAt).toLocaleString()})}</summary>
          <Typography>{I18n.get.autosave.serverVersion}</Typography>{preview(currentValue)}<Typography>{I18n.get.autosave.localDraft}</Typography>{preview(d.value)}
        </details>
        <Button onClick={() => restore(d.key)}>{I18n.get.autosave.restore}</Button>
      </div>)}
      <Button onClick={discard}>{I18n.get.autosave.keepServer}</Button>
    </Alert>}
    {['error','offline','conflict'].includes(state.status) && <Alert severity={state.status === 'conflict' ? 'warning' : 'error'}>
      {state.message || I18n.get.autosave.unconfirmed}
      {state.status !== 'conflict' && <Button onClick={retry}>{I18n.get.autosave.retry}</Button>}
      {leave && state.localSaved && !state.storageError && state.dirty && <>
        <Typography>{I18n.get.autosave.leaveDraftWarning}</Typography>
        <Button onClick={leave}>{I18n.get.autosave.leaveDraft}</Button>
      </>}
    </Alert>}
  </Stack>;
}
