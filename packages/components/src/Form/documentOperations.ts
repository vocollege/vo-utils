import I18n from '@vocollege/app/dist/modules/Services/I18n';
import { DocumentNode, Kind } from 'graphql';
const field = (name: string): any => ({kind: Kind.FIELD, name: {kind: Kind.NAME, value: name}});
/** Add the shared protocol without coupling consumers to any entity name. */
export function documentOperation(document: DocumentNode, mutation = false, category?: string): DocumentNode {
  return {...document, definitions: document.definitions.map((definition: any) => {
    if (definition.kind !== Kind.OPERATION_DEFINITION) return definition;
    const selections = definition.selectionSet.selections;
    if (mutation && selections.length !== 1) throw Error(I18n.get.autosave.singleMutation);
    return {...definition,
      ...(mutation ? {variableDefinitions: [...(definition.variableDefinitions || []), {
        kind: Kind.VARIABLE_DEFINITION, variable: {kind:Kind.VARIABLE, name:{kind:Kind.NAME,value:'_documentSync'}},
        type:{kind:Kind.NAMED_TYPE,name:{kind:Kind.NAME,value:'DocumentSyncInput'}}
      }]} : {}),
      selectionSet: {...definition.selectionSet, selections: selections.map((selection: any) => {
        if (!selection.selectionSet || (!mutation && category && (selection.alias?.value || selection.name?.value) !== category)) return selection;
        return {...selection,
          ...(mutation ? {arguments:[...(selection.arguments || []), {kind:Kind.ARGUMENT,
            name:{kind:Kind.NAME,value:'documentSync'}, value:{kind:Kind.VARIABLE,name:{kind:Kind.NAME,value:'_documentSync'}}}]} : {}),
          selectionSet:{...selection.selectionSet,selections:[...selection.selectionSet.selections,
            field('documentRevision'), ...(mutation ? [field('documentSaveId')] : [])]}};
      })}};
  })};
}
