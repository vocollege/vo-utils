import React, { useEffect, useLayoutEffect, useMemo, useState } from "react";
import Button from "@mui/material/Button";
import IconButton from "@mui/material/IconButton";
import CloseIcon from "@mui/icons-material/Close";
import AddIcon from "@mui/icons-material/Add";

// Custom.
import VoTextField from "@/VoTextField";
import { EntityFieldProps, EntityPickerItem } from "@/Form/global";
import EntityPicker from "../EntityPicker";
import { useStyles } from "./styles";
import I18n from "@vocollege/app/dist/modules/Services/I18n";

const EntityField: React.FC<EntityFieldProps> = (props) => {
  const {
    disabled = false,
    name,
    label,
    value,
    onChange,
    onReset,
    createCallback,
    createCallbackLabel,
    // types,
    // primaryField,
    fields,
    required,
    renderFieldValue,
    dialog,
    overrideValue,
    textfieldProps,
  } = props;
  const classes = useStyles();
  const [fieldValue, setFieldValue] = useState<any>("");

  // Handlers retained across a lock/unlock must never edit the newly unlocked field.
  const editing = useMemo(() => ({ allowed: false }), [disabled]);
  useLayoutEffect(() => {
    editing.allowed = !disabled;
    return () => { editing.allowed = false; };
  }, [editing, disabled]);

  // Methods.

  const handleSelect = (item: EntityPickerItem) => {
    if (editing.allowed) (dialog?.onSelect || onChange)?.(item);
  };

  const resetField = () => {
    if (!editing.allowed) return;
    setFieldValue("");
    if (onReset) {
      onReset();
    }
  };

  const setValue = (newValue: any) => {
    if (renderFieldValue) {
      setFieldValue(renderFieldValue(newValue));
    } else if (newValue) {
      if (typeof newValue === "string") {
        setFieldValue(newValue);
      } else {
        let titleField = "title";
        let type = newValue.type
          ? newValue.type.toLowerCase()
          : "undefined_type";
        if (fields) {
          titleField = fields[type].title;
        }
        let title = newValue[titleField] || newValue.title;
        setFieldValue(`${newValue.id} - ${title} - ${type}`);
      }
    } else {
      setFieldValue("");
    }
  };

  // Effects.

  useEffect(() => {
    setValue(value);
  }, [value, disabled]);

  useEffect(() => {
    if (editing.allowed && overrideValue) {
      setValue(overrideValue);
      if (onChange) {
        onChange(overrideValue);
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [overrideValue]);

  return (
    <div className={classes.root}>
      <div className={classes.fieldWrapper}>
        <VoTextField
          {...textfieldProps}
          name={name}
          label={label}
          value={fieldValue}
          variant="filled"
          fullWidth
          type="text"
          required={required}
          disabled
          className={classes.field}
          inputProps={{ className: classes.fieldInput }}
        />
        {value && (
          <IconButton
            className={classes.resetButton}
            disabled={disabled}
            aria-label="clear entity field"
            onClick={() => resetField()}
            size="large"
          >
            <CloseIcon />
          </IconButton>
        )}
      </div>
      <div className={classes.actions}>
        {createCallback && (
          <Button
            variant="contained"
            color="success"
            startIcon={<AddIcon />}
            disabled={disabled}
            onClick={() => { if (editing.allowed) createCallback(); }}
            size="small"
          >
            {createCallbackLabel || I18n.get.actions.create}
          </Button>
        )}
        <EntityPicker
          disabled={disabled}
          className={classes.button}
          dialog={{
            ...dialog,
            onSelect: handleSelect,
            // types: types,
            // primaryField: primaryField,
            open: false,
          }}
        />
      </div>
    </div>
  );
};

export default EntityField;
