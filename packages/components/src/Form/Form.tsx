// Vendors.
import React, { useState, useReducer, useEffect, useRef, useMemo } from "react";
import {
  Paper,
  Box,
  Grid,
  Alert,
  List,
  ListItem,
  TextField,
  Autocomplete,
} from "@mui/material";

import makeStyles from "@mui/styles/makeStyles";
import Dayjs from "dayjs";
import { useParams } from "react-router-dom";
import { useLazyQuery, useMutation, ApolloError } from "@apollo/client";
import { useForm } from "react-hook-form";
import { toast } from "react-toastify";
import clsx from "clsx";

// Custom.
import VoTextField from "@/VoTextField";
import VoTextArea from "@/VoTextArea";
import VoOptionsField from "@/VoOptionsField";
import {
  VoDatePickerField,
  VoDateTimePickerField,
  VoTimePickerField,
} from "@/VoPickerField";
import VoSelectField, { VoSelectFieldValue } from "@/VoSelectField";
import ContentList from "./fields/ContentList";
import SortableTree from "./fields/SortableTree";
import UrlField from "./fields/UrlField";
import EntityField from "./fields/EntityField";
import TagsField from "./fields/TagsField";
import FileField from "./fields/FileField";
import Switch from "@/Switch";
import { reducer } from "./state";
import { useStyles } from "./styles";
import {
  FormProps,
  FormField,
  FormTabProps,
  FormFieldContentListItem,
  EntityPickerItem,
  TagsFieldItem,
  FormFieldLocation,
  ValueChangeProps,
} from "./global";
import FormTabs from "./FormTabs";
import FormViews from "./FormViews";
import FormToolbar from "./FormToolbar";
import VoLoader from "@/VoLoader";
import ErrorBox from "@/ErrorBox";
import Editor from "@/Editor";
import { FileManagerFolderElement } from "@/FileManager/global";
import { stylesLayout } from "@vocollege/theme";
import I18n from "@vocollege/app/dist/modules/Services/I18n";
import { GeneralObject, fakeMutation } from "@vocollege/app";
import Location from "./fields/Location";
import Checkboxes from "./fields/Checkboxes";
import TransferList from "./fields/TransferList";
import { getError } from "@vocollege/app/dist/modules/VoHelpers";

const useStylesLayout = makeStyles(() => stylesLayout);

import { useFormAutosave } from "./useFormAutosave";
import AutosaveStatus from "./AutosaveStatus";
import { imagePlacementOperation, imagePlacementInput } from "./imagePlacement";
import { documentOperation } from "./documentOperations";

