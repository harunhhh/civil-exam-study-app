import ClassificationFilter from '../../../../components/ClassificationFilter';
import type {
  ClassificationField,
  ClassificationSubfield,
} from '../../../../components/classificationFilterModel';

/** Translate the shared hierarchy to stored IDs; filter-only values are never saved. */
export default function WorkspaceClassificationField({
  fields,
  subfields,
  fieldId,
  subfieldId,
  disabled,
  onChange,
}: {
  fields: ClassificationField[];
  subfields: ClassificationSubfield[];
  fieldId: number | null;
  subfieldId: number | null;
  disabled?: boolean;
  onChange: (value: {
    field_id: number | null;
    subfield_id: number | null;
  }) => void;
}) {
  return (
    <ClassificationFilter
      mode="edit"
      fields={fields}
      subfields={subfields}
      value={{
        field: fieldId == null ? 'unclassified' : String(fieldId),
        subfield: subfieldId == null ? 'all' : String(subfieldId),
      }}
      disabled={disabled}
      onChange={(value) => {
        const field = fields.find((item) => String(item.id) === value.field);
        const subfield =
          field &&
          subfields.find(
            (item) =>
              String(item.id) === value.subfield && item.field_id === field.id,
          );
        onChange({
          field_id: field?.id ?? null,
          subfield_id: subfield?.id ?? null,
        });
      }}
    />
  );
}
