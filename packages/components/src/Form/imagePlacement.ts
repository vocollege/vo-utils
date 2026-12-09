import { DocumentNode, Kind, parse, visit } from "graphql";
import { FileManagerFile } from "../FileManager/global";

const focusFields = parse("{ focal_point { x y } placement_focal_point { x y } }").definitions[0];
export function imagePlacementOperation(query: DocumentNode): DocumentNode {
  if (focusFields.kind !== Kind.OPERATION_DEFINITION) return query;
  return visit(query, {
    Field(node) {
      if (node.name.value !== "images" || !node.selectionSet) return;
      return { ...node, selectionSet: { ...node.selectionSet,
        selections: [...node.selectionSet.selections, ...focusFields.selectionSet.selections] } };
    },
  });
}

// Only the association belongs to the content. Sending the bank metadata back
// could overwrite a later edit by a librarian or leak Apollo response fields.
export function imagePlacementInput(file: FileManagerFile) {
  return file.placementFocusEdited
    ? { id: file.id, placement_focal_point: file.placement_focal_point ?? null }
    : { id: file.id };
}