const Form: React.FC<FormProps> = (props) => {
  const {
    tabs,
    labels,
    operations,
    variables: additionalQueryVariables,
    paths,
    initialState,
    pageTitleField,
    primaryField,
    client,
    onComplete,
    onCancel,
    onSave,
    urlParams,
    createParam = "create",
    classes: classesProp,
    disableToolbar,
    onFormChange,
    onQueryLoading,
    renderPageTitle,
    initialData,
    onDataChange,
    loadQueryOnParamsChange = false,
    toolbarProps,
    header,
    refetchQueries,
    autosave,
    autosaveInterval = 2000,
    autosaveFields,
    disableWhileSaving,
    autosaveReadOnlyDrafts,
    onSaveReceipt,
    autosaveKey,
    onAutosaveComplete,
  } = props;
  const classes = useStyles();
  useStylesLayout();
  const params = urlParams || useParams<any>();
  const [currentTab, setTab] = useState(0);
  const saveTypeRef = useRef<string | null>(null);
  const isMutating = useRef(false);
  const modelExists = useRef(false);
  const modelIdRef = useRef<number | string | null>(initialState?.[primaryField || "id"] ?? null);
  const [state, stateDispatch] = useReducer(reducer, initialState);
  const valuesRef = useRef(initialState);
  const autosaveController = useRef<any>(null);
  const [savePending, setSavePending] = useState(false);
  const editingFrozen = useRef(false);
  const [confirmedValues, setConfirmedValues] = useState<any>(null);
  const [baseline, setBaseline] = useState<any>(null);
  const baselineRef = useRef(false);
  const [isCancelPending, setIsCancelPending] = useState(false);
  const dispatch = (action: any) => {
    valuesRef.current = reducer(valuesRef.current, action);
    stateDispatch(action);
    if (autosave && action.field && (!autosaveFields || autosaveFields.includes(action.field))) {
      autosaveController.current?.change(valuesRef.current);
    }
  };

  const {
    handleSubmit,
    register,
    trigger,
    setError,
    clearErrors,
    setValue,
    reset,
    formState,
    getValues,
  } = useForm({
    mode: "onTouched",
  });

  const { isDirty, isValid, errors } = formState;
  const hasErrors = Object.keys(errors).length > 0;

  const onMutationCompleted = (data: any, baseLabel: string) => {
    modelExists.current = true;
    handleCompleted(data, saveTypeRef.current === "submit" && labels.submitted ? labels.submitted : baseLabel);
  };
  const onSubmit = () => handleSave("submit");

  const enableSaveButton = () => {
    if (hasErrors) {
      return false;
    }
    if (autosave) {
      return true;
    }
    if (isDirty) {
      return true;
    }
  };

  const isCreateNew = () => {
    const paramIsCreate = params[primaryField || "id"] === createParam;
    const id = getValues("id");
    const hasId = !isNaN(id) && id !== 0;
    const modelNonExistant = !modelExists.current;
    const shouldCreateNewModel = paramIsCreate && !hasId && modelNonExistant;

    return shouldCreateNewModel;
  };

  const redirect = (params: { [key: string]: any } = {}) => {
    if (paths?.back) {
      window.location.href = paths.back;
    }
  };

  const handleCancel = async () => {
    if (isCancelPending || editingFrozen.current) return;
    if (autosave) {
      setIsCancelPending(true);
      try { await autosaveController.current.flush("autosave"); }
      catch { setIsCancelPending(false); return; }
      setIsCancelPending(false);
    }
    if (onCancel) onCancel(valuesRef.current);
    else redirect();
  };

  const getInputValues = (customCategory: null | string = null, snapshot = valuesRef.current) => {
    const values: { [key: string]: any } = {};
    tabs.forEach((tab: FormTabProps) => {
      tab.fields
        .filter((field: FormField) => {
          if (customCategory) {
            return field.name.indexOf(`${customCategory}.`) > -1;
          }
          return field.name.indexOf(".") === -1;
        })
        .forEach((field: FormField) => {
          let fieldName = field.name;
          if (field.name.indexOf(".") > -1) {
            let fieldParts = field.name.split(".");
            fieldName = fieldParts[1];
          }

          let value = snapshot[field.name];
          if (snapshot[field.name] && field.type === "entity_field") {
            value = {
              id: snapshot[field.name].id,
              type: snapshot[field.name].type || "",
            };
          }

          if (props.enableImagePlacementFocus && fieldName === "images" && field.type === "file_field" && Array.isArray(value)) {
            value = value.map(imagePlacementInput);
          }
          values[fieldName] = value;
        });
    });
    return values;
  };

  const getDefaultDateFormat = (field: FormField) => {
    if (field?.params?.format) {
      return field?.params?.format;
    }
    switch (field.type) {
      case "datetime_field":
        return "YYYY-MM-DD HH:mm";
      case "time_field":
        return "HH:mm";
      default:
        return "YYYY-MM-DD";
    }
  };

  const prepareSave = (snapshot: any, mode: string) => {
    let variables: any = {input: getInputValues(null, snapshot)};
    Object.keys(snapshot).filter(field => field.includes(".")).forEach(field => {
      const category = field.split(".")[0];
      const input = getInputValues(category, snapshot);
      if (Object.keys(input).length) variables[category] = input;
    });
    return onSave ? onSave(variables, mode) : variables;
  };

  async function handleSave(saveType = "save") {
    // Respect the caller's lock even for keyboard/programmatic submission.
    if (toolbarProps?.options?.saveButton?.disabled) return;
    if (autosave) {
      if (editingFrozen.current) return;
      if (disableWhileSaving) { editingFrozen.current = true; setSavePending(true); }
      try {
        const receipt = await autosaveController.current.flush(saveType, valuesRef.current);
        if (saveType !== "autosave") {
          toast.success(saveType === "submit" ? labels.submitted || labels.updated : labels.updated || labels.created);
          onComplete?.(receipt?.result || data, saveType);
        }
      } catch { /* The independent controller preserves the draft and renders the error. */ }
      finally { editingFrozen.current = false; setSavePending(false); }
      return;
    }
    if (isMutating.current) return;
    isMutating.current = true;
    saveTypeRef.current = saveType;
    try {
      const variables = prepareSave(valuesRef.current, saveType);
      if (isCreateNew()) await create({variables});
      else await update({variables: {...variables, [primaryField || "id"]: valuesRef.current[primaryField || "id"]}});
    } catch { /* Apollo reports mutation errors through handleError. */ }
    finally { isMutating.current = false; }
  }

  const handleChangeCustomField = (
    name: string,
    value: any,
    onChange: FormField["onChange"]
  ) => {
    dispatch({ field: name, value });
    if (onChange) {
      onChange(value, data);
    }
      setValue(`${name}` as const, value, {
        shouldValidate: true,
        shouldDirty: true,
      });
  };

  const handleChange = (
    e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>,
    onChange: FormField["onChange"]
  ) => {
    const { name, value } = e.target;
    let newValue: any = value;
    dispatch({ field: name, value: newValue });
    if (onChange) {
      onChange(newValue, data);
    }
      setValue(`${name}` as const, newValue, {
        shouldValidate: true,
        shouldDirty: true,
      });
  };

  const handleSelectChange = (e: any, onChange: FormField["onChange"]) => {
    const { name, value } = e.target;
    if (!name) {
      return;
    }
    dispatch({ field: name, value: value });
    if (onChange) {
      onChange(value, data);
    }
    setValue(`${name}` as const, value, {
      shouldValidate: true,
      shouldDirty: true,
    });
  };
  const handleCheckChange = (
    e: React.ChangeEvent<HTMLInputElement>,
    field: FormField
  ) => {
    const { name } = e.target;
    let newValue: boolean | number;
    if (field?.params?.boolean) {
      newValue = e.target.checked;
    } else {
      newValue = e.target.checked ? 1 : 0;
    }
    dispatch({ field: field.name, value: newValue });
    if (field.onChange) {
      field.onChange(newValue, data);
    }
    setValue(`${name}` as const, newValue, {
      shouldValidate: true,
      shouldDirty: true,
    });
  };

  const handleEditorChange = (
    content: string,
    field: string,
    onChange: FormField["onChange"]
  ) => {
    dispatch({ field: field, value: content });
    if (onChange) {
      onChange(content, data);
    }
    // Register dirty state before a following Save/Cancel click can close the form.
    setValue(`${field}` as const, content, {
      shouldValidate: true,
      shouldDirty: true,
    });
  };

  const handleContentListChange = (
    items: FormFieldContentListItem[],
    field: string,
    fieldParams: any,
    onChange: FormField["onChange"]
  ) => {
    dispatch({ field: field, value: items });
    if (onChange) {
      onChange(items, data);
    }
      setValue(`${field}` as const, items, {
        shouldValidate: true,
        shouldDirty: true,
      });
  };

  const handleAutocompleteChange = (
    field: string,
    value: any,
    onChange: FormField["onChange"]
  ) => {
    dispatch({ field: field, value: value });
    if (onChange) {
      onChange(value, data);
    }
      setValue(`${field}` as const, value, {
        shouldValidate: true,
        shouldDirty: true,
      });
  };

  const handleContentListReset = (field: string) => {
    dispatch({ field: field, value: data[operations.category][field] });
  };

  const handleSortableTreeChange = (
    items: any[],
    field: string,
    onChange: FormField["onChange"]
  ) => {
    dispatch({ field: field, value: items });
    if (onChange) {
      onChange(items, data);
    }
      setValue(`${field}` as const, items, { shouldDirty: true });
  };

  const handleSortableTreeChangeReset = (field: string) => {
    dispatch({ field: field, value: data[operations.category][field] });
  };

  const handleChangeUrl = (
    field: string,
    value: string,
    onChange: FormField["onChange"]
  ) => {
    dispatch({ field: field, value: value });
    if (onChange) {
      onChange(value, data);
    }
      setValue(`${field}` as const, value, {
        shouldValidate: true,
        shouldDirty: true,
      });
  };

  const handleChangeEntity = (
    field: string,
    item: EntityPickerItem | null,
    onChange: FormField["onChange"] | null
  ) => {
    dispatch({ field: field, value: item });
    setValue(`${field}` as const, item, {
      shouldValidate: true,
      shouldDirty: true,
    });
    if (onChange) {
      onChange(item, data);
    }
  };

  const handleChangeDate = (
    field: string,
    date: any,
    onChange: FormField["onChange"],
    format: string
  ) => {
    let value = Dayjs(date, format).format(format);
    dispatch({ field: field, value: value });
    if (onChange) {
      onChange(value, data);
    }
    setValue(`${field}` as const, value, {
      shouldValidate: true,
      shouldDirty: true,
    });
  };

  const handleChangeTags = (field: string, items: TagsFieldItem[]) => {
    dispatch({ field: field, value: items });
    setValue(`${field}` as const, items, {
      shouldValidate: true,
      shouldDirty: true,
    });
  };

  const handleChangeFile = (
    field: string,
    files: FileManagerFolderElement[],
    onChange: FormField["onChange"]
  ) => {
    dispatch({ field: field, value: files });
    setValue(`${field}` as const, files, {
      shouldValidate: true,
      shouldDirty: true,
    });
    if (onChange) {
      onChange(files, data);
    }
  };

  const handleChangeLocation = (field: string, location: FormFieldLocation) => {
    let value =
      location.latitude !== "" && location.longitude !== "" ? location : "";
    dispatch({ field: field, value: value });
    setValue(`${field}` as const, value, {
      shouldValidate: true,
      shouldDirty: true,
    });
  };

  const handleChangeCheckboxes = (
    field: string,
    values: String[],
    onChange: FormField["onChange"]
  ) => {
    dispatch({ field: field, value: values });
    setValue(`${field}` as const, values, {
      shouldValidate: true,
      shouldDirty: true,
    });
    if (onChange) {
      onChange(values, data);
    }
  };

  const handleChangeOptions = (
    field: string,
    values: any[],
    onChange: FormField["onChange"]
  ) => {
    let newValues = values?.map((o) => {
      return {
        ...o,
        value: JSON.stringify(o.value),
      };
    });
    dispatch({ field: field, value: newValues });
    setValue(`${field}` as const, values, {
      shouldValidate: true,
      shouldDirty: true,
    });
    if (onChange) {
      onChange(newValues, data);
    }
  };

  const getPageTitle = () => {
    if (renderPageTitle) {
      return renderPageTitle(state);
    } else if (isCreateNew()) {
      return labels.create;
    } else if (!data) {
      return labels.loading;
    } else if (pageTitleField) {
      return (
        <>
          {data[operations.category][pageTitleField]} (
          {data[operations.category][primaryField || "id"]})
        </>
      );
    } else {
      return "";
    }
  };

  const getAvailableValues = (field: FormField): VoSelectFieldValue[] => {
    if (field.params?.availableValues) {
      return field.params?.availableValues(data, state);
    }
    return [];
  };

  const getSelectValue = (field: FormField, multiple?: boolean) => {
    if (multiple) {
      return state[field.name] || [];
    }
    if (!state[field.name] && state[field.name] !== 0) {
      return "";
    }
    if (Array.isArray(state[field.name])) {
      return state[field.name][0] ? state[field.name][0].id : "";
    }
    return state[field.name];
  };

  const getAutocompleteOptions = (field: FormField): GeneralObject[] => {
    if (field.params?.options) {
      return field.params?.options(data);
    }
    return [];
  };

  const showLoader = () => {
    const loading = queryLoading || createLoading || updateLoading;
    return loading && !autosave;
  };

  const getField = (field: FormField) => {
    if (field.disabledWhen) field = {...field, params:{...field.params,
      disabled: !!field.params?.disabled || field.disabledWhen(state)}};
    let visible = true;

    if (field.params?.dependency) {
      for (let fieldDependee in field.params?.dependency) {
        let dependencyValue = field.params?.dependency[fieldDependee].value;
        if (Array.isArray(dependencyValue)) {
          visible =
            field.params?.dependency[fieldDependee].value.indexOf(
              state[fieldDependee]
            ) >
              -1 ===
            field.params?.dependency[fieldDependee].visibility;
        } else {
          visible =
            (state[fieldDependee] ===
              field.params?.dependency[fieldDependee].value) ===
            field.params?.dependency[fieldDependee].visibility;
        }
      }
      if (!visible) {
        return "";
      }
    }

    register(`${field.name}` as const, field?.validation);

    if (field.validation && field.validation.match) {
      field.validation.validate = {
        matchesField: (value: string) => {
          let valueToCompare = getValues(field?.validation?.match.field);
          return valueToCompare === value || field?.validation?.match.message;
        },
      };
    }

    if (field.render) {
      // @note
      // field?.overrideValue
      // Look at useEffect(() => {}, [tabs])
      // If placed here it causes infinite loop on React.

      return field.render(state[field.name], data);
    }

    let format = "";

    let runOnChange = (func: any, ...args: any[]) => {
      if (editingFrozen.current || field.params?.disabled) return;
      func(...args);
      if (field.hasOwnProperty("triggers")) {
        trigger(field.triggers);
      }
    };

    switch (field.type) {
      case "text":
        return (
          <VoTextField
            name={field.name}
            label={field.label}
            value={state[field.name] || ""}
            onChange={(e) => runOnChange(handleChange, e, field.onChange)}
            variant="filled"
            fullWidth
            type={field.inputType || "text"}
            required={field.required}
            error={!!errors[field.name]}
            helperText={
              errors[field.name]
                ? errors[field.name]?.message
                : field?.params?.helperText || ""
            }
            hidden={field.hidden}
            inputProps={field?.params && field?.params?.inputProps}
            {...field?.params}
          />
        );
      case "textarea":
        return (
          <VoTextArea
            name={field.name}
            label={field.label}
            value={state[field.name] || ""}
            onChange={(e) => runOnChange(handleChange, e, field.onChange)}
            required={field.required}
            error={!!errors[field.name]}
            helperText={
              errors[field.name]
                ? errors[field.name]?.message
                : field?.params?.helperText || ""
            }
            hidden={field.hidden}
            {...field?.params}
          />
        );
      case "select":
        return (
          <VoSelectField
            SelectProps={{
              name: field.name,
              value: getSelectValue(field, field.params?.multiple),
              onChange: (event) =>
                runOnChange(handleSelectChange, event, field.onChange),
              disabled: field.params?.disabled,
              multiple: field.params?.multiple,
              renderValue: field.params?.renderValue,
            }}
            availableValues={getAvailableValues(field)}
            label={field.label}
            fullWidth
            required={field.required}
            error={!!errors[field.name]}
            helperText={
              errors[field.name]
                ? errors[field.name]?.message
                : field?.params?.helperText || ""
            }
          />
        );
      case "switch":
        return (
          <Switch
            checked={
              !field?.params?.boolean
                ? state[field.name] === 1
                : Boolean(state[field.name])
            }
            onChange={(e) => runOnChange(handleCheckChange, e, field)}
            label={field.label}
            name={field.name}
            disabled={savePending || field.params?.disabled}
            helperText={field?.params?.helperText || ""}
          />
        );
      case "editor":
        return (
          <Editor
            enableImagePlacementFocus={props.enableImagePlacementFocus}
            value={state[field.name]}
            onChange={(content: any) =>
              runOnChange(
                handleEditorChange,
                content,
                field.name,
                field.onChange
              )
            }
            editorSettings={field.params?.editorSettings}
            label={field.label}
            disabled={savePending || field.params?.disabled}
          />
        );
      case "content_list":
        return (
          <ContentList
            name={field.name}
            label={field.label}
            onChange={(items: FormFieldContentListItem[]) =>
              runOnChange(
                handleContentListChange,
                items,
                field.name,
                field.params,
                field.onChange
              )
            }
            onReset={() => handleContentListReset(field.name)}
            items={state[field.name]}
            contentType={field.params?.contentType}
            multiple={field.params?.multiple}
            renderItemTitle={field.params?.renderItemTitle}
            dialog={field.params?.dialog}
            AutocompleteProps={{
              ...field.params?.AutocompleteProps,
              options: getAutocompleteOptions(field),
            }}
            required={field?.required}
            createCallback={field.params?.createCallback}
            createCallbackLabel={field.params?.createCallbackLabel}
            overrideValue={field?.overrideValue}
            renderActionButtons={field.params?.renderActionButtons}
            hideType={field.params?.hideType}
            renderExtraDetails={field.params?.renderExtraDetails}
            showFilter={field.params?.showFilter}
            filterLabel={field.params?.filterLabel}
          />
        );

      case "sortable_tree":
        return (
          <SortableTree
            name={field.name}
            label={field.label}
            onChange={(items) =>
              runOnChange(
                handleSortableTreeChange,
                items,
                field.name,
                field.onChange
              )
            }
            onReset={() => handleSortableTreeChangeReset(field.name)}
            items={state[field.name]}
            dialog={field.params?.dialog}
          />
        );

      case "url_field":
        return (
          <UrlField
            name={field.name}
            label={field.label}
            value={state[field.name]}
            overrideValue={field.overrideValue}
            onChange={(url) =>
              runOnChange(handleChangeUrl, field.name, url, field.onChange)
            }
            helperText={
              errors[field.name]
                ? errors[field.name]?.message
                : field?.params?.dependencyHelperText
            }
            fieldLock={field.params?.fieldLock}
            notNew={!isCreateNew()}
          />
        );
      case "entity_field":
        return (
          <EntityField
            disabled={savePending || field.params?.disabled}
            name={field.name}
            label={field.label}
            value={state[field.name]}
            onChange={(item) =>
              runOnChange(handleChangeEntity, field.name, item, field.onChange)
            }
            onReset={() =>
              runOnChange(handleChangeEntity, field.name, null, field.onChange)
            }
            required={field?.required}
            fields={field.params?.fields}
            dialog={field.params?.dialog}
            renderFieldValue={field.params?.renderFieldValue}
            createCallback={field.params?.createCallback}
            createCallbackLabel={field.params?.createCallbackLabel}
            overrideValue={field.overrideValue}
          />
        );
      case "date_field":
        format = getDefaultDateFormat(field);
        return (
          <VoDatePickerField
            renderInput={(params: any) => (
              <VoTextField
                name={field.name}
                required={field?.required}
                fullWidth
                {...params}
                variant="filled"
                helperText={
                  errors[field.name]
                    ? errors[field.name]?.message
                    : field?.params?.helperText || ""
                }
              />
            )}
            label={field.label}
            value={state[field.name] ? Dayjs(state[field.name], format) : null}
            onChange={(value: any) =>
              runOnChange(
                handleChangeDate,
                field.name,
                value,
                field.onChange,
                format
              )
            }
            inputFormat={format}
            mask={field?.params?.mask}
          />
        );
      case "datetime_field":
        format = getDefaultDateFormat(field);
        return (
          <VoDateTimePickerField
            renderInput={(params: any) => (
              <VoTextField
                name={field.name}
                required={field?.required}
                fullWidth
                {...params}
                variant="filled"
                helperText={
                  errors[field.name]
                    ? errors[field.name]?.message
                    : field?.params?.helperText || ""
                }
              />
            )}
            label={field.label}
            value={state[field.name] ? Dayjs(state[field.name], format) : null}
            onChange={(value: any) =>
              runOnChange(
                handleChangeDate,
                field.name,
                value,
                field.onChange,
                format
              )
            }
            inputFormat={format}
            mask={field?.params?.mask}
          />
        );
      case "time_field":
        format = getDefaultDateFormat(field);
        return (
          <VoTimePickerField
            renderInput={(params: any) => (
              <VoTextField
                name={field.name}
                required={field?.required}
                fullWidth
                {...params}
                variant="filled"
                helperText={
                  errors[field.name]
                    ? errors[field.name]?.message
                    : field?.params?.helperText || ""
                }
              />
            )}
            label={field.label}
            value={state[field.name] ? Dayjs(state[field.name], format) : null}
            onChange={(value: any) =>
              runOnChange(
                handleChangeDate,
                field.name,
                value,
                field.onChange,
                format
              )
            }
            inputFormat={format}
            mask={field?.params?.mask}
          />
        );
      case "tags_field":
        return (
          <TagsField
            label={field.label}
            value={state[field.name]}
            onChange={(items) =>
              runOnChange(handleChangeTags, field.name, items)
            }
            required={field?.required}
            dialog={field.params?.dialog}
          />
        );
      case "file_field":
        return (
          <FileField
            enableImagePlacementFocus={props.enableImagePlacementFocus && field.name === "images"}
            label={field.label}
            value={state[field.name]}
            required={field?.required}
            onChange={(files: FileManagerFolderElement[]) =>
              runOnChange(handleChangeFile, field.name, files, field.onChange)
            }
            filetypes={field.params?.filetypes}
            multiple={field.params?.multiple}
            directUpload={field.params?.directUpload}
            portfolio={field.params?.portfolio}
            operations={field.params?.operations}
            client={client}
          />
        );
      case "location":
        return (
          <Location
            label={field.label}
            value={state[field.name]}
            required={field?.required}
            onChange={(location) =>
              runOnChange(handleChangeLocation, field.name, location)
            }
          />
        );
      case "checkboxes":
        return (
          <Checkboxes
            label={field.label}
            values={state[field.name]}
            availableValues={field.params?.availableValues}
            required={field?.required}
            onChange={(values) =>
              runOnChange(
                handleChangeCheckboxes,
                field.name,
                values,
                field.onChange
              )
            }
            row={field.params?.row}
            hidden={field?.hidden}
          />
        );
      case "transfer_list":
        return (
          <TransferList
            name={field.name}
            label={field.label}
            sourceLabel={field.params?.sourceLabel}
            targetLabel={field.params?.targetLabel}
            source={field.params?.getSource(data) || []}
            target={state[field.name]}
            renderItemTitle={field.params?.renderItemTitle}
            renderItemDetails={field.params?.renderItemDetails}
            onChange={(items: FormFieldContentListItem[]) =>
              runOnChange(
                handleContentListChange,
                items,
                field.name,
                field.params,
                field.onChange
              )
            }
          />
        );
      case "autocomplete":
        return (
          <Autocomplete
            {...field.params?.AutocompleteProps}
            options={getAutocompleteOptions(field)}
            disablePortal
            ChipProps={{ size: "small", ...field.params?.ChipProps }}
            value={
              state[field.name] ??
              (field.params?.AutocompleteProps.multiple ? [] : null)
            }
            onChange={(event, newValue) =>
              runOnChange(
                handleAutocompleteChange,
                field.name,
                newValue,
                field.onChange
              )
            }
            renderInput={(params) => (
              <TextField
                {...params}
                {...field.params?.TextFieldProps}
                helperText={
                  errors[field.name]
                    ? errors[field.name]?.message
                    : field.params?.TextFieldProps?.helperText
                }
                label={field.label}
              />
            )}
          />
        );
      case "list":
        return (
          <List
            sx={{
              listStyleType: "disc",
              listStylePosition: "inside",
            }}
            {...field?.params}
          >
            {field.params?.items?.map((item) => (
              <ListItem sx={{ display: "list-item" }} dense={true}>
                {item}
              </ListItem>
            ))}
          </List>
        );
      case "options":
        return (
          <VoOptionsField
            name={field.name}
            items={state[field.name]}
            onChange={(name: string, value: any) =>
              runOnChange(handleChangeOptions, name, value, field.onChange)
            }
            fields={field.params.fields}
          />
        );

      case "info":
        return (
          <Alert severity="info" variant="outlined">
            {field.label}
          </Alert>
        );
      case "hidden":
        return (
          <input type="hidden" name={field.name} value={state[field.name]} />
        );
      case "empty":
        return "";
      default:
        return <div></div>;
    }
  };

  const setValidationError = (error: ApolloError["graphQLErrors"]) => {
    if (!error) {
      return;
    }
    error.forEach((v: any) => {
      if (v.extensions && v.extensions.validation) {
        for (let field in v.extensions.validation) {
          setError(
            `${field}` as const,
            {
              type: v.extensions.category,
              message: v.extensions.validation[field].join(" | "),
            },
            { shouldFocus: true }
          );
        }
      }
    });
  };

  const getToastAutoCloseTime = (message: string) => {
    let time = Math.round(message.length / 6) * 1000;
    if (time > 20000) {
      return 20000;
    }
    return time > 4000 ? time : 4000;
  };

  const handleTriggerChange = (vc: ValueChangeProps) => {
    if (editingFrozen.current) return;
    const value = vc.getNewValue(getValues(`${vc.name}` as const));
    dispatch({ field: vc.name, value: value });
    setValue(`${vc.name}` as const, value, {
      shouldValidate: true,
      shouldDirty: true,
    });
  };

  const handleCompleted = (data: any, message = "") => {
    toast.success(message, {autoClose: getToastAutoCloseTime(message)});
    if (onComplete) onComplete(data, saveTypeRef.current);
    else redirect({refetch: true});
    saveTypeRef.current = null;
  };
  const handleError = (error: any) => {
    setValidationError(error.graphQLErrors);
    const message = getError(error).message || error.message;
    toast.error(message);
    saveTypeRef.current = null;
  };

  const getOperation = () => {
    return isCreateNew() && operations.getOnCreate
      ? operations.getOnCreate
      : operations.get;
  };

  const setData = async (data: any, useDispatch = true) => {
    if (autosave && baselineRef.current) return;
    let mergedData: { [key: string]: any } = {};
    Object.keys(initialState)?.map((field: any) => {
      if (field.indexOf(".") > -1) {
        let fieldParts = field.split(".");
        if (fieldParts.length === 3) {
          mergedData[field] =
            data[fieldParts[0]][fieldParts[1]][fieldParts[2]] ||
            initialState[field];
          mergedData[field] =
            data[fieldParts[0]] &&
            data[fieldParts[0]][fieldParts[1]] &&
            data[fieldParts[0]][fieldParts[1]][fieldParts[2]] !== undefined
              ? data[fieldParts[0]][fieldParts[1]][fieldParts[2]]
              : initialState[field];
        } else {
          mergedData[field] =
            data[fieldParts[0]] &&
            data[fieldParts[0]][fieldParts[1]] !== undefined
              ? data[fieldParts[0]][fieldParts[1]]
              : initialState[field];
        }
      } else {
        mergedData[field] =
          data[operations.category][field] !== undefined
            ? data[operations.category][field]
            : initialState[field];
      }
    });
    // Keep the loaded baseline when sync is disabled: lock state may settle
    // after the initial render and enable autosave for the same document.
    if (autosave) baselineRef.current = true;
    setBaseline({values: mergedData, revision: data[operations.category]?.documentRevision ?? null});
    if (useDispatch) {
      dispatch({
        item: mergedData,
      });
    }
    modelIdRef.current = mergedData[primaryField || "id"] ?? modelIdRef.current;
    await reset(mergedData, { keepIsValid: true, keepErrors: true });
    await trigger();
    if (onDataChange) {
      onDataChange(mergedData, data);
    }
  };

  const getQueryVariables = () => {
    let queryVariables = {
      [primaryField || "id"]: params[primaryField || "id"],
    };
    if (additionalQueryVariables) {
      queryVariables = {
        ...queryVariables,
        ...additionalQueryVariables,
      };
    }
    return queryVariables;
  };

  // Locking a document disables sync, but must not replace its watched query
  // or reactivate fetching and unmount the already displayed form.
  const documentQueryRef = useRef(!!autosave || !!autosaveKey);
  if (autosave) documentQueryRef.current = true;
  const documentQuery = documentQueryRef.current;
  const queryOperation = useMemo(() => {
    let query = getOperation();
    if (props.enableImagePlacementFocus) query = imagePlacementOperation(query);
    return documentQuery ? documentOperation(query, false, operations.category) : query;
  }, [documentQuery, operations.category, operations.get, operations.getOnCreate, props.enableImagePlacementFocus]);

  // API
  const [
    loadQuery,
    {
      error: queryError,
      data,
      called: queryCalled,
      loading: queryLoading,
      // refetch,
    },
  ] = useLazyQuery(queryOperation, {
    client: client || undefined,
    fetchPolicy: props.enableImagePlacementFocus ? "no-cache" : documentQuery ? "network-only" : "cache-and-network",
    nextFetchPolicy: props.enableImagePlacementFocus ? "no-cache" : documentQuery ? "standby" : "cache-first",
    errorPolicy: "all",
  });

  const [create, { loading: createLoading }] = useMutation(
    operations.create || fakeMutation,
    {
      client: client || undefined,
      refetchQueries,
      onError: handleError,
      onCompleted: (data: any) => onMutationCompleted(data, labels.created),
    }
  );

  const [update, { loading: updateLoading }] = useMutation(
    operations.update || fakeMutation,
    {
      client: client || undefined,
      onError: handleError,
      onCompleted: (data: any) => onMutationCompleted(data, labels.updated),
      ...(!autosave && { refetchQueries }),
    }
  );

  const sync = useFormAutosave({
    enabled: !!autosave, readOnlyDrafts: !!autosaveReadOnlyDrafts, ready: !!baseline, initial: baseline?.values,
    revision: baseline?.revision ?? null,
    recordId: isCreateNew() ? null : modelIdRef.current ?? params[primaryField || "id"],
    documentKey: autosaveKey || `${operations.category}:${params[primaryField || "id"] ?? "create"}:${typeof window === "undefined" ? "" : window.location.pathname + window.location.search}`,
    primaryField, interval: autosaveInterval, client, operations,
    prepare: prepareSave, validate: () => trigger(),
    apply: value => {
      const merged = {...valuesRef.current, ...value};
      dispatch({item:merged}); reset(merged); void trigger();
    },
    onReceipt: (result, snapshot, id, mode) => {
      modelExists.current = true; modelIdRef.current = id;
      dispatch({item:{[primaryField || "id"]:id}});
      setValue(primaryField || "id", id, {shouldDirty:false});
      setConfirmedValues(snapshot);
      onSaveReceipt?.(result);
      if (mode === "autosave") onAutosaveComplete?.(result);
    },
  });
  autosaveController.current = sync;

  // Effects.
  useEffect(() => {
    let callLoadQuery = !queryCalled;
    if (isCreateNew()) {
      reset(initialState);
      if (!operations.getOnCreate) { baselineRef.current = !!autosave; setBaseline({values:initialState, revision:null}); }
      if (operations) {
        callLoadQuery = typeof operations.getOnCreate !== "undefined" || false;
      }
    }
    if (callLoadQuery) {
      if (initialData) {
        setData(initialData);
      } else {
        loadQuery({
          variables: getQueryVariables(),
        });
      }
    } else if (initialData) {
      setData(initialData);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (autosave || !isDirty) return;
    const handler = (event: BeforeUnloadEvent) => {event.preventDefault(); event.returnValue = "";};
    window.addEventListener("beforeunload", handler);
    return () => window.removeEventListener("beforeunload", handler);
  }, [autosave, isDirty]);

  useEffect(() => {
    if (
      data &&
      data[operations.category] &&
      saveTypeRef.current !== "autosave"
    ) {
      setData(data);
    }

    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data]);

  useEffect(() => {
    if (onFormChange) {
      onFormChange({
        isDirty: autosave ? sync.state.dirty : isDirty,
        isValid,
      });
    }
  }, [isDirty, isValid, sync.state.dirty]);

  /*useEffect(() => {
    console.log("Form.tsx state:", state);
  }, [state]);*/

  useEffect(() => {
    if (onQueryLoading) {
      onQueryLoading(queryLoading);
    }
  }, [queryLoading]);

  useEffect(() => {
    if (loadQueryOnParamsChange && !isCreateNew()) {
      loadQuery({
        variables: getQueryVariables(),
      });
    }
  }, [params]);

  useEffect(() => {
    let customFields: FormField[] = [];
    tabs.forEach((tab: FormTabProps) => {
      customFields = customFields.concat(
        tab?.fields?.filter(
          (field: FormField) => field.type === "custom" && field?.overrideValue
        )
      );
    });
    customFields.forEach((field: FormField) => {
      handleChangeCustomField(field.name, field.overrideValue, field?.onChange);
    });
  }, [tabs]);

  if (queryError) {
    toast.error(queryError.message, {
      autoClose: getToastAutoCloseTime(queryError.message),
    });
  }
  return (
    <div className={clsx(classesProp?.formWrapper)}>
      {showLoader() && <VoLoader />}
      {!queryLoading && queryError && (
        <div className="vo-global__top-bottom-space">
          <ErrorBox
            severity="error"
            title={I18n.get.misc.error}
            content={JSON.stringify(queryError)}
          />
        </div>
      )}
      {!queryLoading && !queryError && (
        <form
          className={clsx(classes.root, classesProp?.root)}
          noValidate
          autoComplete="off"
          encType="multipart/form-data"
        >
          <input
            autoComplete="false"
            name="hidden"
            type="text"
            style={{ display: "none" }}
          />
          {!disableToolbar && (
            <FormToolbar
              {...toolbarProps}
              title={getPageTitle()}
              onSave={() => handleSubmit(() => handleSave("save"))()}
              onCancel={handleCancel}
              onSubmit={onSubmit}
              loading={
                savePending || isCancelPending ||
                (!autosave && (createLoading || updateLoading))
              }
              options={{
                ...toolbarProps?.options,
                saveButton: {
                  disabled: !enableSaveButton(),
                  ...toolbarProps?.options?.saveButton,
                },
              }}
              className={classesProp?.toolbar}
              triggerChange={handleTriggerChange}
            />
          )}
          {header && (
            <div className={clsx(classes.formHeader, classesProp?.header)}>
              {header}
            </div>
          )}
          <Paper
            elevation={10}
            className={classesProp?.paper}
            classes={{ root: classesProp?.paperRoot }}
          >
            {(autosave || autosaveReadOnlyDrafts) && (
              <AutosaveStatus
                {...sync}
                readOnly={!!autosaveReadOnlyDrafts && !autosave}
                manualChanges={!!autosave && !!baseline && !!autosaveFields && tabs.flatMap(tab => tab.fields).some(field =>
                  !autosaveFields.includes(field.name) && !['custom', 'info'].includes(field.type) &&
                  JSON.stringify(state[field.name]) !== JSON.stringify((confirmedValues || baseline.values)?.[field.name]))}
                leave={onCancel ? () => {
                  const current = autosaveController.current.state;
                  if (current.localSaved && !current.storageError && current.dirty &&
                      ["error", "offline", "conflict"].includes(current.status)) onCancel(valuesRef.current);
                } : undefined}
                fields={tabs.flatMap(tab => tab.fields)}
                currentValue={baseline?.values}
              />
            )}
          <fieldset disabled={savePending || (!!autosave && (!baseline || sync.state.status === "loading" || sync.state.status === "recovery"))} style={{border:0,padding:0,margin:0,minWidth:0}}>
            <Grid container spacing={4}>
              {tabs.length > 1 && (
                <Grid item xs={12}>
                  <FormTabs
                    tabs={tabs}
                    currentTab={currentTab}
                    setTab={setTab}
                    className={classesProp?.formTabs}
                  />
                </Grid>
              )}
              <Grid item xs={12}>
                <FormViews currentTab={currentTab} setTab={setTab}>
                  {tabs?.map((tab: FormTabProps, index: number) => {
                    return (
                      <Box key={tab.key}>
                        <Grid
                          container
                          spacing={3}
                          className={classes.gridContainer}
                        >
                          {tab?.fields?.map(
                            (field: FormField, fieldIndex: number) => {
                              let fieldElement = getField(field);
                              if (fieldElement === "") {
                                return "";
                              }
                              return (
                                fieldElement && (
                                  <Grid
                                    key={field.name}
                                    className={clsx(classes.gridItem, {
                                      [classes.gridItemHidden]:
                                        field.type === "hidden",
                                    })}
                                    item
                                    {...field.grid}
                                  >
                                    {fieldElement}
                                  </Grid>
                                )
                              );
                            }
                          )}
                        </Grid>
                      </Box>
                    );
                  })}
                </FormViews>
              </Grid>
            </Grid>
          </fieldset>
          </Paper>
        </form>
      )}
    </div>
  );
};

const ScopedForm: React.FC<FormProps> = props => {
  const routeParams = useParams<any>();
  const identity = props.autosaveKey || `${props.operations.category}:${(props.urlParams || routeParams)[props.primaryField || "id"] || props.createParam || "create"}`;
  return <Form key={identity} {...props} />;
};
export default ScopedForm;
